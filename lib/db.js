import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { falla,esTransitorio } from './http.js';
import {ejecutarEnEscenarioPC3,sqlAjusteFechasPC3,corteSimulacionPC3,ejecutarConFechaSimulada} from './escenario.js';
import {fechaLimaHoy,fechaValida,sumarDias,siguienteLaborable} from './rules.js';
import {LINEAS_OP,tiemposOP,aMin} from '../public/produccion-plan.js';
import {ejecutarConReloj,TOLERANCIA_MIN} from './reloj-ctx.js';
import {prepararWMS} from './wms.js';
import {programarSesion} from './programacion-sesion.js';

// CONTEXTO DE SESIÓN: cada request trabaja en su propio esquema PostgreSQL.
// Se usa SET LOCAL dentro de transacciones para compatibilidad con Supabase Transaction Pooler (6543).
const contexto = new AsyncLocalStorage();
let pool;
const formatoUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function getPool(){
  if(!process.env.DATABASE_URL) falla('Falta configurar DATABASE_URL en Vercel.',503);
  if(!pool){
    pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:3,idleTimeoutMillis:20000,connectionTimeoutMillis:8000,query_timeout:15000,keepAlive:true});
    // Sin este manejador, una conexión inactiva cortada por el pooler tumba la función.
    pool.on('error',e=>console.error('pg pool (conexión inactiva):',e.message));
  }
  return pool;
}
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
// Solo se reintenta ABRIR la conexión (aún no se ejecutó nada), por lo que nunca duplica una operación.
async function conectar(){
  try{return await getPool().connect();}
  catch(e){if(!esTransitorio(e))throw e;await esperar(400);return getPool().connect();}
}
// Consultas de una sola sentencia e idempotentes (preparar la sesión demo).
async function consultaSimple(sql,values){
  try{return await getPool().query(sql,values);}
  catch(e){if(!esTransitorio(e))throw e;await esperar(400);return getPool().query(sql,values);}
}
function esquema(){
  const actual=contexto.getStore();
  if(!actual)falla('Esta operación requiere una sesión de demostración.',400);
  return actual;
}
function setLocal(sc){return `SET LOCAL search_path TO "${sc}", public`;}

// La ventana de recepción (sql/08) es opcional: si el script no se ejecutó, el flujo sigue sin ese paso.
const conVentana=new Set();
const conUbicacion=new Set();
async function prepararVentana(id){
  if(conVentana.has(id))return;
  try{await consultaSimple('SELECT public.demo_ventana_configurar($1::uuid)',[id]);conVentana.add(id);}
  catch(e){if(!/demo_ventana_configurar/.test(String(e.message)))console.error('No se preparó la ventana de recepción:',e.message);}
}

