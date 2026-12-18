// Abastecimiento: MRP, acopio de leche cruda (cisternas) y compras de insumos con recepción parcial, reclamos,
// cruce de 3 vías y cuentas por pagar con abonos. Cada registro guarda su hora simulada (*_sim): las lecturas
// muestran el estado a la hora consultada (modo histórico) sin borrar nada.
import {falla} from './http.js';
import {totalOC,INSUMOS,ENVASES,BOM_ABAS,CALS,CALS_HUACHIPA,EQUIPOS_CAL,PROVEEDORES,PROGRAMA_CISTERNAS,PROGRAMA_PROVEEDORES,OPERARIOS_ABAS,totalCent,estadoOC,estadoCisterna,inventario,kardex,cobertura,propuestasMRP,cuentasPorPagar,MIN_CALIDAD,MIN_LLENADO,MIN_DESCARGA,MIN_RECEPCION,MIN_DESCARGA_ALM,calendarioLlegadas,otsCAL,otActiva,diaSemana,horarioRecepcion} from '../public/abas-modelo.js';
import {interpretarAbas} from './ia-abastecimiento.js';
import {redactarNatural,esConfirmacion,esCancelacion} from './ia-chat.js';
import {aMin,deMin} from '../public/produccion-plan.js';
import {prepararConta,contabilizar} from './contabilidad.js';
import {ofrecerInsumo,retirarInsumo,precioOferta,altaProveedor,cambiarCuentaProveedor,verificarCuentaProveedor,prepararCxp,recordarSesion,leerCxp,cotejarFacturaProveedor,proponerLote,aplicarLote,decidirCaso,fijarParametro,tieneCasoPago,idProveedorOC,AGENTE_FINANZAS,JEFATURA_FINANZAS,PROVEEDOR_SIMULADO} from './cxp.js';

