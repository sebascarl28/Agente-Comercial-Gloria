// Panel de la Jefatura de Finanzas (persona, no agente): casos escalados por el Agente de Finanzas con su expediente,
// topes de facultad editables y reporte de decisiones y excepciones. Solo presenta datos: no calcula importes.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fecha=v=>v?String(v).replace('T',' ').slice(0,16):'';

export function panelJefaturaFinanzas(panel,ultimo=null){
  if(!panel)return '<div class="card empty">Pulsa «Actualizar solicitudes» para cargar los casos de la Jefatura de Finanzas.</div>';
  const abiertos=panel.casos.filter(c=>c.estado!=='RESUELTA'),cerrados=panel.casos.filter(c=>c.estado==='RESUELTA');
  const caso=c=>`<article class="card staff-card"><div class="staff-meta"><strong>${esc(c.tipo)}</strong><span class="badge ${c.estado==='RESUELTA'?'success':'warn'}">${esc(c.estado)}</span></div>
    <p>${esc(c.motivo)} · nivel ${esc(c.nivel||'N4')} · escaló: ${esc(c.escalado_por||'—')}</p>
    ${c.expediente?`<details><summary>Expediente armado por el agente</summary><pre class="footnote">${esc(JSON.stringify(c.expediente,null,2))}</pre></details>`:''}
    ${c.estado!=='RESUELTA'?`<div class="staff-actions" data-fin-caso="${esc(c.id)}"><label class="field comment">Motivo de la decisión<input data-fin-comentario maxlength="500" placeholder="Obligatorio"/></label>
      <button class="btn primary" data-fin-decidir="APROBAR" data-id="${esc(c.id)}">Aprobar</button><button class="btn danger" data-fin-decidir="RECHAZAR" data-id="${esc(c.id)}">Rechazar</button></div>`
      :`<p><strong>Decisión:</strong> ${esc(c.decision?.resolucion||'')} · ${esc(c.decidido_por||'')}</p>`}</article>`;
  const parametro=p=>`<tr><td><strong>${esc(p.clave)}</strong><br><span class="footnote">${esc(p.descripcion)}</span></td><td>${esc(p.flujo)}</td>
    <td>${p.tipo==='booleano'?`<select data-fin-param="${esc(p.clave)}"><option value="true" ${p.valor?'selected':''}>Sí</option><option value="false" ${!p.valor?'selected':''}>No</option></select>`
      :p.tipo==='opcion'?`<select data-fin-param="${esc(p.clave)}">${p.opciones.map(o=>`<option ${o===p.valor?'selected':''}>${esc(o)}</option>`).join('')}</select>`
      :`<input data-fin-param="${esc(p.clave)}" type="number" min="0" step="any" value="${esc(p.valor)}" style="width:110px"/>`}
      ${p.ajustado?`<span class="footnote">(defecto ${esc(p.defecto)})</span>`:''}</td><td><button class="btn secondary" data-fin-guardar="${esc(p.clave)}">Guardar</button></td></tr>`;
  const ev=e=>`<tr><td>${fecha(e.creado_en)}</td><td>${esc(e.evento)}</td><td>${esc(e.actor)}</td><td>${esc(e.accion)}</td><td class="footnote">${esc(e.detalle?.regla||'')}</td><td>${e.evento==='DECISION_FINANZAS'&&/^Emitió NC-/.test(e.accion)?`<button class="btn outline" data-fin-revertir="NOTA_CREDITO" data-id="${esc(e.id_documento)}" data-pedido="${esc(e.id_pedido)}">Revertir</button>`:''}</td></tr>`;
  return `${fase2(ultimo)}<h2 class="section-title">Casos escalados por el Agente de Finanzas (${abiertos.length} abiertos)</h2>
    ${abiertos.length?abiertos.map(caso).join(''):'<div class="card empty">No hay casos fuera de la facultad del agente.</div>'}
    <div class="toolbar"><button class="btn secondary" data-fin-abonos>Revisar abonos sin identificar</button></div>
    <h2 class="section-title">Topes de facultad y decisiones abiertas</h2>
    <div class="card"><table class="table"><thead><tr><th>Parámetro</th><th>Flujo</th><th>Valor</th><th></th></tr></thead><tbody>${panel.parametros.map(parametro).join('')}</tbody></table></div>
    <h2 class="section-title">Reporte de decisiones y excepciones</h2>
    <p class="footnote">${Object.entries(panel.reporte.conteo).map(([k,v])=>`${esc(k)}: ${v}`).join(' · ')||'Sin eventos aún.'}</p>
    <div class="card"><table class="table"><thead><tr><th>Hora</th><th>Evento</th><th>Actor</th><th>Acción</th><th>Regla</th><th></th></tr></thead><tbody>${panel.reporte.decisiones.slice(0,40).map(ev).join('')}</tbody></table></div>
    ${cerrados.length?`<h2 class="section-title">Casos resueltos</h2>${cerrados.slice(0,20).map(caso).join('')}`:''}`;
}

