// Programación por entrega y picking guiado. Los tiempos se calculan hacia atrás desde la ventana del cliente:
// llegada ← viaje ← carga ← planificación TMS y documentos ← packing ← picking. Funciones puras + textos del chat.
import {PLANTA,distKm} from './tms-modelo.js?v=2';

const aMin=iso=>Date.parse(String(iso).slice(0,16)+':00Z')/60000;
const deMin=m=>new Date(m*60000).toISOString().slice(0,16);
const hhmm=iso=>String(iso||'').slice(11,16);
const NOM={'PRD-001':'leche UHT entera','PRD-002':'leche evaporada','PRD-003':'leche fresca'};
export const nombreProd=id=>NOM[id]||id;
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const faltaTxt=m=>m<=0?'ya':m<60?`${Math.round(m)} min`:`${Math.floor(m/60)} h ${String(Math.round(m%60)).padStart(2,'0')} min`;

// Entregas del pedido (promesa vigente) y cuál es la actual.
export function entregas(rec){
  const partes=rec?.promesa_vigente?.partes||[];let acum=0;const desp=rec?.cifras?.despachado||0,ent=rec?.cifras?.entregado||0;
  const r=partes.map((p,i)=>{acum+=Number(p.cajas);return {n:i+1,fecha:String(p.fecha).slice(0,10),cajas:Number(p.cajas),acum,estado:ent>=acum?'ENTREGADA':desp>=acum?'EN_RUTA':'PENDIENTE'};});
  const actual=r.find(x=>x.estado!=='ENTREGADA')||r.at(-1);if(actual&&actual.estado==='PENDIENTE')actual.estado='EN_PROCESO';
  return {lista:r,actual,completo:r.length>0&&r.every(x=>x.estado==='ENTREGADA')};
}
// Lotes a recoger para el tramo actual (FEFO, como los reservó el sistema).
export function lotesPicking(rec){
  const tramo=rec?.tramo_picking;if(!tramo)return [];
  const out=[];
  for(const l of tramo.lineas){const desp=rec.lineas.find(x=>x.id_producto===l.id_producto)?.despachado||0;let falta=Number(l.cajas)-desp;
    for(const lo of (rec.lotes||[]).filter(x=>x.id_producto===l.id_producto)){if(falta<=0)break;const n=Math.min(falta,Number(lo.cajas));if(n<=0)continue;falta-=n;
      out.push({id_lote:lo.id_lote,id_producto:l.id_producto,cajas:n,posicion:lo.ubicacion_demo||lo.posicion||'',almacen:lo.id_almacen||lo.almacen||(l.id_producto==='PRD-003'?'ALM-FRIO':'ALM-ATE')});}}
  return out;
}
// Programación de la entrega actual: hora de cada etapa para llegar al abrir la ventana.
export function programa(rec,ahora){
  const e=entregas(rec).actual;if(!e)return null;
  const g=(rec.guias||[]).find(x=>x.estado!=='ENTREGADA'&&x.transporte?.paradas);
  const desde=rec.cliente?.ventana_desde||(g?.transporte?.ventana||'09:00').slice(0,5);
  const lotes=lotesPicking(rec),cajas=lotes.reduce((s,l)=>s+l.cajas,0)||e.cajas;
  const dest=rec.cliente?.lat?[Number(rec.cliente.lat),Number(rec.cliente.lng)]:[-12.0464,-77.0428];
  const viaje=g?.transporte?.hora_salida?aMin(`${e.fecha}T${desde}`)-aMin(`${e.fecha}T${g.transporte.hora_salida}`):Math.round(distKm([PLANTA.lat,PLANTA.lng],dest)*1.35/22*60)+45;
  const P=15+Math.ceil(cajas/20),K=6+5*Math.max(1,lotes.length)+Math.ceil(cajas*0.15);
  const llegada=aMin(`${e.fecha}T${desde}`),salida=llegada-viaje,carga=salida-20,plan=carga-30,pack=plan-P,pick=pack-K;
  const t=deMin,now=aMin(ahora);
  return {entrega:e,lotes,cajas,min:{picking:K,packing:P,plan:30,carga:20,viaje},
    hitos:[{k:'picking',t:'Picking',ini:t(pick),fin:t(pack),vista:'ag_almacen'},{k:'packing',t:'Packing y embalaje',ini:t(pack),fin:t(plan),vista:'ag_almacen'},
      {k:'plan',t:'Flota, tripulación y ruta (TMS)',ini:t(plan),fin:t(carga),vista:'ag_transporte'},{k:'docs',t:'Plan de carga y guía (PC + GRE)',ini:t(carga),fin:t(carga+5),vista:'ag_almacen'},
      {k:'carga',t:'Carga al camión',ini:t(carga),fin:t(salida),vista:'ag_almacen'},{k:'salida',t:'Salida y tránsito',ini:t(salida),fin:t(llegada),vista:'ag_transporte'},{k:'entrega',t:'Entrega y pago',ini:t(llegada),fin:t(llegada+30),vista:'ag_transporte'}],
    salida:t(salida),llegada:t(llegada),faltan_salida:salida-now,faltan_picking:pick-now};
}
// Estado de cada etapa con lo que ya ocurrió en el pedido.
export function estadoEtapas(rec,p,ahora){
  const c=rec.cifras,e=p.entrega,base=e.acum-e.cajas,g=(rec.guias||[]).filter(x=>x.transporte?.paradas&&x.estado!=='ENTREGADA').at(-1);
  const preparado=c.preparado>base&&(c.preparado>=e.acum||!!rec.carga_pendiente),emb=!!rec.embalaje&&!!(rec.carga_pendiente||g);
  const hecho={picking:preparado||c.despachado>base,packing:emb||c.despachado>base,plan:!!g&&g.estado!=='ENTREGADA'||c.despachado>base,docs:!!g||c.despachado>base,
    carga:!!g?.transporte?.carga_confirmada_sim||c.despachado>base,salida:c.despachado>base,entrega:c.entregado>=e.acum};
  const now=aMin(ahora);let actual=null;
  return p.hitos.map(h=>{const ok=hecho[h.k];const en=!ok&&!actual;if(en)actual=h.k;
    return {...h,estado:ok?'HECHO':en?(now<aMin(h.ini)?'PROGRAMADO':'EN_CURSO'):'NO_INICIA'};});
}
// Avisos de tiempo: faltan 3 h, 2 h, 1 h para el despacho; y el inicio del picking.
export function alertaTiempo(p,etapas){
  const pend=etapas.find(x=>x.estado!=='HECHO');if(!pend||['salida','entrega'].includes(pend.k))return null;
  const m=p.faltan_salida;
  if(m<=0)return {nivel:'rojo',texto:`⛔ El camión debía salir a las ${hhmm(p.salida)}: el pedido va atrasado (${pend.t} pendiente).`};
  if(m<=180)return {nivel:m<=60?'rojo':'ambar',texto:`⏰ Faltan ${faltaTxt(m)} para el despacho (salida ${hhmm(p.salida)}). Etapa pendiente: ${pend.t}.`};
  if(pend.k==='picking'&&p.faltan_picking>0)return {nivel:'info',texto:`🕒 El picking de esta entrega empieza a las ${hhmm(p.hitos[0].ini)} (faltan ${faltaTxt(p.faltan_picking)}).`};
  return null;
}
// Mensajes del picking guiado (Sebastián).
export const MSG={
  hora:(l,id)=>`Ya es hora de hacer el picking, Sebastián. Ubícate en ${l.posicion} (${l.almacen==='ALM-FRIO'?'Cámara Fría':'Cámara Seca'}) para el lote ${l.id_lote} del pedido #${corto(id)}.`,
  llego:(l,id,k)=>`${k?'Perfecto, Sebastián':'Sebastián'}, te encuentras en el lugar correcto: ${l.posicion}, lote ${l.id_lote}${k?` (lote ${k+1})`:''} del pedido #${corto(id)}. Confírmame si lograste encontrar las ${l.cajas} cajas de ${nombreProd(l.id_producto)}.`,
  siguiente:(k,l)=>`Listo, ${['primer','segundo','tercer','cuarto','quinto'][k]||`lote ${k+1}`} lote encontrado ✅. Ahora ubícate en ${l.posicion} para el siguiente lote ${l.id_lote} de ${nombreProd(l.id_producto)}.`,
  packing:(k,alm)=>`Listo, ${k>0?'último lote encontrado':'lote encontrado'} ✅. Ahora lleva todo al área de packing (${alm==='ALM-FRIO'?'staging de Cámara Fría':'staging de Cámara Seca'}) para cerrar el picking.`,
  fin:()=>'Picking terminado ✅. Pasamos a packing y embalaje.',
  inicioPack:(min,fin)=>`Se comenzó el proceso de packing y embalaje: conteo, armado del pallet y film con la banda Gloria (≈ ${min} min, hasta las ${hhmm(fin)}).`,
  confirmaPack:()=>'Confírmame cuando se termine el proceso de packing y embalaje.'
};
export {faltaTxt,hhmm as horaDe,corto as codigoCorto};
// Tarjeta de programación de la entrega: todas las etapas se pueden ver, con su hora y su estado.
export function htmlProgramacion(rec,ahora,h,{ver=null}={}){
  if(!rec?.pedido)return '';
  const E=entregas(rec),p=programa(rec,ahora);if(!p)return '';
  const et=estadoEtapas(rec,p,ahora),al=alertaTiempo(p,et),e=h.esc;
  const SE={HECHO:['✅','hecho'],EN_CURSO:['▶','curso'],PROGRAMADO:['🕒','prog'],NO_INICIA:['·','no']};
  const sel=et.find(x=>x.k===ver)||et.find(x=>x.estado!=='HECHO')||et.at(-1);
  const ant=et[et.indexOf(sel)-1];
  const detalle=sel.estado==='HECHO'?`✅ ${e(sel.t)}: completado.`:sel.estado==='EN_CURSO'?`▶ ${e(sel.t)}: en curso (programado ${hhmm(sel.ini)}–${hhmm(sel.fin)}).`
    :sel.estado==='PROGRAMADO'?`🕒 ${e(sel.t)}: programado para las ${hhmm(sel.ini)} (faltan ${faltaTxt(aMin(sel.ini)-aMin(ahora))}).`:`Aún no empieza: se habilita cuando termine «${e(ant?.t||'la etapa anterior')}». Hora estimada ${hhmm(sel.ini)}.`;
  return `<section class="card ef-panel prog-entrega">
    <div class="prog-cab"><b>Pedido #${e(corto(rec.pedido.id_pedido))} · ${E.completo?'✅ todas las entregas realizadas':`entrega ${E.actual?.n} de ${E.lista.length}`}</b>
      <div class="prog-entregas">${E.lista.map(x=>`<span class="${x.estado==='ENTREGADA'?'hecho':x.n===E.actual?.n?'curso':''}">${x.estado==='ENTREGADA'?'✅':x.n===E.actual?.n?'▶':'⏳'} Entrega ${x.n} · ${e(x.fecha.slice(8,10)+'/'+x.fecha.slice(5,7))} · ${x.cajas} cajas</span>`).join('')}</div></div>
    ${al?`<div class="prog-alerta ${al.nivel}">${e(al.texto)}</div>`:''}
    <div class="prog-hitos">${et.map(x=>`<button type="button" class="prog-hito ${SE[x.estado][1]} ${x.k===sel.k?'sel':''}" data-etapa-ver="${x.k}"><i>${SE[x.estado][0]}</i><b>${e(x.t)}</b><small>${hhmm(x.ini)}–${hhmm(x.fin)}</small></button>`).join('')}</div>
    <div class="prog-detalle"><span>${detalle}</span>${sel.estado==='EN_CURSO'||sel.estado==='HECHO'?h.button('Ir a esta etapa →',`data-view="${sel.vista}"`,'outline sm'):''}</div>
    <small class="ef-muted">Horarios calculados hacia atrás desde la ventana ${e(rec.cliente?.ventana_desde||'')} del ${e(E.actual?.fecha||'')}: picking ${p.min.picking} min · packing ${p.min.packing} min · TMS y documentos 30 min · carga 20 min · viaje ${p.min.viaje} min.</small></section>`;
}