const preparados=new Set();
export async function prepararAbas(q,sc){
  recordarSesion(q,sc);
  if(preparados.has(sc))return;
  await q(`CREATE TABLE IF NOT EXISTS abas_config(id int PRIMARY KEY,inicio text NOT NULL)`);
  await q(`ALTER TABLE abas_config ADD COLUMN IF NOT EXISTS simulacion text, ADD COLUMN IF NOT EXISTS ajustes jsonb NOT NULL DEFAULT '[]'::jsonb, ADD COLUMN IF NOT EXISTS sim_ids jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await q(`CREATE TABLE IF NOT EXISTS abas_oc(id_oc text PRIMARY KEY,insumo text NOT NULL,proveedor text NOT NULL,cantidad int NOT NULL CHECK(cantidad>0),precio_cent int NOT NULL,
    origen text NOT NULL,creada_sim text NOT NULL,aprobada_sim text,rechazada_sim text,motivo text,recibida_sim text,conformes int,danadas int,incidente text,
    factura text UNIQUE,factura_sim text,abonos jsonb NOT NULL DEFAULT '[]'::jsonb,eventos jsonb NOT NULL DEFAULT '[]'::jsonb)`);
  await q(`ALTER TABLE abas_oc ADD COLUMN IF NOT EXISTS transito_min int, ADD COLUMN IF NOT EXISTS origen_id text, ADD COLUMN IF NOT EXISTS programa_key text, ADD COLUMN IF NOT EXISTS acepta_prov boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS aceptada_sim text`);
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS abas_oc_programa_key ON abas_oc(programa_key)`);
  await q(`CREATE TABLE IF NOT EXISTS abas_cisterna(id text PRIMARY KEY,cal text NOT NULL,litros int NOT NULL,despacho_sim text NOT NULL,origen text NOT NULL,
    dictamen text,dictamen_sim text,motivo text,analisis jsonb,abonos jsonb NOT NULL DEFAULT '[]'::jsonb,eventos jsonb NOT NULL DEFAULT '[]'::jsonb)`);
  await q(`CREATE TABLE IF NOT EXISTS abas_chat(id bigserial PRIMARY KEY,rol text NOT NULL,texto text NOT NULL,ahora_sim text NOT NULL,creado_en timestamptz NOT NULL DEFAULT now())`);
  await q(`ALTER TABLE abas_chat ADD COLUMN IF NOT EXISTS pendiente jsonb, ADD COLUMN IF NOT EXISTS resuelto_sim text`);
  await q(`ALTER TABLE abas_cisterna ADD COLUMN IF NOT EXISTS cerrada_sim text`);
  await q(`CREATE TABLE IF NOT EXISTS abas_ot_cal(id text PRIMARY KEY,cal text NOT NULL,equipo text NOT NULL,descripcion text NOT NULL,inicio_sim text NOT NULL,cierre_sim text)`);
  await prepararCxp(q,sc);
  await prepararConta(q,sc);
  preparados.add(sc);
}
const ev=(accion,actor,ahora,extra={})=>JSON.stringify([{fecha:ahora,actor,accion,...extra}]);
const mas=(iso,min)=>deMin(aMin(iso)+min);
const sumarDia=(d,n)=>mas(d+'T12:00:00',n*1440).slice(0,10);
async function cargar(q){
  const [cfg]=await q('SELECT inicio,simulacion,ajustes,sim_ids FROM abas_config WHERE id=1');
  const ops=(await q(`SELECT id_plan,id_producto,cajas,referencia_pp_pi,estado,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'linea' AS linea FROM plan_produccion p WHERE to_jsonb(p)->>'inicio' IS NOT NULL`)).map(o=>({...o,cajas:Number(o.cajas)}));
  const ocs=(await q('SELECT * FROM abas_oc ORDER BY id_oc')).map(o=>({...o,cantidad:Number(o.cantidad),precio_cent:Number(o.precio_cent)}));
  const cisternas=await q('SELECT * FROM abas_cisterna ORDER BY despacho_sim,id');
  const otsBD=await q('SELECT * FROM abas_ot_cal ORDER BY inicio_sim');
  return {inicio:cfg?.inicio,simulacion:cfg?.simulacion||null,ajustes:cfg?.ajustes||[],sim_ids:cfg?.sim_ids||[],ops,ocs,cisternas,otsBD};
}
const siguienteOC=async q=>{const [r]=await q(`SELECT COALESCE(MAX(substring(id_oc from 9)::int),0)+1 AS n FROM abas_oc WHERE id_oc ~ '^OC-2026-[0-9]+$'`);return 'OC-2026-'+String(r.n).padStart(3,'0');};
const analisisLeche=id=>{const h=[...id].reduce((a,c)=>a+c.charCodeAt(0),0);return {temperatura_c:3.8+(h%3)/10,acidez_d:14.6+(h%30)/10,densidad:1.030+(h%3)/1000,alcohol:'Negativa',antibioticos:'No detectados'};};
async function despacharCisterna(q,ahora,origen,calId){
  const n=(await q(`SELECT COUNT(*)::int AS n FROM abas_cisterna WHERE id LIKE 'CIS-X%'`))[0].n;
  const cal=CALS_HUACHIPA.find(c=>c.id===calId)||CALS_HUACHIPA[n%CALS_HUACHIPA.length];
  const id='CIS-X'+String(n+1).padStart(2,'0');
  await q(`INSERT INTO abas_cisterna(id,cal,litros,despacho_sim,origen,analisis,eventos) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,
    [id,cal.id,cal.litros,ahora,origen,JSON.stringify(analisisLeche(id)),ev(`Despachó una cisterna adicional desde ${cal.nombre} (${cal.litros.toLocaleString('es-PE')} L)`,origen==='MRP'?'MRP automático':'Valeria Soto (OP-ABA-01)',ahora)]);
  return id;
}
// Programa diario: 4 cisternas (24/7) y entregas de proveedores (L-V 4, sábado 2, domingo sin externos).
async function programaDiario(q,ahora,inicio){
  const hoy=ahora.slice(0,10);
  for(const dia of [sumarDia(hoy,-1),hoy,sumarDia(hoy,1)]){
    for(const [h,calId] of PROGRAMA_CISTERNAS){
      const cal=CALS.find(c=>c.id===calId),llega=`${dia}T${h}:00`,desp=mas(llega,-(30+cal.min));
      if(desp>mas(ahora,1440))continue;
      const id=`CIS-${dia.slice(5,7)}${dia.slice(8,10)}-${h.replace(':','')}`,previa=mas(llega,MIN_CALIDAD)<inicio;
      const evs=[{fecha:desp,actor:'Programa de acopio',accion:`Cisterna programada desde ${cal.nombre} (${cal.litros.toLocaleString('es-PE')} L, llegada ${h})`}];
      if(previa)evs.push({fecha:mas(llega,MIN_CALIDAD),actor:'Ing. Raúl Medina (turno anterior)',accion:'Aprobó la cisterna en plataforma'});
      await q(`INSERT INTO abas_cisterna(id,cal,litros,despacho_sim,origen,dictamen,dictamen_sim,analisis,eventos) VALUES($1,$2,$3,$4,'PROGRAMA',$5,$6,$7::jsonb,$8::jsonb) ON CONFLICT (id) DO NOTHING`,
        [id,cal.id,cal.litros,desp,previa?'APROBADA':null,previa?mas(llega,MIN_CALIDAD):null,JSON.stringify(analisisLeche(id)),JSON.stringify(evs)]);
    }
    const ds=diaSemana(dia),slots=ds===0?[]:ds===6?PROGRAMA_PROVEEDORES.sab:PROGRAMA_PROVEEDORES.lv;
    for(const [h,provId,cant] of slots){
      const prov=PROVEEDORES[provId],llega=`${dia}T${h}:00`;if(llega<inicio)continue;
      const key=`PRG-${dia}-${provId}`;if((await q('SELECT 1 FROM abas_oc WHERE programa_key=$1',[key])).length)continue;
      const id=await siguienteOC(q),ins=prov.insumo,i=INSUMOS[ins],creada=`${sumarDia(dia,-1)}T18:00:00`,sale=mas(llega,-prov.min);
      const pc=(await precioOferta(q,provId,ins,creada))??Math.round(i.precio*100);
      const abonos=i.adelanto?[{monto_cent:Math.round(totalOC({insumo:ins,precio_cent:pc},cant)*i.adelanto),referencia:'ADEL-'+id,fecha:creada,actor:'Finanzas (programa semanal)'}]:[];
      await q(`INSERT INTO abas_oc(id_oc,insumo,proveedor,cantidad,precio_cent,origen,creada_sim,aprobada_sim,abonos,eventos,transito_min,origen_id,programa_key) VALUES($1,$2,$3,$4,$5,'PROGRAMA',$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12) ON CONFLICT DO NOTHING`,
        [id,ins,i.proveedor,cant,pc,creada,sale,JSON.stringify(abonos),JSON.stringify([{fecha:creada,actor:'Valeria Soto (OP-ABA-01)',accion:`Entrega diaria programada (pedido abierto aprobado): ${cant} ${i.unidad}, llegada ${h}`},...(abonos.length?[{fecha:creada,actor:'Finanzas',accion:'Pagó el adelanto de 50 % del programa'}]:[])]),prov.min,provId,key]);
    }
  }
}
// Sincronización (solo en el presente simulado): arranque, programa diario, MRP y cisterna extra si hace falta.
export async function sincronizarAbas(q,ahora){
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':abas'))`);
  let [cfg]=await q('SELECT inicio FROM abas_config WHERE id=1');
  if(!cfg){
    await q('INSERT INTO abas_config(id,inicio) VALUES(1,$1)',[ahora]);cfg={inicio:ahora};
    // Escenario inicial: 4 OC en distintas etapas para operar todo el flujo desde el primer minuto.
    const menos=min=>mas(ahora,-min);
    const oc=(id,ins,cant,campos,texto)=>q(`INSERT INTO abas_oc(id_oc,insumo,proveedor,cantidad,precio_cent,origen,creada_sim,aprobada_sim,recibida_sim,conformes,danadas,abonos,eventos,origen_id)
      VALUES($1,$2,$3,$4,$5,'MRP',$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13) ON CONFLICT DO NOTHING`,[id,ins,INSUMOS[ins].proveedor,cant,Math.round(INSUMOS[ins].precio*100),campos.creada,campos.aprobada||null,campos.recibida||null,campos.conformes??null,campos.danadas??null,JSON.stringify(campos.abonos||[]),JSON.stringify(texto),INSUMOS[ins].origen]);
    await oc('OC-2026-001','INS-LATA',15000,{creada:menos(20)},[{fecha:menos(20),actor:'MRP automático',accion:'Propuso 15 000 latas: el inventario proyectado a 48 h baja del punto de reorden (8 000)'}]);
    await oc('OC-2026-002','INS-TETRA',10000,{creada:menos(560),aprobada:menos(540)},[{fecha:menos(560),actor:'MRP automático',accion:'Propuso 10 000 envases Tetra Pak'},{fecha:menos(540),actor:'Valeria Soto (OP-ABA-01)',accion:'Aprobó y emitió la OC a Tetra Pak Perú (crédito 45 días; entrega en 12 h)'}]);
    await oc('OC-2026-003','INS-CAJA',5000,{creada:menos(400),aprobada:menos(380)},[{fecha:menos(400),actor:'MRP automático',accion:'Propuso 5 000 cajas corrugadas'},{fecha:menos(380),actor:'Valeria Soto (OP-ABA-01)',accion:'Aprobó y emitió la OC a Trupal (crédito 30 días; entrega en 6 h)'},{fecha:menos(20),actor:'Trupal S.A.',accion:'Camión en el muelle ALM-MP'}]);
    const total4=totalCent('INS-ADIT',4000);
    await oc('OC-2026-004','INS-ADIT',4000,{creada:menos(860),aprobada:menos(840),recibida:menos(130),conformes:4000,danadas:0,abonos:[{monto_cent:Math.round(total4/2),referencia:'ADEL-OC-2026-004',fecha:menos(830),actor:'Finanzas'}]},
      [{fecha:menos(860),actor:'MRP automático',accion:'Propuso 4 000 kits de aditivos'},{fecha:menos(840),actor:'Valeria Soto (OP-ABA-01)',accion:'Aprobó la OC a Brenntag (contado / adelanto 50 %)'},{fecha:menos(830),actor:'Finanzas',accion:`Pagó el adelanto de 50 % (S/ ${(total4/200).toFixed(2)})`},{fecha:menos(130),actor:'Héctor Ramírez (OP-ABA-02) y Ing. Raúl Medina (OP-QM-02)',accion:'Recepción conforme de 4 000 kits'}]);
  }
  await programaDiario(q,ahora,cfg.inicio);
  const d=await cargar(q),ots=otsCAL(d.otsBD,ahora),inv=inventario(d,ahora),mrp=propuestasMRP(inv,d,ahora,ots);
  for(const p of mrp.ocs){
    const id=await siguienteOC(q);
    await q(`INSERT INTO abas_oc(id_oc,insumo,proveedor,cantidad,precio_cent,origen,creada_sim,eventos,origen_id) VALUES($1,$2,$3,$4,$5,'MRP',$6,$7::jsonb,$8)`,
      [id,p.insumo,INSUMOS[p.insumo].proveedor,p.cantidad,(await precioOferta(q,INSUMOS[p.insumo].origen,p.insumo,ahora))??Math.round(INSUMOS[p.insumo].precio*100),ahora,ev(`MRP propuso ${p.cantidad} ${INSUMOS[p.insumo].unidad}: inventario proyectado a 48 h ${p.proyectado} (< reorden ${INSUMOS[p.insumo].reorden}; requerido por OP ${p.requerido_48h})`,'MRP automático',ahora),INSUMOS[p.insumo].origen]);
  }
  if(mrp.cisterna){const cal=CALS_HUACHIPA.find(c=>!otActiva(ots,c.id,ahora));if(cal)await despacharCisterna(q,ahora,'MRP',cal.id);}
  await autoResolver(q,ahora);
  await contabilizar(q,ahora);
}
// Operación de fondo (modo de prueba de un pedido): lo que no inició el usuario avanza solo con el reloj, cada acción
// en la hora que le corresponde. Las OC manuales (las que crea el usuario) quedan para él.
async function autoResolver(q,ahora){
  // ctx.simulado: solo el proceso de fondo puede usar las acciones internas (el proveedor simulado factura; el agente paga dentro de sus topes).
  const intentar=async(body,horas)=>{for(const h of horas.filter(x=>x&&x<=ahora)){try{await accionAbas(q,body,h,{simulado:true});return true;}catch{}}return false;};
  const aperturas=iso=>{const d=String(iso).slice(0,10),r=[iso];for(let k=0;k<4;k++){const f=deMin(aMin(d+'T07:00:00')+k*1440);if(f>iso)r.push(f);}return r;};
  for(let pasada=0;pasada<6;pasada++){
    const d=await cargar(q),ots=otsCAL(d.otsBD,ahora);let hizo=false;
    for(const o of d.ocs){const e=estadoOC(o,ahora);if(!e)continue;
      // OC propias (MANUAL): el proveedor simulado las acepta solo; lo demás (aprobar, recibir, pagar) lo hace el usuario. Las de la simulación, todo el usuario.
      if(o.origen==='MANUAL'){if(e.estado==='ESPERANDO_ACEPTACION')hizo=await intentar({accion:'abas_aceptar_oc',id_oc:o.id_oc},[mas(o.aprobada_sim,5)])||hizo;
        else if(e.estado==='RECIBIDA_PARCIAL'&&!o.factura){const [inc]=await q(`SELECT id,emitida_sim FROM abas_factura_prov WHERE id_oc=$1 AND estado='INCIDENCIA' AND actor=$2`,[o.id_oc,PROVEEDOR_SIMULADO]);
          if(inc)hizo=await intentar({accion:'abas_factura_proveedor',id_oc:o.id_oc,numero:'F001-'+(9800+Number(o.id_oc.slice(-3))),cantidad:o.conformes,precio:o.precio_cent/100,reemplaza:inc.id},[mas(inc.emitida_sim,60)])||hizo;}
        continue;}
      if(o.origen==='SIMULACION')continue;
      if(e.estado==='PENDIENTE_APROBACION'&&!e.programada)hizo=await intentar({accion:'abas_aprobar_oc',id_oc:o.id_oc},[mas(o.creada_sim,15)])||hizo;
      else if(e.estado==='ESPERANDO_ACEPTACION')hizo=await intentar({accion:'abas_aceptar_oc',id_oc:o.id_oc},[mas(o.aprobada_sim,30)])||hizo;
      else if(e.estado==='ESPERANDO_ADELANTO')hizo=await intentar({accion:'abas_pagar_auto',id_cxp:'CXP-'+o.id_oc},[mas(o.aceptada_sim||o.aprobada_sim,10)])||hizo;
      else if(e.estado==='EN_MUELLE')hizo=await intentar({accion:'abas_recibir_oc',id_oc:o.id_oc,conformes:o.cantidad,danadas:0},aperturas(e.llegada))||hizo;
      else if(['RECIBIDA','RECIBIDA_PARCIAL'].includes(e.estado))hizo=await intentar({accion:'abas_factura_proveedor',id_oc:o.id_oc,numero:'F001-'+(8800+Number(o.id_oc.slice(-3))),cantidad:o.conformes,precio:o.precio_cent/100},[e.tiempos?.fin_almacenaje])||hizo;
      else if(e.estado==='PENDIENTE_PAGO'&&e.saldo_cent>0)hizo=await intentar({accion:'abas_pagar_auto',id_cxp:'CXP-'+o.id_oc},[`${e.vencimiento}T10:00:00`])||hizo;
    }
    for(const c of d.cisternas.filter(x=>x.origen!=='SIMULACION')){const e=estadoCisterna({...c},ahora,ots);
      if(e?.estado==='EN_CALIDAD'&&e.puede_dictaminar)hizo=await intentar({accion:'abas_dictamen',id_cisterna:c.id,aprobar:true},[mas(e.llegada,MIN_CALIDAD)])||hizo;}
    for(const x of cuentasPorPagar(d.ocs,d.cisternas,ahora).filter(x=>x.tipo==='cis'&&x.saldo_cent>0))
      hizo=await intentar({accion:'abas_pagar_auto',id_cxp:x.id},[`${x.vencimiento}T10:00:00`])||hizo;
    if(!hizo)break;
  }
}
export async function leerAbas(q,ahora,{historico=false,frontera=null}={}){
  const d=await cargar(q);if(!d.inicio)return {sin_iniciar:true};
  const ots=otsCAL(d.otsBD,ahora),inv=inventario(d,ahora),cob=cobertura(inv,d.ops,ahora),mrp=propuestasMRP(inv,d,ahora,ots);
  const ocs=d.ocs.map(o=>estadoOC(o,ahora)).filter(Boolean).map(o=>({...o,eventos:(o.eventos||[]).filter(e=>e.fecha<=ahora)}));
  const cisternas=d.cisternas.map(c=>{const e=estadoCisterna(c,ahora,ots);const vis=c.dictamen_sim&&c.dictamen_sim<=ahora;return e&&{id:c.id,litros:c.litros,abonos:(c.abonos||[]).filter(a=>String(a.fecha)<=String(ahora)),despacho_sim:c.despacho_sim,origen:c.origen,cerrada_sim:c.cerrada_sim&&c.cerrada_sim<=ahora?c.cerrada_sim:null,dictamen:vis?c.dictamen:null,dictamen_sim:vis?c.dictamen_sim:null,motivo:vis?c.motivo:null,analisis:c.analisis,...e,cal_id:c.cal,eventos:(c.eventos||[]).filter(x=>x.fecha<=ahora)};}).filter(Boolean);
  const chat=(await q('SELECT rol,texto,ahora_sim FROM abas_chat WHERE ahora_sim<=$1 ORDER BY id DESC LIMIT 40',[ahora])).reverse();
  const pend=await pendienteAbas(q,ahora);
  const prox=d.ops.filter(o=>o.inicio>ahora&&!String(o.id_plan).startsWith('INSP-')).sort((a,b)=>a.inicio.localeCompare(b.inicio)).slice(0,8);
  // Red nacional de CAL para Mantenimiento: OT vigentes, próximas preventivas y si el despacho está bloqueado.
  const red=CALS.map(c=>{const mios=ots.filter(o=>o.cal===c.id);return {...c,equipos:EQUIPOS_CAL,ot_activa:otActiva(ots,c.id,ahora),ots:mios.filter(o=>!o.fin||o.fin>=mas(ahora,-1440)).slice(-4)};});
  return {ahora,inicio:d.inicio,simulacion:d.simulacion,sim_ids:d.sim_ids,historico,frontera,calendario:calendarioLlegadas(d,ahora,ots),inventario:inv,kardex:kardex(d,ahora),cobertura:cob,mrp:{requerido_48h:mrp.requerido_48h,leche_12h:mrp.leche_12h},ocs,cisternas,
    cxp:cuentasPorPagar(d.ocs,d.cisternas,ahora),cxp_prov:await leerCxp(q,ahora),proximas_ops:prox,chat,red_cal:red,ots,recepcion:horarioRecepcion(ahora),pendiente_chat:pend?pend.pendiente:null,sugerencias:sugerenciasAbas(ocs,cisternas,pend),insumos:INSUMOS,operarios:OPERARIOS_ABAS};
}

