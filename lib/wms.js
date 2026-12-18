// Almacén (WMS) del SIE Gloria: puente automático Producción → Almacén y decisiones de Calidad sobre el lote.
// - Cuando una OP llega a su TRP (hora «fin») se crea su lote en stock_lotes: EN_RECEPCION → putaway → EN_INSPECCION.
// - Calidad (persona, OP-QM-01) decide al 100 %: «Liberar lote» (COA) o «Rechazar / Retener» (NC). Nada crítico es automático.
// - Al liberar, la producción ya comprometida con pedidos pasa a reservas del mismo lote físico (no se duplican existencias)
//   y la OP deja de ofrecerse como producción futura (estado LIBERADO_QM): su stock libre ya se ve en el lote.
// Los «Otros productos» no se guardan: su ciclo diario es determinista (public/wms-modelo.js) y nunca toca pedidos.
import {db} from './db.js';
import {falla} from './http.js';
import {fechaLimaHoy} from './rules.js';
import {ahoraLima} from '../public/produccion-plan.js';
import {relojActual} from './reloj-ctx.js';
import {loteCausal,estadoLote,loteDesdeOP,doc,asignarPosicion,TIEMPOS_INGRESO,OPERARIOS,otrosProductos,ocupacion,alertaCamara,montacargasEnRecarga,tareaOtros,NAVES} from '../public/wms-modelo.js';

const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
export const ID_LOTE=/^[A-Za-z0-9-]{3,40}$/;
const QM='Dra. Elena Ríos (OP-QM-01)',REC='Carlos Mendoza (OP-WMS-REC)';

// Reloj del WMS: fecha de la simulación + la hora que envía la interfaz (si es del mismo día); si no, la hora actual de Lima.
export function ahoraWMS(cabecera){
  const hoy=fechaLimaHoy(),h=String(cabecera||'');
  return ISO.test(h)&&h.slice(0,10)===hoy?h:`${hoy}T${ahoraLima().slice(11)}`;
}

