import {chipsHtml,sugerenciasAlmacen} from './chat-sugerencias.js?v=3';
// Almacén (WMS) con simulación 3D. Tres bloques: (1) etapas del pedido activo + controles, (2) escena 3D en vivo,
// (3) inventario resumido + chat SIE con Sebastián. El detalle técnico y los documentos se abren solo a pedido.
import {setFiltroInventario,setBusquedaInventario,seleccionarUbicacionWMS,reiniciarInventarioWMS} from './almacen-3d.js?v=3';
import {OPERARIOS,NOMBRES_WMS,NAVES,estadoLote,generarCodigoDoc,TIPOS_DOC,horasCalidad,loteCausal} from './wms-modelo.js?v=2';
export {setFiltroInventario,setBusquedaInventario,seleccionarUbicacionWMS,reiniciarInventarioWMS};

const ETAPAS=['Picking','Embalaje','Plan de carga','Guía','Salida'];
const ESTADO_UI={EN_RECEPCION:['Recepción','warn'],EN_INSPECCION:['En inspección','warn'],LIBERADO:['Liberado','success'],RESERVADO:['Reservado','info'],BLOQUEADO:['Bloqueado','error'],DESPACHADO:['Despachado','neutral']};
const ORDEN={EN_RECEPCION:0,EN_INSPECCION:1,RESERVADO:2,LIBERADO:3,BLOQUEADO:4,DESPACHADO:5};
const fh=iso=>{if(!iso)return '—';const d=String(iso).slice(0,10).split('-');return `${d[2]}/${d[1]} ${String(iso).slice(11,16)}`.trim();};
const dm=iso=>{const d=String(iso||'').slice(0,10).split('-');return d.length===3?`${d[2]}/${d[1]}/${d[0]}`:'—';};
const nomP=(n,id)=>NOMBRES_WMS[id]||n?.[id]||id;
// Estado del lote al minuto actual (entre sincronizaciones la recepción y la cuarentena siguen avanzando).
export function lotesAhora(wms,ahora){
  return (wms?.lotes||[]).map(l=>loteCausal(l,ahora)).filter(Boolean).map(l=>{const e=estadoLote(l,ahora);return {...l,estado_wms:e.estado,etapa:e.etapa,subfase:e.subfase||null,pct:e.pct,pct_calidad:e.pct_calidad,puede_decidir:l.calidad==='EN_INSPECCION'&&e.estado==='EN_INSPECCION'&&e.pct_calidad>=100};});
}

// ---------- etapa del pedido activo ----------
export function etapaPedido(rec){
  if(!rec)return null;
  const g=rec.guia_pendiente,des=rec.cifras.despachado,ped=rec.cifras.pedido;
  const hechos=[rec.cifras.preparado>0,!!rec.embalaje,!!g||des>0,!!g||des>0,des>0];
  const idx=des>=ped?5:g?4:rec.embalaje&&rec.carga_pendiente?2:rec.carga_pendiente?1:0;
  const responsable=idx<=1?'OP-WMS-SEB':'OP-WMS-DES';
  const pct=idx===0?Math.round(100*(rec.picking_borrador||[]).reduce((s,l)=>s+Number(l.cajas),0)/Math.max(1,ped)):idx>=5?100:Math.round(100*idx/5);
  return {idx,hechos,responsable,pct:Math.min(100,pct),texto:idx>=5?'Pedido despachado':ETAPAS[idx]};
}