export async function enSimulacion(req,funcion){
  const id=req.headers['x-demo-session'];
  if(typeof id!=='string'||!formatoUuid.test(id))falla('Sesión demo ausente o inválida. Recarga la aplicación.',400);
  const sc='demo_'+id.replaceAll('-','').toLowerCase();
  // Creación/sincronización: no cambia los datos maestros del esquema public.
  const hoyReal=fechaLimaHoy();
  // Producción trabaja 24/7: la OP se produce hoy + N días y queda disponible tras los días de Calidad de cada leche
  // (UHT 3, evaporada 7, fresca 1). Todo es relativo a hoy, así una prueba da lo mismo cualquier día.
  const pc3=req.headers['x-demo-scenario']==='pc3';
  // Fecha de producción y disponible estimado (fin + recepción WMS + Calidad); el horario exacto lo fija programarSesion.
  const fechasOP=[['PRD-001',5],['PRD-002',7],['PRD-003',3]].flatMap(([prod,n])=>{const f=sumarDias(hoyReal,n);return [f,tiemposOP(prod,LINEAS_OP[prod].std,`${f}T10:00:00`).disponible.slice(0,10)];});
  try{await consultaSimple('SELECT public.demo_iniciar_calendario($1::uuid,$2::date,$3::date,$4::date,$5::date,$6::date,$7::date,$8::date) AS esquema',[id,hoyReal,...fechasOP]);}
  catch(e){if(e.code!=='42883')throw e;await consultaSimple('SELECT public.demo_iniciar($1::uuid) AS esquema',[id]);}
  await prepararVentana(id);
  // WMS: columnas de lote (estado, posición, Calidad, documentos) y SKU de otros productos (no en PC3).
  try{await prepararWMS(consultaSimple,sc,{otros:!pc3});}catch(e){console.error('No se preparó el WMS:',e.message);}
  // Ubicación exacta (lat/lng) de las direcciones: columnas en la simulación (sql/11 las agrega en public).
  if(!conUbicacion.has(id)){try{await consultaSimple(`ALTER TABLE "${sc}".direcciones_entrega ADD COLUMN IF NOT EXISTS lat double precision, ADD COLUMN IF NOT EXISTS lng double precision, ADD COLUMN IF NOT EXISTS place_id text`);await consultaSimple(`ALTER TABLE "${sc}".cotizaciones ADD COLUMN IF NOT EXISTS abono_requerido numeric(12,2), ADD COLUMN IF NOT EXISTS abono_referencia text, ADD COLUMN IF NOT EXISTS abono_fecha date`);await consultaSimple(`ALTER TABLE "${sc}".plan_produccion ADD COLUMN IF NOT EXISTS inicio text, ADD COLUMN IF NOT EXISTS fin text, ADD COLUMN IF NOT EXISTS recepcion_fin text, ADD COLUMN IF NOT EXISTS disponible_estimado text, ADD COLUMN IF NOT EXISTS linea text, ADD COLUMN IF NOT EXISTS lote text, ADD COLUMN IF NOT EXISTS emitida text`);conUbicacion.add(id);}catch(e){console.error('No se preparó la ubicación:',e.message);}}
  // Stock en cuarentena: entró a revisión ayer y Calidad lo libera tras sus días. Se registra como orden «INSP-<lote>»
  // para que Comercial pueda ofrecerlo (condicional) y Calidad lo libere con el mismo flujo que la producción.
  if(!pc3)try{await consultaSimple(`INSERT INTO "${sc}".plan_produccion(id_plan,id_producto,cajas,fecha_produccion,fecha_disponibilidad,estado,referencia_pp_pi,requiere_liberacion_qm)
    SELECT 'INSP-'||l.id_lote,l.id_producto,l.cajas,$1::date-1,$1::date-1+CASE l.id_producto WHEN 'PRD-003' THEN $2::int WHEN 'PRD-001' THEN $3::int ELSE $4::int END,
      'PROGRAMADO','Cuarentena '||l.id_lote,true FROM "${sc}".stock_lotes l WHERE l.calidad='EN_INSPECCION' AND l.cajas>0
      AND NOT EXISTS (SELECT 1 FROM "${sc}".plan_produccion p WHERE to_jsonb(p)->>'lote'=l.id_lote AND p.id_plan NOT LIKE 'INSP-%')
    ON CONFLICT (id_plan) DO NOTHING`,[hoyReal,1,3,7]);
    // Horarios de las OP de los próximos 10 días (una sola vez por simulación).
    await programarSesion(consultaSimple,sc,hoyReal);}
  catch(e){console.error('No se registró la cuarentena:',e.message);}
  if(pc3) await consultaSimple('SELECT public.demo_pc3_configurar($1::uuid)',[id]);
  let corte;
  if(pc3){
    // Cada sesión nueva fija el día de la parada en HOY (fecha real de Lima); si algo falla se conserva la fecha del informe.
    try{await consultaSimple(sqlAjusteFechasPC3(sc,corteSimulacionPC3(fechaLimaHoy())));}catch(e){console.error('No se ajustaron las fechas del caso PC3:',e.message);}
    // El día de la parada de la cerradora es el día de corte de ESTA sesión (ver sql/05).
    try{const r=await consultaSimple(`SELECT fecha::text AS f FROM "${sc}".pc3_mantenimiento ORDER BY fecha LIMIT 1`);corte=r.rows[0]?.f;}catch{corte=undefined;}
  }
  const fecha=req.headers['x-demo-date'];
  const real=fechaLimaHoy();
  if(fecha!==undefined&&!pc3&&(!fechaValida(fecha)||fecha<real||fecha>sumarDias(real,365)))falla('Fecha de simulación inválida. Usa una fecha entre hoy y los próximos 365 días.',400);
  // Reloj de la simulación: la frontera es la hora más lejana alcanzada. Volver atrás = modo histórico (solo lectura).
  let reloj=null;
  const ahoraH=String(req.headers['x-demo-ahora']||'');
  if(!pc3&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(ahoraH)&&ahoraH.slice(0,10)===(fecha||real)){
    try{
      if(!conReloj.has(sc)){await consultaSimple(`CREATE TABLE IF NOT EXISTS "${sc}".reloj_sim(id int PRIMARY KEY,frontera text NOT NULL)`);conReloj.add(sc);}
      const r=await consultaSimple(`INSERT INTO "${sc}".reloj_sim(id,frontera) VALUES(1,$1) ON CONFLICT (id) DO UPDATE SET frontera=GREATEST("${sc}".reloj_sim.frontera,EXCLUDED.frontera) RETURNING frontera`,[ahoraH]);
      const frontera=r.rows[0].frontera,historico=aMin(ahoraH)<aMin(frontera)-TOLERANCIA_MIN;
      reloj={ahora:ahoraH,frontera,historico};
    }catch(e){console.error('Reloj de simulación:',e.message);}
    if(reloj?.historico&&req.method==='POST')falla(`Modo histórico: estás viendo el ${ahoraH.slice(8,10)}/${ahoraH.slice(5,7)} ${ahoraH.slice(11,16)}, antes de lo ya registrado en esta simulación (${reloj.frontera.slice(8,10)}/${reloj.frontera.slice(5,7)} ${reloj.frontera.slice(11,16)}). Vuelve al presente simulado para operar.`,409);
  }
  return contexto.run(sc,()=>ejecutarConReloj(reloj,()=>ejecutarEnEscenarioPC3(pc3,()=>ejecutarConFechaSimulada(pc3?null:fecha,funcion),corte||undefined)));
}
const conReloj=new Set();