// ---------- migración por simulación (idempotente; una vez por instancia) ----------
const preparados=new Set();
export async function prepararWMS(consultaSimple,sc,{otros=true}={}){
  if(preparados.has(sc))return;
  const q=(sql,v=[])=>consultaSimple(sql,v);
  await q(`ALTER TABLE "${sc}".stock_lotes ADD COLUMN IF NOT EXISTS referencia_op text, ADD COLUMN IF NOT EXISTS estado_wms text,
    ADD COLUMN IF NOT EXISTS posicion text, ADD COLUMN IF NOT EXISTS pct_calidad numeric(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS documentos jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await q(`ALTER TABLE "${sc}".productos ADD COLUMN IF NOT EXISTS almacen text`);
  // El CHECK de productos.tipo se amplía a OTROS (copiado de public con otro nombre según la versión: se busca por definición).
  const checks=(await q(`SELECT conname,pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid=$1::regclass AND contype='c'`,[`"${sc}".productos`])).rows;
  const tipo=checks.filter(c=>/\btipo\b/.test(c.def));
  if(!tipo.some(c=>c.def.includes('OTROS'))){
    for(const c of tipo)await q(`ALTER TABLE "${sc}".productos DROP CONSTRAINT "${c.conname}"`);
    await q(`ALTER TABLE "${sc}".productos ADD CONSTRAINT productos_tipo_check CHECK (tipo IN ('UHT','EVAPORADA','FRESCA','OTROS'))`);
  }
  const ce=(await q(`SELECT 1 FROM pg_constraint WHERE conrelid=$1::regclass AND conname='stock_lotes_estado_wms_check'`,[`"${sc}".stock_lotes`])).rows;
  if(!ce.length)await q(`ALTER TABLE "${sc}".stock_lotes ADD CONSTRAINT stock_lotes_estado_wms_check CHECK (estado_wms IS NULL OR estado_wms IN ('EN_RECEPCION','EN_INSPECCION','LIBERADO','BLOQUEADO','RESERVADO','DESPACHADO'))`);
  await q(`UPDATE "${sc}".productos SET almacen=CASE WHEN id_producto IN ('PRD-003','PRD-OTR-FRIO') THEN 'ALM-FRIO' ELSE 'ALM-ATE' END WHERE almacen IS NULL`);
  // SKU genéricos no vendibles (activo=false: no aparecen en el catálogo ni en el chat comercial).
  if(otros)await q(`INSERT INTO "${sc}".productos(id_producto,sku,nombre,tipo,presentacion,unidades_caja,precio,costo,margen_minimo,imagen,activo,almacen) VALUES
    ('PRD-OTR-ATE','GL-OTR-ATE','Otros productos Gloria (seco)','OTROS','Pallet mixto',1,1,0,0,'/assets/leche-uht.svg',false,'ALM-ATE'),
    ('PRD-OTR-FRIO','GL-OTR-FRIO','Otros productos Gloria (frío)','OTROS','Pallet mixto refrigerado',1,1,0,0,'/assets/leche-fresca.svg',false,'ALM-FRIO')
    ON CONFLICT (id_producto) DO NOTHING`);
  preparados.add(sc);
}

// ---------- DDL idempotente sin bloqueos ----------
// «ALTER TABLE … ADD COLUMN IF NOT EXISTS» y «CREATE TABLE/INDEX IF NOT EXISTS» toman bloqueos fuertes aunque no cambien
// nada; con dos peticiones a la vez provocan «deadlock detected». Si el objeto ya existe se omiten; si hay que crearlos,
// se serializan por esquema con un candado de transacción.
const ddlListo=new Set();
const sinComillas=x=>String(x).replace(/"/g,'');
async function ddlInnecesario(cn,sql,v){
  const t=String(sql).trim();if(v?.length||!/^(ALTER TABLE|CREATE TABLE IF NOT EXISTS|CREATE (UNIQUE )?INDEX IF NOT EXISTS)/i.test(t))return false;
  const sc=(await cn.query('SELECT current_schema() AS s')).rows[0].s,clave=sc+'|'+t;
  if(ddlListo.has(clave))return true;
  let listo=false;
  let m=t.match(/^CREATE TABLE IF NOT EXISTS\s+([^\s(]+)/i)||t.match(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS\s+([^\s]+)/i);
  if(m){const n=sinComillas(m[1]),nom=n.includes('.')?n:sc+'.'+n;listo=!!(await cn.query('SELECT to_regclass($1) AS r',[nom])).rows[0].r;}
  else if((m=t.match(/^ALTER TABLE\s+([^\s]+)\s+(.*)$/is))){
    const clausulas=m[2].split(/,(?=\s*ADD COLUMN)/i).map(x=>x.trim());
    if(clausulas.every(c=>/^ADD COLUMN IF NOT EXISTS\s+/i.test(c))){
      const n=sinComillas(m[1]),[esq,tab]=n.includes('.')?n.split('.'):[sc,n],cols=clausulas.map(c=>c.replace(/^ADD COLUMN IF NOT EXISTS\s+/i,'').split(/\s+/)[0].replace(/"/g,''));
      const ex=new Set((await cn.query('SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2',[esq,tab])).rows.map(r=>r.column_name));
      listo=cols.every(c=>ex.has(c));
    }
  }
  if(listo){ddlListo.add(clave);return true;}
  await cn.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':ddl'))`);
  return false;
}
// ---------- transacción propia ----------
export async function conWMS(fn){
  const cn=await db().connect();
  try{await cn.query('BEGIN');const q=async(s,v=[])=>{if(await ddlInnecesario(cn,s,v))return [];return (await cn.query(s,v)).rows;};const r=await fn(q);await cn.query('COMMIT');return r;}
  catch(e){try{await cn.query('ROLLBACK');}catch{}throw e;}
  finally{cn.release();}
}