// ---------- bloque superior ----------
function badgesWMS(wms,lotes,h){
  if(!wms)return '';
  const rec=lotes.filter(l=>l.estado_wms==='EN_RECEPCION'),qm=lotes.filter(l=>l.estado_wms==='EN_INSPECCION'),listos=qm.filter(l=>l.puede_decidir);
  const c=wms.camara,mc=Object.values(wms.ocupacion||{}).reduce((s,o)=>s+o.montacargas.libres_pedidos,0);
  return (rec.length?`<span class="wms-badge naranja" title="Lotes de leche en recepción o putaway">⬇ Recepción · ${rec.length}</span>`:'')+
    (qm.length?`<span class="wms-badge ambar" title="Lotes en cuarentena de Calidad">🔬 Calidad · ${qm.length}${listos.length?` · ${listos.length} por decidir`:''}</span>`:'')+
    (c?`<span class="wms-badge ${c.alerta?'rojo':'frio'}" title="Cámara fría (umbral ${c.umbral_c} °C)">❄ ${String(c.temperatura_c).replace('.',',')} °C${c.alerta?' · ALERTA: bloqueo preventivo de leche fresca':''}</span>`:'')+
    `<span class="wms-badge gris" title="Montacargas libres para pedidos de leche">🚜 ${mc} libres p/ pedidos${(wms.recargas||[]).length?' · '+wms.recargas.map(r=>r.id).join(', ')+' en recarga':''}</span>`;
}
export function htmlBadges(wms,ahora){return badgesWMS(wms,lotesAhora(wms,ahora),null);}
export function controlesWMS(wms,h,n,ui){return bloqueSuperior(null,wms,lotesAhora(wms,ui.ahora),h,n,ui,'');}
function bloqueSuperior(rec,wms,lotes,h,n,ui,principal){
  const e=h.esc,et=etapaPedido(rec);
  const barra=rec?`<div class="wms-etapas">${ETAPAS.map((s,i)=>`<span class="${et.hechos[i]?'done':''} ${i===et.idx?'actual':''}">${i+1} · ${s}</span>`).join('')}</div>`:'';
  const cam=[['red','Red CAL → Planta → Almacén'],['panoramica','Panorámica'],['fria','Cámara Fría'],['seca','Cámara Seca'],['lab','Laboratorio QM'],['pedido','Pedido Activo']];
  return `<section class="card wms-top">
    <div class="wms-top-fila">
      <div class="wms-pedido">${rec?`<small>PEDIDO ACTIVO · ${e(rec.cliente?.razon_social||'Cliente')} · ${e(String(rec.pedido.id_pedido).slice(0,8).toUpperCase())}</small>${barra}`:'<small>SIN PEDIDO ACTIVO</small><p class="ef-muted">El almacén sigue operando: recepción de Producción, Calidad y otros productos.</p>'}</div>
      <div class="wms-badges" id="wmsBadges">${badgesWMS(wms,lotes,h)}</div>
    </div>
    ${rec?`<div class="wms-siguiente">${principal}</div>`:''}
    <div class="wms-controles">
      <div class="wms-cams" role="group" aria-label="Vista de cámara">${cam.map(([k,t])=>`<button class="btn outline sm" data-wms-cam="${k}">${t}</button>`).join('')}</div>
      <div class="wms-reloj"><span id="wmsReloj">${e(fh(ui.ahora))}</span><span class="wms-vel" role="group" aria-label="Velocidad de simulación">${[1,60,600].map(v=>`<button class="btn sm ${ui.velocidad===v?'primary':'outline'}" data-wms-vel="${v}">${v}x</button>`).join('')}</span></div>
    </div>
    <div class="wms-tiempo" role="group" aria-label="Control de fecha y hora de la simulación">
      <label>Fecha y hora simulada <input type="datetime-local" step="60" id="wmsFechaHora" value="${e(String(ui.ahora||'').slice(0,16))}" min="${e(String(ui.minimo||'').slice(0,16))}"></label>
      <button class="btn sm outline" data-wms-tiempo="fijar">Ir</button>
      <button class="btn sm outline" data-wms-tiempo="-60">−1 h</button><button class="btn sm outline" data-wms-tiempo="60">+1 h</button><button class="btn sm outline" data-wms-tiempo="1440">+1 día</button>
      <button class="btn sm secondary" data-wms-tiempo="real">● Hora actual real</button>
    </div>
    ${ui.historico?`<div class="wms-historico"><b>Modo histórico · ${e(fh(ui.ahora))}</b> Se ocultan los lotes, documentos, decisiones de Calidad, picking, guías y bitácora posteriores a esta hora. Lo registrado hasta ${e(fh(ui.frontera))} no se borra: vuelve a aparecer al avanzar el reloj. Mientras estés en el pasado no se puede operar. ${'<button class="btn sm primary" data-wms-tiempo="frontera">Volver al presente simulado</button>'}</div>`:''}
  </section>`;
}

