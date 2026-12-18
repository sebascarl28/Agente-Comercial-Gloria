// Fase del pedido (por entrega): en qué paso está, qué agente lo atiende, qué hacer y hasta qué hora hay que esperar.
// Una sola fuente para la navegación automática, el botón «Siguiente acción» y la pantalla de cada agente.
import {programa,estadoEtapas,entregas} from './almacen-guia.js?v=3';
import {telemetria} from './tms-modelo.js?v=2';

const aMin=iso=>Date.parse(String(iso).slice(0,16)+':00Z')/60000,deMin=m=>new Date(m*60000).toISOString().slice(0,19);
const hh=iso=>String(iso||'').slice(11,16);
export const FASES={
  CALIDAD:{vista:'ag_almacen',agente:'almacen',t:'Liberación de Calidad'},
  PICKING:{vista:'ag_almacen',agente:'almacen',t:'Picking'},
  PACKING:{vista:'ag_almacen',agente:'almacen',t:'Packing y embalaje'},
  FLOTA:{vista:'ag_transporte',agente:'tms',t:'Planificación y flota'},
  TRIPULACION:{vista:'ag_transporte',agente:'tms',t:'Tripulación'},
  RUTAS:{vista:'ag_transporte',agente:'tms',t:'Rutas'},
  DOCUMENTOS:{vista:'ag_almacen',agente:'almacen',t:'Plan de carga y guía'},
  CARGA:{vista:'ag_almacen',agente:'almacen',t:'Despacho · carga al camión'},
  TRANSITO:{vista:'ag_transporte',agente:'tms',t:'Tránsito'},
  ENTREGA:{vista:'ag_transporte',agente:'tms',t:'Entrega al cliente'},
  COBRO:{vista:'ag_finanzas',agente:'fin',t:'Cobro a crédito'},
  COMPLETO:{vista:'ag_finanzas',agente:'fin',t:'Pedido completado'}
};
export const PASOS_ALMACEN=['PICKING','PACKING','DOCUMENTOS','CARGA'],PASOS_TMS=['FLOTA','TRIPULACION','RUTAS','TRANSITO','ENTREGA'];
const ORDEN=['CALIDAD','PICKING','PACKING','FLOTA','TRIPULACION','RUTAS','DOCUMENTOS','CARGA','TRANSITO','ENTREGA','COBRO','COMPLETO'];
export const despuesDe=(a,b)=>ORDEN.indexOf(a)>ORDEN.indexOf(b);

// Guía TMS de la entrega en curso (la última con paradas que no esté entregada).
export const guiaActual=rec=>(rec.guias||[]).filter(g=>g.transporte?.paradas&&g.estado!=='ENTREGADA').at(-1)||null;
export const cobrado=rec=>(rec.facturas||[]).length>0&&(rec.cuentas_por_cobrar||[]).every(c=>Number(c.saldo)<=0);