// Lotes con su OP de origen (por lote de la OP o por la orden de cuarentena INSP-<lote>) y sus reservas.
async function lotesConPlan(q,filtro='',vals=[]){
  return (await q(`SELECT s.id_lote,s.id_producto,s.almacen,s.cajas,s.calidad,s.fecha_vencimiento::text AS fecha_vencimiento,
      s.referencia_op,s.estado_wms,s.posicion,s.pct_calidad::float AS pct_calidad,s.documentos,
      COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=s.id_lote),0)::int AS reservadas,
      COALESCE((SELECT json_agg(json_build_object('id_pedido',r.id_pedido,'cajas',r.cajas)) FROM reservas_stock r WHERE r.id_lote=s.id_lote),'[]'::json) AS pedidos,
      p.id_plan,p.referencia_pp_pi,p.estado AS estado_plan,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'fin' AS fin,to_jsonb(p)->>'recepcion_fin' AS recepcion_fin,to_jsonb(p)->>'disponible_estimado' AS disponible,to_jsonb(p)->>'linea' AS linea
    FROM stock_lotes s LEFT JOIN LATERAL (SELECT * FROM plan_produccion x WHERE x.id_plan='INSP-'||s.id_lote OR (to_jsonb(x)->>'lote'=s.id_lote AND x.id_plan NOT LIKE 'INSP-%') ORDER BY (x.id_plan LIKE 'INSP-%'),x.id_plan LIMIT 1) p ON true
    WHERE s.id_producto IN ('PRD-001','PRD-002','PRD-003') ${filtro} ORDER BY s.id_producto,s.fecha_vencimiento,s.id_lote`,vals)).map(l=>({...l,cajas:Number(l.cajas),reservadas:Number(l.reservadas),documentos:l.documentos||[],pedidos:l.pedidos||[]}));
}

