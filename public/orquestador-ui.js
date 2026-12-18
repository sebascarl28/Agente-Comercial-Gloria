// Vista del orquestador: usa exclusivamente el seguimiento de la API y la Torre de Control (solo lectura).
import {hitos,ubicacion,proximoHito,checklist,bitacoraDual,diaHora} from './torre-modelo.js?v=1';
export function vistaOrquestador(rec,h,t=null,ui={}){
  const o=t?.orquestacion||rec.orquestacion,ahora=ui.ahora||rec.hoy;
  if(!o)return h.head('↔','Centro de orquestación','Coordinación y trazabilidad')+'<div class="notice warn">La API no devolvió la decisión de coordinación. Revisa la versión desplegada.</div>';
  const c=rec.cifras, esc=h.esc, agentes=['Abastecimiento','Producción','Mantenimiento','Calidad','Almacén','Transporte','Comercial','Finanzas'];
  const icons=['🥛','🏭','⚙','🧪','▦','⇄','◉','▤'];
  const node=(a,i)=>'<div class="ef-node '+(o.agente===a?'current':'')+'"><span aria-hidden="true">'+icons[i]+'</span><strong>'+esc(a)+'</strong><small>'+(o.agente===a?'Tarea prioritaria':'Disponible para consulta')+'</small></div>';
  const kpi=(label,value)=>'<div class="card ef-kpi"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';
  const steps=[['Pedido',c.pedido],['Picking',c.preparado],['Despacho',c.despachado],['Entrega',c.entregado],['Factura',c.facturado]];
  const stages=steps.map(([n,v])=>'<div class="ef-stage"><div class="ef-stage-track"><i style="width:'+Math.min(100,Math.max(0,100*Number(v)/Math.max(1,c.pedido)))+'%"></i></div><strong>'+esc(n)+'</strong><small>'+esc(v)+' / '+esc(c.pedido)+' cajas</small></div>').join('');
  const events=(rec.bitacora||[]).slice().reverse().map(b=>'<tr><td>'+esc(b.creado_en?new Date(b.creado_en).toLocaleString('es-PE',{timeZone:'America/Lima'}):b.fecha_sim||'—')+'</td><td>'+esc(b.agente)+'</td><td>'+esc(b.accion)+'</td></tr>').join('');
  const area={Abastecimiento:'compras',Producción:'produccion',Mantenimiento:'ag_mantenimiento',Comercial:'ag_comercial',Almacén:'ag_almacen',Transporte:'ag_transporte',Finanzas:'ag_finanzas',Calidad:'ag_almacen'}[o.agente]||'ag_comercial';
  return h.head('↔','Centro de orquestación','Estado del pedido y reglas de continuidad')+
    '<section class="ef-hero"><div><small>GLORIA / OPERACIONES INTEGRADAS</small><h2>Seguimiento del pedido</h2><p>'+esc(rec.cliente?.razon_social||'Cliente del pedido')+' · '+esc(rec.pedido.id_pedido)+'</p></div>'+h.button('Actualizar estado','data-view="ag_orquestador"','outline')+'</section>'+
    '<div class="ef-kpis">'+kpi('Cajas solicitadas',c.pedido)+kpi('Preparadas',c.preparado)+kpi('Entregadas',c.entregado)+kpi('Saldo por cobrar',h.money(c.saldo_por_cobrar))+'</div>'+
    '<div class="ef-grid"><section class="card ef-panel"><h2>Coordinación de agentes</h2><div class="ef-network">'+agentes.slice(0,4).map(node).join('')+'<div class="ef-core">ORQUESTADOR<small>Reglas · estados · continuidad</small></div>'+agentes.slice(4).map((a,i)=>node(a,i+3)).join('')+'</div><p class="ef-muted">El agente resaltado tiene la siguiente tarea según el estado real registrado. No representa una llamada ejecutada.</p></section>'+
    '<section class="card ef-panel"><h2>Decisión de coordinación</h2>'+h.badge(o.codigo,o.requiere_persona?'warn':'neutral')+'<h3>'+esc(o.accion)+'</h3><p>'+esc(o.regla)+'</p><p><b>Responsable:</b> '+esc(o.agente)+'</p>'+(o.vehiculo_sugerido?'<p><b>Vehículo sugerido:</b> '+esc(o.vehiculo_sugerido)+'</p>':'')+'<p><b>Intervención humana:</b> '+(o.requiere_persona?'Necesaria':'Regla automatizable; ejecución manual en esta fase')+'</p>'+h.button('Abrir área responsable','data-view="'+area+'"','primary')+'</section></div>'+
    rastreador(rec,h,t,ahora,ui)+
    bitacora(rec,h,t,ahora,ui);
}