// ---------- acciones (siempre en el presente; el modo histórico ya bloquea los POST) ----------
const ocDe=async(q,id)=>{const [o]=await q('SELECT * FROM abas_oc WHERE id_oc=$1 FOR UPDATE',[String(id||'').toUpperCase()]);if(!o)falla('Orden de compra no encontrada.',404);return {...o,cantidad:Number(o.cantidad)};};
const cisDe=async(q,id)=>{const [c]=await q('SELECT * FROM abas_cisterna WHERE id=$1 FOR UPDATE',[String(id||'').toUpperCase()]);if(!c)falla('Cisterna no encontrada.',404);return c;};
const evento=async(q,tabla,clave,id,texto,actor,ahora,extra)=>q(`UPDATE ${tabla} SET eventos=eventos||$2::jsonb WHERE ${clave}=$1`,[id,ev(texto,actor,ahora,extra)]);
const entero=(v,n)=>{const x=Number(v);if(!Number.isInteger(x)||x<0)falla(`${n} debe ser un número entero de 0 o más.`);return x;};
const soles=c=>'S/ '+(c/100).toFixed(2);
// Estado vivo de las cuentas por pagar (a la hora dada) y las OC, para pagar o decidir casos.
async function cuentasVivas(q,ahora){
  const ocs=(await q('SELECT * FROM abas_oc')).map(o=>({...o,cantidad:Number(o.cantidad),precio_cent:Number(o.precio_cent)}));
  return {ocs,cuentas:cuentasPorPagar(ocs,await q('SELECT * FROM abas_cisterna'),ahora)};
}
// Escribe la factura aprobada en la OC (misma actualización de siempre: de ahí nace la CxP que lee Finanzas).
async function registrarFacturaOC(q,o,ref,ahora,actor){
  const esperado=totalOC(o,o.conformes);
  await q('UPDATE abas_oc SET factura=$2,factura_sim=$3 WHERE id_oc=$1',[o.id_oc,ref,ahora]);
  await evento(q,'abas_oc','id_oc',o.id_oc,`Factura ${ref} del proveedor: cruce de 3 vías OC/recepción/factura conforme. Creó CXP-${o.id_oc} por ${soles(esperado)}`,actor+' · cotejo del Agente de Finanzas',ahora);
  return {mensaje:`Factura ${ref} del proveedor validada. CXP-${o.id_oc} por ${soles(esperado)} en Finanzas → CxP.`};
}
// Abono ya autorizado (lote del agente o caso de la Jefatura): se registra en abas_oc/abas_cisterna, de donde leen caja, P&L y presupuesto.
async function registrarAbono(q,{id_cxp,monto_cent,referencia,actor},ahora){
  const ref=String(referencia||'').trim().toUpperCase();if(!/^[A-Z0-9-]{3,40}$/.test(ref))falla('Indica la referencia del pago (operación bancaria).');
  const monto=Math.round(Number(monto_cent));if(!Number.isFinite(monto)||monto<=0)falla('Indica un monto mayor que cero.');
  const usadas=[...(await q('SELECT abonos FROM abas_oc')),...(await q('SELECT abonos FROM abas_cisterna'))].flatMap(r=>r.abonos||[]).map(x=>x.referencia);
  if(usadas.includes(ref))falla('Esa referencia de pago ya fue usada.');
  const {cuentas}=await cuentasVivas(q,ahora),cxp=cuentas.find(x=>x.id===id_cxp);
  if(!cxp)falla('Cuenta por pagar no encontrada.',404);if(cxp.saldo_cent<=0)falla('Esta cuenta ya no tiene saldo pendiente.');
  if(monto>cxp.saldo_cent)falla(`El abono excede el saldo pendiente (${soles(cxp.saldo_cent)}).`);
  const abono=JSON.stringify([{monto_cent:monto,referencia:ref,fecha:ahora,actor}]);
  if(cxp.tipo==='oc')await q('UPDATE abas_oc SET abonos=abonos||$2::jsonb WHERE id_oc=$1',[cxp.ref,abono]);else await q('UPDATE abas_cisterna SET abonos=abonos||$2::jsonb WHERE id=$1',[cxp.ref,abono]);
  await evento(q,cxp.tipo==='oc'?'abas_oc':'abas_cisterna',cxp.tipo==='oc'?'id_oc':'id',cxp.ref,`${actor} autorizó ${monto>=cxp.saldo_cent?'el pago total':'un abono'} de ${soles(monto)} (${ref})`,actor,ahora);
}
export async function accionAbas(q,a,ahora,ctx={}){
  const VAL='Valeria Soto (OP-ABA-01)',HEC='Héctor Ramírez (OP-ABA-02)',RAUL='Ing. Raúl Medina (OP-QM-02)';
  switch(a.accion){
    case 'abas_ajustar_inventario':{
      // Ajuste manual de inventario de un insumo: merma, diferencia de conteo físico o devolución al proveedor. Entra al kardex (al costo promedio) y al libro (AJ:).
      if(!ENVASES.includes(a.insumo))falla('Elige un insumo de envase o aditivo.');
      if(!['MERMA','CONTEO','DEVOLUCION'].includes(a.motivo))falla('Elige el motivo: merma, conteo físico o devolución.');
      let c=Number(a.cantidad);if(!Number.isInteger(c)||c===0||Math.abs(c)>200000)falla('La cantidad debe ser un entero distinto de 0 (máximo 200 000).');
      if(a.motivo!=='CONTEO')c=-Math.abs(c);   // merma y devolución siempre restan; el conteo puede sumar o restar
      const d=await cargar(q),inv=inventario(d,ahora);if(c<0&&-c>inv[a.insumo].stock)falla(`Solo hay ${inv[a.insumo].stock} ${INSUMOS[a.insumo].unidad} en almacén.`);
      const aj=[...(d.ajustes||[])],id='AJ-'+String(aj.filter(x=>x.motivo).length+1).padStart(3,'0');
      aj.push({id,insumo:a.insumo,cantidad:c,motivo:a.motivo,nota:String(a.nota||'').slice(0,120),sim:ahora,actor:HEC});
      await q('UPDATE abas_config SET ajustes=$1::jsonb WHERE id=1',[JSON.stringify(aj)]);
      return {mensaje:`${id} registrado: ${c>0?'+':''}${c} ${INSUMOS[a.insumo].unidad} de ${INSUMOS[a.insumo].corto}. Quedó en el kardex y en el libro contable.`};}
    case 'abas_nueva_oc':{
      if(!ENVASES.includes(a.insumo))falla('Elige un insumo de envase o aditivo (la leche cruda llega por cisterna).');
      const c=entero(a.cantidad,'La cantidad');if(c<1||c>200000)falla('Cantidad fuera de rango (1 a 200 000).');
      // Proveedor: por defecto el habitual del insumo; Compras puede elegir otro que lo ofrezca, con SU precio (que queda congelado en la orden).
      const ins=INSUMOS[a.insumo],prov=String(a.id_proveedor||ins.origen);
      const pc=await precioOferta(q,prov,a.insumo,ahora);if(pc===null)falla(`Ese proveedor no ofrece ${ins.corto}.`);
      const [pr]=await q('SELECT razon_social FROM abas_proveedor WHERE id=$1 AND estado=\'ACTIVO\'',[prov]);if(!pr)falla('Proveedor no encontrado o inactivo.',404);
      const nombre=prov===ins.origen?ins.proveedor:pr.razon_social;
      const id=await siguienteOC(q);
      await q(`INSERT INTO abas_oc(id_oc,insumo,proveedor,cantidad,precio_cent,origen,creada_sim,eventos,origen_id) VALUES($1,$2,$3,$4,$5,'MANUAL',$6,$7::jsonb,$8)`,[id,a.insumo,nombre,c,pc,ahora,ev(`OC manual de ${c} ${ins.unidad} a ${nombre} (S/ ${(pc/100).toFixed(2)} c/u)${prov===ins.origen?'':' · proveedor alterno elegido por Compras'}`,VAL,ahora),prov]);
      return {mensaje:`${id} creada como propuesta a ${nombre}: falta la aprobación de Compras.`};}
    case 'abas_aprobar_oc':case 'abas_rechazar_oc':{
      const o=await ocDe(q,a.id_oc),e=estadoOC(o,ahora);if(e.estado!=='PENDIENTE_APROBACION')falla(`${o.id_oc} no está pendiente de aprobación (${e.estado}).`);
      if(a.accion==='abas_rechazar_oc'){await q('UPDATE abas_oc SET rechazada_sim=$2,motivo=$3 WHERE id_oc=$1',[o.id_oc,ahora,String(a.motivo||'Sin motivo').slice(0,200)]);await evento(q,'abas_oc','id_oc',o.id_oc,'Rechazó la propuesta',VAL,ahora);return {mensaje:`${o.id_oc} rechazada.`};}
      await q('UPDATE abas_oc SET aprobada_sim=$2,acepta_prov=true WHERE id_oc=$1',[o.id_oc,ahora]);
      if(o.origen==='MANUAL'){await q('UPDATE abas_oc SET aceptada_sim=$2 WHERE id_oc=$1',[o.id_oc,ahora]);await evento(q,'abas_oc','id_oc',o.id_oc,'Aceptó la orden de compra',PROVEEDOR_SIMULADO,ahora);
        const i=INSUMOS[o.insumo];return {mensaje:`${o.id_oc} aprobada y aceptada por ${o.proveedor}. ${i.adelanto?'Finanzas debe pagar el adelanto de 50 % para que despache.':`Llega en ${i.plazo_h} h al muelle ALM-MP.`}`,ir_cxp:!!i.adelanto};}
      const i=INSUMOS[o.insumo];await evento(q,'abas_oc','id_oc',o.id_oc,`Aprobó y emitió la OC a ${i.proveedor} (${i.condicion}; entrega en ${i.plazo_h} h)`,VAL,ahora);
      return {mensaje:`${o.id_oc} emitida a ${i.proveedor}: espera que el proveedor la acepte desde su portal${i.adelanto?' (después Finanzas paga el adelanto de 50 %)':''}.`};}
    case 'abas_aceptar_oc':{
      const o=await ocDe(q,a.id_oc),e=estadoOC(o,ahora);if(!e)falla('Orden de compra no encontrada.',404);
      if(e.estado!=='ESPERANDO_ACEPTACION')falla(`${o.id_oc} no está esperando aceptación (${e.estado}).`);
      const actor=ctx.simulado?PROVEEDOR_SIMULADO:'Proveedor · '+(o.proveedor||INSUMOS[o.insumo]?.proveedor);
      await q('UPDATE abas_oc SET aceptada_sim=$2 WHERE id_oc=$1',[o.id_oc,ahora]);
      await evento(q,'abas_oc','id_oc',o.id_oc,'Aceptó la orden de compra',actor,ahora);
      const i=INSUMOS[o.insumo];return {mensaje:i.adelanto?`${o.id_oc} aceptada. Finanzas paga el adelanto de 50 % y entonces despachas.`:`${o.id_oc} aceptada. Despacha: llega en ${i.plazo_h} h al muelle ALM-MP.`};}
    case 'abas_recibir_oc':{
      const o=await ocDe(q,a.id_oc),e=estadoOC(o,ahora);if(e.estado!=='EN_MUELLE')falla(e.estado==='EN_TRANSITO'?`${o.id_oc} aún está en tránsito (${e.pct} %, llega ${String(e.llegada).slice(11,16)}).`:`${o.id_oc} no está en el muelle (${e.estado}).`);
      const demo=['SIMULACION','MANUAL'].includes(o.origen);
      const hr=horarioRecepcion(ahora,o.origen_id||INSUMOS[o.insumo].origen);if(!hr.abierto&&!demo)falla(`Muelle ALM-MP cerrado para proveedores externos (${hr.texto}). El camión espera en el patio.`);
      const conf=entero(a.conformes,'Las unidades conformes'),dan=entero(a.danadas??(o.cantidad-conf),'Las unidades dañadas/faltantes');
      if(conf+dan!==o.cantidad)falla(`Conformes + dañadas/faltantes debe sumar lo pedido (${o.cantidad}).`);
      if(dan>0&&String(a.incidente||'').trim().length<4)a.incidente='Material dañado o faltante en la recepción';
      // Demostración (simulación y OC propias): la verificación ya terminó y el stock sube en el acto; el proveedor envía su factura.
      const rec=demo?mas(ahora,-(MIN_RECEPCION+MIN_DESCARGA_ALM)-1):ahora;
      await q('UPDATE abas_oc SET recibida_sim=$2,conformes=$3,danadas=$4,incidente=$5 WHERE id_oc=$1',[o.id_oc,rec,conf,dan,dan?String(a.incidente).slice(0,300):null]);
      await evento(q,'abas_oc','id_oc',o.id_oc,dan?`Recepción parcial: ${conf} conformes, ${dan} dañadas/faltantes. Emitió NC-PROV-${o.id_oc} por S/ ${(totalOC(o,dan)/100).toFixed(2)} (${a.incidente})`:`Recepción conforme de ${conf} ${INSUMOS[o.insumo].unidad}`,HEC+' y '+RAUL,ahora);
      // Excepción 3 del caso S13: en una OC propia con faltantes, el proveedor factura lo pedido (no lo recibido); el cotejo a 3 vías
      // la deja en INCIDENCIA y abre un caso. El proveedor envía la corregida una hora después (proceso de fondo).
      const facturaPedido=dan>0&&o.origen==='MANUAL';
      if(demo){let f=null;try{f=await accionAbas(q,{accion:'abas_factura_proveedor',id_oc:o.id_oc,numero:'F001-'+(8800+Number(o.id_oc.slice(-3))),cantidad:facturaPedido?o.cantidad:conf,precio:o.precio_cent/100},ahora,{simulado:true});}catch{}
        return {mensaje:`Verificación registrada: ${conf} ${INSUMOS[o.insumo].unidad} conformes${dan?` y ${dan} dañadas/faltantes (NC-PROV-${o.id_oc})`:''} ya suman al stock. ${f?.mensaje||''} ${INSUMOS[o.insumo].dias>0?`Es a crédito (${INSUMOS[o.insumo].condicion}): queda pendiente en Finanzas hasta su vencimiento.`:'Es al contado: paga y confirma el pago.'}`};}
      return {mensaje:dan?`Recepción parcial registrada. Se suman ${conf} al stock al terminar la inspección (45 min) y se emitió NC-PROV-${o.id_oc}.`:`Recepción conforme. Se suman ${conf} al stock al terminar la inspección (45 min).`};}
    case 'abas_facturar_oc':
      // La factura la emite el PROVEEDOR (abas_factura_proveedor): Finanzas ya no la escribe.
      falla('La factura la emite el proveedor desde su portal; Finanzas solo la coteja. Pide al proveedor que la envíe.');
    case 'abas_factura_proveedor':{
      const o=await ocDe(q,a.id_oc),e=estadoOC(o,ahora);if(!e)falla('Orden de compra no encontrada.',404);
      const actor=ctx.simulado?PROVEEDOR_SIMULADO:'Proveedor · '+(o.proveedor||INSUMOS[o.insumo]?.proveedor);
      const r=await cotejarFacturaProveedor(q,{o,a:{...a,estado_oc:e.estado},ahora,actor});
      if(!r.aprobada){
        await evento(q,'abas_oc','id_oc',o.id_oc,`Factura ${r.numero} en INCIDENCIA (cotejo a 3 vías): ${r.cotejo.diferencias.map(d=>d.detalle).join('; ')}. Caso ${r.caso} para la Jefatura; el proveedor debe enviar la corregida`,actor,ahora);
        return {mensaje:`Factura ${r.numero} en incidencia: ${r.cotejo.diferencias.map(d=>d.detalle).join('; ')}. El proveedor debe enviar la corrección (caso ${r.caso}).`,incidencia:true};
      }
      return registrarFacturaOC(q,o,r.numero,ahora,actor);}
    case 'abas_abonar':
      falla('El pago a proveedores no se registra libremente: lo autoriza el Agente de Finanzas por lote (dentro de sus topes) o la Jefatura de Finanzas. Usa «Proponer lote de pago».');
    case 'abas_proponer_lote':{
      const L=await cuentasVivas(q,ahora);
      const r=await proponerLote(q,{cuentas:L.cuentas,ocs:L.ocs,ahora,ids:Array.isArray(a.ids)&&a.ids.length?a.ids.map(String):null});
      if(r.vacio)return {mensaje:r.mensaje};
      const partes=[];if(r.id_lote)partes.push(`${r.id_lote} propuesto: ${r.autorizadas} cuenta(s) por ${soles(r.total_cent)} dentro del tope del agente (caja disponible ${r.caja===null?'desconocida':'S/ '+r.caja.toFixed(2)}).`);
      if(r.escaladas)partes.push(`${r.escaladas} cuenta(s) escalada(s) a la Jefatura de Finanzas (${r.casos.join(', ')}): ${r.items.filter(i=>i.estado==='ESCALADO').map(i=>i.motivos.join(' ')).join(' | ')}`);
      return {mensaje:partes.join(' '),id_lote:r.id_lote,casos:r.casos};}
    case 'abas_aplicar_pago_lote':{
      const r=await aplicarLote(q,{id_lote:a.id_lote,ahora,abonar:x=>registrarAbono(q,x,ahora)});
      return {mensaje:`${r.id_lote} aplicado: ${r.pagos.length} pago(s) por ${soles(r.total_cent)} (${r.pagos.map(p=>p.referencia).join(', ')}).`};}
    case 'abas_pagar_auto':{
      // Solo el proceso de fondo: propone y aplica un lote de una cuenta. Lo que el agente no puede autorizar escala y espera a la Jefatura.
      if(!ctx.simulado)falla('Acción interna del proceso automático.');
      if(await tieneCasoPago(q,a.id_cxp))falla('La cuenta está escalada a la Jefatura de Finanzas.');
      const L=await cuentasVivas(q,ahora),cx=L.cuentas.find(x=>x.id===a.id_cxp);if(!cx||cx.saldo_cent<=0)falla('Sin saldo pendiente.');
      const r=await proponerLote(q,{cuentas:L.cuentas,ocs:L.ocs,ahora,ids:[a.id_cxp]});
      if(r.id_lote)await aplicarLote(q,{id_lote:r.id_lote,ahora,abonar:x=>registrarAbono(q,{...x,actor:AGENTE_FINANZAS},ahora)});
      return {mensaje:r.id_lote?`${a.id_cxp} pagada por lote.`:`${a.id_cxp} escalada a la Jefatura de Finanzas.`};}
    case 'abas_decidir_caso':{
      const L=await cuentasVivas(q,ahora);
      const r=await decidirCaso(q,{id_caso:a.id_caso,decision:a.decision,nota:a.nota,ahora,cuentas:L.cuentas,abonar:x=>registrarAbono(q,x,ahora),origen:a.origen});
      return {mensaje:`${r.id_caso}: la Jefatura de Finanzas ${r.decision==='APROBAR'?'aprobó':'rechazó'} el caso${r.decision==='APROBAR'&&r.tipo==='PAGO_ESCALADO'?' y se registró el pago':''}.`};}
    case 'abas_alta_proveedor':{
      const r=await altaProveedor(q,{...a,ahora});
      return {mensaje:`Proveedor ${r.razon_social} registrado (${r.id}). Su cuenta bancaria está sin verificar: Finanzas debe verificarla antes de pagarle.`};}
    case 'abas_ofrecer_producto':{
      const r=await ofrecerInsumo(q,{...a,ahora});
      return {mensaje:r.nuevo?`${INSUMOS[r.insumo].corto} agregado a tu catálogo a S/ ${r.precio.toFixed(2)}.`:`Precio de ${INSUMOS[r.insumo].corto} actualizado a S/ ${r.precio.toFixed(2)} (rige para las órdenes nuevas).`};}
    case 'abas_quitar_producto':{
      const r=await retirarInsumo(q,{...a,ahora});
      return {mensaje:`${INSUMOS[r.insumo].corto} retirado de tu catálogo.`};}
    case 'abas_cambiar_cuenta_proveedor':{
      const r=await cambiarCuentaProveedor(q,{id_proveedor:a.id_proveedor,cuenta:a.cuenta});
      return {mensaje:`Cuenta de ${r.id_proveedor} actualizada. Queda sin verificar: el siguiente pago escalará a la Jefatura hasta que Finanzas la verifique.`};}
    case 'abas_verificar_cuenta_proveedor':{
      const r=await verificarCuentaProveedor(q,{id_proveedor:a.id_proveedor});
      return {mensaje:`Cuenta de ${r.id_proveedor} verificada por Finanzas.`};}
    case 'abas_fijar_parametro':{
      const r=await fijarParametro(q,{clave:a.clave,valor:a.valor,ahora,origen:a.origen});
      return {mensaje:`Parámetro ${r.clave} fijado en ${r.valor} por la Jefatura de Finanzas.`};}
    case 'abas_simulacion':{
      // Escenario de prueba: 4 cisternas en etapas distintas y 2 OC de los insumos más bajos, esperando la verificación.
      const d0=await cargar(q),inv0=inventario(d0,ahora),bajos=[...ENVASES].sort((x,y)=>inv0[x].stock/INSUMOS[x].reorden-inv0[y].stock/INSUMOS[y].reorden).slice(0,2);

      const n=(await q(`SELECT COUNT(*)::int AS n FROM abas_cisterna WHERE origen='SIMULACION'`))[0].n;
      const etapas=[['CAL-LUR',c=>mas(ahora,-10)],['CAL-HUA',c=>mas(ahora,-(MIN_LLENADO+Math.round(c.min/2)))],['CAL-CAN',c=>mas(ahora,-(MIN_LLENADO+c.min+MIN_CALIDAD+MIN_DESCARGA+5))],['CAL-TRU',c=>mas(ahora,-(MIN_LLENADO+c.min+MIN_CALIDAD+15))]];
      const simIds=[];
      for(const [k,[calId,desp]] of etapas.entries()){const cal=CALS.find(c=>c.id===calId),id=`CIS-SIM-${n+k+1}`,_r=simIds.push(id),t=desp(cal),llega=mas(t,MIN_LLENADO+cal.min);
        const aprobada=k===3?mas(llega,MIN_CALIDAD):null;
        const lit=Math.round(cal.litros*0.6/100)*100;
        await q(`INSERT INTO abas_cisterna(id,cal,litros,despacho_sim,origen,dictamen,dictamen_sim,analisis,eventos) VALUES($1,$2,$3,$4,'SIMULACION',$5,$6,$7::jsonb,$8::jsonb)`,
          [id,cal.id,lit,t,aprobada?'APROBADA':null,aprobada,JSON.stringify(analisisLeche(id)),JSON.stringify([{fecha:t,actor:'Programa de acopio',accion:`Cisterna del día desde ${cal.nombre} (${lit.toLocaleString('es-PE')} L)`},...(aprobada?[{fecha:aprobada,actor:RAUL,accion:'Aprobó la cisterna: inicia el trasvase a silos (35 min)'}]:[])])]);}
      const ids=[];
      for(const k of bajos){const i=INSUMOS[k],id=await siguienteOC(q),cant=i.lote||i.reorden*2,creada=mas(ahora,-300),apr=mas(ahora,-290),acep=mas(ahora,-285),pc=Math.round(i.precio*100);
        const abonos=i.adelanto?[{monto_cent:Math.round(totalOC({insumo:k,precio_cent:pc},cant)*i.adelanto),referencia:'ADEL-'+id,fecha:mas(ahora,-280),actor:'Finanzas'}]:[];
        await q(`INSERT INTO abas_oc(id_oc,insumo,proveedor,cantidad,precio_cent,origen,creada_sim,aprobada_sim,acepta_prov,aceptada_sim,abonos,eventos,transito_min,origen_id) VALUES($1,$2,$3,$4,$5,'SIMULACION',$6,$7,true,$8,$9::jsonb,$10::jsonb,$11,$12)`,
          [id,k,i.proveedor,cant,pc,creada,apr,acep,JSON.stringify(abonos),JSON.stringify([{fecha:creada,actor:'MRP automático',accion:`Stock bajo: propuso ${cant} ${i.unidad}`},{fecha:apr,actor:VAL,accion:'Aprobó y emitió la OC'},{fecha:acep,actor:i.proveedor,accion:'Aceptó y despachó'}]),180,i.origen]);ids.push(id);}
      {const d=await cargar(q),inv=inventario(d,ahora),aj=[...(d.ajustes||[])],L=INSUMOS['INS-LECHE'];
        aj.push({insumo:'INS-LECHE',cantidad:Math.round(L.capacidad*0.3)-inv['INS-LECHE'].stock,sim:ahora});
        for(const k of bajos)aj.push({insumo:k,cantidad:Math.round(INSUMOS[k].reorden*0.55)-inv[k].stock,sim:ahora});
        await q('UPDATE abas_config SET simulacion=$1,ajustes=$2::jsonb,sim_ids=$3::jsonb WHERE id=1',[ahora,JSON.stringify(aj),JSON.stringify([...simIds,...ids])]);}
      return {mensaje:`Simulación lista: 4 cisternas de leche en etapas distintas (una espera tu verificación de calidad) y ${ids.join(' y ')} en el muelle esperando que verifiques la cantidad. Verifica y mira cómo sube el inventario.`};}
    case 'abas_cerrar_cisterna':{
      const c=await cisDe(q,a.id_cisterna),e=estadoCisterna(c,ahora,otsCAL(await q('SELECT * FROM abas_ot_cal'),ahora));
      if(e.estado!=='RECIBIDA')falla(e.estado==='DESCARGANDO'?`${c.id} aún se está descargando (termina ${String(e.tiempos?.fin_descarga).slice(11,16)}).`:`${c.id} todavía no termina su descarga.`);
      if(c.cerrada_sim)return {mensaje:`${c.id} ya estaba cerrada.`};
      await q('UPDATE abas_cisterna SET cerrada_sim=$2 WHERE id=$1',[c.id,ahora]);
      await evento(q,'abas_cisterna','id',c.id,`Recepción cerrada: ${Number(c.litros).toLocaleString('es-PE')} L en silos. TRL-${c.id} emitido y liquidación CXP-TRL-${c.id} enviada a Finanzas`,HEC+' y '+RAUL,ahora);
      return {mensaje:`${c.id} cerrada conforme: ${Number(c.litros).toLocaleString('es-PE')} L en silos. La liquidación al CAL quedó como cuenta por pagar en Finanzas.`};}
    case 'abas_pagar_contado':{
      const o=await ocDe(q,a.id_oc),e=estadoOC(o,ahora),i=INSUMOS[o.insumo];
      const id=e.estado==='ESPERANDO_ADELANTO'?'CXP-'+o.id_oc:e.estado==='PENDIENTE_PAGO'?'CXP-'+o.id_oc:null;
      if(!id)falla(`${o.id_oc} no tiene un pago pendiente ahora (${e.texto}).`);
      if(e.estado==='PENDIENTE_PAGO'&&i.dias>0&&!a.anticipado)falla(`${o.id_oc} es a crédito (${i.condicion}): queda pendiente y Finanzas la paga al vencer.`);
      const L=await cuentasVivas(q,ahora);const r=await proponerLote(q,{cuentas:L.cuentas,ocs:L.ocs,ahora,ids:[id]});
      if(!r.id_lote)return {mensaje:`El pago de ${o.id_oc} supera el tope del agente: se escaló a la Jefatura de Finanzas.`};
      const ap=await aplicarLote(q,{id_lote:r.id_lote,ahora,abonar:x=>registrarAbono(q,{...x,actor:AGENTE_FINANZAS},ahora)});
      return {mensaje:`Pago confirmado de ${o.id_oc}: ${soles(ap.total_cent)} (${ap.pagos.map(p=>p.referencia).join(', ')}). Finanzas lo registró.`};}
    case 'abas_simulacion_fin':{await q('UPDATE abas_config SET simulacion=NULL WHERE id=1');return {mensaje:'Volviste a la operación automática de abastecimiento.'};}
    case 'abas_dictamen':{
      const c=await cisDe(q,a.id_cisterna),e=estadoCisterna(c,ahora,otsCAL(await q('SELECT * FROM abas_ot_cal'),ahora));
      if(e.estado!=='EN_CALIDAD')falla(e.estado==='TRANSITO'||e.estado==='LLENADO'?`${c.id} aún no llega a plataforma (ETA ${String(e.llegada).slice(11,16)}).`:`${c.id} ya tiene dictamen.`);
      if(aMin(ahora)-aMin(e.llegada)<MIN_CALIDAD)falla(`El análisis de plataforma dura ${MIN_CALIDAD} min: estará listo a las ${new Date(Date.parse(e.llegada+'Z')+MIN_CALIDAD*60000).toISOString().slice(11,16)}.`);
      const aprobar=a.aprobar===true,motivo=String(a.motivo||'').trim();if(!aprobar&&motivo.length<4)falla('Indica el motivo del rechazo (acidez, antibióticos, temperatura…).');
      const dsim=ahora;
      // Cantidad medida en plataforma (caudalímetro): si difiere de la guía de acopio, se registra la diferencia.
      const medidos=Number(a.litros)>0?Math.min(c.litros,Math.round(Number(a.litros))):c.litros;
      if(aprobar&&medidos!==c.litros){await q('UPDATE abas_cisterna SET litros=$2 WHERE id=$1',[c.id,medidos]);await evento(q,'abas_cisterna','id',c.id,`Cantidad medida: ${medidos.toLocaleString('es-PE')} L (la guía decía ${c.litros.toLocaleString('es-PE')} L)`,HEC,ahora);}
      await q('UPDATE abas_cisterna SET dictamen=$2,dictamen_sim=$3,motivo=$4 WHERE id=$1',[c.id,aprobar?'APROBADA':'RECHAZADA',dsim,aprobar?null:motivo.slice(0,200)]);
      await evento(q,'abas_cisterna','id',c.id,aprobar?'Aprobó la cisterna: inicia el trasvase a silos (35 min)':`Rechazó la cisterna: ${motivo}. Se devuelve al CAL`,RAUL,ahora);
      return {mensaje:aprobar?(c.origen==='SIMULACION'?`${c.id}: calidad y cantidad conformes (${medidos.toLocaleString('es-PE')} L). Empieza el trasvase a los silos (35 min): mira cómo se llenan.`:`${c.id} aprobada. Trasvase a silos MP-* en 35 min; luego TRL-${c.id} y liquidación a Finanzas.`):`${c.id} rechazada y devuelta al CAL.`};}
    case 'abas_aprobar_cisternas':{
      const ots=otsCAL(await q('SELECT * FROM abas_ot_cal'),ahora),out=[];
      for(const c of await q('SELECT * FROM abas_cisterna WHERE dictamen IS NULL ORDER BY despacho_sim')){const e=estadoCisterna(c,ahora,ots);if(e?.estado==='EN_CALIDAD'&&e.puede_dictaminar)out.push((await accionAbas(q,{accion:'abas_dictamen',id_cisterna:c.id,aprobar:true},ahora)).mensaje);}
      return {mensaje:out.length?out.join('\n'):'No hay cisternas con el análisis listo en plataforma.'};}
    case 'abas_ot_abrir':{
      const cal=CALS.find(c=>c.id===a.cal);if(!cal)falla('Centro de acopio no reconocido.');
      const equipo=EQUIPOS_CAL.includes(a.equipo)?a.equipo:EQUIPOS_CAL[0],n=(await q('SELECT COUNT(*)::int AS n FROM abas_ot_cal'))[0].n,id=`OT-PM-CAL-${String(n+1).padStart(3,'0')}`;
      await q('INSERT INTO abas_ot_cal(id,cal,equipo,descripcion,inicio_sim) VALUES($1,$2,$3,$4,$5)',[id,cal.id,equipo,String(a.descripcion||'Falla reportada').slice(0,200),ahora]);
      return {mensaje:`${id} abierta en ${cal.nombre} (${equipo}).${cal.huachipa?' Se bloquean los despachos de cisternas desde este CAL hasta cerrar la OT.':''}`};}
    case 'abas_ot_cerrar':{
      const [o]=await q('SELECT * FROM abas_ot_cal WHERE id=$1 FOR UPDATE',[String(a.id||'')]);if(!o)falla('OT no encontrada.',404);if(o.cierre_sim)falla('La OT ya está cerrada.');
      await q('UPDATE abas_ot_cal SET cierre_sim=$2 WHERE id=$1',[o.id,ahora]);return {mensaje:`${o.id} cerrada. ${CALS.find(c=>c.id===o.cal)?.nombre} vuelve a despachar cisternas.`};}
    case 'abas_programar_cisterna':{
      const cal=CALS_HUACHIPA.find(c=>c.id===a.cal);if(!cal)falla('Ese centro de acopio no abastece a Planta Huachipa.');
      const ot=otActiva(otsCAL(await q('SELECT * FROM abas_ot_cal'),ahora),cal.id,ahora);if(ot)falla(`${cal.nombre} está en mantenimiento (${ot.id}, ${ot.equipo}). No despacha cisternas hasta cerrar la OT.`);
      const id=await despacharCisterna(q,ahora,'MANUAL',cal.id);return {mensaje:`${id} despachada desde ${cal.nombre}.`};}
  }
  falla('Acción de abastecimiento no reconocida.');
}

