// Orquestador (CEO): título → proceso completo por entregas (dónde está ahora) → pendientes y documentos →
// bitácora ordenada → chat que sabe todo del pedido y de Gloria y puede ejecutar acciones.
import {resumenEntregas,nombrePaso} from './pedido-entregas.js?v=3';
import {htmlDocumentos,trazaDocumental} from './flujo-ui.js?v=7';
import {PLANTA,PESO_CAJA} from './tms-modelo.js?v=2';

const corto=id=>String(id||'').slice(0,8).toUpperCase();
const dm=iso=>{const s=String(iso||'');return s?`${s.slice(8,10)}/${s.slice(5,7)}`:'';};
const hm=iso=>{const s=String(iso||'');return s.length>11?`${dm(s)} ${s.slice(11,16)}`:dm(s);};
const NOM={'PRD-001':'Leche entera UHT (caja)','PRD-002':'Leche evaporada (lata)','PRD-003':'Leche fresca (botella)'};
const AREA=[['Comercial',/comercial|cliente|jefatura comercial|venta/i,'◉'],['Almacén',/almac|wms|picking|sebasti|pedro/i,'▦'],['Calidad',/calidad|qm/i,'🧪'],['Transporte',/transport|tms|conductor|torre/i,'🚚'],
  ['Finanzas',/finanz|tesor|factur|cobr/i,'▤'],['Producción',/produc|mes/i,'🏭'],['Reglas',/regla|erp|orquest/i,'⚙']];
const areaDe=b=>AREA.find(([,r])=>r.test(`${b.agente||''} ${b.rol||''}`))||['Otros',/./,'•'];

