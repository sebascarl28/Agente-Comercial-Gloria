// Panel de la Jefatura de Finanzas (persona, no agente): casos escalados por el Agente de Finanzas con su expediente,
// topes de facultad editables y reporte de decisiones y excepciones. Solo presenta datos: no calcula importes.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fecha=v=>v?String(v).replace('T',' ').slice(0,16):'';

export function panelJefaturaFinanzas(panel){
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
  return `<h2 class="section-title">Casos escalados por el Agente de Finanzas (${abiertos.length} abiertos)</h2>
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