// ---------- chat de abastecimiento (reglas) ----------
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
// Acción propuesta en el chat que espera «Confirmar» (la última sin resolver a la hora consultada).
async function pendienteAbas(q,ahora){
  const [p]=await q(`SELECT id,pendiente FROM abas_chat WHERE pendiente IS NOT NULL AND ahora_sim<=$1 AND (resuelto_sim IS NULL OR resuelto_sim>$1) ORDER BY id DESC LIMIT 1`,[ahora]);return p||null;
}
const describir=b=>({abas_aprobar_oc:`Aprobar ${b.id_oc} (Valeria Soto, Compras)`,abas_rechazar_oc:`Rechazar la propuesta ${b.id_oc}`,
  abas_recibir_oc:`Registrar la recepción de ${b.id_oc}: ${b.conformes} conformes y ${b.danadas} dañadas/faltantes (Héctor Ramírez)`,abas_factura_proveedor:`Cotejar la factura ${b.numero} del proveedor para ${b.id_oc}`,abas_proponer_lote:'Proponer un lote de pago (Agente de Finanzas)',abas_aplicar_pago_lote:`Aplicar el pago del lote ${b.id_lote}`,
  abas_dictamen:`${b.aprobar?'Aprobar':'Rechazar'} la calidad de la cisterna ${b.id_cisterna}${b.aprobar?'':' por '+b.motivo} (Ing. Raúl Medina)`,abas_aprobar_cisternas:'Aprobar todas las cisternas con análisis listo (Ing. Raúl Medina)',
  abas_programar_cisterna:`Despachar una cisterna extra desde ${b.cal}`,abas_nueva_oc:`Crear una OC de ${b.cantidad} ${b.insumo}`,abas_abonar:`Proponer el pago de ${b.id_cxp} por lote`}[b.accion]||b.accion);
