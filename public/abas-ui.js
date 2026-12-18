import {chipsHtml} from './chat-sugerencias.js?v=3';
// Vista de Abastecimiento (MRP + acopio + compras) y Finanzas → CxP. Diseño: cabecera con silos y cobertura,
// mapa de acopio (55 %) + tarjetas de cisternas y OC (45 %), «Más detalle» y chat de abastecimiento.
import {INSUMOS,ENVASES,BOM_ABAS,CALS_HUACHIPA,FASES_CIS,FASES_OC,PLANTA_HUACHIPA,MIN_CALIDAD,MIN_DESCARGA,totalCent,estadoCisterna,estadoOC} from './abas-modelo.js?v=5';

const S=c=>'S/ '+(Number(c||0)/100).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt=n=>Number(n||0).toLocaleString('es-PE');
const fmtMin=m=>m>=60?`${Math.floor(m/60)} h ${m%60?String(m%60).padStart(2,'0')+' min':''}`.trim():`${m} min`;
const fh=iso=>iso?`${String(iso).slice(8,10)}/${String(iso).slice(5,7)} ${String(iso).slice(11,16)}`:'—';
const ESTADO_OC={PENDIENTE_APROBACION:['Pendiente de aprobación','warn'],RECHAZADA:['Rechazada','error'],ESPERANDO_ACEPTACION:['Espera aceptación del proveedor','warn'],ESPERANDO_ADELANTO:['Espera adelanto 50 %','warn'],EN_TRANSITO:['En tránsito','info'],EN_MUELLE:['Lista para recepción','warn'],EN_RECEPCION:['En recepción / QA','info'],RECIBIDA:['Pendiente de factura','success'],DESCARGA_ALM:['Descarga a almacén','info'],RECIBIDA_PARCIAL:['Recibida parcial · pendiente de factura','warn'],PENDIENTE_PAGO:['CxP pendiente','info'],PAGADA:['Pagada','success']};
// El insumo con los datos propios de esa orden (proveedor elegido y su precio, congelado al emitirla).
const delOC=o=>{const i=INSUMOS[o.insumo];return {...i,precio:o.precio_cent!=null?o.precio_cent/100:i.precio,proveedor:o.proveedor||i.proveedor};};
const otsDe=abas=>abas?.ots||[];
export const cisternasAhora=(abas,ahora)=>(abas?.cisternas||[]).map(c=>{const e=estadoCisterna({...c,cal:c.cal_id||c.cal?.id||c.cal},ahora,otsDe(abas));return e&&{...c,...e};}).filter(Boolean);
const enSim=(abas,o)=>(abas.sim_ids||[]).includes(o.id_oc)||(o.origen==='MANUAL'&&String(o.creada_sim)>=String(abas.simulacion));
export const ocsAhora=(abas,ahora)=>(abas?.ocs||[]).map(o=>estadoOC(o,ahora)).filter(Boolean);