// Las consultas sencillas usan su propia transacción.
// Es importante NO hacer SET search_path fuera de una transacción en el pooler de Supabase.
async function query(sql,values=[]){
  const sc=esquema();const cn=await conectar();
  try{
    await cn.query('BEGIN');
    await cn.query(setLocal(sc));
    const r=await cn.query(sql,values);
    await cn.query('COMMIT');
    return r;
  }catch(e){try{await cn.query('ROLLBACK');}catch{}throw e;}
  finally{cn.release();}
}
// Los procesos multietapa del service.js (alta y pedidos) ya usan BEGIN/COMMIT.
// Inyectamos SET LOCAL justo al iniciar esa transacción, sin modificar sus sentencias SQL.
async function connect(){
  const sc=esquema();const cn=await conectar();let inTx=false;
  return {
    async query(sql,values){
      const normal=String(sql).trim().replace(/;$/,'').toUpperCase();
      if(normal==='BEGIN'){
        const r=await cn.query('BEGIN');
        try{await cn.query(setLocal(sc));inTx=true;return r;}
        catch(e){await cn.query('ROLLBACK');throw e;}
      }
      if(normal==='COMMIT'||normal==='ROLLBACK'){inTx=false;return cn.query(sql,values);}
      if(!inTx)throw new Error('Consulta transaccional fuera de BEGIN.');
      return cn.query(sql,values);
    },
    release(){cn.release();}
  };
}
// Comprobación de salud: solo mide la latencia de un SELECT 1.
export async function pingBaseDatos(){const t=Date.now();await consultaSimple('SELECT 1');return Date.now()-t;}
export function db(){return {query,connect};}
export async function consulta(sql,values=[]){return (await query(sql,values)).rows;}
export async function uno(sql,values=[]){return (await consulta(sql,values))[0]||null;}