// ---------- inventario ----------
// «Seguimiento» solo para lotes en movimiento: recepción/putaway, o los del pedido activo hasta su salida.
export function accionesLote(l,rec){
  const delPedido=!!rec&&(l.pedidos||[]).some(p=>p.id_pedido===rec.pedido.id_pedido)&&rec.cifras.despachado<rec.cifras.pedido;
  return {seguir:l.estado_wms==='EN_RECEPCION'||delPedido,ubicar:['LIBERADO','RESERVADO','EN_INSPECCION','BLOQUEADO'].includes(l.estado_wms)};
}
export function htmlInventario(wms,h,n,ahora,rec=null){
  const e=h.esc;
  if(!wms)return '<p class="ef-muted">Cargando inventario del almacén…</p>';
  const lotes=lotesAhora(wms,ahora).filter(l=>l.estado_wms!=='DESPACHADO').sort((a,b)=>ORDEN[a.estado_wms]-ORDEN[b.estado_wms]||String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)));
  const fila=l=>{const [t,c]=ESTADO_UI[l.estado_wms]||[l.estado_wms,'neutral'];
    const barra=['EN_RECEPCION','EN_INSPECCION'].includes(l.estado_wms)?`<div class="wms-mini" title="${e(l.etapa)} ${l.estado_wms==='EN_INSPECCION'?l.pct_calidad:l.pct} %"><i style="width:${l.estado_wms==='EN_INSPECCION'?l.pct_calidad:l.pct}%"></i></div>`:'';
    const acc=l.puede_decidir?`${h.button('Liberar lote',`data-wms-decidir="liberar" data-lote="${e(l.id_lote)}"`,'primary sm')} ${h.button('Rechazar / Retener',`data-wms-decidir="rechazar" data-lote="${e(l.id_lote)}"`,'outline sm')}`:'';
    const ac=accionesLote(l,rec),mov=(ac.ubicar?h.button('📍 Ubicar',`data-wms-ubicar="${e(l.id_lote)}"`,'outline sm'):'')+' '+(ac.seguir?h.button('👁 Seguimiento',`data-wms-seguir="${e(l.id_lote)}"`,'secondary sm'):'');
    return `<tr><td><b>${e(l.id_lote)}</b></td><td>${e(nomP(n,l.id_producto))}</td><td class="num">${l.cajas}${l.reservadas?`<small class="ef-muted"> · ${l.reservadas} res.</small>`:''}</td><td>${h.badge(t,c)}${barra}<div class="wms-acc-in">${acc}${mov}${h.button('Detalle',`data-wms-detalle="${e(l.id_lote)}"`,'outline sm')}</div></td><td>${e(l.posicion||(l.subfase?'Muelle de recepción':'—'))}</td><td>${dm(l.fecha_vencimiento)}</td></tr>`;};
  const otros=Object.entries(wms.otros?.totales||{}).map(([alm,t])=>`<tr class="wms-otros"><td colspan="2">Otros productos · ${e(NAVES[alm].nombre)}</td><td class="num">${t.cajas}</td><td colspan="3"><small>${t.lotes} lotes · ${t.recepcion} recepción · ${t.inspeccion} inspección · ${t.liberados} liberados · ${t.staging} staging (ciclo automático)</small></td></tr>`).join('');
  const oc=Object.entries(wms.ocupacion||{}).map(([alm,o])=>`<span>${e(NAVES[alm].nombre)}: racks ${o.libre_pct}% libres · staging ${o.staging.libre_pct}% libre</span>`).join('');
  return `<div class="table-wrap"><table class="data-table wms-tabla"><thead><tr><th>Lote</th><th>Producto</th><th>Cajas</th><th>Estado</th><th>Posición</th><th>Vencimiento</th></tr></thead><tbody>${lotes.map(fila).join('')||'<tr><td colspan="6" class="ef-muted">Sin lotes de leche en el almacén.</td></tr>'}${otros}</tbody></table></div><p class="wms-ocupacion">${oc} · Reserva mínima 30 % para pedidos de leche</p>`;
}

