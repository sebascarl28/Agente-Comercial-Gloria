// Resumen del pedido POR ENTREGA (navegador y servidor): cada entrega con sus pasos, horas, guía, documentos y pago.
// Una entrega puede estar HECHA, ACTUAL (la que se trabaja) o PROGRAMADA. Lo usan Almacén, Transporte y el Orquestador.
import {fase as faseDe,despuesDe,FASES} from './flujo-pedido.js?v=4';
import {entregas} from './almacen-guia.js?v=3';

export const PASOS=['PICKING','PACKING','FLOTA','TRIPULACION','RUTAS','DOCUMENTOS','CARGA','TRANSITO','ENTREGA','PAGO'];
const NOMBRE={...Object.fromEntries(Object.entries(FASES).map(([k,v])=>[k,v.t])),PAGO:'Factura y pago'};
export const nombrePaso=k=>NOMBRE[k]||k;
export const vistaPaso=k=>k==='PAGO'?'ag_finanzas':FASES[k]?.vista||'ag_orquestador';
const corto=id=>String(id||'').slice(0,8).toUpperCase();

// Guía TMS de cada entrega (en orden de emisión).
export const guiasEntrega=rec=>(rec?.guias||[]).filter(g=>g.transporte?.paradas).sort((a,b)=>String(a.numero).localeCompare(String(b.numero)));

export function resumenEntregas(rec,ahora,{wms=null}={}){
  if(!rec?.pedido)return {lista:[],actual:null,fase:null};
  const E=entregas(rec),f=faseDe(rec,ahora,{wms}),gs=guiasEntrega(rec),contado=rec.pedido.forma_pago==='CONTADO';
  const bit=rec.bitacora||[],picks=bit.filter(b=>b.detalle?.tipo==='PICKING_CERRADO'),facts=rec.facturas||[];
  const lista=E.lista.map(x=>{
    const g=gs[x.n-1]||null,t=g?.transporte||{},pod=g&&(rec.recepciones||[]).find(r=>r.id_guia===g.id),fac=facts[x.n-1]||null;
    const cxc=fac&&(rec.cuentas_por_cobrar||[]).find(c=>c.id_factura===fac.id),pagada=cxc&&Number(cxc.saldo)<=0;
    const hecha=x.estado==='ENTREGADA',actual=!hecha&&f&&f.entrega===x.n&&!['COBRO','COMPLETO'].includes(f.k);
    const hora={PICKING:picks[x.n-1]?.ahora_sim,FLOTA:t.planificado_sim,TRIPULACION:t.planificado_sim,RUTAS:t.planificado_sim,DOCUMENTOS:t.docs_confirmados_sim,CARGA:t.carga_confirmada_sim,TRANSITO:t.salida_sim,ENTREGA:t.pod_sim,PAGO:fac?.fecha};
    const pasos=PASOS.map(k=>{
      let estado;
      if(k==='PAGO')estado=pagada?'HECHO':fac?(contado?'ACTUAL':'FACTURADO'):'PENDIENTE';
      else if(hecha)estado='HECHO';
      else if(actual)estado=f.k===k?'ACTUAL':despuesDe(f.k,k)?'HECHO':'PENDIENTE';
      else estado='PENDIENTE';
      return {k,t:nombrePaso(k),estado,hora:hora[k]||null,vista:vistaPaso(k)};});
    const docs=[];
    if(t.docs?.PC)docs.push({tipo:'PC',codigo:t.docs.PC,nombre:'Plan de carga',id:g.id});
    if(g)docs.push({tipo:'GRE',codigo:g.numero,nombre:'Guía de remisión electrónica',id:g.id});
    if(pod)docs.push({tipo:'POD',codigo:'POD-'+String(g.numero).replace('GR-',''),nombre:'Constancia de entrega',id:g.id});
    if(fac)docs.push({tipo:'FAC',codigo:fac.numero,nombre:'Factura electrónica',id:fac.id});
    return {...x,estado:hecha?'HECHA':actual?'ACTUAL':'PROGRAMADA',fase:actual?f:null,guia:g,vehiculo:t.vehiculo?`${t.vehiculo} · ${t.placa}`:null,conductor:t.conductor||null,
      ayudantes:(t.ayudantes||[]).map(a=>a.nombre),salida:t.salida_sim||null,llegada:t.pod_sim||null,recibio:pod?.constancia?.recibido_por||null,factura:fac?{numero:fac.numero,total:Number(fac.total),saldo:cxc?Number(cxc.saldo):Number(fac.total),vence:cxc?.vencimiento||null,pagada:!!pagada}:null,pasos,docs};});
  const pedidoDocs=[{tipo:'PED',codigo:'PED-'+corto(rec.pedido.id_pedido),nombre:'Pedido confirmado',id:rec.pedido.id_pedido}];
  return {lista,actual:lista.find(x=>x.estado==='ACTUAL')||null,fase:f,docs:pedidoDocs,contado};
}