// ---------- sincronización TRP → stock_lotes (idempotente, se llama en cada lectura y acción del WMS) ----------
export async function sincronizarWMS(q,ahora){
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':wms'))`);
  // 1) OP que ya llegaron a la puerta del almacén y aún no tienen lote.
  const ops=await q(`SELECT p.id_plan,p.id_producto,p.cajas,p.referencia_pp_pi,to_jsonb(p)->>'lote' AS lote,to_jsonb(p)->>'fin' AS fin FROM plan_produccion p
    WHERE p.id_plan NOT LIKE 'INSP-%' AND to_jsonb(p)->>'lote' IS NOT NULL AND to_jsonb(p)->>'fin' IS NOT NULL AND to_jsonb(p)->>'fin'<=$1 AND p.cajas>0
    AND NOT EXISTS (SELECT 1 FROM stock_lotes s WHERE s.id_lote=to_jsonb(p)->>'lote')`,[ahora]);
  let creados=0;
  for(const op of ops){
    const l=loteDesdeOP(op,ahora);if(!l)continue;
    await q(`INSERT INTO stock_lotes(id_lote,id_producto,almacen,cajas,calidad,fecha_vencimiento,referencia_op,estado_wms,pct_calidad,documentos)
      VALUES($1,$2,$3,$4,'EN_INSPECCION',$5::date,$6,'EN_RECEPCION',0,$7::jsonb) ON CONFLICT (id_lote) DO NOTHING`,[l.id_lote,l.id_producto,l.almacen,l.cajas,l.fecha_vencimiento,l.referencia_op,JSON.stringify(l.documentos)]);
    creados++;
  }
  // 2) Estado, avance de Calidad, posición y documentos de cada lote propio.
  const lotes=await lotesConPlan(q);
  const ocupadas=new Set(lotes.filter(l=>l.posicion&&l.cajas>0&&l.calidad!=='BLOQUEADO').map(l=>l.posicion));
  let jaula=lotes.filter(l=>String(l.posicion||'').startsWith('JS-')).length;
  for(const l of lotes){
    const e=estadoLote(l,ahora),cambios={};
    if(l.estado_wms!==e.estado)cambios.estado_wms=e.estado;
    if(Math.round(Number(l.pct_calidad))!==e.pct_calidad)cambios.pct_calidad=e.pct_calidad;
    if(!l.referencia_op)cambios.referencia_op=l.id_plan?(String(l.id_plan).startsWith('INSP-')?'Cuarentena (ingreso previo)':l.referencia_pp_pi||l.id_plan):'Stock inicial';
    // El rack se asigna al iniciar el putaway; antes el lote está en el muelle de recepción.
    if(!l.posicion&&e.subfase!=='RECEPCION'&&l.cajas>0){
      const p=l.calidad==='BLOQUEADO'?`JS-${NAVES[l.almacen]?.prefijo||'A'}-${String(++jaula).padStart(2,'0')}`:asignarPosicion(l.almacen in NAVES?l.almacen:'ALM-ATE',ocupadas);
      if(p){cambios.posicion=p;ocupadas.add(p);}
    }
    const docs=[...l.documentos];
    const tiene=t=>docs.some(d=>d.tipo===t);
    if(!tiene('VI'))docs.push(doc('VI',l.id_lote,l.fin||ahora,REC,l.fin?{}:{nota:'Stock existente al iniciar la simulación (registro del WMS)'}));
    const ing=TIEMPOS_INGRESO[l.id_producto];
    if(!tiene('TO')&&l.fin&&ing&&e.subfase!=='RECEPCION'){const f=new Date(Date.parse(l.fin+'Z')+ing.recepcion*60000).toISOString().slice(0,19);docs.push(doc('TO',l.id_lote,f,REC));}
    if(docs.length!==l.documentos.length)cambios.documentos=docs;
    const cols=Object.keys(cambios);
    if(cols.length)await q(`UPDATE stock_lotes SET ${cols.map((c,i)=>c==='documentos'?`${c}=$${i+2}::jsonb`:`${c}=$${i+2}`).join(',')} WHERE id_lote=$1`,[l.id_lote,...cols.map(c=>c==='documentos'?JSON.stringify(cambios[c]):cambios[c])]);
  }
  // 3) Operación de fondo: Calidad libera sola los lotes al 100 % que no son de un pedido en curso (los de un pedido
  //    los decide la persona con el botón Liberar / Rechazar).
  let ligados=new Set();try{ligados=new Set((await q('SELECT DISTINCT id_plan FROM asignaciones_produccion')).map(r=>r.id_plan));}catch{}
  for(const l of await lotesConPlan(q)){
    if(l.calidad!=='EN_INSPECCION'||ligados.has(l.id_plan)||(l.pedidos||[]).length)continue;
    const e=estadoLote(l,ahora);if(e.estado!=='EN_INSPECCION'||e.pct_calidad<100)continue;
    try{await liberarLoteTx(q,l.id_lote,ahora,{actor:'Dra. Elena Ríos (OP-QM-01) · liberación de rutina'});}catch{}
  }
  // 4) Otros pedidos de Gloria (no simulados uno a uno): cada día, a las 18:00, salen despachos de los lotes libres
  //    (sin reserva de un pedido de la sesión). Así el stock cambia con los días, como en la operación real.
  await despachosOtros(q,ahora);
  return {creados};
}
const hashN=t=>[...String(t)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
async function despachosOtros(q,ahora){
  await q(`CREATE TABLE IF NOT EXISTS wms_otros_dia(dia text PRIMARY KEY,cajas int NOT NULL DEFAULT 0,detalle jsonb NOT NULL DEFAULT '[]'::jsonb)`);
  const hoy=String(ahora).slice(0,10),[u]=await q('SELECT max(dia) AS dia FROM wms_otros_dia');
  if(!u?.dia){await q('INSERT INTO wms_otros_dia(dia) VALUES($1) ON CONFLICT DO NOTHING',[hoy]);return;}
  const dias=[];let d=u.dia;
  for(let k=0;k<40;k++){d=new Date(Date.parse(d+'T12:00:00Z')+864e5).toISOString().slice(0,10);if(d>hoy||(d===hoy&&String(ahora).slice(11,16)<'18:00'))break;dias.push(d);}
  for(const dia of dias){
    const libres=await q(`SELECT s.id_lote,s.id_producto,s.cajas FROM stock_lotes s WHERE s.calidad='LIBERADO' AND s.cajas>0 AND NOT EXISTS (SELECT 1 FROM reservas_stock r WHERE r.id_lote=s.id_lote) ORDER BY s.fecha_vencimiento,s.id_lote`);
    const det=[];let tot=0;
    for(const l of libres){const pct=0.06+(hashN(l.id_lote+dia)%9)/100,c=Math.min(Number(l.cajas),Math.max(5,Math.round(Number(l.cajas)*pct)));if(c<=0)continue;
      await q('UPDATE stock_lotes SET cajas=cajas-$2 WHERE id_lote=$1',[l.id_lote,c]);det.push({id_lote:l.id_lote,id_producto:l.id_producto,cajas:c});tot+=c;}
    await q('INSERT INTO wms_otros_dia(dia,cajas,detalle) VALUES($1,$2,$3::jsonb) ON CONFLICT (dia) DO NOTHING',[dia,tot,JSON.stringify(det)]);
  }
}

// ---------- lectura para la vista Almacén ----------
export async function leerWMS(q,ahora){
  // Vista causal: en modo histórico (o si algo es posterior a «ahora») se muestra el lote tal como estaba a esa hora.
  const lotes=(await lotesConPlan(q)).map(l=>loteCausal(l,ahora)).filter(Boolean).map(l=>{const e=estadoLote(l,ahora);return {...l,estado_wms:e.estado,etapa:e.etapa,subfase:e.subfase||null,pct:e.pct,pct_calidad:e.pct_calidad,
    puede_decidir:l.calidad==='EN_INSPECCION'&&e.estado==='EN_INSPECCION'&&e.pct_calidad>=100};});
  const proximas=await q(`SELECT p.id_plan,p.id_producto,p.cajas,p.referencia_pp_pi,to_jsonb(p)->>'lote' AS lote,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'fin' AS fin,to_jsonb(p)->>'linea' AS linea
    FROM plan_produccion p WHERE p.id_plan NOT LIKE 'INSP-%' AND to_jsonb(p)->>'fin'>$1 AND to_jsonb(p)->>'inicio'<=$2 ORDER BY to_jsonb(p)->>'fin'`,[ahora,`${String(ahora).slice(0,10)}T23:59:59`]);
  const ocupadas=new Set(lotes.filter(l=>/^[FA]-/.test(l.posicion||'')&&l.cajas>0).map(l=>l.posicion));
  const otros=otrosProductos(ahora,ocupadas);
  const r=relojActual();
  return {ahora,frontera:r?.frontera||ahora,historico:!!r?.historico,lotes,proximas_ops:proximas.map(p=>({...p,cajas:Number(p.cajas)})),otros:{totales:otros.totales,eventos:otros.eventos.slice(-5),diferidos:otros.diferidos,tarea:tareaOtros(ahora)},
    ocupacion:ocupacion(lotes,otros,ahora),camara:alertaCamara(ahora),recargas:montacargasEnRecarga(ahora),operarios:OPERARIOS};
}

// ---------- Calidad: liberar o rechazar un lote ----------
async function loteParaDecidir(q,idLote,ahora){
  if(!ID_LOTE.test(String(idLote||'')))falla('Lote inválido.');
  const [l]=await lotesConPlan(q,'AND s.id_lote=$1',[idLote]);
  if(!l)falla('Lote no encontrado en el almacén.',404);
  await q('SELECT 1 FROM stock_lotes WHERE id_lote=$1 FOR UPDATE',[idLote]);
  return {l,e:estadoLote(l,ahora)};
}
async function anotarPedido(q,idPedido,accion,detalle){
  await q(`INSERT INTO bitacora_eventos(id_pedido,agente,rol,actor,accion,detalle,fecha_sim,creado_en) VALUES($1,'Calidad (QM)','Calidad',$2,$3,$4::jsonb,$5::date,clock_timestamp())`,
    [idPedido,QM,accion,JSON.stringify(detalle),fechaLimaHoy()]);
}
// Libera el lote y convierte en reservas del mismo lote la producción ya asignada a pedidos (salvo la de excluirPedido,
// que el flujo del pedido incorpora por su cuenta). forzar: la liberación viene del panel de Calidad del pedido (fecha ya validada).
export async function liberarLoteTx(q,idLote,ahora,{actor=QM,forzar=false,excluirPedido=null}={}){
  const {l,e}=await loteParaDecidir(q,idLote,ahora);
  if(l.calidad==='LIBERADO')return {id_lote:idLote,ya_liberado:true,movimientos:[]};
  if(l.calidad==='BLOQUEADO')falla(`El lote ${idLote} está bloqueado por Calidad (no conforme).`,409);
  if(!forzar&&e.estado==='EN_RECEPCION')falla(`El lote ${idLote} aún está en recepción/putaway.`,409);
  if(!forzar&&e.pct_calidad<100)falla(`Calidad aún no completa el análisis del lote ${idLote} (${e.pct_calidad} %). Disponible desde ${String(l.disponible||'').replace('T',' ').slice(0,16)}.`,409);
  const coa=doc('COA',idLote,ahora,actor,{reservas:[]});
  await q(`UPDATE stock_lotes SET calidad='LIBERADO',estado_wms='LIBERADO',pct_calidad=100,actualizado_en=now() WHERE id_lote=$1`,[idLote]);
  const movimientos=[];
  if(l.id_plan){
    const asig=await q(`SELECT id_asignacion,id_pedido,cajas FROM asignaciones_produccion WHERE id_plan=$1 ${excluirPedido?'AND id_pedido<>$2':''} ORDER BY id_asignacion FOR UPDATE`,excluirPedido?[l.id_plan,excluirPedido]:[l.id_plan]);
    let disponibles=l.cajas-l.reservadas;
    for(const a of asig){
      const cajas=Math.min(Number(a.cajas),disponibles);if(cajas<=0)break;disponibles-=cajas;
      await q('INSERT INTO reservas_stock(id_pedido,id_lote,cajas) VALUES($1,$2,$3)',[a.id_pedido,idLote,cajas]);
      await q(`INSERT INTO liberaciones_calidad(id_pedido,id_plan,id_producto,cajas,fecha,responsable) VALUES($1,$2,$3,$4,$5::date,$6)`,[a.id_pedido,l.id_plan,l.id_producto,cajas,fechaLimaHoy(),actor]);
      await q('DELETE FROM asignaciones_produccion WHERE id_asignacion=$1',[a.id_asignacion]);
      await anotarPedido(q,a.id_pedido,`Liberó el lote ${idLote} (${coa.codigo}); ${cajas} cajas quedan reservadas al pedido`,{tipo:'LOTE_LIBERADO_WMS',id_lote:idLote,id_plan:l.id_plan,cajas,documento:coa.codigo});
      movimientos.push({id_pedido:a.id_pedido,cajas});coa.reservas.push({id_pedido:a.id_pedido,cajas});
    }
    // La OP deja de ofrecerse como producción futura: su saldo libre ya es stock liberado del lote.
    await q(`UPDATE plan_produccion SET estado='LIBERADO_QM' WHERE id_plan=$1`,[l.id_plan]);
  }
  await q(`UPDATE stock_lotes SET documentos=documentos||$2::jsonb WHERE id_lote=$1`,[idLote,JSON.stringify([coa])]);
  const res=await q('SELECT COUNT(*)::int AS n FROM reservas_stock WHERE id_lote=$1',[idLote]);
  if(res[0].n>0)await q(`UPDATE stock_lotes SET estado_wms='RESERVADO' WHERE id_lote=$1`,[idLote]);
  return {id_lote:idLote,documento:coa,movimientos};
}
export async function rechazarLoteTx(q,idLote,motivo,ahora,{actor=QM}={}){
  const m=String(motivo||'').trim();
  if(m.length<5||m.length>300)falla('Indica el motivo del rechazo o retención (5 a 300 caracteres).');
  const {l,e}=await loteParaDecidir(q,idLote,ahora);
  if(l.calidad!=='EN_INSPECCION')falla(`El lote ${idLote} ya tiene decisión de Calidad (${l.calidad}).`,409);
  if(e.pct_calidad<100)falla(`Calidad aún no completa el análisis del lote ${idLote} (${e.pct_calidad} %).`,409);
  const nc=doc('NC',idLote,ahora,actor,{motivo:m,posicion_anterior:l.posicion||null});
  const n=(await q(`SELECT COUNT(*)::int AS n FROM stock_lotes WHERE posicion LIKE 'JS-%'`))[0].n+1;
  await q(`UPDATE stock_lotes SET calidad='BLOQUEADO',estado_wms='BLOQUEADO',pct_calidad=100,posicion=$2,documentos=documentos||$3::jsonb,actualizado_en=now() WHERE id_lote=$1`,
    [idLote,`JS-${NAVES[l.almacen]?.prefijo||'A'}-${String(n).padStart(2,'0')}`,JSON.stringify([nc])]);
  const afectados=[];
  if(l.id_plan){
    await q(`UPDATE plan_produccion SET estado='RECHAZADO_QM' WHERE id_plan=$1`,[l.id_plan]);
    for(const a of await q('SELECT id_pedido,SUM(cajas)::int AS cajas FROM asignaciones_produccion WHERE id_plan=$1 GROUP BY id_pedido',[l.id_plan])){
      await anotarPedido(q,a.id_pedido,`Rechazó/retuvo el lote ${idLote} (${nc.codigo}): ${m}. ${a.cajas} cajas del pedido requieren reprogramación por Comercial`,{tipo:'LOTE_RECHAZADO_WMS',id_lote:idLote,id_plan:l.id_plan,cajas:a.cajas,documento:nc.codigo,motivo:m});
      afectados.push({id_pedido:a.id_pedido,cajas:a.cajas});
    }
  }
  return {id_lote:idLote,documento:nc,afectados};
}