// Consultas gerenciales independientes del pedido activo del resto de áreas.
export function panelCEO(ceo,h){
 const e=h.esc,options=(ceo.pedidos||[]).map(p=>'<option value="'+e(p.id_pedido)+'" '+(p.id_pedido===ceo.seleccion?'selected':'')+'>'+e(p.razon_social)+' · '+e(p.id_pedido.slice(0,8))+' · '+e(p.estado)+' · '+e(h.money(p.total))+'</option>').join('');
 const mensajes=(ceo.mensajes||[]).map(m=>'<div class="chat-row '+(m.rol==='usuario'?'client':'agente')+'"><div class="bubble" style="white-space:pre-wrap">'+e(m.texto)+(m.fuente?'<div class="msg-meta">Fuente: '+e(m.fuente)+(m.motor?' · '+e(m.motor):'')+'</div>':'')+(m.area&&m.id_pedido?'<div>'+h.button('Abrir módulo →','data-ceo-abrir="'+e(m.area)+'" data-pedido="'+e(m.id_pedido)+'"','outline')+'</div>':'')+'</div></div>').join('');
 return '<section class="card ef-panel"><h2>CEO · Consulta de operaciones</h2><p>Consulta cualquier pedido registrado en esta sesión, desde su preparación hasta el cobro. Las respuestas usan los registros actuales; no cambian el pedido.</p><label class="field">Pedido a consultar<select id="ceoPedido" '+(!options?'disabled':'')+'>'+ (options?'<option value="" '+(!ceo.seleccion?'selected':'')+'>Selecciona un pedido</option>'+options:'<option>Sin pedidos registrados</option>')+'</select></label>'+h.button('Actualizar pedidos','data-ceo-actualizar','outline')+(ceo.error?'<p class="notice warn">'+e(ceo.error)+'</p>':'')+'<div class="chat-messages" style="max-height:320px;overflow:auto">'+(mensajes||'<p class="ef-muted">Ejemplos: ¿Cómo va el picking? ¿Dónde está mi pedido? ¿Qué falta cobrar? ¿Hay alguna incidencia?</p>')+'</div><form id="ceoChatForm" class="composer"><textarea name="mensaje" rows="2" maxlength="500" required placeholder="Pregunta por este pedido o por Gloria: ¿Qué problemas tenemos hoy?"></textarea><button type="submit" '+(!options?'disabled':'')+'>Consultar</button></form></section>';
}