// ---------- proceso completo por entregas ----------
function proceso(R,rec,h){
  const e=h.esc;
  const fila=x=>`<div class="orq-ent ${x.estado.toLowerCase()}"><header><b>Entrega ${x.n} de ${R.lista.length}</b><span>${dm(x.fecha)} · ${x.cajas} cajas</span>${h.badge(x.estado==='HECHA'?'Entregada':x.estado==='ACTUAL'?'En curso':'Programada',x.estado==='HECHA'?'success':x.estado==='ACTUAL'?'warn':'neutral')}</header>
    <div class="orq-pasos">${x.pasos.map(p=>`<button type="button" class="orq-paso ${p.estado.toLowerCase()}" data-orq-ir="${e(p.vista)}" data-orq-entrega="${x.n}" title="Ir a ${e(p.t)}"><i>${p.estado==='HECHO'?'✓':p.estado==='ACTUAL'?'📍':p.estado==='FACTURADO'?'🧾':'·'}</i><span>${e(p.t)}</span>${p.hora?`<small>${hm(p.hora)}</small>`:''}</button>`).join('')}</div></div>`;
  const f=R.fase,aqui=f?`<div class="orq-aqui"><b>📍 Ahora: ${f.k==='COMPLETO'?'pedido entregado y pagado':`${f.k==='COBRO'?'cobro del pedido':`entrega ${f.entrega} de ${f.total}`} · ${e(f.t)}`}</b><span>${e(f.texto||'')}${f.espera?` · ⏳ ${e(f.espera.texto)}`:''}</span>${f.k!=='COMPLETO'?h.button('Ir y ubicarme →',`data-orq-ir="${e(f.vista)}" data-orq-entrega="${f.entrega}"`,'primary sm'):''}</div>`:'';
  return `<section class="card ef-panel orq-proceso"><h2>Proceso completo del pedido</h2>${aqui}
    <div class="orq-pre"><span class="hecho">✓ Negociación</span><span class="hecho">✓ Pedido confirmado</span>${(rec.produccion||[]).length?`<span class="${(rec.produccion||[]).every(p=>p.estado==='LIBERADA')?'hecho':'actual'}">${(rec.produccion||[]).every(p=>p.estado==='LIBERADA')?'✓':'🧪'} Producción y Calidad</span>`:''}</div>
    ${R.lista.map(fila).join('')}</section>`;
}
// ---------- pendientes ----------
function pendientes(R,rec,h,items){
  const e=h.esc,f=R.fase,l=[];
  if(f&&f.k!=='COMPLETO')l.push({ic:'👉',t:`${f.k==='COBRO'?'Cobro':`Entrega ${f.entrega}`} · ${f.t}`,d:f.texto,vista:f.vista,ent:f.entrega});
  for(const p of (rec.produccion||[]).filter(x=>x.estado!=='LIBERADA'))l.push({ic:'🧪',t:`Liberar ${p.cajas} cajas de producción`,d:'Calidad: botón «Liberar» en el inventario de Almacén',vista:'ag_almacen'});
  for(const x of R.lista.filter(x=>x.factura&&x.factura.saldo>0))l.push({ic:'💳',t:`${x.factura.numero} · saldo ${h.money(x.factura.saldo)}`,d:`Entrega ${x.n}${x.factura.vence?` · vence ${dm(x.factura.vence)}`:''}`,vista:'ag_finanzas'});
  for(const i of items||[])if(!l.some(y=>y.t===i.titulo))l.push({ic:i.icono,t:i.titulo,d:i.detalle,vista:i.vista});
  return `<section class="card ef-panel orq-pend"><h2>Pendientes</h2>${l.length?`<ul>${l.map(x=>`<li><span>${x.ic}</span><div><b>${e(x.t)}</b><small>${e(x.d||'')}</small></div>${h.button('Ir →',`data-orq-ir="${e(x.vista)}" ${x.ent?`data-orq-entrega="${x.ent}"`:''}`,'outline sm')}</li>`).join('')}</ul>`:'<p class="ef-muted">✅ Nada pendiente.</p>'}</section>`;
}
// ---------- documentos ----------
function documentos(R,h){
  const e=h.esc,btn=d=>`<button type="button" class="orq-doc" data-orq-doc="${e(d.tipo)}" data-orq-id="${e(d.id)}" title="${e(d.nombre)}"><b>${e(d.codigo)}</b><small>${e(d.nombre)}</small></button>`;
  return `<section class="card ef-panel orq-docs"><h2>Documentos del pedido</h2><div class="orq-docs-grupo"><small>Pedido</small><div>${R.docs.map(btn).join('')}</div></div>
    ${R.lista.map(x=>`<div class="orq-docs-grupo"><small>Entrega ${x.n}</small><div>${x.docs.length?x.docs.map(btn).join(''):'<span class="ef-muted">Aún sin documentos</span>'}</div></div>`).join('')}</section>`;
}
export function htmlDocOrq(rec,tipo,id,h){
  const e=h.esc,c=rec.cliente||{},cab=(t,n,f)=>`<article class="doc-hoja"><header><div><small>${e(t)}</small><h3>${e(n)}</h3></div><img src="/assets/logo-gloria.png" alt="Gloria" height="34"></header>`;
  let html='<p>Documento no encontrado.</p>',tit='';
  if(tipo==='PC'||tipo==='GRE'){const g=(rec.guias||[]).find(x=>x.id===id);if(g){html=htmlDocumentos(rec,g,h);tit=`${g.transporte?.docs?.PC||''} · ${g.numero}`;}}
  else if(tipo==='POD'){const g=(rec.guias||[]).find(x=>x.id===id),r=g&&(rec.recepciones||[]).find(x=>x.id_guia===g.id);if(r){tit='Constancia de entrega';
    html=cab('CONSTANCIA DE ENTREGA (POD)',`POD-${String(g.numero).replace('GR-','')}`)+trazaDocumental(rec,g,h,'POD')+`<dl><dt>Guía</dt><dd>${e(g.numero)}</dd><dt>Cliente</dt><dd>${e(c.razon_social||'')}</dd><dt>Dirección</dt><dd>${e([c.direccion,c.distrito].filter(Boolean).join(', '))}</dd><dt>Recibió</dt><dd>${e(r.constancia?.recibido_por||'')}</dd><dt>Hora</dt><dd>${e(r.fecha)} ${e(r.constancia?.hora||'')}</dd><dt>Cajas</dt><dd>${(r.lineas||[]).map(l=>`${l.cajas} ${e(NOM[l.id_producto]||l.id_producto)}`).join(', ')}</dd><dt>Camión</dt><dd>${e(g.transporte?.vehiculo||'')} · ${e(g.transporte?.placa||'')} · ${e(g.transporte?.conductor||'')}</dd></dl>
    <p class="doc-obs">Esta constancia es la evidencia del <b>movimiento físico</b>. No es la factura ni el cobro: con ella Finanzas evalúa la factura (R1–R4) y una persona la autoriza.</p>
    <div class="doc-firmas"><div><span>${e(r.constancia?.recibido_por||'')}</span><small>Recibí conforme · cliente</small></div><div><span>${e(g.transporte?.conductor||'')}</span><small>Entregó · conductor</small></div></div></article>`;}}
  else if(tipo==='FAC'){const f=(rec.facturas||[]).find(x=>x.id===id),cx=f&&(rec.cuentas_por_cobrar||[]).find(x=>x.id_factura===f.id);if(f){tit=f.numero;
    const ev=(rec.bitacora||[]).find(b=>b.detalle?.tipo==='FACTURA_EMITIDA'&&b.detalle.id_factura===f.id),idr=(ev?.detalle?.recepciones||[]).map(x=>x.id_recepcion);
    const rcp=(rec.recepciones||[]).filter(r=>idr.includes(r.id)),gf=(rec.guias||[]).find(x=>x.id===rcp[0]?.id_guia);
    const cobros=cx?(rec.cobros||[]).filter(c=>c.id_cxc===cx.id):[];
    html=cab('FACTURA ELECTRÓNICA',f.numero)+(gf?trazaDocumental(rec,gf,h,'FAC'):'')+`<dl><dt>Emisor</dt><dd>Leche Gloria (demo) · RUC 20000000001</dd><dt>Cliente</dt><dd>${e(c.razon_social||'')}${c.ruc?` · RUC ${e(c.ruc)}`:''}</dd><dt>Fecha</dt><dd>${e(String(f.fecha).slice(0,10))}</dd><dt>Condición</dt><dd>${rec.pedido.forma_pago==='CONTADO'?'Contado':`Crédito ${c.plazo_credito_dias||30} días · vence ${e(cx?.vencimiento||'')}`}</dd><dt>Estado de pago</dt><dd>${cx&&Number(cx.saldo)<=0?'Pagada':`Saldo ${h.money(cx?Number(cx.saldo):f.total)}`}</dd>
      <dt>Sustento</dt><dd>${rcp.length?rcp.map(r=>{const gg=(rec.guias||[]).find(x=>x.id===r.id_guia);return `${e(gg?.numero||'')} · POD ${e(r.constancia?.recibido_por||'')} ${e(String(r.fecha).slice(0,10))} ${e(r.constancia?.hora||'')}`;}).join('<br>'):'—'}</dd>
      <dt>Autorizó</dt><dd>${e(ev?.actor||'—')}</dd><dt>Pedido</dt><dd>#${e(corto(rec.pedido.id_pedido))}</dd></dl>
      <table class="data-table"><thead><tr><th>Producto</th><th>Cajas</th><th>Precio</th><th>Importe</th></tr></thead><tbody>${(f.lineas||[]).map(l=>`<tr><td>${e(NOM[l.id_producto]||l.id_producto)}</td><td>${l.cajas}</td><td>${h.money(l.precio_unitario)}</td><td>${h.money(Number(l.cajas)*Number(l.precio_unitario)*(1-Number(l.descuento_pct||0)/100))}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">Subtotal</td><td>${h.money(f.subtotal)}</td></tr><tr><td colspan="3">IGV 18 %</td><td>${h.money(f.igv)}</td></tr><tr><td colspan="3"><b>Total</b></td><td><b>${h.money(f.total)}</b></td></tr></tfoot></table>
      ${cobros.length?`<h4>Cobros aplicados</h4><table class="data-table"><thead><tr><th>Fecha</th><th>Referencia</th><th>Importe</th></tr></thead><tbody>${cobros.map(c=>`<tr><td>${e(String(c.fecha).slice(0,10))}</td><td>${e(String(c.medio||'').replace(/^SIMULADO:/,''))}</td><td>${h.money(c.monto)}</td></tr>`).join('')}</tbody></table>`:''}
      <p class="doc-obs">La factura convierte la entrega aceptada en <b>obligación</b> del cliente${rec.pedido.forma_pago==='CONTADO'?'; al contado se cobra contra entrega':' (cuenta por cobrar)'}. Solo el cobro mueve el efectivo.</p></article>`;}}
  else if(tipo==='PED'){tit='Pedido #'+corto(rec.pedido.id_pedido);const pv=rec.promesa_vigente?.partes||[];
    html=cab('PEDIDO CONFIRMADO','#'+corto(rec.pedido.id_pedido))+`<dl><dt>Cliente</dt><dd>${e(c.razon_social||'')}</dd><dt>Forma de pago</dt><dd>${rec.pedido.forma_pago==='CONTADO'?'Contado':`Crédito ${c.plazo_credito_dias||30} días`}</dd><dt>Entrega en</dt><dd>${e([c.direccion,c.distrito].filter(Boolean).join(', '))}</dd><dt>Ventana</dt><dd>${e(c.ventana_desde||'')}–${e(c.ventana_hasta||'')}</dd><dt>Despacha desde</dt><dd>${e(PLANTA.nombre)}</dd></dl>
      <table class="data-table"><thead><tr><th>Producto</th><th>Cajas</th><th>Precio</th><th>Peso</th></tr></thead><tbody>${(rec.lineas||[]).map(l=>`<tr><td>${e(NOM[l.id_producto]||l.id_producto)}</td><td>${l.pedido}</td><td>${h.money(l.precio_unitario)}</td><td>${l.pedido*PESO_CAJA} kg</td></tr>`).join('')}</tbody></table>
      <h4>Entregas pactadas</h4><ul>${pv.map((p,i)=>`<li>Entrega ${i+1}: ${e(String(p.fecha).slice(0,10))} · ${p.cajas} cajas</li>`).join('')}</ul></article>`;}
  return `<header class="wms-modal-head"><div><small>📄 DOCUMENTO</small><h2>${e(tit)}</h2></div><button class="btn outline sm" data-orq-cerrar>Cerrar</button></header>${html}`;
}
// ---------- bitácora ordenada ----------
function bitacora(rec,h,filtro){
  const e=h.esc,ev=(rec.bitacora||[]).slice().reverse().map(b=>({b,a:areaDe(b)}));
  const areas=[...new Set(ev.map(x=>x.a[0]))],sel=areas.includes(filtro)?filtro:'Todas';
  const vis=ev.filter(x=>sel==='Todas'||x.a[0]===sel);
  const porDia=new Map();for(const x of vis){const d=String(x.b.ahora_sim||x.b.fecha_sim||'').slice(0,10);(porDia.get(d)||porDia.set(d,[]).get(d)).push(x);}
  return `<section class="card ef-panel orq-bit"><header><h2>Bitácora</h2><div class="orq-bit-fil">${['Todas',...areas].map(a=>`<button type="button" class="${a===sel?'sel':''}" data-orq-bit="${e(a)}">${e(a)}${a==='Todas'?` (${ev.length})`:` (${ev.filter(x=>x.a[0]===a).length})`}</button>`).join('')}</div></header>
    <div class="orq-bit-cols">${[...porDia].map(([d,xs])=>`<div class="orq-bit-dia"><h3>${dm(d)||'—'}</h3>${xs.map(({b,a})=>`<div class="orq-bit-ev"><span class="t">${e(String(b.ahora_sim||'').slice(11,16))}</span><span class="ic" title="${e(a[0])}">${a[2]}</span><div><b>${e(b.actor||b.agente||'')}</b><p>${e(b.accion)}</p></div></div>`).join('')}</div>`).join('')||'<p class="ef-muted">Sin eventos.</p>'}</div></section>`;
}
// ---------- chat ----------
function chat(ceo,h){
  const e=h.esc,m=(ceo.mensajes||[]).map(x=>`<div class="chat-row ${x.rol==='usuario'?'client':''}">${x.rol==='usuario'?'':'<div class="avatar">O</div>'}<div class="bubble" style="white-space:pre-wrap">${e(x.texto)}${x.fuente?`<div class="msg-meta">${e(x.fuente)}${x.motor?' · '+e(x.motor):''}</div>`:''}</div></div>`).join('')||'<p class="ef-muted">Pregúntame lo que quieras del pedido o de Gloria, o pídeme una acción.</p>';
  const chips=['¿Dónde está el pedido?','¿Cuánto falta cobrar?','¿Cómo están las finanzas y el balance?','¿Qué se está produciendo?','¿Cómo va el abastecimiento?','Ejecuta la siguiente acción'];
  return `<section class="card ef-panel ef-wms-chat orq-chat"><h2>Chat del Orquestador</h2><div class="chat-messages">${m}</div>
    <div class="ef-shortcuts chat-sugs">${chips.map(c=>h.button(c,`data-ceo-chip="${e(c)}"`,'outline sm')).join('')}</div>
    <form class="composer" id="ceoChatForm"><textarea name="mensaje" required maxlength="500" placeholder="Ej. ¿En qué entrega va? · Confirma la entrega · Libera el lote del pedido"></textarea><button type="submit" aria-label="Enviar">➤</button></form></section>`;
}
// ---------- caso del examen: qué se sigue, quién interviene y dónde está ahora ----------
const CADENA=[['Comercial','ag_comercial'],['Almacén','ag_almacen'],['Transporte','ag_transporte'],['Finanzas','ag_finanzas']];
function casoExamen(rec,R,h){
  const e=h.esc,f=R?.fase;
  const cajas=(R?.lista||[]).reduce((s,x)=>s+(Number(x.cajas)||0),0);
  const dato=rec?`<b>Pedido #${corto(rec.pedido.id_pedido)}</b> · ${e(rec.cliente?.razon_social||'')} · ${cajas} cajas en ${R.lista.length} entrega(s) · ${rec.pedido.forma_pago==='CONTADO'?'pago al contado':'a crédito'}`
    :'Aún no hay un pedido seleccionado. Crea uno desde la vista <b>Cliente</b> (chat comercial) y elígelo en el selector.';
  const ahora=f?(f.k==='COMPLETO'?'pedido entregado y pagado':`${f.k==='COBRO'?'cobro del pedido':`entrega ${f.entrega} de ${f.total}`} · ${f.t}`):'';
  const cad=CADENA.map(([n,v],i)=>`${i?'<i aria-hidden="true">→</i>':''}<button type="button" class="orq-nodo ${f&&f.vista===v?'actual':''}" data-orq-ir="${v}" title="Abrir ${e(n)}">${e(n)}</button>`).join('')
    +`<span class="orq-lat">Mantenimiento y Producción condicionan la capacidad: <button type="button" class="orq-link" data-orq-ir="ag_mantenimiento">ver máquinas</button></span>`;
  return `<section class="card ef-panel orq-caso"><h2>Caso del examen</h2><p class="orq-caso-dato">${dato}</p>
    <dl class="orq-caso-grid">
      <div><dt>Evento inicial</dt><dd>El cliente confirma un pedido en el chat comercial.</dd></div>
      <div><dt>Resultado esperado</dt><dd>Todas las entregas aceptadas, facturadas y cobradas, con la bitácora completa.</dd></div>
      <div><dt>Decide una persona</dt><dd>Descuentos y crédito (Jefatura y Finanzas), liberar lotes (Calidad), confirmar preparación y entrega (operario y conductor), registrar el cobro (Finanzas).</dd></div></dl>
    <div class="orq-cadena" aria-label="Recorrido entre agentes">${cad}</div>
    ${ahora?`<p class="orq-caso-ahora">📍 Ahora: <b>${e(ahora)}</b></p>`:''}
    <p class="ef-ficha-sim"><span class="ef-tag">Sintético / simulado</span> Clientes, precios, conductor, ubicación del vehículo y cuentas son de demostración; no hay GPS ni banco real.</p></section>`;
}
const plegable=(clave,titulo,cuerpo,abre)=>`<details class="card orq-det" data-orq-det="${clave}" ${abre&&abre[clave]?'open':''}><summary>${titulo}</summary>${cuerpo}</details>`;
export function vistaOrquestador2(rec,h,{ahora,wms,ceo,items,bit,abre}){
  const e=h.esc,opts=(ceo.pedidos||[]).map(p=>`<option value="${e(p.id_pedido)}" ${p.id_pedido===ceo.seleccion?'selected':''}>${e(p.razon_social)} · #${e(corto(p.id_pedido))} · ${e(p.estado)}</option>`).join('');
  const selector=`<label class="field orq-sel">Pedido<select id="ceoPedido"><option value="">Selecciona un pedido</option>${opts}</select></label>`;
  if(!rec)return h.head('↔','Orquestador / CEO','Coordina el pedido entre los agentes')+`<section class="card ef-panel">${selector}</section>`+casoExamen(null,null,h)+chat(ceo,h);
  const R=resumenEntregas(rec,ahora,{wms});
  const nBit=(rec.bitacora||[]).length,nDoc=R.docs.length+R.lista.reduce((s,x)=>s+x.docs.length,0);
  return h.head('↔','Orquestador / CEO',`Pedido #${corto(rec.pedido.id_pedido)} · ${rec.cliente?.razon_social||''} · ${rec.pedido.forma_pago==='CONTADO'?'al contado':'a crédito'} · ${R.lista.length} entrega(s)`)+
    `<div class="orq-top">${selector}</div>`+casoExamen(rec,R,h)+proceso(R,rec,h)+`<div class="orq-dos orq-dos-b">${pendientes(R,rec,h,items)}${chat(ceo,h)}</div>`+
    plegable('docs',`Documentos del pedido (${nDoc})`,documentos(R,h),abre)+plegable('bit',`Bitácora del pedido (${nBit} eventos)`,bitacora(rec,h,bit),abre)+`<dialog class="wms-modal" id="orqDoc"></dialog>`;
}