// ---------- detalle de lote (modal) y documentos ----------
export function htmlDetalleLote(l,h,n,modo=''){
  const e=h.esc;if(!l)return '<p>Lote no encontrado.</p>';
  const [t,c]=ESTADO_UI[l.estado_wms]||[l.estado_wms,'neutral'];
  const docs=(l.documentos||[]).map(d=>`<details class="wms-doc"><summary><b>${e(d.codigo)}</b> · ${e(d.nombre||TIPOS_DOC[d.tipo]||d.tipo)} <small>${e(fh(d.fecha))}</small></summary><dl><dt>Documento</dt><dd>${e(d.nombre||TIPOS_DOC[d.tipo])}</dd><dt>Lote</dt><dd>${e(l.id_lote)}</dd><dt>Producto</dt><dd>${e(nomP(n,l.id_producto))} · ${l.cajas} cajas</dd><dt>Fecha</dt><dd>${e(fh(d.fecha))}</dd><dt>Responsable</dt><dd>${e(d.actor||'—')}</dd>${d.motivo?`<dt>Motivo</dt><dd>${e(d.motivo)}</dd>`:''}${d.cajas?`<dt>Cajas</dt><dd>${d.cajas}</dd>`:''}${d.nota?`<dt>Nota</dt><dd>${e(d.nota)}</dd>`:''}</dl></details>`).join('')||'<p class="ef-muted">Sin documentos.</p>';
  const ped=(l.pedidos||[]).map(p=>`${e(String(p.id_pedido).slice(0,8).toUpperCase())} (${p.cajas} cajas)`).join(', ');
  const hq=horasCalidad(l.id_producto);
  const decision=l.puede_decidir?`<section class="wms-decision"><h3>Decisión de Calidad · Dra. Elena Ríos (OP-QM-01)</h3>
    ${modo==='rechazar'?`<label class="field">Motivo del rechazo o retención<textarea id="wmsMotivo" maxlength="300" placeholder="Ej. Acidez fuera de especificación en la muestra 2."></textarea></label>${h.button('Confirmar rechazo / retención',`data-wms-confirmar="rechazar" data-lote="${e(l.id_lote)}"`,'danger')}`
    :`<label class="ef-check"><input type="checkbox" id="wmsConforme"> Confirmo que los análisis del lote son conformes (emite ${e(generarCodigoDoc('COA',l.id_lote))}).</label>${h.button('Liberar lote',`data-wms-confirmar="liberar" data-lote="${e(l.id_lote)}"`,'primary')} ${h.button('Rechazar / Retener',`data-wms-decidir="rechazar" data-lote="${e(l.id_lote)}"`,'outline')}`}</section>`:'';
  return `<header class="wms-modal-head"><div><small>LOTE · ${e(nomP(n,l.id_producto))}</small><h2>${e(l.id_lote)}</h2></div>${h.badge(t,c)}<button class="btn outline sm" data-wms-cerrar>Cerrar</button></header>
  <div class="wms-ficha"><dl>
    <dt>OP de origen</dt><dd>${e(l.referencia_op||l.referencia_pp_pi||'—')}${l.linea?` · ${e(l.linea)}`:''}</dd>
    <dt>Cajas</dt><dd>${l.cajas}${l.reservadas?` · ${l.reservadas} reservadas`:''}</dd>
    <dt>Almacén / posición</dt><dd>${e(l.almacen)} · ${e(l.posicion||'Muelle de recepción')}</dd>
    <dt>Etapa actual</dt><dd>${e(l.etapa||t)}${['EN_RECEPCION','EN_INSPECCION'].includes(l.estado_wms)?` · ${l.estado_wms==='EN_INSPECCION'?l.pct_calidad:l.pct} %`:''}</dd>
    <dt>TRP (llegada de planta)</dt><dd>${e(fh(l.fin))}</dd>
    <dt>Calidad</dt><dd>${hq?`${hq} h de cuarentena · disponible ${e(fh(l.disponible))}`:'—'}</dd>
    <dt>Vencimiento</dt><dd>${dm(l.fecha_vencimiento)}</dd>
    ${ped?`<dt>Reservas</dt><dd>${ped}</dd>`:''}
  </dl></div>
  <h3>Documentos y trazabilidad</h3>${docs}${decision}`;
}