export function fase(rec,ahora,{wms=null}={}){
  if(!rec?.pedido)return null;
  const E=entregas(rec),total=E.lista.length||1,mk=(k,extra={})=>({k,...FASES[k],entrega:E.actual?.n||total,total,ultima:(E.actual?.n||total)>=total,...extra});
  if(E.completo||!E.actual){
    if(rec.pedido.forma_pago==='CREDITO'&&!cobrado(rec))return mk('COBRO',{texto:'Todas las entregas se hicieron. El cliente paga a crédito: el saldo aún no se cobra.'});
    return mk('COMPLETO',{texto:'Pedido entregado y pagado por completo.'});
  }
  const e=E.actual,p=programa(rec,ahora),et=p?estadoEtapas(rec,p,ahora):[],st=k=>et.find(x=>x.k===k);
  const now=aMin(ahora),espera=(iso,texto)=>iso&&aMin(iso)>now?{hasta:String(iso).slice(0,16),texto}:null;
  // «a las 06:17» si es hoy; «el 21/12 a las 06:17» si es otro día.
  const cu=iso=>String(iso||'').slice(0,10)===String(ahora).slice(0,10)?`a las ${hh(iso)}`:`el ${String(iso).slice(8,10)}/${String(iso).slice(5,7)} a las ${hh(iso)}`;
  // Calidad: producción asignada al pedido que aún no se libera y que hace falta para esta entrega.
  const prod=(rec.produccion||[]).filter(x=>x.estado!=='LIBERADA'&&String(x.fecha_disponibilidad||'').slice(0,10)<=e.fecha);
  if(prod.length&&st('picking')?.estado!=='HECHO'){
    const lotes=(wms?.lotes||[]).filter(l=>prod.some(x=>x.id_plan&&x.id_plan===l.id_plan));
    // Si algún lote ya terminó su análisis, la acción es liberarlo ahora; si no, se espera al PRIMERO que termine.
    const listo=lotes.some(l=>l.puede_decidir||Number(l.pct_calidad)>=100),disp=listo?null:lotes.map(l=>l.disponible).filter(Boolean).sort()[0];
    return mk('CALIDAD',{texto:`Calidad debe liberar ${prod.reduce((s,x)=>s+Number(x.cajas),0)} cajas de producción de este pedido (botón «Liberar» en el inventario).`,espera:espera(disp,`El análisis de Calidad termina ${cu(disp)}`)});
  }
  if(!p)return mk('PICKING',{texto:'Picking del pedido.'});
  const pick=st('picking'),pack=st('packing');
  if(pick.estado!=='HECHO')return mk('PICKING',{texto:'Sebastián recoge el pedido lote por lote y confirma en el chat las cajas encontradas.',espera:espera(pick.ini,`El picking empieza ${cu(pick.ini)}`),hito:pick});
  if(pack.estado!=='HECHO'){
    const ini=(rec.bitacora||[]).findLast(b=>b.detalle?.tipo==='PICKING_CERRADO')?.ahora_sim||pack.ini,fin=deMin(aMin(ini)+p.min.packing);
    return mk('PACKING',{texto:'Packing y embalaje: confirma en el chat cuando termines.',espera:espera(fin,`El packing termina ${cu(fin)}`),inicio:ini,fin,min:p.min.packing});
  }
  const g=guiaActual(rec);
  if(!g){const x=rec.tms_plan,plan=st('plan');
    const k=!x||x.etapa===1?'FLOTA':x.etapa===2?'TRIPULACION':'RUTAS';
    return mk(k,{texto:k==='FLOTA'?'Elige el camión para esta entrega.':k==='TRIPULACION'?'Elige si el chofer va con ayudante(s).':'Elige la ruta.',espera:k==='FLOTA'?espera(plan?.ini,`La planificación empieza ${cu(plan?.ini)}`):null});}
  const t=g.transporte;
  if(g.estado==='EMITIDA'){
    if(!t.docs_confirmados_sim)return mk('DOCUMENTOS',{texto:'Revisa el plan de carga (PC) y la guía de remisión, y confírmalos.',guia:g});
    const fin=deMin(aMin(t.carga.inicio)+t.carga.min);
    return mk('CARGA',{texto:'Cargando el pedido al camión: confirma en el chat cuando termine.',espera:espera(fin,`La carga termina ${cu(fin)}`),guia:g,fin});
  }
  const tel=telemetria(t,ahora),prop=tel.paradas?.find(x=>x.propio);
  if(tel.estado==='EN_CLIENTE'||prop?.llegada_real)return mk('ENTREGA',{texto:`El camión llegó a ${rec.cliente?.razon_social||'el cliente'}: confirma la entrega en el chat.`,guia:g,tel});
  return mk('TRANSITO',{texto:`En tránsito hacia ${rec.cliente?.razon_social||'el cliente'}.`,espera:espera(prop?.eta||tel.eta,`Llega a ${rec.cliente?.razon_social||'el cliente'} ${cu(prop?.eta||tel.eta)}`),guia:g,tel});
}
