// Preguntas sugeridas de los chats: ordenadas según lo que el proceso necesita. Primero lo que espera una
// confirmación o validación; luego la acción siguiente del proceso; al final las consultas habituales.
// Hora simulada para las sugerencias que dependen del reloj (fin de carga, llegada).
let CTX={ahora:null};export function setContextoChips(c){CTX={...CTX,...c};}
const CLASE={confirmar:'primary',cancelar:'outline',accion:'secondary',completar:'outline',pregunta:'outline'};
export function chipsHtml(sugs,attr,h,{destino}={}){
  return `<div class="ef-shortcuts chat-sugs">${(sugs||[]).map(s=>{const x=typeof s==='string'?{texto:s,tipo:'pregunta'}:s;
    const a=x.tipo==='completar'?`data-chat-completar="${h.esc(x.texto)}" data-destino="${h.esc(destino||'')}"`:`${attr}="${h.esc(x.texto)}"`;
    return h.button((x.tipo==='completar'?'✏️ ':'')+x.texto,`${a} title="${h.esc(x.detalle||(x.tipo==='completar'?'Completa el dato que falta y envía':''))}"`,`${CLASE[x.tipo]||'outline'} sm chip-${x.tipo}`);}).join('')}</div>`;
}
export function sugerenciasAlmacen(rec){
  const r=[],t=rec?.orquestacion?.codigo,G=CTX.guia;
  // Picking guiado: solo lo que corresponde al paso actual.
  if(G?.fase==='ESPERA')return [...(Number(G.cajas)>0?[{texto:`Encontré ${G.cajas} cajas`,tipo:'confirmar',detalle:'Escribe la cantidad exacta si es otra'}]:[]),{texto:'Encontré  cajas',tipo:'completar'},{texto:'¿Dónde están los lotes?',tipo:'pregunta'}];
  if(G?.fase==='CONFIRMAR')return [{texto:'Packing y embalaje terminados',tipo:'confirmar'}];
  if(['IR','CERRANDO','PACKING'].includes(G?.fase))return [{texto:'¿Cómo va el avance?',tipo:'pregunta'}];
  const gC=(rec?.guias||[]).find(z=>z.estado==='EMITIDA'&&z.transporte?.paradas&&!z.transporte.carga_confirmada_sim);
  if(gC&&CTX.ahora){const fin=Date.parse(gC.transporte.carga.inicio.slice(0,16)+':00Z')+gC.transporte.carga.min*60000;if(Date.parse(String(CTX.ahora).slice(0,16)+':00Z')>=fin)r.push({texto:'Sí, todo el pedido está en el camión',tipo:'confirmar'});}
  if(t==='PICKING_PENDIENTE'&&(rec.picking_borrador||[]).some(l=>l.reportado))r.push({texto:'Confirmar picking',tipo:'confirmar',detalle:'Registra las cantidades reportadas'});
  if(t==='EMBALAJE_PENDIENTE'||t==='PICKING_PENDIENTE'&&(rec.picking_borrador||[]).every(l=>l.reportado))r.push({texto:'Confirmar preparación y embalaje',tipo:'confirmar'});
  if((rec?.incidencias_picking||[]).some(i=>i.estado==='PENDIENTE'))r.push({texto:'Ver incidencias',tipo:'accion'});
  if(t==='PICKING_PENDIENTE')r.push({texto:'Encontré  cajas',tipo:'completar'});
  for(const q of ['¿Dónde están los lotes?','¿Cómo va el avance?','¿Existe otro lote disponible?','Ver incidencias'])if(!r.some(x=>x.texto===q))r.push({texto:q,tipo:'pregunta'});
  return r.slice(0,7);
}
export function sugerenciasTransporte(rec){
  const r=[],t=rec?.orquestacion?.codigo,gs=rec?.guias||[],x=rec?.tms_plan;
  if(x?.etapa===1)return x.flota.filter(v=>v.habilitado).slice(0,3).map(v=>({texto:`Elijo ${v.id}`,tipo:v.rank===1?'confirmar':'accion',detalle:`${v.placa} · queda al ${v.ocupacion_final_pct} %`}));
  if(x?.etapa===2)return [{texto:'Confirmar tripulación',tipo:'confirmar'}];
  if(x)return [];
  const gP=gs.find(z=>z.transporte?.paradas&&z.estado!=='ENTREGADA');
  if(gP?.estado==='EMITIDA'&&gP.transporte.carga_confirmada_sim)return [{texto:'Confirmar salida',tipo:'confirmar',detalle:'Registra la hora de partida'},{texto:'¿Dónde estás?',tipo:'pregunta'}];
  if(gP?.estado==='DESPACHADA'&&rec.orquestacion?.codigo==='POD_PENDIENTE'&&CTX.ahora)r.push({texto:'Entrega terminada',tipo:'confirmar',detalle:'Solo cuando ya entregaste'});
  if(gs.some(g=>(g.transporte?.incidentes||[]).some(i=>i.pendiente_aprobacion)))r.push({texto:'Aprobar desvío',tipo:'confirmar',detalle:'Fernando Ruiz aprueba la ruta alterna'});
  if(t==='GUIA_EMITIDA'&&!gs.some(z=>z.transporte?.paradas))r.push({texto:'Ya salí',tipo:'confirmar',detalle:'Confirma la carga y la salida con la guía'});
  if(t==='POD_PENDIENTE'||t==='POD_BLOQUEADO')r.push({texto:'Entregado a  a las ',tipo:'completar'});
  for(const q of ['¿Dónde estás?','¿Cuál es mi ETA?','Confirmar pago contra entrega'])r.push({texto:q,tipo:'pregunta'});
  return r.slice(0,6);
}