// ---------- Rastreador del pedido: 8 hitos, ubicación exacta, próximo hito, confirmaciones y documentos ----------
function rastreador(rec,h,t,ahora,ui){
  const e=h.esc,H=hitos(rec,t),u=ubicacion(rec,t,ahora),px=proximoHito(rec,t,ahora),ck=checklist(rec,t);
  const barra=`<div class="torre-hitos">${H.map(x=>`<div class="torre-hito ${x.hecho?'hecho':''} ${x.actual?'actual':''}" title="${e(x.detalle||'')}"><i>${x.hecho?'✓':x.n}</i><b>${e(x.titulo)}</b><small>${e(x.detalle||'')}</small></div>`).join('')}</div>`;
  const foco=u.foco?` data-torre-foco='${e(JSON.stringify(u.foco))}'`:'';
  return `<section class="card ef-panel"><h2>Rastreador end-to-end del pedido</h2>${barra}
    <div class="torre-ubic"><div class="torre-ubic-main"><small>📍 UBICACIÓN EXACTA AHORA · ${e(u.modulo)}</small><b>${e(u.texto)}</b><div class="fin-barra"><i style="width:${Math.min(100,u.pct||0)}%"></i></div>${h.button('🎯 Ir y ubicar en vivo',`data-torre-ir="${e(u.vista)}"${foco}`,'primary sm')}</div>
      <div class="torre-ubic-prox"><small>⏭ PRÓXIMO HITO · ${e(px.responsable)}</small><b>${e(px.titulo)}</b><span>${px.estimado?'Estimado '+e(diaHora(px.estimado,ahora)):'Sin fecha estimada'}</span></div></div>
    <div class="torre-check"><div><h3>Confirmaciones</h3><ul>${ck.confirmaciones.map(c=>`<li class="${c.ok?'ok':''}">${c.ok?'✅':'⏳'} ${e(c.texto)}</li>`).join('')}</ul></div>
      <div><h3>Documentos generados</h3><div class="torre-docs">${ck.documentos.map(d=>d.doc?`<button type="button" class="abas-doc-btn" data-doc="${e(d.doc.tipo)}" data-id="${e(d.doc.id)}" title="${e(d.codigo)}">${e(d.tipo)} · ${e(d.codigo)}</button>`:`<span class="abas-doc-btn" title="${e(d.codigo)}">${e(d.tipo)} · ${e(d.codigo)}</span>`).join('')||'<small class="ef-muted">Aún sin documentos.</small>'}</div></div></div></section>`;
}
function bitacora(rec,h,t,ahora,ui){
  const e=h.esc,b=bitacoraDual(rec,t,ahora),f=ui.bit||'todas';
  const filas=(f==='pend'?[]:b.ejecutadas).concat(f==='ejec'?[]:b.pendientes);
  const tab=(k,txt,n)=>`<button type="button" class="fin-tab-mini ${f===k?'activa':''}" data-torre-bit="${k}">${txt} (${n})</button>`;
  return `<section class="card ef-panel"><h2>Bitácora maestra</h2><div class="torre-tabs">${tab('todas','Todas',b.ejecutadas.length+b.pendientes.length)}${tab('ejec','Ejecutadas ✅',b.ejecutadas.length)}${tab('pend','Pendientes / Próximas ⏳',b.pendientes.length)}</div>
    ${filas.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha / hora</th><th>Módulo</th><th>Responsable</th><th>Acción</th><th>Estado</th></tr></thead><tbody>${filas.map(x=>`<tr class="${x.estado==='EJECUTADA'?'':'torre-pend'}"><td>${e(String(x.fecha).replace('T',' ').slice(0,17))}</td><td>${e(x.modulo||'')}</td><td>${e(x.responsable||'')}</td><td>${e(x.accion)}${x.doc?` <small>· ${e(x.doc)}</small>`:''}</td><td>${h.badge(x.estado==='EJECUTADA'?'✅ Ejecutada':x.estado==='PROGRAMADO'?'⏱ Programado':'✋ Espera firma',x.estado==='EJECUTADA'?'success':x.estado==='PROGRAMADO'?'neutral':'warn')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="ef-muted">Sin registros en este filtro.</p>'}
    <p class="ef-muted">Las ejecutadas vienen de la bitácora inmutable; las pendientes son una proyección (~) con tiempos estándar y no se guardan.</p></section>`;
}
// ---------- Pulso general de Gloria (4 tarjetas semáforo) ----------
export function htmlPulso(t,h,ui={}){
  const e=h.esc;if(!t)return '<section class="card ef-panel"><h2>🏢 Estado Global de Gloria (Operación General)</h2><div class="loader"><div class="spin"></div><p>Consolidando la operación…</p></div></section>';
  const S={rojo:'🔴',ambar:'🟡',verde:'🟢'};
  return `<details class="card ef-panel torre-pulso" id="torrePulso" open><summary><h2>🏢 Estado Global de Gloria (Operación General)</h2><span>${t.pulso.reduce((n,c)=>n+c.alertas.length,0)} alerta(s) activa(s)${t.historico?' · a la hora consultada':''}</span></summary>
    <div class="torre-cards">${t.pulso.map(c=>`<article class="torre-card ${c.semaforo}"><header><span>${c.icono}</span><b>${e(c.titulo)}</b><em>${S[c.semaforo]} ${c.alertas.length}</em></header>
      <ul class="torre-met">${c.metricas.map(m=>`<li>${e(m)}</li>`).join('')}</ul>
      ${c.alertas.length?`<ul class="torre-alertas">${c.alertas.slice(0,5).map(a=>`<li class="${a.nivel}"><span>${e(a.texto)}</span>${h.button('Ir al módulo →',`data-ir-vista="${e(a.vista)}"${a.id_pedido?` data-ir-pedido="${e(a.id_pedido)}"`:''}`,'outline sm')}</li>`).join('')}${c.alertas.length>5?`<li><small>+${c.alertas.length-5} más</small></li>`:''}</ul>`:'<p class="torre-ok">Sin alertas</p>'}
      ${h.button('Abrir módulo →',`data-ir-vista="${e(c.vista)}"`,'secondary sm')}</article>`).join('')}</div></details>`;
}
