// Torre de Control (CEO / Orquestador): pulso global de Gloria + decisión extendida por pedido. Solo lectura:
// consolida Abastecimiento, Producción/Mantenimiento, WMS/Calidad, TMS y Finanzas a la hora consultada.
import {conWMS,leerWMS} from './wms.js';
import {leerFinanzas} from './finanzas.js';
import {prepararAbas,leerAbas} from './abastecimiento.js';
import {decidirSiguiente} from './orquestador.js';
import {telemetria} from '../public/tms-modelo.js';
import {mantenimientos} from '../public/produccion-plan.js';
import {INSUMOS,BOM_ABAS} from '../public/abas-modelo.js';

const S=n=>'S/ '+Math.round(Number(n)||0).toLocaleString('es-PE');
const sem=(rojas,ambar)=>rojas?'rojo':ambar?'ambar':'verde';
export async function leerTorre({ahora,historico=false,sesion,id_pedido=null}){
  const fin=await leerFinanzas({ahora,historico,sesion});
  const {abas,wms,ops}=await conWMS(async q=>{await prepararAbas(q,sesion);
    const ops=(await q(`SELECT id_plan,id_producto,cajas,referencia_pp_pi,to_jsonb(p)->>'linea' AS linea,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'fin' AS fin FROM plan_produccion p WHERE id_plan NOT LIKE 'INSP-%' AND to_jsonb(p)->>'inicio' IS NOT NULL`)).map(o=>({...o,cajas:Number(o.cajas)}));
    let wms=null;try{wms=await leerWMS(q,ahora);}catch{}
    return {abas:await leerAbas(q,ahora,{historico}),wms,ops};});
  const lotes=wms?.lotes||[];
  const bajos=Object.keys(INSUMOS).filter(k=>abas.inventario?.[k]?.bajo).map(k=>({id:k,nombre:INSUMOS[k].corto||INSUMOS[k].nombre,productos:Object.keys(BOM_ABAS).filter(p=>BOM_ABAS[p][k])}));
  const base={ahora,lotes,ops,insumos_bajos:bajos};
  const telGuia=g=>{const t=g.transporte;if(!t?.ruta||!t.salida_sim)return null;try{return telemetria(t,ahora,{cajasPedido:t.cajas});}catch{return null;}};
  // Decisión extendida por pedido (lo mismo alimenta la barra 🔔).
  const tareas=(fin._pedidos||[]).map(({p,rec})=>{
    const desc=(rec.guias||[]).filter(g=>g.estado==='DESPACHADA'&&['DESCARGA_COMPLETA','EN_CLIENTE'].includes(telGuia(g)?.estado)).map(g=>g.id);
    const o=decidirSiguiente(rec,{...base,guias_descargadas:desc});
    return {id_pedido:p.id_pedido,pedido:String(p.id_pedido).slice(0,8).toUpperCase(),cliente:p.razon_social,...o};});
  // ---------- Pulso global ----------
  const L=abas.inventario?.['INS-LECHE']||{stock:0},cap=INSUMOS['INS-LECHE'].capacidad;
  const cisListas=(abas.cisternas||[]).filter(c=>c.estado==='EN_CALIDAD'&&c.puede_dictaminar),ocAprob=(abas.ocs||[]).filter(o=>o.estado==='PENDIENTE_APROBACION'&&!o.programada);
  const nc=(abas.ocs||[]).filter(o=>o.danadas>0&&['RECIBIDA_PARCIAL','PENDIENTE_PAGO'].includes(o.estado));
  const a1=[...cisListas.map(c=>({nivel:'ambar',texto:`${c.id} espera dictamen del Ing. Raúl Medina en plataforma`,vista:'compras'})),
    ...ocAprob.map(o=>({nivel:'ambar',texto:`${o.id_oc} pendiente de aprobación (Valeria Soto)`,vista:'compras'})),
    ...nc.map(o=>({nivel:'ambar',texto:`Reclamo NC-PROV-${o.id_oc}: ${o.danadas} unidades observadas`,vista:'compras'})),
    ...bajos.map(b=>({nivel:'rojo',texto:`${b.nombre} bajo el punto de reorden`,vista:'compras'})),
    ...(L.stock<INSUMOS['INS-LECHE'].reorden?[{nivel:'rojo',texto:`Silos con ${L.stock.toLocaleString('es-PE')} L: bajo el mínimo de 35,000 L`,vista:'compras'}]:[])];
  const opsAct=ops.filter(o=>o.inicio<=ahora&&ahora<o.fin);
  const hoy=String(ahora).slice(0,10),pm=mantenimientos(hoy,hoy).filter(e=>e.inicio<=ahora&&ahora<e.disponible);
  const calOT=(abas.red_cal||[]).filter(c=>c.ot_activa);
  const a2=[...pm.map(e=>({nivel:'ambar',texto:`${e.frecuencia} en ${e.codigo} · ${e.equipo} (hasta ${String(e.disponible).slice(11,16)})`,vista:'ag_mantenimiento'})),
    ...calOT.map(c=>({nivel:c.ot_activa.tipo==='CORRECTIVO'&&c.huachipa?'rojo':'ambar',texto:`${c.ot_activa.id} en ${c.nombre} (${c.ot_activa.equipo})${c.huachipa&&c.ot_activa.tipo==='CORRECTIVO'?' · bloquea cisternas':''}`,vista:'ag_mantenimiento'}))];
  const lotesQM=lotes.filter(l=>l.puede_decidir),incPick=(fin._pedidos||[]).flatMap(({p,rec})=>(rec.incidencias_picking||[]).filter(i=>i.estado==='PENDIENTE').map(()=>p));
  const occ=wms?.ocupacion||{},cam=wms?.camara;
  const a3=[...lotesQM.map(l=>({nivel:'ambar',texto:`Lote ${l.id_lote} al 100 %: espera liberación de la Dra. Elena Ríos`,vista:'ag_almacen'})),
    ...incPick.map(p=>({nivel:'rojo',texto:`Incidencia de picking en el pedido #${String(p.id_pedido).slice(0,8).toUpperCase()}`,vista:'ag_almacen',id_pedido:p.id_pedido})),
    ...(cam?.alerta?[{nivel:'rojo',texto:`Cámara fría a ${cam.temperatura_c} °C (umbral ${cam.umbral_c} °C)`,vista:'ag_almacen'}]:[])];
  const enRuta=(fin._pedidos||[]).flatMap(({p,rec})=>(rec.guias||[]).filter(g=>g.estado==='DESPACHADA').map(g=>({p,g,tel:telGuia(g)})));
  const g=fin.general;
  const a4=[...enRuta.filter(x=>x.tel?.incidentes_activos?.length).map(x=>({nivel:'rojo',texto:`${x.g.numero}: incidente (${x.tel.incidentes_activos.join(', ')}) en el km ${x.tel.km}`,vista:'ag_transporte',id_pedido:x.p.id_pedido})),
    ...(g.cxc.vencido>0?[{nivel:'rojo',texto:`CxC vencida ${S(g.cxc.vencido)}`,vista:'ag_finanzas'}]:[]),
    ...fin.cxp.filter(c=>c.vencida).slice(0,3).map(c=>({nivel:'ambar',texto:`${c.id} vencida (${S(c.saldo)})`,vista:'ag_finanzas'})),
    ...(g.presupuesto.ejecucion_pct>105?[{nivel:'ambar',texto:`Presupuesto al ${g.presupuesto.ejecucion_pct} % del prorrateo`,vista:'ag_finanzas'}]:[]),
    ...(g.caja.saldo<0?[{nivel:'rojo',texto:`Caja negativa ${S(g.caja.saldo)}`,vista:'ag_finanzas'}]:[])];
  const tarjeta=(id,titulo,icono,metricas,alertas,vista)=>({id,titulo,icono,metricas,alertas,vista,semaforo:sem(alertas.filter(a=>a.nivel==='rojo').length,alertas.length)});
  const pulso=[
    tarjeta('abas','Abastecimiento & Silos','🥛',[`Silos ${L.stock.toLocaleString('es-PE')} L de ${cap.toLocaleString('es-PE')} L (${Math.round(100*L.stock/cap)} %)`,`${(abas.cisternas||[]).filter(c=>['LLENADO','TRANSITO'].includes(c.estado)).length} cisterna(s) en camino`,`${(abas.ocs||[]).filter(o=>o.estado==='EN_TRANSITO').length} camión(es) de proveedores en ruta`],a1,'compras'),
    tarjeta('prod','Producción & Mantenimiento','🏭',[opsAct.length?opsAct.map(o=>`${o.linea||'Línea'}: ${o.referencia_pp_pi||o.id_plan} (${o.cajas} cajas, fin ${String(o.fin).slice(11,16)})`).join(' · '):'Sin OP en curso',`${pm.length} mantenimiento(s) de planta en curso`,`${calOT.length} OT en centros de acopio`],a2,'produccion'),
    tarjeta('wms','Almacén WMS & Calidad','📦',[...Object.entries(occ).map(([k,v])=>`${k}: ${100-v.libre_pct} % ocupado`),`${lotes.filter(l=>l.calidad==='EN_INSPECCION').length} lote(s) en cuarentena`,cam?`Cámara fría ${cam.temperatura_c} °C`:''].filter(Boolean),a3,'ag_almacen'),
    tarjeta('tmsfin','Transporte & Finanzas','🚚',[`${enRuta.length} camión(es) en ruta`,`Caja ${S(g.caja.saldo)} · liquidez ${g.indicadores.liquidez}`,`CxC ${S(g.cxc.pendiente)} · CxP ${S(g.cxp.pendiente)}`,`Presupuesto ${g.presupuesto.ejecucion_pct} %`],a4,'ag_finanzas')];
  // Pedido seleccionado: decisión extendida y datos de ubicación (lotes y OP del pedido, telemetría de sus guías).
  let pedido=null;
  const sel=(fin._pedidos||[]).find(x=>x.p.id_pedido===id_pedido);
  if(sel){const {rec}=sel;
    pedido={orquestacion:tareas.find(t=>t.id_pedido===id_pedido),lotes:lotes.filter(l=>(l.pedidos||[]).some(x=>x.id_pedido===id_pedido)||(rec.produccion||[]).some(p=>p.id_plan===l.id_plan)).map(l=>({id_lote:l.id_lote,id_producto:l.id_producto,almacen:l.almacen,posicion:l.posicion,estado_wms:l.estado_wms,pct:l.pct,pct_calidad:l.pct_calidad,calidad:l.calidad,id_plan:l.id_plan,documentos:l.documentos})),
      ops:ops.filter(o=>(rec.produccion||[]).some(p=>p.id_plan===o.id_plan)),telemetria:Object.fromEntries((rec.guias||[]).map(g=>[g.id,telGuia(g)])),eco:sel.eco?{venta_neta:sel.eco.venta_neta,contribucion:sel.eco.contribucion,margen_contribucion_pct:sel.eco.margen_contribucion_pct,utilidad_neta:sel.eco.utilidad_neta,cobrado:sel.eco.cobrado,saldo:sel.eco.saldo}:null};}
  const out={ahora,historico,pulso,tareas,pedido,finanzas:{caja:g.caja.saldo,cxc:g.cxc,cxp:g.cxp.pendiente,ebitda:g.ebitda,ejecucion:g.presupuesto.ejecucion_pct},
    pendientes_chat:{finanzas:fin.pendiente_chat,abastecimiento:abas.pendiente_chat}};
  Object.defineProperties(out,{_fin:{value:fin},_abas:{value:abas},_ops:{value:ops},_wms:{value:wms}});return out;
}