export function htmlBOM(h){
  return `<header class="wms-modal-head"><div><small>FÓRMULAS TÉCNICAS · BOM POR CAJA</small><h2>Explosión de materiales</h2></div><button class="btn outline sm" data-abas-cerrar>Cerrar</button></header>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th>${Object.keys(INSUMOS).map(k=>`<th>${h.esc(k)}</th>`).join('')}</tr></thead><tbody>
  ${Object.entries(BOM_ABAS).map(([p,b])=>`<tr><td><b>${p}</b></td>${Object.keys(INSUMOS).map(k=>`<td>${b[k]?`${b[k]} ${INSUMOS[k].unidad}`:'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="ef-muted">Incluye merma técnica. Los materiales quedan asignados a pie de máquina 2 h antes del inicio de la OP y se descuentan al iniciar. Además, las otras líneas de la planta consumen leche cruda de forma continua (1 200 L/h, supuesto académico).</p>`;
}
export function htmlNuevaOC(h,abas){
  const provs=abas?.cxp_prov?.proveedores||[];
  const opc=ENVASES.flatMap(k=>provs.map(p=>({k,p,c:(p.catalogo||[]).find(x=>x.insumo===k)})).filter(x=>x.c).sort((x,y)=>Number(y.c.habitual)-Number(x.c.habitual)).map(({p,c})=>`<option value="${k}|${h.esc(p.id)}">${h.esc(INSUMOS[k].nombre)} · ${h.esc(p.razon_social)} · S/ ${c.precio.toFixed(2)}${c.habitual?' (proveedor habitual)':''}</option>`)).join('')||ENVASES.map(k=>`<option value="${k}|${h.esc(INSUMOS[k].origen)}">${h.esc(INSUMOS[k].nombre)} · ${h.esc(INSUMOS[k].proveedor)}</option>`).join('');
  return `<header class="wms-modal-head"><div><small>COMPRAS · OP-ABA-01 VALERIA SOTO</small><h2>Nueva OC manual</h2></div><button class="btn outline sm" data-abas-cerrar>Cerrar</button></header>
  <label class="field">Producto y proveedor<select id="abasInsumo">${opc}</select></label>
  <p class="ef-muted">El proveedor habitual va primero. Si eliges otro, la orden queda con el precio que ese proveedor ofrece hoy; el plazo de entrega y la condición de pago son los del producto.</p>
  <label class="field">Cantidad<input id="abasCantidad" type="number" min="1" step="1" value="5000"></label>
  <p class="ef-muted">Queda como propuesta y requiere la aprobación de Compras para emitirse.</p>${h.button('Crear propuesta de OC','data-abas="nueva_oc"','primary')}`;
}
// ---------- cabecera: 6 tarjetas de inventario en vivo ----------
function cabecera(abas,h,tab='leche'){
  const e=h.esc,inv=abas.inventario,cob=abas.cobertura,lec=inv['INS-LECHE'],L=INSUMOS['INS-LECHE'];
  const pctLeche=Math.round(100*lec.stock/L.capacidad);
  const silos=`<article class="abas-inv abas-inv-leche ${lec.bajo?'alerta':''}"><header><b>🥛 ${e(L.nombre)}</b><small>Silos MP-01 · MP-03 · MP-05 · MP-07</small></header>
    <div class="abas-inv-num"><strong>${fmt(lec.stock)} L</strong><span>de ${fmt(L.capacidad)} L · ${pctLeche} %</span></div>
    <div class="abas-silos-mini">${inv.silos.map(s=>`<div title="${s.id}: ${fmt(s.litros)} L"><i style="height:${s.pct}%"></i><small>${s.id.slice(3)}</small></div>`).join('')}</div>
    <p>${lec.bajo?'⚠️ Bajo el punto de reorden (35 000 L)':`Cubre ~${fmt(inv.horas_leche)} h de planta`} · reorden ${fmt(L.reorden)} L</p></article>`;
  const tarjeta=k=>{const i=INSUMOS[k],s=inv[k],c=cob[k],max=Math.max(i.reorden*3,s.stock,1),enCamino=(abas.ocs||[]).some(o=>o.insumo===k&&['EN_TRANSITO','EN_MUELLE','EN_RECEPCION','DESCARGA_ALM','ESPERANDO_ACEPTACION','PENDIENTE_APROBACION'].includes(o.estado));
    const etiqueta=s.bajo?(enCamino?'⚠️ Bajo mínimo: OC en camino':'⚠️ Bajo mínimo: falta OC'):c.total?`Alcanza para ${c.ops} de ${c.total} OP programadas`:'Sin OP que lo usen en el plan';
    return `<article class="abas-inv ${c.semaforo} ${s.bajo?'alerta':''}"><header><b>${e(i.corto)}</b><small>${e(i.proveedor)}</small></header>
      <div class="abas-inv-num"><strong>${fmt(s.stock)}</strong><span>${i.unidad}${s.asignado?` · ${fmt(s.asignado)} a pie de máquina`:''}</span></div>
      <div class="abas-barra"><i style="width:${Math.min(100,100*s.stock/max)}%"></i><b style="left:${Math.min(100,100*i.reorden/max)}%" title="Punto de reorden ${fmt(i.reorden)}"></b></div>
      <p><span class="sem"></span>${e(etiqueta)}</p></article>`;};
  const barra=`<div class="abas-toolbar">${tab==='insumos'?`<span class="ef-muted">Recepción de proveedores: <b>${e(abas.recepcion?.texto||'')}</b> · ${abas.recepcion?.abierto?'🟢 muelle abierto':'🔴 muelle cerrado'}</span>${h.button('Ver fórmulas BOM','data-abas-modal="bom"','outline sm')}${h.button('+ Nueva OC','data-abas-modal="oc"','outline sm')}`:`<span class="ef-muted">Cisternas de leche cruda 24/7 · 4 llegadas diarias desde los CAL</span>`}${h.button('⏭ Siguiente acción de abastecimiento','data-abas-sig','primary sm')}${abas.simulacion?h.button('↩ Volver a la operación automática','data-abas="simulacion_fin"','outline sm'):h.button('🧪 Simulación','data-abas="simulacion"','outline sm')}</div>`;
  return (tab==='insumos'?`<section class="abas-cabecera abas-cab-ins">${ENVASES.map(tarjeta).join('')}</section>`:`<section class="abas-cabecera abas-cab-leche">${silos}</section>`)+barra;
}
const docs=(lista,h)=>lista?.length?`<div class="abas-docs"><small>📄 Ver documentos:</small>${lista.map(d=>`<button type="button" class="abas-doc-btn" data-abas-doc="${h.esc(d.codigo)}">${h.esc(d.codigo)}</button>`).join('')}</div>`:'';
const barraFases=(fases,fase)=>`<div class="abas-fases">${fases.map(([,t],i)=>`<span class="${i<fase?'done':''} ${i===fase?'actual':''}">${i+1}. ${t}</span>`).join('')}</div>`;
// ---------- bloque A: cisternas ----------
export function htmlCisternas(abas,ahora,h){
  const e=h.esc,sim=!!abas.simulacion,todas=cisternasAhora(abas,ahora).filter(c=>sim?(abas.sim_ids||[]).includes(c.id):c.origen!=='SIMULACION');
  const activas=todas.filter(c=>!['RECIBIDA','RECHAZADA','PROGRAMADA'].includes(c.estado)),ultimas=todas.filter(c=>c.estado==='RECIBIDA').slice(-1),prox=todas.filter(c=>c.estado==='PROGRAMADA').slice(0,1);
  const cs=[...activas,...ultimas,...prox];
  if(!cs.length)return '<p class="ef-muted">Sin cisternas en curso.</p>';
  const listas=activas.filter(c=>c.estado==='EN_CALIDAD'&&c.puede_dictaminar).length;
  return cs.map(c=>{
    const pct=c.fase<0?0:Math.round((Math.min(4,c.fase)+(c.fase<4?c.pct_fase/100:0))*25),t=c.tiempos||{};
    const acc=c.estado==='DESCARGANDO'&&sim?`<div class="abas-acc"><span class="abas-llenado">🥛 Llenando silos: ${fmt(c.litros_descargados||0)} de ${fmt(c.litros)} L</span>${h.button(`⏩ Adelantar al fin del llenado (${String(t.fin_descarga||'').slice(11,16)})`,`data-abas-hasta="${e(new Date(Date.parse(String(t.fin_descarga).slice(0,19)+'Z')+60000).toISOString().slice(0,16))}"`,'outline sm')}</div>`
      :c.estado==='RECIBIDA'&&sim&&!c.cerrada_sim?`<div class="abas-acc">${h.button('✅ Cerrar recepción conforme','data-abas="cerrar_cisterna" data-cis="'+e(c.id)+'"','primary sm')}</div>`
      :c.estado==='RECIBIDA'&&sim?'<p class="ef-muted">✅ Recepción cerrada · liquidación en Finanzas.</p>'
      :c.estado==='EN_CALIDAD'?(!sim?'<p class="ef-muted">Calidad la verifica automáticamente (operación diaria).</p>':c.puede_dictaminar?`<div class="abas-acc"><label>Litros medidos<input type="number" data-litros-cis="${e(c.id)}" value="${c.litros}" min="1" max="${c.litros}" style="width:110px"></label>${h.button('✅ Calidad y cantidad conformes','data-abas="dictamen" data-aprobar="1" data-cis="'+e(c.id)+'"','primary sm')}<input data-motivo-cis="${e(c.id)}" placeholder="Motivo: acidez, antibióticos…" maxlength="120">${h.button('❌ Rechazar cisterna','data-abas="dictamen" data-cis="'+e(c.id)+'"','danger sm')}</div>`:'<p class="ef-muted">Toma de muestra y análisis en curso (15 min).</p>'):'';
    const an=c.analisis&&c.fase>=2?`<p class="ef-muted">Muestra: ${c.analisis.temperatura_c.toFixed(1)} °C · acidez ${c.analisis.acidez_d.toFixed(1)} °D · densidad ${c.analisis.densidad.toFixed(3)} · alcohol ${e(c.analisis.alcohol)} · antibióticos ${e(c.analisis.antibioticos)}</p>`:'';
    return `<article id="abas-${e(c.id)}" class="abas-card ${c.estado==='EN_CALIDAD'?'destacada':''} ${abas.foco===c.id?'abas-foco':''}"><div class="abas-card-head"><b>🚛 ${e(c.id)}</b><span>${e(c.cal.nombre)} → Planta Huachipa · placa ${e(c.placa)}</span>${h.badge(c.texto,c.estado==='RECHAZADA'||c.estado==='SUSPENDIDA'?'error':c.estado==='RECIBIDA'?'success':c.estado==='EN_CALIDAD'?'warn':'info')}</div>
      <div class="abas-datos"><span><small>Litros</small>${fmt(c.litros)} L</span><span><small>Temperatura</small>${String((c.temp||3.8).toFixed(1)).replace('.',',')} °C</span><span><small>Sale del CAL</small>${fh(t.salida_cal)}</span><span><small>En ruta</small>${fmtMin(t.ruta_min)}</span><span><small>Llega a plataforma</small>${fh(t.llegada_muelle)}</span></div>
      ${barraFases(FASES_CIS,c.fase)}<div class="wms-mini grande"><i style="width:${pct}%"></i></div><small>${pct} % del ciclo · calidad ${MIN_CALIDAD} min · descarga ${MIN_DESCARGA} min${t.fin_descarga?` · fin ${fh(t.fin_descarga)}`:''}</small>${an}${acc}${docs(c.documentos,h)}</article>`;}).join('');
}
// ---------- bloque B: órdenes de compra ----------
function tarjetasOC(abas,ahora,h){
  const e=h.esc,sim=!!abas.simulacion,todas=ocsAhora(abas,ahora).filter(o=>sim?enSim(abas,o):o.origen!=='SIMULACION');
  const orden=o=>({EN_MUELLE:0,RECIBIDA:1,RECIBIDA_PARCIAL:1,PENDIENTE_APROBACION:o.programada?5:2,ESPERANDO_ACEPTACION:3,ESPERANDO_ADELANTO:3,EN_RECEPCION:3,DESCARGA_ALM:3,EN_TRANSITO:4}[o.estado]??9);
  const mia=o=>['SIMULACION','MANUAL'].includes(o.origen);
  const ocs=todas.filter(o=>!['PAGADA','RECHAZADA'].includes(o.estado)&&(o.estado!=='PENDIENTE_PAGO'||mia(o))).sort((a,b)=>orden(a)-orden(b)||String(a.llegada||a.aprobada_sim||'').localeCompare(String(b.llegada||b.aprobada_sim||''))).slice(0,8);
  if(!ocs.length)return `<p class="ef-muted">${sim?'Sin órdenes por verificar.':'Sin órdenes de compra abiertas.'}</p>`;
  return ocs.map(o=>{const i=delOC(o),[t,c]=ESTADO_OC[o.estado]||[o.estado,'neutral'],tt=o.tiempos||{};let acc='';
    if(!mia(o))acc='';
    else if(o.estado==='PENDIENTE_APROBACION'&&!o.programada)acc=h.button('Aprobar (Valeria)','data-abas="aprobar_oc" data-oc="'+e(o.id_oc)+'"','primary sm')+h.button('Rechazar','data-abas="rechazar_oc" data-oc="'+e(o.id_oc)+'"','outline sm');
    else if(o.estado==='EN_MUELLE')acc=`<details class="abas-form" ${abas.foco===o.id_oc?'open':''}><summary class="btn primary sm">📦 Verificar cantidad recibida</summary><div class="abas-form-body"><small>Héctor Ramírez (ALM-MP) e Ing. Raúl Medina (calidad)</small>
      <label>Unidades conformes<input type="number" data-conf="${e(o.id_oc)}" value="${o.cantidad}" min="0" max="${o.cantidad}"></label><label>Dañadas / faltantes<input type="number" data-dan="${e(o.id_oc)}" value="0" min="0"></label>
      <label class="ancho">Observación<input data-inc="${e(o.id_oc)}" placeholder="Ej. 200 cajas aplastadas en el pallet 3" maxlength="200"></label>
      <p class="ef-muted">Verificación 45 min + descarga 30 min; luego lo conforme suma al stock. Si hay dañadas/faltantes se emite NC-PROV-${e(o.id_oc)}.</p>${h.button('Confirmar recepción','data-abas="recibir_oc" data-oc="'+e(o.id_oc)+'"','primary sm')}</div></details>`;
    else if(['RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado))acc=`<div class="abas-factura"><span>${o.factura?`Factura ${e(o.factura)} del proveedor aprobada en el cotejo.`:`Esperando la factura del proveedor (cotejo a 3 vías: ${fmt(o.conformes)} conformes × S/ ${i.precio.toFixed(2)} + 18 % IGV = <b>${S(o.neto_cent)}</b>)`}</span></div>`;
    else if(o.estado==='ESPERANDO_ADELANTO')acc=h.button('💳 Pagar adelanto y confirmar (contado)','data-abas="pagar_contado" data-oc="'+e(o.id_oc)+'"','primary sm');
    else if(o.estado==='EN_TRANSITO')acc=h.button(`⏩ Adelantar hasta la llegada (${String(o.llegada).slice(11,16)})`,`data-abas-hasta="${e(new Date(Date.parse(String(o.llegada).slice(0,19)+'Z')+120000).toISOString().slice(0,16))}"`,'outline sm');
    else if(o.estado==='ESPERANDO_ACEPTACION')acc='<span class="ef-muted">El proveedor la está aceptando…</span>';
    else if(o.estado==='PENDIENTE_PAGO')acc=(i.dias>0?`<span class="ef-muted">Crédito · vence ${e(o.vencimiento||'')}: queda pendiente en Finanzas.</span>${h.button('Ver en Finanzas →','data-view="cxp"','outline sm')}`:h.button('💳 Pagar y confirmar (contado)','data-abas="pagar_contado" data-oc="'+e(o.id_oc)+'"','primary sm'));
    const tiempos=tt.salida_origen?`<div class="abas-datos"><span><small>Sale de</small>${e(o.origen_prov?.lugar||'')} ${fh(tt.salida_origen)}</span><span><small>En ruta</small>${fmtMin(tt.ruta_min)}</span><span><small>Llega a muelle</small>${fh(tt.llegada_muelle)}</span><span><small>Verificación</small>${tt.inspeccion_min} min</span><span><small>Descarga</small>${tt.descarga_min} min</span></div>`:'';
    const pct=o.estado==='EN_TRANSITO'||o.estado==='EN_RECEPCION'||o.estado==='DESCARGA_ALM'?`<div class="wms-mini grande"><i style="width:${o.pct}%"></i></div><small>${o.pct} % · ${e(o.texto)}</small>`:`<small>${e(o.texto)} · ${o.origen==='PROGRAMA'?'entrega diaria programada':o.origen==='MRP'?'propuesta MRP':o.origen==='SIMULACION'?'stock bajo · simulación':'OC propia'} · ${S(o.total_cent)}</small>`;
    return `<article id="abas-${e(o.id_oc)}" class="abas-card ${['EN_MUELLE','RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado)?'destacada':''} ${abas.foco===o.id_oc?'abas-foco':''}"><div class="abas-card-head"><b>📦 ${e(o.id_oc)}</b><span>${e(i.corto)} · ${fmt(o.cantidad)} ${i.unidad} · ${e(i.proveedor)}</span>${h.badge(t,c)}</div>
      ${tiempos}${barraFases(FASES_OC,Math.min(3,o.fase))}${pct}${acc?`<div class="abas-acc">${acc}</div>`:''}${docs(o.documentos,h)}</article>`;}).join('');
}
// ---------- visor de documentos ----------
export function htmlDocumento(abas,codigo,ahora,h){
  const e=h.esc,cod=String(codigo),fila=(a,b)=>`<tr><th>${e(a)}</th><td>${b}</td></tr>`;
  const cab=(tit,num,fecha)=>`<div class="abas-docum"><header><div><b>LECHE GLORIA S.A.</b><small>Planta Huachipa · ${e(PLANTA_HUACHIPA.dir)} · documento de demostración académica</small></div><div class="abas-docum-num"><small>${e(tit)}</small><b>${e(num)}</b><span>${fh(fecha)}</span></div></header>`;
  const firmas=(...f)=>`<div class="abas-firmas">${f.map(x=>`<div><i></i><small>${e(x)}</small></div>`).join('')}</div></div>`;
  const ocId=(cod.match(/OC-\d{4}-\d{3}/)||[])[0],cisId=(cod.match(/CIS-[A-Z0-9-]+$/)||[])[0];
  const oc=ocId&&ocsAhora(abas,ahora).find(o=>o.id_oc===ocId),c=cisId&&cisternasAhora(abas,ahora).find(x=>x.id===cisId);
  let html='<p>Documento no encontrado a esta hora.</p>';
  if(oc){const i=delOC(oc),base=Math.round(i.precio*oc.cantidad*100),fecha=(oc.documentos.find(d=>d.codigo===cod)||{}).fecha;
    if(cod===oc.id_oc)html=cab('ORDEN DE COMPRA',cod,oc.creada_sim)+`<table class="abas-doc-tabla">${fila('Proveedor',e(i.proveedor))}${fila('Material',`${e(i.nombre)} (${e(oc.insumo)})`)}${fila('Cantidad',`${fmt(oc.cantidad)} ${i.unidad}`)}${fila('Precio unitario',`S/ ${i.precio.toFixed(2)} sin IGV`)}${fila('Subtotal',S(base))}${fila('IGV 18 %',S(oc.total_cent-base))}${fila('Total',`<b>${S(oc.total_cent)}</b>`)}${fila('Condición',e(i.condicion))}${fila('Entrega','Muelle ALM-MP, Planta Huachipa')}${fila('Estado',e(oc.texto))}</table>`+firmas('Valeria Soto · Jefa de Planeamiento MRP y Compras',oc.origen==='PROGRAMA'?'Pedido abierto (programa diario)':'Generada por '+oc.origen);
    else if(cod.startsWith('REC-'))html=cab('ACTA DE RECEPCIÓN Y VERIFICACIÓN',cod,fecha)+`<table class="abas-doc-tabla">${fila('Orden',e(oc.id_oc))}${fila('Proveedor',e(i.proveedor))}${fila('Cantidad pedida',`${fmt(oc.cantidad)} ${i.unidad}`)}${fila('Conformes',`${fmt(oc.conformes)} ${i.unidad}`)}${fila('Dañadas / faltantes',`${fmt(oc.danadas||0)} ${i.unidad}`)}${fila('Observación',e(oc.incidente||'Sin observaciones'))}${fila('Muelle','ALM-MP')}</table>`+firmas('Héctor Ramírez · Almacenero ALM-MP','Ing. Raúl Medina · Calidad de materia prima');
    else if(cod.startsWith('NC-PROV-'))html=cab('NOTA DE RECLAMO AL PROVEEDOR',cod,fecha)+`<table class="abas-doc-tabla">${fila('Proveedor',e(i.proveedor))}${fila('Orden',e(oc.id_oc))}${fila('Material observado',`${fmt(oc.danadas)} ${i.unidad} de ${e(i.nombre)}`)}${fila('Motivo',e(oc.incidente||'Material dañado o faltante'))}${fila('Valor sin IGV',S(Math.round(i.precio*oc.danadas*100)))}${fila('Importe con IGV a descontar',`<b>${S(oc.descuento_cent)}</b>`)}</table>`+firmas('Héctor Ramírez · Almacenero ALM-MP','Valeria Soto · Compras');
    else if(cod.startsWith('CXP-')){const cx=(abas.cxp||[]).find(x=>x.id===cod);html=cab('CUENTA POR PAGAR',cod,fecha)+`<table class="abas-doc-tabla">${fila('Proveedor',e(i.proveedor))}${fila('Factura',e(oc.factura||'—'))}${fila('Monto original de la OC',S(oc.total_cent))}${fila('Descuento por nota de reclamo',oc.descuento_cent?'− '+S(oc.descuento_cent):'—')}${fila('Neto a pagar',`<b>${S(oc.neto_cent)}</b>`)}${fila('Abonos',S(oc.pagado_cent))}${fila('Saldo pendiente',`<b>${S(cx?.saldo_cent??oc.saldo_cent)}</b>`)}${fila('Condición / vence',`${e(i.condicion)} · ${e(oc.vencimiento||'—')}`)}</table>`+firmas('Agente de Finanzas (cruce de 3 vías)','Tesorería');}
  }else if(c){const fecha=(c.documentos.find(d=>d.codigo===cod)||{}).fecha;
    if(cod.startsWith('GRA-'))html=cab('GUÍA DE REMISIÓN DE ACOPIO',cod,fecha)+`<table class="abas-doc-tabla">${fila('Punto de partida',`${e(c.cal.nombre)} · ${e(c.cal.dir)}`)}${fila('Punto de llegada',`${e(PLANTA_HUACHIPA.nombre)} · ${e(PLANTA_HUACHIPA.dir)}`)}${fila('Transportista','Raciemsa · cisterna isotérmica placa '+e(c.placa))}${fila('Producto','Leche fresca cruda refrigerada (no pasteurizada)')}${fila('Cantidad',`${fmt(c.litros)} L`)}${fila('Temperatura de carga','3,8 °C')}${fila('Salida del CAL',fh(c.tiempos?.salida_cal))}</table>`+firmas('Jefe de CAL','Conductor Raciemsa');
    else if(cod.startsWith('TRL-'))html=cab('TICKET DE RECEPCIÓN DE LECHE',cod,fecha)+`<table class="abas-doc-tabla">${fila('Cisterna',`${e(c.id)} · placa ${e(c.placa)}`)}${fila('Origen',e(c.cal.nombre))}${fila('Litros recibidos',`<b>${fmt(c.litros)} L</b> → silos MP-01/03/05/07`)}${c.analisis?fila('Análisis de plataforma',`${c.analisis.temperatura_c.toFixed(1)} °C · acidez ${c.analisis.acidez_d.toFixed(1)} °D · densidad ${c.analisis.densidad.toFixed(3)} · alcohol ${e(c.analisis.alcohol)} · antibióticos ${e(c.analisis.antibioticos)}`):''}${fila('Dictamen',`Aprobada ${fh(c.dictamen_sim)}`)}${fila('Fin de descarga',fh(c.tiempos?.fin_descarga))}${fila('Liquidación',`${fmt(c.litros)} L × S/ 1,35 = <b>${S(totalCent('INS-LECHE',c.litros))}</b> (exonerado de IGV)`)}</table>`+firmas('Ing. Raúl Medina · Calidad de materia prima','Operador de silos');
    else if(cod.startsWith('CXP-TRL-')){const cx=(abas.cxp||[]).find(x=>x.id===cod);html=cab('LIQUIDACIÓN DE LECHE · CUENTA POR PAGAR',cod,fecha)+`<table class="abas-doc-tabla">${fila('Centro de acopio',e(c.cal.nombre))}${fila('Litros',`${fmt(c.litros)} L × S/ 1,35`)}${fila('Total (exonerado de IGV)',`<b>${S(totalCent('INS-LECHE',c.litros))}</b>`)}${fila('Abonos',S(cx?.pagado_cent||0))}${fila('Saldo',`<b>${S(cx?.saldo_cent??totalCent('INS-LECHE',c.litros))}</b>`)}${fila('Condición',e(INSUMOS['INS-LECHE'].condicion))}</table>`+firmas('Agente de Finanzas','Tesorería');}
  }
  return `<header class="wms-modal-head"><div><small>📄 VISOR DE DOCUMENTOS</small><h2>${e(cod)}</h2></div><button class="btn outline sm" data-abas-cerrar>Cerrar</button></header>${html}`;
}

function detalle(abas,ahora,h,abierto){
  const e=h.esc,ocs=ocsAhora(abas,ahora),cs=cisternasAhora(abas,ahora);
  const filas=ocs.map(o=>`<tr><td><b>${e(o.id_oc)}</b><br><small>${o.origen}</small></td><td>${e(INSUMOS[o.insumo].nombre)}<br><small>${e(INSUMOS[o.insumo].proveedor)}</small></td><td>${fmt(o.cantidad)}</td><td>${o.conformes??'—'}</td><td>${o.danadas?`${o.danadas}<br><small>${e(o.incidente||'')}</small>`:'—'}</td><td>${e(INSUMOS[o.insumo].condicion)}</td><td>${S(o.total_cent)}${o.descuento_cent?`<br><small>− ${S(o.descuento_cent)} NC-PROV</small>`:''}</td><td>${S(o.pagado_cent)}</td><td>${(o.documentos||[]).map(d=>`<span class="abas-doc">${e(d.codigo)}</span>`).join(' ')}</td></tr>`).join('');
  const evs=[...ocs.flatMap(o=>(o.eventos||[]).map(x=>({...x,ref:o.id_oc}))),...cs.flatMap(c=>(c.eventos||[]).map(x=>({...x,ref:c.id})))].sort((a,b)=>b.fecha.localeCompare(a.fecha)).slice(0,20);
  return `<details class="card wms-detalle-pedido" id="abasDetalle" ${abierto?'open':''}><summary>+ Más detalle · pedido vs. llegado, reclamos, condiciones, abonos, documentos y evidencia</summary>
    <h3>Órdenes de compra</h3>${filas?`<div class="table-wrap"><table class="data-table"><thead><tr><th>OC</th><th>Insumo</th><th>Pedido</th><th>Conformes</th><th>Dañadas / faltantes</th><th>Condición</th><th>Importe</th><th>Abonado</th><th>Documentos</th></tr></thead><tbody>${filas}</tbody></table></div>`:'<p class="ef-muted">Sin OC aún.</p>'}
    <h3>Cisternas</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Cisterna</th><th>CAL</th><th>Litros</th><th>Estado</th><th>Documentos</th></tr></thead><tbody>${cs.map(c=>`<tr><td><b>${e(c.id)}</b></td><td>${e(c.cal.nombre)}<br><small>${e(c.cal.dir)}</small></td><td>${fmt(c.litros)}</td><td>${e(c.texto)}${c.motivo?`<br><small>${e(c.motivo)}</small>`:''}</td><td>${c.documentos.map(d=>`<span class="abas-doc">${e(d.codigo)}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>
    <h3>Próximas OP y su requerimiento</h3><ul class="tms-eventos">${(abas.proximas_ops||[]).map(o=>`<li><span>${fh(o.inicio)}</span>${e(o.referencia_pp_pi||o.id_plan)} · ${o.id_producto} · ${o.cajas} cajas → ${Object.entries(BOM_ABAS[o.id_producto]||{}).map(([k,v])=>`${fmt(Math.round(v*o.cajas))} ${INSUMOS[k].unidad} ${k.replace('INS-','')}`).join(' · ')}</li>`).join('')||'<li>Sin OP programadas.</li>'}</ul>
    <h3>Evidencia de operaciones</h3><ul class="tms-eventos">${evs.map(x=>`<li><span>${fh(x.fecha)}</span>${e(x.ref)} · ${e(x.actor)} · ${e(x.accion)}</li>`).join('')||'<li>Sin eventos.</li>'}</ul></details>`;
}
function calendario(abas,h){
  const e=h.esc,filas=abas.calendario||[];
  const dia=iso=>new Date(String(iso).slice(0,10)+'T12:00:00Z').toLocaleDateString('es-PE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
  return `<section class="card ef-panel abas-cal"><h2>📅 Calendario de recepciones y llegadas (próximos 7 días)</h2><p class="ef-muted">Toca una fila para ver su seguimiento paso a paso. Las filas en cursiva son proyecciones (OC por aprobar o cisternas que despachará el MRP).</p>
    ${filas.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>ETA</th><th>Código</th><th>Proveedor / CAL</th><th>Material y cantidad</th><th>Destino</th><th>Estado</th></tr></thead><tbody>${filas.map(f=>`<tr class="abas-fila ${f.estimada?'estimada':''}" data-abas-seg="${e(f.codigo)}"><td><b>${e(dia(f.eta))}</b> ${e(String(f.eta).slice(11,16))}</td><td>${f.tipo==='CIS'?'🚛':'📦'} ${e(f.codigo)}</td><td>${e(f.origen)}</td><td>${e(f.material)}</td><td>${e(f.destino)}</td><td>${h.badge(f.estado+(f.pct!==undefined?` · ${f.pct} %`:''),f.estimada?'neutral':/muelle|plataforma/i.test(f.estado)?'warn':'info')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="ef-muted">Sin llegadas en los próximos 7 días.</p>'}</section>`;
}
// Seguimiento paso a paso de una OC o cisterna (se abre desde el calendario).
export function htmlSeguimiento(abas,codigo,ahora,h){
  const e=h.esc,id=String(codigo).replace(/ \(MRP\)$/,''),oc=ocsAhora(abas,ahora).find(o=>o.id_oc===id),c=cisternasAhora(abas,ahora).find(x=>x.id===id);
  const paso=(t,hecho,actual,det='')=>`<li class="${hecho?'done':''} ${actual?'actual':''}"><b>${e(t)}</b>${det?`<span>${det}</span>`:''}</li>`;
  let cuerpo;
  if(oc){const i=delOC(oc),orden=['PENDIENTE_APROBACION','ESPERANDO_ACEPTACION','ESPERANDO_ADELANTO','EN_TRANSITO','EN_MUELLE','EN_RECEPCION','RECIBIDA','PENDIENTE_PAGO','PAGADA'],k=orden.indexOf(oc.estado==='RECIBIDA_PARCIAL'?'RECIBIDA':oc.estado);
    cuerpo=`<p>${e(i.nombre)} · ${fmt(oc.cantidad)} ${i.unidad} · ${e(i.proveedor)} · ${e(i.condicion)}</p><ol class="abas-pasos">
      ${paso('Propuesta (MRP o manual)',true,k===0,fh(oc.creada_sim))}${paso('Aprobación de Compras (Valeria Soto)',k>0,false,oc.aprobada_sim?fh(oc.aprobada_sim):'')}
      ${i.adelanto?paso('Adelanto 50 % pagado por Finanzas',k>1,k===1,oc.adelanto_cent?S(oc.adelanto_cent):''):''}
      ${paso(`Tránsito del proveedor (${i.plazo_h} h)`,k>2,k===2,oc.llegada?`llega ${fh(oc.llegada)}${oc.pct!==undefined&&k===2?' · '+oc.pct+' %':''}`:'')}
      ${paso('En muelle ALM-MP',k>3,k===3)}${paso('Recepción física y calidad (45 min · Héctor y Raúl)',k>4,k===4,oc.conformes!=null?`${fmt(oc.conformes)} conformes · ${fmt(oc.danadas||0)} dañadas/faltantes${oc.danadas?' · NC-PROV-'+e(oc.id_oc):''}`:'')}
      ${paso('Factura validada (cruce de 3 vías) → CxP',k>5,k===5,oc.factura?`${e(oc.factura)} · ${S(oc.neto_cent)}`:'')}${paso('Pago en Finanzas',k>6,k===6,oc.pagado_cent?`abonado ${S(oc.pagado_cent)}`:'')}</ol>`;
    cuerpo+=`<h3>Evidencia</h3><ul class="tms-eventos">${(oc.eventos||[]).map(x=>`<li><span>${fh(x.fecha)}</span>${e(x.actor)} · ${e(x.accion)}</li>`).join('')||'<li>Sin eventos.</li>'}</ul>`;}
  else if(c){cuerpo=`<p>${e(c.cal.nombre)} (${e(c.cal.dir)}) → Planta Huachipa · ${fmt(c.litros)} L</p><ol class="abas-pasos">
      ${paso('Llenado y enfriamiento en CAL (30 min) · GRA-'+c.id,c.fase>0,c.fase===0,fh(c.despacho_sim))}${paso(`Tránsito a Planta Huachipa (${c.cal.km} km)`,c.fase>1,c.fase===1,`ETA ${fh(c.llegada)}`)}
      ${paso('Calidad en plataforma (≤ 4 °C, acidez 14–18 °D, densidad, alcohol, antibióticos)',c.fase>2,c.fase===2,c.analisis?`${c.analisis.temperatura_c.toFixed(1)} °C · ${c.analisis.acidez_d.toFixed(1)} °D · ${e(c.analisis.antibioticos)}`:'')}
      ${paso('Trasvase a silos MP-* (35 min)',c.fase>3,c.fase===3,c.litros_descargados?fmt(c.litros_descargados)+' L':'')}${paso('TRL-'+c.id+' y liquidación a Finanzas (CXP-TRL)',c.fase>=4,false,c.estado==='RECHAZADA'?'Rechazada: '+e(c.motivo||''):'')}</ol>
      <h3>Evidencia</h3><ul class="tms-eventos">${(c.eventos||[]).map(x=>`<li><span>${fh(x.fecha)}</span>${e(x.actor)} · ${e(x.accion)}</li>`).join('')||'<li>Sin eventos.</li>'}</ul>`;}
  else cuerpo=`<p>Llegada proyectada por el MRP: aún no existe. Se crea automáticamente cuando el inventario proyectado lo requiera (o la creas tú con «+ Nueva OC manual» / «Programar cisterna»).</p>`;
  return `<header class="wms-modal-head"><div><small>MÁS DETALLE · SEGUIMIENTO</small><h2>${e(codigo)}</h2></div><button class="btn outline sm" data-abas-cerrar>Cerrar</button></header>${cuerpo}`;
}
// Kardex valorizado de insumos: saldo, costo promedio y movimientos (entradas a precio de OC, salidas a costo promedio).
export function htmlKardex(abas,h){
  const e=h.esc,K=abas?.kardex;if(!K)return '';
  const s2=n=>'S/ '+Number(n||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
  const c4=n=>Number(n||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:4});
  const total=Object.values(K).reduce((a,x)=>a+x.saldo_valor,0);
  const bloques=Object.values(K).map(x=>`<details class="abas-kardex"><summary><b>${e(x.nombre)}</b> · saldo ${fmt(x.saldo_cant)} ${e(x.unidad)} · costo promedio S/ ${c4(x.cpp)} · valor ${s2(x.saldo_valor)}</summary>
    <div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Documento</th><th>Cant.</th><th>Costo unit.</th><th>Valor</th><th>Saldo cant.</th><th>Saldo valor</th><th>Costo prom.</th></tr></thead><tbody>${x.movimientos.map(m=>`<tr><td>${fh(m.fecha)}</td><td>${{INICIAL:'Saldo inicial',ENTRADA:'Entrada (OC)',SALIDA:'Salida (producción)',AJUSTE:'Ajuste de inventario'}[m.tipo]}</td><td>${e(m.ref)}${m.detalle?`<br><small class="ef-muted">${e(m.detalle)}</small>`:''}</td><td>${m.tipo==='SALIDA'?'−':''}${fmt(m.cant)}${m.faltante?` <small class="ef-muted">(faltaron ${fmt(m.faltante)})</small>`:''}</td><td>${c4(m.cu)}</td><td>${s2(m.valor)}</td><td>${fmt(m.saldo_cant)}</td><td>${s2(m.saldo_valor)}</td><td>${c4(m.cpp)}</td></tr>`).join('')}</tbody></table></div></details>`).join('');
  return `<section class="card ef-panel"><h2>Kardex valorizado de insumos <small>(ALM-MP · envases y aditivos)</small></h2><p class="ef-muted">Valor total en almacén: <b>${s2(total)}</b> (sin IGV). Las entradas entran al precio de la OC (el del proveedor elegido) y las salidas a producción salen al costo promedio ponderado. La leche se controla por litros en los silos.</p>${bloques}
    ${abas.historico?'':`<form class="abas-ajuste" id="abasAjusteForm"><b>Ajuste de inventario</b>
      <select name="insumo" aria-label="Insumo">${Object.values(K).map(x=>`<option value="${e(x.insumo)}">${e(x.nombre)}</option>`).join('')}</select>
      <select name="motivo" aria-label="Motivo"><option value="MERMA">Merma</option><option value="CONTEO">Conteo físico (+/−)</option><option value="DEVOLUCION">Devolución al proveedor</option></select>
      <input name="cantidad" type="number" step="1" required placeholder="Cantidad" aria-label="Cantidad">
      <input name="nota" maxlength="120" placeholder="Nota (opcional)" aria-label="Nota">
      <button class="btn small primary" type="submit">Registrar ajuste</button></form>
      <p class="ef-muted">Merma y devolución restan; el conteo físico acepta cantidades positivas o negativas. Sale al costo promedio y deja un asiento (65 / 25).</p>`}</section>`;
}
export function vistaAbas(abas,h,ui={}){
  const e=h.esc,tab=ui.tab==='insumos'?'insumos':'leche';
  const head=h.head('▤','Abastecimiento','Leche cruda de los centros de acopio y otros insumos de proveedores externos · Planta Huachipa');
  if(ui.error)return head+`<div class="notice error">${e(ui.error)}</div>`;
  if(!abas||abas.sin_iniciar)return head+'<div class="loader"><div class="spin"></div><p>Cargando abastecimiento…</p></div>';
  const hist=abas.historico?`<div class="wms-historico" style="margin-bottom:12px"><b>Modo histórico · ${fh(ui.ahora)}</b> Se ocultan cisternas, OC, recepciones, reclamos, facturas y pagos posteriores. Vuelve al presente simulado (control de fecha/hora en Almacén) para operar.</div>`:'';
  const chat=`<section class="card ef-panel ef-wms-chat"><h2>Chat SIE · Abastecimiento</h2><p class="ef-muted">Valeria Soto (compras) · Héctor Ramírez (ALM-MP) · Ing. Raúl Medina (calidad de MP)</p><div class="chat-messages">${[{rol:'agente',texto:'Hola. Pregúntame «¿Cómo va el abastecimiento?», «Ver fórmulas», «Aprobar OC-2026-001», «Consolidar compras», «Aprobar cisterna CIS-001», «Recibir OC-2026-001: 9500 conformes, 500 dañadas» o «¿Cómo va la factura de OC-2026-001?».'},...(abas.chat||[])].map(m=>`<div class="chat-row ${m.rol==='usuario'?'client':''}">${m.rol==='usuario'?'':'<div class="avatar">A</div>'}<div class="bubble">${e(m.texto)}</div></div>`).join('')}</div>
    ${abas.pendiente_chat?`<div class="notice warn chat-pend"><b>Esperando tu confirmación:</b> ${abas.pendiente_chat.length} acción(es) propuesta(s) en el chat.</div>`:''}${chipsHtml(abas.sugerencias||['¿Cómo va el abastecimiento?','Ver fórmulas'],'data-abas-msg',h,{destino:'#abasChatForm textarea'})}<form class="composer" id="abasChatForm"><textarea name="mensaje" required maxlength="500" aria-label="Mensaje de abastecimiento" placeholder="Ej. Aprobar cisterna CIS-001"></textarea><button type="submit" aria-label="Enviar">➤</button></form></section>`;
  const banner=abas.simulacion?`<div class="flujo-ahora card abas-sim"><b>🧪 Modo simulación</b><span>${tab==='insumos'?'2 órdenes de compra de los insumos más bajos esperan que verifiques la cantidad. Luego se registra la factura, la cuenta por pagar y, si es al contado, el pago.':'4 cisternas en etapas distintas. Verifica calidad y cantidad en plataforma, mira cómo se llenan los silos y cierra la recepción.'} Usa ⏭ Siguiente acción para avanzar.</span></div>`
    :`<div class="flujo-ahora card abas-sim"><b>⚙️ Operación automática</b><span>${tab==='insumos'?'Las OC automáticas se emiten, reciben y pagan solas. Puedes generar tu propia OC con «+ Nueva OC».':'Las cisternas llegan solas, Calidad las aprueba y se descargan a los silos; Producción consume todo el día.'} Pulsa <b>🧪 Simulación</b> para probar el proceso tú mismo.</span></div>`;
  const mapa=`<section class="card tms-mapa-card"><div class="tms-incidentes"><small>${tab==='insumos'?'📍 UBICACIÓN DE LOS PROVEEDORES DE INSUMOS':'🚛 CISTERNAS DE LECHE EN VIVO · CAL → PLANTA HUACHIPA'}</small></div><div id="abasMapaHost" class="tms-mapa-host"></div></section>`;
  const lista=tab==='insumos'?`<section class="card ef-panel"><h2>Órdenes de compra <small>${abas.simulacion?'(simulación y propias)':'(automáticas y propias)'}</small></h2><div id="abasOCs">${tarjetasOC(abas,ui.ahora,h)}</div></section>`
    :`<section class="card ef-panel"><h2>Cisternas de leche cruda <small>${abas.simulacion?'(simulación)':'(automático)'}</small></h2><div id="abasCisternas">${htmlCisternas(abas,ui.ahora,h)}</div></section>`;
  const mas=tab==='insumos'?`<details class="card wms-detalle-pedido"><summary>Más detalle · kardex valorizado, calendario y evidencia</summary>${htmlKardex(abas,h)}${calendario(abas,h)}${detalle(abas,ui.ahora,h,ui.detalle)}</details>`
    :`<details class="card wms-detalle-pedido"><summary>Más detalle · calendario de llegadas y evidencia</summary>${calendario(abas,h)}</details>`;
  const secciones=`<div class="abas-secciones"><button type="button" class="${tab==='leche'?'sel':''}" data-abas-tab="leche"><b>🥛 Leche cruda</b><small>Centros de acopio → silos de planta</small></button><button type="button" class="${tab==='insumos'?'sel':''}" data-abas-tab="insumos"><b>📦 Otros insumos</b><small>Envases y aditivos de proveedores externos</small></button></div>`;
  return head+hist+secciones+banner+cabecera(abas,h,tab)+`<div class="abas-grid">${mapa}<div class="abas-col">${lista}</div></div>${mas}${chat}<dialog class="wms-modal" id="abasModal"></dialog>`;
}
// Mantenimiento → red nacional de centros de acopio: equipos críticos, OT preventivas/correctivas y bloqueo de despachos.
export function htmlRedCAL(abas,h){
  const e=h.esc;
  if(!abas||abas.sin_iniciar)return '';
  const red=abas.red_cal||[],hist=abas.historico;
  return `<section class="card ef-panel abas-redcal"><h2>❄️ Mantenimiento Centros de Acopio (Red Nacional)</h2>
    <p class="ef-muted">Un mantenimiento en un CAL que abastece a Planta Huachipa <b>bloquea el despacho de nuevas cisternas</b> desde ese centro hasta que Mantenimiento cierre la OT (OT-PM-CAL). Preventivo semanal 01:00–03:00.</p>
    <div class="abas-redcal-grid">${red.map(c=>{const ot=c.ot_activa,cor=(c.ots||[]).filter(o=>o.tipo==='CORRECTIVO'&&!o.fin);
      return `<article class="abas-cal-card ${ot?'bloqueado':''}"><header><b>${e(c.nombre)}</b><span class="abas-tag ${c.huachipa?'huachipa':'otra'}">${c.huachipa?'Abastece a Planta Huachipa':'Destino: '+e(c.planta)}</span></header>
        <small>${e(c.dir)}</small>
        <ul class="abas-equipos">${(c.equipos||[]).map(q=>`<li>${ot&&ot.equipo===q?'🔧':'✅'} ${e(q)}</li>`).join('')}</ul>
        ${ot?`<div class="notice warn"><b>${e(ot.id)}</b> · ${e(ot.equipo)} · ${e(ot.descripcion||'')}${c.huachipa?'<br>⛔ Despachos de cisternas bloqueados':''}</div>`:'<p class="abas-ok">🟢 Operativo · despachos habilitados</p>'}
        ${cor.map(o=>`<div class="abas-acc">${h.button(`Cerrar ${e(o.id)}`,`data-abas="ot_cerrar" data-ot="${e(o.id)}"`,'primary sm')}</div>`).join('')}
        ${hist?'':`<details class="abas-form"><summary class="btn outline sm">🔧 Abrir OT correctiva</summary><div class="abas-form-body"><label>Equipo<select data-ot-equipo="${e(c.id)}">${(c.equipos||[]).map(q=>`<option>${e(q)}</option>`).join('')}</select></label><label class="ancho">Descripción<input data-ot-desc="${e(c.id)}" placeholder="Ej. compresor del tanque no enfría" maxlength="160"></label>${h.button('Abrir OT','data-abas="ot_abrir" data-cal="'+e(c.id)+'"','danger sm')}</div></details>`}
      </article>`;}).join('')}</div></section>`;
}

// Siguiente acción MANUAL de abastecimiento (lo que espera al usuario): verificar una cisterna, aprobar/recibir/pagar una OC
// propia o de la simulación. Si hay que esperar, indica hasta qué hora adelantar el reloj.
export function siguienteAbas(abas,ahora,tab='leche'){
  if(!abas||abas.sin_iniciar)return null;
  const sim=!!abas.simulacion,mas=(iso,m)=>new Date(Date.parse(String(iso).slice(0,19)+'Z')+m*60000).toISOString().slice(0,16);
  const cs=sim?cisternasAhora(abas,ahora).filter(c=>(abas.sim_ids||[]).includes(c.id)):[];
  const ocs=ocsAhora(abas,ahora).filter(o=>sim?enSim(abas,o):o.origen==='MANUAL');
  const acc=[];
  for(const c of cs){
    if(c.estado==='EN_CALIDAD'&&c.puede_dictaminar)acc.push({tipo:'foco',id:c.id,t:0,texto:`Verifica la calidad de la cisterna ${c.id} y apruébala.`});
    else if(c.estado==='DESCARGANDO'&&c.tiempos?.fin_descarga)acc.push({tipo:'reloj',hasta:mas(c.tiempos.fin_descarga,1),t:1,texto:`${c.id}: los silos terminan de llenarse a las ${String(c.tiempos.fin_descarga).slice(11,16)}.`});
    else if(c.estado==='RECIBIDA'&&!c.cerrada_sim)acc.push({tipo:'foco',id:c.id,t:0,texto:`${c.id} ya llenó los silos: cierra la recepción conforme.`});
    else if(c.estado==='EN_CALIDAD')acc.push({tipo:'reloj',hasta:mas(c.llegada,16),t:1,texto:`${c.id}: el análisis de plataforma termina a las ${mas(c.llegada,16).slice(11,16)}.`});
    else if(['LLENADO','TRANSITO'].includes(c.estado))acc.push({tipo:'reloj',hasta:mas(c.llegada,16),t:2,texto:`${c.id} llega a plataforma a las ${String(c.llegada).slice(11,16)}; luego la verificas.`});}
  const accCis=acc.length;
  for(const o of ocs){
    if(o.estado==='PENDIENTE_APROBACION'&&!o.programada)acc.push({tipo:'foco',id:o.id_oc,t:0,texto:`Aprueba la ${o.id_oc}.`});
    else if(o.estado==='EN_MUELLE')acc.push({tipo:'foco',id:o.id_oc,t:0,abrir:true,texto:`Verifica la cantidad recibida de la ${o.id_oc}.`});
    else if(o.estado==='ESPERANDO_ADELANTO')acc.push({tipo:'foco',id:o.id_oc,t:0,texto:`Paga y confirma el adelanto (contado) de la ${o.id_oc}.`});
    else if(o.estado==='PENDIENTE_PAGO'&&!(INSUMOS[o.insumo]?.dias>0))acc.push({tipo:'foco',id:o.id_oc,t:0,texto:`Paga y confirma la ${o.id_oc} (contado).`});
    else if(o.estado==='EN_TRANSITO')acc.push({tipo:'reloj',hasta:mas(o.llegada,2),t:2,texto:`La ${o.id_oc} llega al muelle a las ${String(o.llegada).slice(11,16)}; luego verificas la cantidad.`});
    else if(['EN_RECEPCION','DESCARGA_ALM','RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado)&&o.tiempos?.fin_almacenaje)acc.push({tipo:'reloj',hasta:mas(o.tiempos.fin_almacenaje,2),t:3,texto:`La ${o.id_oc} termina de almacenarse a las ${String(o.tiempos.fin_almacenaje).slice(11,16)}.`});}
  const nc=cs.length;acc.forEach((x,i)=>{x.vista=x.vista||(i<accCis?'compras':'compras_ins');});
  const pref=tab==='insumos'?'compras_ins':'compras';
  acc.sort((a,b)=>((a.vista!==pref)-(b.vista!==pref))||a.t-b.t||String(a.hasta||'').localeCompare(String(b.hasta||'')));
  if(acc.length)return acc[0];
  return sim?{tipo:'fin',texto:'✅ Simulación completa: todo verificado y registrado. Lo que es a crédito queda pendiente en Finanzas hasta su vencimiento. Puedes crear una OC o volver a la operación automática.'}
    :{tipo:'modal',texto:'Todo el abastecimiento avanza solo. Para probarlo tú mismo, crea una OC propia o pulsa 🧪 Simulación.'};
}