function sugerenciasAbas(ocs,cisternas,pend){
  const r=[];
  if(pend){r.push({texto:'✅ Confirmar',tipo:'confirmar',detalle:pend.pendiente.map(describir).join(' · ')},{texto:'✖ Cancelar',tipo:'cancelar'});}
  const listas=cisternas.filter(c=>c.estado==='EN_CALIDAD'&&c.puede_dictaminar);
  if(listas.length>1)r.push({texto:'Aprobar cisternas listas',tipo:'accion'});else if(listas.length)r.push({texto:`Aprobar cisterna ${listas[0].id}`,tipo:'accion'});
  for(const o of ocs){if(r.length>=6)break;
    if(o.estado==='PENDIENTE_APROBACION'&&!o.programada)r.push({texto:`Aprobar ${o.id_oc}`,tipo:'accion'});
    else if(o.estado==='EN_MUELLE')r.push({texto:`Recibir ${o.id_oc}: ${o.cantidad} conformes, 0 dañadas`,tipo:'accion'});
    else if(['RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado))r.push({texto:`¿Cómo va la factura de ${o.id_oc}?`,tipo:'pregunta'});}
  if(r.length<6)r.push({texto:'Proponer lote de pago',tipo:'accion'});
  for(const t of ['¿Cómo va el abastecimiento?','¿Qué llega hoy a planta?','Ver fórmulas'])if(r.length<8)r.push({texto:t,tipo:'pregunta'});
  return r;
}
export async function chatAbas(q,mensaje,ahora){
  const m=norm(mensaje),texto=String(mensaje||'').trim().slice(0,500);
  if(!texto)falla('Escribe un mensaje.');
  await q('INSERT INTO abas_chat(rol,texto,ahora_sim) VALUES($1,$2,$3)',['usuario',texto,ahora]);
  let r,motor='reglas',nuevo=null;const pend=await pendienteAbas(q,ahora);
  try{
    if(pend&&esCancelacion(texto)){await q('UPDATE abas_chat SET resuelto_sim=$2 WHERE id=$1',[pend.id,ahora]);r='Listo, no hice nada. Cancelé: '+pend.pendiente.map(describir).join('; ')+'.';}
    else if(pend&&esConfirmacion(texto)){
      await q('UPDATE abas_chat SET resuelto_sim=$2 WHERE id=$1',[pend.id,ahora]);const out=[];
      for(const b of pend.pendiente)out.push(`✅ ${(await accionAbas(q,b,ahora)).mensaje}`);r='Hecho. '+out.join('\n');
    }else{
      // Las acciones pedidas por chat NO se ejecutan de inmediato: se proponen y esperan «Confirmar».
      const propuestas=[];const hacer=async b=>{propuestas.push(b);return {mensaje:''};};
      r=await responder(q,m,texto,ahora,hacer);
      if(r===AYUDA){
        const L=await leerAbas(q,ahora),estado={silos_litros:L.inventario['INS-LECHE'].stock,silos:L.inventario.silos.map(s=>[s.id,s.litros]),
          insumos:Object.fromEntries(ENVASES.map(k=>[k,{stock:L.inventario[k].stock,cubre_ops:L.cobertura[k].ops,de:L.cobertura[k].total}])),
          cisternas:L.cisternas.map(c=>({id:c.id,cal:c.cal.nombre,estado:c.estado,litros:c.litros,eta:c.llegada})),ocs:L.ocs.map(o=>({id:o.id_oc,insumo:o.insumo,cantidad:o.cantidad,estado:o.estado,importe_conformes:o.neto_cent?o.neto_cent/100:null})),
          proximas_llegadas:L.calendario.slice(0,8).map(f=>[f.eta,f.codigo,f.estado])};
        const ia=await interpretarAbas(texto,estado);motor=ia.motor;
        if(ia.comando)r=await responder(q,norm(ia.comando),ia.comando,ahora,hacer);
        else if(ia.respuesta)r=ia.respuesta;
      }
      if(propuestas.length){nuevo=propuestas;
        await q('UPDATE abas_chat SET resuelto_sim=$1 WHERE pendiente IS NOT NULL AND resuelto_sim IS NULL',[ahora]);
        r=`Antes de registrarlo, confirma por favor:\n${propuestas.map(b=>'• '+describir(b)).join('\n')}\nPulsa «✅ Confirmar» o escribe «confirmar»; «✖ Cancelar» para no hacerlo.`;}
    }
  }catch(e){if(Number(e.status)>=500||!e.status)throw e;r='No pude hacerlo: '+e.message;}
  const red=await redactarNatural({area:'abastecimiento',pregunta:texto,respuesta:r});if(red.motor!=='reglas')motor=red.motor+(motor.startsWith('DeepSeek')?' · intérprete DeepSeek':'');
  await q('INSERT INTO abas_chat(rol,texto,ahora_sim,pendiente) VALUES($1,$2,$3,$4::jsonb)',['agente',red.texto,ahora,nuevo?JSON.stringify(nuevo):null]);
  return {mensaje:red.texto,motor};
}
// Registra en el chat una acción hecha con un botón (auditoría conversacional) y resuelve la propuesta equivalente.
export async function anotarBotonAbas(q,texto,respuesta,ahora){
  await q('INSERT INTO abas_chat(rol,texto,ahora_sim) VALUES($1,$2,$3),($4,$5,$3)',['usuario',texto,ahora,'agente',respuesta]);
  await q('UPDATE abas_chat SET resuelto_sim=$1 WHERE pendiente IS NOT NULL AND resuelto_sim IS NULL',[ahora]);
}
async function responder(q,m,texto,ahora,hacer=b=>accionAbas(q,b,ahora)){
  const L=await leerAbas(q,ahora),fmt=n=>Number(n).toLocaleString('es-PE');
  const oc=texto.toUpperCase().match(/OC-\d{4}-\d{3}/)?.[0],cis=texto.toUpperCase().match(/CIS-(?:\d{4}-\d{4}|X\d{2}|\d{3})/)?.[0];
  if(/\b(pedido|cliente|cotiza|ruta de reparto|camion de reparto|entrega al cliente|transporte|tms)\b/.test(m)&&!/cisterna/.test(m))return 'Eso lo atienden Comercial (pedidos y clientes) o Transporte (rutas de reparto). Aquí veo leche cruda, insumos, órdenes de compra y cisternas.';
  if(/\b(formula|formulas|bom|receta)\b/.test(m))return 'Receta por caja (con merma técnica):\n'+Object.entries(BOM_ABAS).map(([p,b])=>`${p}: `+Object.entries(b).map(([k,v])=>`${v} ${INSUMOS[k].unidad} ${INSUMOS[k].nombre}`).join(' + ')).join('\n');
  if(!cis&&/aprob\w* (?:las |todas las )?cisternas/.test(m))return (await hacer({accion:'abas_aprobar_cisternas'},ahora)).mensaje;
  if(cis&&/aprob/.test(m))return (await hacer({accion:'abas_dictamen',id_cisterna:cis,aprobar:true},ahora)).mensaje;
  if(cis&&/rechaz/.test(m))return (await hacer({accion:'abas_dictamen',id_cisterna:cis,aprobar:false,motivo:texto.replace(/.*?(por|motivo:?)\s*/i,'')||'No conforme'},ahora)).mensaje;
  if(/consolidar compras/.test(m)){const p=L.ocs.filter(o=>o.estado==='PENDIENTE_APROBACION');if(!p.length)return 'No hay OC pendientes de aprobación.';const out=[];for(const o of p)out.push((await hacer({accion:'abas_aprobar_oc',id_oc:o.id_oc},ahora)).mensaje);return out.join('\n');}
  if(oc&&/aprob/.test(m))return (await hacer({accion:'abas_aprobar_oc',id_oc:oc},ahora)).mensaje;
  if(oc&&/rechaz/.test(m)&&!/recib/.test(m))return (await hacer({accion:'abas_rechazar_oc',id_oc:oc,motivo:texto},ahora)).mensaje;
  if(oc&&/recib/.test(m)){const c=m.match(/(\d[\d.,]*)\s*conformes?/),d=m.match(/(\d[\d.,]*)\s*(?:danad|faltant|rot|defect)/);const n=x=>x?Number(x[1].replace(/[.,]/g,'')):undefined;
    const o=L.ocs.find(x=>x.id_oc===oc);const conf=n(c)??o?.cantidad;return (await hacer({accion:'abas_recibir_oc',id_oc:oc,conformes:conf,danadas:n(d)??(o?o.cantidad-conf:0),incidente:/reclamo|incidente|danad|rot|faltant/.test(m)?texto:''},ahora)).mensaje;}
  if(oc&&/reclamo/.test(m)){const o=L.ocs.find(x=>x.id_oc===oc);if(!o)return 'No encuentro esa OC.';return `Para el reclamo registra la recepción con las cantidades: «Recibir ${oc}: N conformes, M dañadas». Así se emite NC-PROV-${oc} y se descuenta el importe.`;}
  if(oc&&/factur/.test(m)){const o=L.ocs.find(x=>x.id_oc===oc);if(!o)return 'No encuentro esa OC.';
    const f=(L.cxp_prov?.facturas||[]).filter(x=>x.id_oc===oc).slice(-1)[0];
    if(o.factura)return `${oc}: factura ${o.factura} del proveedor aprobada en el cotejo a 3 vías; la cuenta por pagar CXP-${oc} está en Finanzas.`;
    if(f?.estado==='INCIDENCIA')return `${oc}: la factura ${f.numero} del proveedor quedó en incidencia (${(f.cotejo?.diferencias||[]).map(d=>d.detalle).join('; ')}). El proveedor debe enviar la corregida.`;
    return ['RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado)?`${oc} está recibida y espera la factura del proveedor: la emite él desde su portal (Finanzas solo la coteja a 3 vías).`:`${oc} aún no se puede facturar (${o.estado}): el proveedor factura una vez recepcionada.`;}
  if(/(lote de pago|proponer lote|pagar|pago|abonar)/.test(m)&&!/recib/.test(m)){
    const cx=texto.toUpperCase().match(/CXP-[A-Z0-9-]+/)?.[0];
    return (await hacer({accion:'abas_proponer_lote',ids:cx?[cx]:undefined},ahora)).mensaje+' Para ejecutarlo: «Aplicar lote LOTE-001».';}
  if(/aplicar (?:el )?lote/.test(m)){const l=texto.toUpperCase().match(/LOTE-\d{3}/)?.[0];if(!l)return 'Indica el lote, por ejemplo: «Aplicar lote LOTE-001».';return (await hacer({accion:'abas_aplicar_pago_lote',id_lote:l},ahora)).mensaje;}
  if(/silo|abastecimiento|como va|inventario|stock|leche cruda|cisterna/.test(m)){
    const s=L.inventario.silos.map(x=>`${x.id} ${fmt(x.litros)} L (${x.pct} %)`).join(' · ');
    const cs=L.cisternas.filter(c=>!['RECIBIDA','RECHAZADA'].includes(c.estado)).map(c=>`${c.id} ${c.cal.nombre}: ${c.texto} (${c.pct_fase} %)`).join('; ')||'ninguna en camino';
    const cob=ENVASES.map(k=>`${INSUMOS[k].nombre}: ${fmt(L.inventario[k].stock)} ${INSUMOS[k].unidad} · cubre ${L.cobertura[k].ops}/${L.cobertura[k].total} OP`).join('\n');
    const pend=L.ocs.filter(o=>o.estado==='PENDIENTE_APROBACION').map(o=>o.id_oc).join(', ');
    return `Silos: ${s} (total ${fmt(L.inventario['INS-LECHE'].stock)} L).\nCisternas: ${cs}.\n${cob}${pend?`\nOC por aprobar: ${pend} («Aprobar OC-…» o «Consolidar compras»).`:''}`;
  }
  return AYUDA;
}
const AYUDA='Puedo ayudarte con: «¿Cómo va el abastecimiento?», «Ver fórmulas», «Aprobar OC-2026-001», «Consolidar compras», «Aprobar cisterna CIS-001», «Rechazar cisterna CIS-001 por acidez», «Recibir OC-2026-001: 9500 conformes, 500 dañadas», «¿Cómo va la factura de OC-2026-001?», «Proponer lote de pago». También puedes escribirme con tus palabras.';