// ---------- pop-up de la escena 3D ----------
export function describirSeleccion(u,datos,h,n){
  const e=h.esc,wms=datos?.wms,rec=datos?.rec,ahora=datos?.ahora;
  if(u.tipo==='lote'){
    const l=lotesAhora(wms,ahora).find(x=>x.id_lote===u.id_lote);if(!l)return '';
    const [t]=ESTADO_UI[l.estado_wms]||[l.estado_wms];const p=l.estado_wms==='EN_INSPECCION'?l.pct_calidad:l.estado_wms==='EN_RECEPCION'?l.pct:100;
    return `<small>LOTE</small><h4>${e(l.id_lote)}</h4><p>${e(nomP(n,l.id_producto))} · ${l.cajas} cajas</p><p><b>${e(t)}</b> · ${e(l.etapa||'')}</p><div class="wms-mini grande"><i style="width:${p}%"></i></div><small>${p} % de su etapa</small>
      <button class="btn outline sm" data-wms-mas>Más detalle</button>${(()=>{const ac=accionesLote(l,rec);return (ac.ubicar?` <button class="btn outline sm" data-wms-ubicar="${e(l.id_lote)}">📍 Ubicar</button>`:'')+(ac.seguir?` <button class="btn secondary sm" data-wms-seguir="${e(l.id_lote)}">👁 Seguimiento</button>`:'');})()}<div class="wms-pop-mas"><p>Posición: ${e(l.posicion||'Muelle de recepción')}</p><p>Vence: ${dm(l.fecha_vencimiento)}</p><p>OP: ${e(l.referencia_op||'—')}</p><p>Documentos: ${(l.documentos||[]).map(d=>e(d.codigo)).join(', ')||'—'}</p></div>`;
  }
  if(u.tipo==='operario'){
    const o=OPERARIOS.find(x=>x.id===u.id);
    if(!o){const id=String(u.id||''),rol=/^AUXPICK/.test(id)?['Auxiliar de picking','Apoya el picking y la verificación en la mesa de escaneo del staging.']:/^AYU/.test(id)?['Ayudante de despacho','Acomoda los pallets dentro del furgón y los asegura para el viaje.']:/^COND/.test(id)?['Conductor del camión asignado','Revisa la guía de remisión y supervisa la carga de su unidad.']:['Operario de almacén','Atiende otros pedidos del turno.'];
      return `<small>ALMACÉN</small><h4>${e(rol[0])}</h4><p>${e(rol[1])}</p>`;}
    const lotes=lotesAhora(wms,ahora),et=etapaPedido(rec);
    let etapa,pct;
    if(o.id==='OP-WMS-REC'){const l=lotes.find(x=>x.estado_wms==='EN_RECEPCION');etapa=l?`${l.etapa} · ${l.id_lote}`:'Sin lotes en recepción';pct=l?l.pct:100;}
    else if(o.id==='OP-QM-01'){const q=lotes.filter(x=>x.estado_wms==='EN_INSPECCION');etapa=q.length?`${q.length} lote(s) en cuarentena`:'Sin lotes en cuarentena';pct=q.length?Math.round(q.reduce((s,x)=>s+x.pct_calidad,0)/q.length):100;}
    else if(et){const propia=o.id===et.responsable;etapa=propia?`${et.texto} del pedido`:et.idx<2?'Espera el embalaje del pedido':'Etapa cumplida';pct=propia?et.pct:et.idx>=2?100:0;}
    else{etapa='Sin pedido activo';pct=0;}
    return `<small>${e(o.id)}</small><h4>${e(o.nombre)}</h4><p>${e(o.rol)}</p><p><b>${e(etapa)}</b></p><div class="wms-mini grande"><i style="width:${pct}%"></i></div><small>${pct} %</small>
      <button class="btn outline sm" data-wms-mas>Más detalle</button><div class="wms-pop-mas"><ul>${o.funciones.map(f=>`<li>${e(f)}</li>`).join('')}</ul></div>`;
  }
  if(u.tipo==='otros'||u.tipo==='otros_operario'){
    const t=wms?.otros?.totales||{};
    return `<small>OTROS PRODUCTOS</small><h4>Recibiendo / Almacenando Otros Productos</h4>${Object.entries(t).map(([alm,x])=>`<p>${e(NAVES[alm].nombre)}: ${x.lotes} lotes · ${x.cajas} cajas</p>`).join('')}<small>Operación automática; no usa pedidos ni pide autorizaciones.</small>`;
  }
  if(u.tipo==='planta')return `<small>PRODUCCIÓN</small><h4>Planta Huachipa</h4><p>Líneas LP-01 (leche fresca), LP-02 (UHT) y LP-03 (evaporada). El producto terminado pasa por fajas cubiertas a los portones de recepción del almacén.</p><small>Vista exterior: la operación interna se sigue en Producción (MES).</small>`;
  if(u.tipo==='silo')return `<small>${e(u.codigo)}</small><h4>Silo de leche cruda</h4><p>Recibe la leche de las cisternas tras el muestreo de recepción y abastece a las líneas de la planta.</p>`;
  if(u.tipo==='cal')return `<small>${e(u.id)}</small><h4>${e(u.nombre)}</h4><p>Centro de acopio a ${e(u.km)} km de la planta: recibe la leche de los ganaderos, la enfría a 4 °C y la despacha en cisternas.</p>`;
  if(u.tipo==='cisterna')return `<small>TRANSPORTE DE LECHE CRUDA</small><h4>Cisterna isotérmica</h4><p>Ciclo continuo: centro de acopio → carretera → recepción de leche de la planta (muestreo y descarga) → regreso.</p>`;
  if(u.tipo==='estacion')return `<small>${e(NAVES[u.alm]?.nombre||u.alm)} · STAGING</small><h4>Estación de packing ${u.n}</h4><p>${u.nuestra?'Estación asignada al pedido activo: verificación con escáner, consolidación, stretch film, esquineros, zunchos y etiqueta de despacho.':'Atiende otros pedidos del turno mientras avanza el pedido activo.'}</p>`;
  if(u.tipo==='vehiculo')return `<small>EQUIPO DE MANIPULACIÓN</small><h4>Transpaleta eléctrica</h4><p>Lleva el pallet de tránsito entre los racks, el carril del pedido y las estaciones de packing.</p>`;
  if(u.tipo==='montacargas')return `<small>${e(u.id||'')}</small><h4>Montacargas</h4><p>${/^MC-M/.test(u.id||'')?'Montacargas de muelle: sube los pallets embalados por la rampa niveladora al camión asignado.':'Mueve pallets entre recepción, racks y staging.'}</p>`;
  if(u.tipo==='maquina')return `<small>${e(u.codigo)}</small><h4>${e(u.nombre)}</h4><p>${e(u.funcion)}</p>`;
  if(u.tipo==='laboratorio'){const q=lotesAhora(wms,ahora).filter(x=>x.estado_wms==='EN_INSPECCION');return `<small>CALIDAD</small><h4>Laboratorio QM</h4><p>${q.length?`${q.length} lote(s) en cuarentena; ${q.filter(x=>x.puede_decidir).length} listos para decisión.`:'Sin lotes de leche en cuarentena.'}</p>`;}
  return '';
}