// Acciones del panel: devuelve el cuerpo para /api/finanzas o null si el clic no es de este panel.
export function accionFinanzas(el){
  if(el.dataset.finDecidir){const c=el.closest('[data-fin-caso]');return {accion:'decidir_caso',id_caso:el.dataset.id,decision:el.dataset.finDecidir,comentario:c.querySelector('[data-fin-comentario]').value};}
  if(el.dataset.finGuardar){const i=document.querySelector(`[data-fin-param="${CSS.escape(el.dataset.finGuardar)}"]`);return {accion:'fijar_parametro',clave:el.dataset.finGuardar,valor:i.value};}
  if(el.dataset.finRevertir){const motivo=prompt('Motivo de la reversión');if(!motivo)return null;return {accion:'revertir',tipo:el.dataset.finRevertir,id_documento:el.dataset.id,id_pedido:el.dataset.pedido||undefined,motivo};}
  if(el.dataset.finAbonos!==undefined)return {accion:'revisar_abonos'};
  return null;
}

// Fase 2: cartera (FIN-05), banco (FIN-07) y caja (FIN-12). Muestra el último resultado calculado por el agente.
const soles=n=>`S/ ${Number(n||0).toFixed(2)}`;
function fase2(u){
  const botones=`<div class="toolbar"><button class="btn secondary" data-fin-cartera>Revisar cartera y mora</button>
    <button class="btn secondary" data-fin-caja>Proyectar caja</button><button class="btn secondary" data-fin-extracto>Cargar extracto bancario (JSON)</button></div>`;
  if(!u)return `<h2 class="section-title">Cartera, banco y caja</h2>${botones}`;
  let cuerpo='';
  if(u.tipo==='cartera'){const t=u.r.antiguedad.tramos;cuerpo=`<p>Por cobrar ${soles(u.r.antiguedad.total)} · vencido ${soles(u.r.antiguedad.vencido)} · DSO ${u.r.indicadores.dso??'—'} días · cobro promedio ${u.r.indicadores.dias_cobro_promedio??'—'} días</p>
    <table class="table"><tr>${Object.keys(t).map(k=>`<th>${esc(k)}</th>`).join('')}</tr><tr>${Object.values(t).map(v=>`<td>${soles(v.saldo)} (${v.cuentas})</td>`).join('')}</tr></table>
    <p class="footnote">Recordatorios: ${u.r.recordatorios.length} · Mora: ${u.r.mora.map(m=>`${esc(m.id_cliente)} ${esc(m.accion)} (${m.dias_mora} d)`).join(', ')||'sin cambios'}</p>`;}
  if(u.tipo==='caja')cuerpo=`<p>Saldo inicial ${soles(u.r.saldo_inicial)} (${esc(u.r.origen_saldo_inicial)}) → ${soles(u.r.saldo_final)} al ${esc(u.r.hasta)}${u.r.alerta?` · <strong>⚠ ${esc(u.r.alerta.motivo)}</strong>`:''}</p>
    <table class="table"><tr><th>Fecha</th><th>Entradas</th><th>Saldo</th><th>Origen</th></tr>${u.r.dias.map(d=>`<tr><td>${esc(d.fecha)}</td><td>${soles(d.entradas)}</td><td>${soles(d.saldo)}</td><td class="footnote">${d.movimientos.map(m=>esc(m.origen)).join(' · ')}</td></tr>`).join('')}</table>
    <p class="footnote">${esc(u.r.nota)}</p>`;
  if(u.tipo==='banco')cuerpo=`<p>Banco ${soles(u.r.total_banco)} · ERP ${soles(u.r.total_erp)} · diferencia ${soles(u.r.diferencia)} · control ${soles(u.r.control)}</p>
    <table class="table"><tr><th>Clase</th><th>Partidas</th><th>Puente</th></tr>${Object.keys(u.r.conteo).map(k=>`<tr><td>${esc(k)}</td><td>${u.r.conteo[k]}</td><td>${soles(u.r.puente[k])}</td></tr>`).join('')}</table>`;
  return `<h2 class="section-title">Cartera, banco y caja</h2>${botones}<div class="card">${cuerpo}</div>`;
}
export function accionFinanzasFase2(el){
  if(el.dataset.finCartera!==undefined)return {tipo:'cartera',body:{accion:'revisar_cartera'}};
  if(el.dataset.finCaja!==undefined){const s=prompt('Saldo de caja inicial (vacío = último extracto)','');if(s===null)return null;return {tipo:'caja',body:{accion:'proyectar_caja',saldo_inicial:s}};}
  if(el.dataset.finExtracto!==undefined){const t=prompt('Pega el extracto como JSON: [{"referencia":"OP-1","monto":600,"fecha":"2026-12-07"}]');if(!t)return null;
    let lineas;try{lineas=JSON.parse(t);}catch{alert('El JSON no es válido.');return null;}return {tipo:'banco',body:{accion:'conciliar_extracto',lineas,referencia:'EXT-'+new Date().toISOString().slice(0,10)}};}
  return null;
}