// ---------- vista completa ----------
export function vistaAlmacenChat(rec,h,n,chat,calidad,wms=null,ui={}){
  const e=h.esc,nom=id=>n[id]||id,ahora=ui.ahora;
  const lotes=lotesAhora(wms,ahora);
  let principal='',chatHtml='',detalle='',panelIncPend='',embalajeVisible='';
  if(rec){
    const borr=rec.picking_borrador||[];
    const total=borr.reduce((s,l)=>s+Number(l.cajas),0);
    const mensajes=[{rol:'agente',texto:'Buenos días, Sebastián. 🙂\nTienes un pedido de '+(rec.cliente?.razon_social||'cliente')+' por '+rec.cifras.pedido+' cajas:\n'+rec.lineas.map(l=>nom(l.id_producto)+': '+l.pedido+' cajas').join('\n')+'\n'+(rec.picking_guia?.texto||'Consulta la siguiente tarea.')},...(chat?.mensajes||[])];
    const bubbles=mensajes.map(m=>'<div class="chat-row '+(m.rol==='operario'?'client':'')+'">'+(m.rol==='operario'?'':'<div class="avatar">W</div>')+'<div class="bubble">'+e(m.texto)+'</div></div>').join('');
    const tabla=borr.map(l=>{const p=rec.lineas.find(x=>x.id_producto===l.id_producto);return '<tr><td>'+e(nom(l.id_producto))+'</td><td>'+e(p.pedido)+'</td><td>'+e(l.cajas)+'</td><td>'+e(p.preparado)+'</td><td>'+h.badge(l.reportado?'Reportado':'Por verificar',l.reportado?'success':'warn')+'</td></tr>';}).join('');
    const lotesPed=rec.lotes.map(l=>'<tr><td>'+e(l.id_lote)+'</td><td>'+e(l.ubicacion_demo||'Sin posición')+'</td><td>'+e(l.cajas)+'</td><td>'+e(l.fecha_vencimiento)+'</td><td>'+h.badge(l.calidad==='LIBERADO'&&l.fecha_vencimiento>rec.hoy?'Disponible':'No elegible',l.calidad==='LIBERADO'&&l.fecha_vencimiento>rec.hoy?'success':'warn')+'</td></tr>').join('');
    const avance=rec.lineas.map(l=>{const b=borr.find(x=>x.id_producto===l.id_producto);const p=Math.round(100*Number(b?.cajas||0)/Math.max(1,l.pedido));return '<div class="ef-progress-row"><span>'+e(nom(l.id_producto))+'</span><b>'+e(b?.cajas||0)+' / '+e(l.pedido)+'</b><div class="ef-meter"><i style="width:'+Math.min(100,p)+'%"></i></div></div>';}).join('');
    const g=rec.guia_pendiente;
    const listo=borr.length>0&&total>rec.cifras.despachado&&borr.every(l=>l.reportado&&l.cajas===(rec.tramo_picking?.lineas.find(x=>x.id_producto===l.id_producto)?.cajas??rec.lineas.find(x=>x.id_producto===l.id_producto).pedido));
    const accion=g?.transporte?.paradas?(g.transporte.carga_confirmada_sim?h.button('Ir a Tránsito GPS →','data-view="ag_transporte"','primary'):''):rec.tms_plan?h.button('🚛 Ir a Planificación de Flota (TMS) →','data-view="ag_transporte"','primary'):g?h.button('Continuar a Transporte →','data-view="ag_transporte"','primary'):rec.cifras.despachado>=rec.cifras.pedido?h.button('Ver seguimiento de Transporte','data-view="ag_transporte"','primary'):rec.embalaje&&rec.carga_pendiente?h.button('Revisar planificación','data-view="ag_transporte"','primary'):(listo||rec.carga_pendiente)?'<p>Verifica físicamente que las cajas estén recogidas y embaladas. Una sola confirmación activa la planificación y la guía.</p>'+h.button('Confirmar preparación y embalaje','data-rec="finalizar_almacen"','primary'):'<p>'+e(rec.picking_guia?.texto||'Registra las cantidades físicas para continuar.')+'</p>';
    const incidencias=rec.incidencias_picking||[],pendientes=incidencias.filter(i=>i.estado==='PENDIENTE');
    const panelInc='<section class="card ef-panel"><h2>Incidencias de picking · '+pendientes.length+' pendientes</h2><p class="ef-muted">Revisión por supervisor (rol simulado). No modifica cantidades ni autoriza entregas parciales.</p>'+(incidencias.length?incidencias.map(i=>'<div class="notice '+(i.estado==='PENDIENTE'?'warn':'')+'"><b>'+e(nom(i.producto))+' · '+e(i.estado)+'</b><p>'+e(i.descripcion)+'</p>'+(i.estado==='PENDIENTE'?'<label class="field">Resultado de la revisión<textarea maxlength="500" data-revision-incidencia="'+e(i.id)+'" placeholder="Ej. Faltante verificado físicamente; escalar a Comercial."></textarea></label>'+h.button('Registrar revisión del supervisor','data-rec="revisar_incidencia" data-incidencia="'+e(i.id)+'"','primary'):'')+'</div>').join(''):'<p>No hay incidencias registradas.</p>')+'</section>';
    const parcial=!pendientes.length&&!listo&&!rec.carga_pendiente&&borr.length>0&&borr.every(l=>l.reportado)&&total>rec.cifras.despachado?h.button('Confirmar picking parcial','data-almacen-msg="Confirmar picking parcial"','outline'):'';
    const tramo=rec.tramo_picking;const despachoTMS=g?.transporte?.paradas;const meta=despachoTMS?'<p><b>Despacho en curso:</b> '+e(g.transporte.cajas)+' cajas al camión '+e(g.transporte.vehiculo)+' (placa '+e(g.transporte.placa)+', '+e(g.transporte.conductor)+'). Revisa la carga en la tarjeta de despacho de arriba.</p>':rec.tms_plan?'<p><b>Embalaje confirmado.</b> Transporte está eligiendo camión, tripulación y ruta; luego vuelves aquí para la carga.</p>':tramo?'<p><b>Tramo pactado '+e(tramo.fecha)+'</b> · '+e(tramo.lineas.reduce((n,l)=>n+l.cajas,0)-rec.cifras.despachado)+' cajas pendientes de preparar para esta entrega (acumulado objetivo '+e(tramo.lineas.reduce((n,l)=>n+l.cajas,0))+').</p>':'';
    principal='<small>SIGUIENTE PASO</small>'+meta+(rec.incorporacion_pendiente?'<div class="notice warn">Este pedido tiene producción liberada en una sesión anterior que todavía no está incorporada al inventario. '+h.button('Incorporar cajas liberadas','data-rec="liberar_calidad"','primary')+'</div>':'')+(pendientes.length?'<p>Revisión del supervisor pendiente. Registra el resultado en el panel de incidencias antes de cerrar.</p>':accion+parcial);
    panelIncPend=pendientes.length?panelInc:'';
    const pc=rec.embalaje&&(rec.carga_pendiente||g||rec.cifras.despachado>0)?generarCodigoDoc('PC',rec.pedido.id_pedido):null,gre=g||rec.cifras.despachado>0?generarCodigoDoc('GRE',rec.pedido.id_pedido):null;
    const docsPed=(pc||gre)?'<p class="wms-docs-ped">Documentos del pedido: '+[pc&&`<b>${e(pc)}</b> Plan de Carga`,gre&&`<b>${e(gre)}</b> Guía de Remisión Electrónica${g?' ('+e(g.numero)+')':''}`].filter(Boolean).join(' · ')+'</p>':'';
    const despacho='<section class="card ef-panel"><h2>Embalaje y despacho</h2>'+(rec.carga_pendiente&&!rec.embalaje?'<p>Traslada las '+rec.carga_pendiente.cajas+' cajas preparadas al área de embalaje. Revisa envases, etiquetas y acondicionamiento de la leche fresca.</p><label class="ef-check"><input type="checkbox" id="embalajeConforme"> Confirmo que revisé físicamente el embalaje y la carga.</label>'+h.button('Confirmar embalaje','data-rec="embalar"','primary'):g?'<p>Guía '+e(g.numero)+' emitida desde Almacén (no descuenta stock). El conductor todavía debe confirmar la salida.</p>'+h.button('Ver guía de remisión','data-doc="guia" data-id="'+e(g.id)+'"','primary')+' '+h.button('Ir a Transporte','data-view="ag_transporte"','outline'):rec.carga_pendiente&&rec.embalaje?'<p>Embalaje confirmado. Transporte debe validar el vehículo y horario; con esos datos el agente emitirá automáticamente la guía.</p>'+h.button('Ver planificación','data-view="ag_transporte"','primary'):'<p>Confirma el picking para continuar con el embalaje de la mercadería.</p>')+docsPed+'</section>';
    embalajeVisible=rec.carga_pendiente&&!rec.embalaje?despacho:'';
    chatHtml='<section class="card ef-panel ef-wms-chat"><h2>Chat SIE · Sebastián</h2><p class="ef-muted">Pedido '+e(String(rec.pedido.id_pedido).slice(0,8).toUpperCase())+' · '+e(chat?.motor||'IA operativa con respaldo de reglas')+'</p><div class="chat-messages">'+bubbles+'</div>'+chipsHtml(sugerenciasAlmacen(rec),'data-almacen-msg',h,{destino:'#almacenChatForm textarea'})+'<form class="composer" id="almacenChatForm"><textarea name="mensaje" required maxlength="500" aria-label="Mensaje al agente de almacén" placeholder="'+e(rec.cifras.despachado>0?'Ej. Encontré las cajas de este tramo':'Ej. Encontré 50 cajas de evaporada')+'"></textarea><button type="submit" aria-label="Enviar mensaje">➤</button></form></section>';
    detalle='<details class="card wms-detalle-pedido"><summary>Detalle del picking del pedido · avance por producto e incidencias</summary>'+
      '<section class="card ef-panel"><h2>Picking por producto</h2>'+avance+'<div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Pedido</th><th>Reportado</th><th>Confirmado</th><th>Estado</th></tr></thead><tbody>'+tabla+'</tbody></table></div><p class="ef-muted">El avance se guarda en bitácora y solo el cierre explícito registra la preparación. Si ya hubo un despacho, reporta las cajas de este tramo o indica «total» para el acumulado.</p></section>'+
      (embalajeVisible?'':despacho)+(!pendientes.length?panelInc:'')+
      (rec.solicitud?'<div class="notice warn">Cambio de entrega: '+e(rec.solicitud.estado.replaceAll('_',' '))+'. Revisa Comercial y Jefatura.</div>':'')+'</details>';
  }else{
    chatHtml='<section class="card ef-panel ef-wms-chat"><h2>Chat SIE</h2><p class="ef-muted">Confirma un pedido para conversar con Sebastián sobre su picking. Recepción, Calidad y otros productos siguen visibles en la escena.</p></section>';
  }
  return h.head('▦','Almacén · WMS','Simulación en vivo: recepción de Producción, Calidad, picking del pedido y despacho')+
    bloqueSuperior(rec,wms,lotes,h,n,ui,principal)+panelIncPend+embalajeVisible+
    `<section class="wms3d-host" id="wms3dHost" aria-label="Simulación 3D del almacén">${ui.error?`<div class="notice warn">${e(ui.error)}</div>`:''}</section>`+
    `<div class="wms-inferior"><section class="card ef-panel"><h2>Inventario · stock_lotes</h2><div id="wmsInventario">${htmlInventario(wms,h,n,ahora,rec)}</div></section>${chatHtml}</div>`+
    detalle+'<dialog class="wms-modal" id="wmsModal"></dialog>';
}
