import {chipsHtml,sugerenciasTransporte} from './chat-sugerencias.js?v=3';
// Vista del TMS (Transporte y Distribución): 5 etapas por camión, mapa en vivo, tarjeta ejecutiva, interior del camión,
// «Más detalle» y chat del conductor / torre de control. La telemetría se calcula con el reloj de la simulación.
import {ETAPAS_TMS,etapaTMS,telemetria,FLOTA_TMS,PERSONAL_TMS,INCIDENTES,CAJAS_PALLET,minutosDescarga,leerVentana} from './tms-modelo.js?v=2';
import {generarCodigoDoc} from './wms-modelo.js?v=2';
import {htmlPlanTMS,htmlParadas,ETAPAS_PLAN,estadoCarga} from './tms-plan-ui.js?v=2';

const COLOR_PROD={'PRD-001':'#2563eb','PRD-002':'#d97706','PRD-003':'#0891b2'};
const hhmm=x=>String(x||'').slice(11,16)||'—';
const ESTADO_TXT={PROGRAMADO:'Programado',EN_RUTA:'En ruta',EN_RUTA_INCIDENTE:'En ruta · incidente',DETENIDO_SEMAFORO:'Detenido · semáforo',DESVIO_INCIDENTE:'Detenido · desvío por incidente',EN_DESCARGA:'En descarga',DESCARGA_COMPLETA:'Descarga completa',ENTREGADO:'Entregado'};
export const guiasTMS=rec=>(rec?.guias||[]).filter(g=>g.transporte?.tms);
export function guiaSeleccionada(rec,id){const gs=guiasTMS(rec);return gs.find(g=>g.id===id)||gs.find(g=>g.estado!=='ENTREGADA')||gs.at(-1)||null;}
export function telemetriaGuia(g,ahora){
  if(!g)return null;
  const t=telemetria(g.transporte,ahora,{cajasPedido:g.transporte.cajas});
  return g.estado==='ENTREGADA'?{...t,estado:'ENTREGADO'}:g.estado==='EMITIDA'?{...t,estado:'PROGRAMADO'}:t;
}
// Pallets del camión en orden LIFO: al fondo la parada consolidada; hacia las puertas el pedido activo (por lote).
export function palletsCamion(g,rec){
  const t=g.transporte,ps=[];
  if(t.consolidado){const n=Math.ceil(t.consolidado.cajas/CAJAS_PALLET);for(let i=0;i<n;i++)ps.push({id:`CONS-${i+1}`,producto:t.consolidado.producto,cajas:Math.min(CAJAS_PALLET,t.consolidado.cajas-i*CAJAS_PALLET),consolidado:true,lote:'Pedido consolidado'});}
  const lotes=(t.lotes?.length?t.lotes:rec?.lotes||[]).map(l=>({...l,resto:Number(l.cajas)}));
  for(const l of g.lineas){let c=Number(l.cajas);while(c>0){const n=Math.min(CAJAS_PALLET,c);const lote=lotes.find(x=>x.id_producto===l.id_producto&&x.resto>0);if(lote)lote.resto-=n;ps.push({id:`P-${ps.length+1}`,producto:l.id_producto,cajas:n,lote:lote?.id_lote||'Producción liberada'});c-=n;}}
  return ps;
}
function interiorSVG(g,rec,tel){
  const t=g.transporte,v=FLOTA_TMS.find(x=>x.id===t.vehiculo),ps=palletsCamion(g,rec),propios=ps.filter(p=>!p.consolidado);
  const desc=tel?.descarga?Math.floor(propios.length*tel.descarga.pct/100):g.estado==='ENTREGADA'?propios.length:0;
  const filas=2,cols=Math.ceil(v.pallets/filas),W=620,H=200,x0=40,cw=(W-80)/cols;
  // Orden de carga: consolidado al fondo (izquierda), pedido activo hacia las puertas (derecha). Se descarga de la puerta hacia adentro.
  const orden=[...ps];const celdas=orden.map((p,i)=>{const col=Math.floor(i/filas),fila=i%filas,idx=propios.indexOf(p),fuera=!p.consolidado&&idx>=propios.length-desc;
    const x=x0+col*cw+4,y=40+fila*70;return `<g opacity="${fuera?0.15:1}"><rect x="${x}" y="${y}" width="${cw-8}" height="60" rx="6" fill="${p.consolidado?'#9ca3af':COLOR_PROD[p.producto]||'#64748b'}" stroke="#0f172a" stroke-width="1"/>
      <text x="${x+(cw-8)/2}" y="${y+26}" text-anchor="middle" font-size="10" fill="#fff" font-weight="700">${p.consolidado?'CONS':p.producto.slice(-3)} · ${p.cajas}</text><text x="${x+(cw-8)/2}" y="${y+42}" text-anchor="middle" font-size="8.5" fill="#fff">${String(p.lote).slice(0,16)}</text>${fuera?`<text x="${x+(cw-8)/2}" y="${y+55}" text-anchor="middle" font-size="9" fill="#0f172a" font-weight="800">ENTREGADO</text>`:''}</g>`;}).join('');
  const mamparo=v.bitemp?`<line x1="${x0+cw*Math.ceil(5/filas)}" y1="30" x2="${x0+cw*Math.ceil(5/filas)}" y2="180" stroke="#0ea5e9" stroke-width="5" stroke-dasharray="6 4"/><text x="${x0+cw*Math.ceil(5/filas)+6}" y="26" font-size="11" fill="#0369a1">Mamparo térmico</text>`:'';
  const temp=t.modo==='seco'?'Ambiente 21,5 °C':`${String(tel?.temp_c??3.6).replace('.',',')} °C`;
  return `<svg viewBox="0 0 ${W} ${H+40}" class="tms-interior" role="img" aria-label="Interior del camión vista de planta">
    <rect x="${x0-6}" y="30" width="${W-x0-34}" height="150" rx="10" fill="#f1f5f9" stroke="#334155" stroke-width="3"/>
    <rect x="${W-34}" y="60" width="24" height="90" rx="4" fill="#334155"/><text x="${W-22}" y="175" font-size="10" text-anchor="middle" fill="#334155">Puertas</text>
    <text x="${x0}" y="22" font-size="11" fill="#475569">Fondo (cabina) ← carga LIFO → puertas traseras</text>${mamparo}${celdas}
    <text x="${x0}" y="${H+30}" font-size="11.5" fill="#0f172a">🌡 ${v.bitemp?`Delantero ${String(tel?.temp_c??3.6).replace('.',',')} °C · Trasero ambiente`:temp}</text></svg>`;
}
export function htmlInterior(g,rec,tel,h){
  const e=h.esc,t=g.transporte,v=FLOTA_TMS.find(x=>x.id===t.vehiculo);
  const pk=Math.round(100*t.peso_kg/v.kg),pv=Math.round(100*t.volumen_m3/v.m3),cons=t.consolidado?t.consolidado.cajas:0;
  const barra=(n,p)=>`<div class="ef-progress-row"><span>${n}</span><b>${p} %</b><div class="ef-meter"><i style="width:${Math.min(100,p)}%"></i></div></div>`;
  return `<header class="wms-modal-head"><div><small>INTERIOR DEL CAMIÓN · ${e(g.numero)}</small><h2>${e(t.vehiculo)} · ${e(t.placa)}</h2></div><button class="btn outline sm" data-tms-cerrar>Cerrar</button></header>
  <p class="ef-muted">${e(v.tipo)} · ${e(t.temperatura_objetivo)}</p>${interiorSVG(g,rec,tel)}
  <div class="tms-leyenda">${Object.entries(COLOR_PROD).map(([p,c])=>`<span><i style="background:${c}"></i>${p}</span>`).join('')}<span><i style="background:#9ca3af"></i>Parada consolidada</span></div>
  ${barra('Peso ocupado (pedido)',pk)}${barra('Volumen ocupado (pedido)',pv)}${cons?`<p class="ef-muted">Más ${cons} cajas del pedido consolidado (${e(t.consolidado.cliente)}).</p>`:''}
  ${tel?.descarga?`<p><b>Descarga ${tel.descarga.pct} %</b> · ${tel.descarga.min} min (15 + 2 × ${t.cajas}/50) · termina ${hhmm(tel.descarga.fin)}</p>`:''}
  <div class="tms-crew"><div><small>CONDUCTOR</small><b>${e(t.conductor)}</b><span>${e(t.conductor_id)} · licencia A-IIIc</span></div>${t.ayudante?`<div><small>AYUDANTE</small><b>${e(t.ayudante.nombre)}</b><span>${e(t.ayudante.motivo)}</span></div>`:''}</div>`;
}
function docs(g,rec){
  const t=g.transporte,idp=rec.pedido.id_pedido,pod=(rec.recepciones||[]).find(r=>r.id_guia===g.id),fac=(rec.facturas||[]).find(f=>(f.lineas||[]).length&&pod);
  return [['OT',t.docs?.OT,'Orden de Transporte',true],['MC',t.docs?.MC,'Manifiesto de carga y check-list sanitario',true],['GR',g.numero,'Guía de Remisión Electrónica (emitida por Almacén)',true],
    ['POD',generarCodigoDoc('POD',idp)+(t.camiones>1?'-'+t.camion:''),'Constancia digital de entrega',!!pod],['FAC',fac?.numero||generarCodigoDoc('FAC',idp),'Factura electrónica (autoriza Finanzas)',!!fac]];
}
export function vistaTMS(rec,h,n,chat,ui={}){
  const e=h.esc,gs=guiasTMS(rec),g=guiaSeleccionada(rec,ui.sel),ahora=ui.ahora;
  const head=h.head('🚚','Transporte y Distribución · TMS','Raciemsa / DEPRODECA · flota, ruta óptima con Google Maps, tránsito en vivo, descarga y POD');
  const mensajes=[{rol:'agente',texto:g?`Torre de control: ${gs.length} camión(es) para ${rec.cliente?.razon_social||'el cliente'}. Puedes escribir «¿Dónde estás?», «Ya salí», «Tráfico pesado», «Aprobar desvío», «Confirmar pago contra entrega» o «Entregado a Juan Pérez a las 10:30».`:''+(rec.tms_plan?'Torre de control lista: Almacén ya embaló el pedido. Planifiquemos el traslado.':'Torre de control lista. Esperamos el embalaje de Almacén.')},...(chat?.mensajes||[])]
    .map(m=>`<div class="chat-row ${m.rol==='conductor'?'client':''}">${m.rol==='conductor'?'':'<div class="avatar">T</div>'}<div class="bubble">${e(m.texto)}</div></div>`).join('');
  const chatHtml=`<section class="card ef-panel ef-wms-chat"><h2>Chat · conductor y torre de control</h2><div class="chat-messages">${mensajes}</div>${chipsHtml(sugerenciasTransporte(rec),'data-transporte-msg',h,{destino:'#transporteChatForm textarea'})}<form class="composer" id="transporteChatForm"><textarea name="mensaje" required maxlength="500" aria-label="Mensaje al conductor" placeholder="Ej. Entregado a Juan Pérez a las 10:30"></textarea><button type="submit" aria-label="Enviar mensaje">➤</button></form></section>`;
  if(!g&&rec.tms_plan)return head+htmlPlanTMS(rec,h,ui)+chatHtml;
  if(!g){
    const listo=rec.embalaje&&rec.carga_pendiente;
    const ventanaCliente=rec.cliente?.ventana_desde?`${rec.cliente.ventana_desde}–${rec.cliente.ventana_hasta}`:null;
    return head+`<section class="card tms-top"><div class="wms-etapas">${ETAPAS_TMS.map((s,i)=>`<span class="${i===0?'actual':''}">${i+1} · ${s}</span>`).join('')}</div>
      <div class="wms-siguiente"><small>SIGUIENTE PASO</small>${listo?`<p>Carga embalada: ${rec.carga_pendiente.cajas} cajas (${rec.carga_pendiente.peso_kg} kg · ${rec.carga_pendiente.volumen_m3} m³). El TMS elige el mínimo de camiones compatibles (frío/seco), suma una parada consolidada si sobra ≥ 25 % y asigna la tripulación.</p>
      ${ventanaCliente?`<p>Ventana del cliente: <b>${e(ventanaCliente)}</b></p>`:`<label class="field" style="max-width:220px">Ventana de entrega<select data-ventana>${(rec.ventanas||[]).map(v=>`<option>${e(v)}</option>`).join('')}</select></label>`}
      ${h.button('Planificar flota y emitir guías','data-rec="planificar_transporte"','primary')}`:`<p>${rec.embalaje?'No hay carga pendiente de despacho.':'Esperamos que Almacén confirme el embalaje (Sebastián). Al hacerlo, el TMS planifica automáticamente.'}</p>`}</div></section>`+chatHtml;
  }
  const t=g.transporte,tel=telemetriaGuia(g,ahora),finOk=rec.finanzas?.liberado!==false,factura=(rec.facturas||[]).length>0&&g.estado==='ENTREGADA';
  const et=etapaTMS(g,{finanzasOk:finOk,factura},tel),contra=rec.pedido.forma_pago==='CONTADO';
  const pagoOk=(rec.bitacora||[]).some(b=>b.detalle?.tipo==='PAGO_CONTRA_ENTREGA'&&b.detalle.id_guia===g.id);
  const pendDesvio=(t.incidentes||[]).some(i=>i.pendiente_aprobacion)||(t.riesgo_ventana&&g.estado==='DESPACHADA'&&!(t.incidentes||[]).some(i=>i.aprobado));
  const alertas=[!finOk&&`<div class="notice error"><b>Salida bloqueada:</b> Finanzas debe validar el adelanto acordado (${h.money(rec.finanzas.pendiente||0)}). ${h.button('Ir a Finanzas','data-view="ag_finanzas"','outline sm')}</div>`,
    t.ruta?.coordinar_ventana&&`<div class="notice error"><b>Ninguna ruta llega dentro de la ventana ${e(t.ventana)}</b> con el tráfico actual. Coordina otro horario con el cliente (Comercial).</div>`,
    pendDesvio&&`<div class="notice warn"><b>Riesgo para la ventana ${e(t.ventana)}</b> · ETA ${e(t.eta_actual)}. Comercial fue alertado. Fernando Ruiz (OP-TMS-01) debe aprobar el desvío o la reprogramación. ${h.button('Aprobar desvío','data-tms-accion="aprobar" data-guia="'+e(g.id)+'"','primary sm')}</div>`].filter(Boolean).join('');
  // Siguiente paso del camión seleccionado.
  let paso;
  const conParadas=!!t.paradas,ca=conParadas?estadoCarga(g,ahora):null,prop=conParadas?tel.paradas?.find(p=>p.propio):null,cobrado=(rec.cuentas_por_cobrar||[]).length&&(rec.cuentas_por_cobrar||[]).every(c=>Number(c.saldo)<=0);
  if(conParadas){
    if(g.estado==='EMITIDA')paso=!ca.confirmada?`<p>Almacén está cargando el pedido en ${e(t.vehiculo)} (${ca.pct} %, termina ${hhmm(ca.fin)}). Pedro Salazar confirmará cuando todo esté arriba.</p>${h.button('Ir a Almacén · despacho →','data-view="ag_almacen"','outline sm')}`
      :!finOk?'<p>Salida bloqueada hasta que Finanzas valide el adelanto.</p>':`<p>Todo el pedido está cargado. Confirma la partida para registrar la hora de salida (salida prevista ${e(t.hora_salida)}).</p>${h.button('🚦 Confirmar partida','data-rec="salida_guia" data-guia="'+e(g.id)+'"','primary')}`;
    else if(g.estado==='DESPACHADA'&&tel.estado!=='EN_CLIENTE')paso=`<p>En tránsito: tu pedido va al ${tel.pct_pedido} % de su tramo · llegada estimada ${hhmm(tel.eta)}.${tel.proxima?` Próxima parada: ${tel.proxima.orden}. ${e(tel.proxima.cliente)} (a ${tel.proxima.km_restante} km).`:''}</p>`;
    else if(g.estado==='DESPACHADA')paso=`<p>El camión llegó a <b>${e(rec.cliente?.razon_social||'')}</b>. Confirma cuando termines de entregar las ${t.cajas} cajas a ${e(rec.cliente?.contacto||'la persona encargada')}.</p><label class="pod-campo"><b>Constancia de entrega (POD)</b><input id="podNombre" maxlength="80" autocomplete="off" placeholder="Nombre y apellido de quien recibe"></label>${h.button('✅ Entrega terminada','data-tms-plan="entrega" data-guia="'+e(g.id)+'"','primary')}`;
    else paso=contra?(cobrado?`<p>✅ Pago confirmado. Entrega a ${e(rec.cliente?.razon_social||'')} exitosa. El camión sigue con sus demás paradas.</p>`:`<p>Pago al contado: Finanzas debe registrar el monto exacto para emitir la factura.</p>${h.button('Ir a Finanzas · registrar pago →','data-fin-contado="1"','primary sm')}`)
      :`<p>✅ Entrega registrada. ${e(rec.cliente?.razon_social||'El cliente')} paga a crédito (${rec.cliente?.plazo_credito_dias||30} días). ${factura?'Factura emitida.':'Finanzas emite la factura electrónica.'}</p>${factura?'':h.button('Ir a Finanzas →','data-view="ag_finanzas"','outline sm')}`;
  }
  else if(g.estado==='EMITIDA')paso=!finOk?'<p>Salida bloqueada hasta la validación de Finanzas.</p>':t.ruta?.real?`<p>Ruta óptima ${e(t.ruta.id)} · ${e(t.ruta.via)} · salida ${e(t.hora_salida)} · ETA ${e(t.eta_prevista)}. Al confirmar la salida se descuenta el stock en Almacén.</p>${t.ruta.coordinar_ventana?'':h.button('Confirmar salida','data-rec="salida_guia" data-guia="'+e(g.id)+'"','primary')}`:'<p>Calculando rutas reales con tráfico en Google Maps…</p>';
  else if(g.estado==='DESPACHADA'&&!tel.llegada)paso=`<p>En tránsito: ${tel.km} de ${tel.km_total} km (${tel.pct} %). ETA ${hhmm(tel.eta)}.</p>`;
  else if(g.estado==='DESPACHADA'&&!tel.descarga?.completa)paso=`<p>Descargando pallet por pallet: ${tel.descarga.pct} % (termina ${hhmm(tel.descarga.fin)}).</p>${contra&&!pagoOk?h.button('Confirmar pago contra entrega recibido','data-tms-accion="pago" data-guia="'+e(g.id)+'"','outline'):''}`;
  else if(g.estado==='DESPACHADA')paso=contra&&!pagoOk?`<p>Pago contra entrega: el conductor debe confirmar el pago antes del POD.</p>${h.button('Confirmar pago contra entrega recibido','data-tms-accion="pago" data-guia="'+e(g.id)+'"','primary')}`
    :`<div class="tms-pod"><label class="field">Recibió<input data-pod-nombre="${e(g.id)}" maxlength="80" placeholder="Nombre de quien recibe"></label><label class="field">Hora<input data-pod-hora="${e(g.id)}" type="time" value="${e(hhmm(ahora))}"></label>${h.button('Registrar entrega (POD)','data-rec="recepcion" data-guia="'+e(g.id)+'"','primary')}</div>`;
  else paso=factura?'<p>Entregado y facturado.</p>':`<p>Entrega registrada (POD). Finanzas debe autorizar la factura. ${h.button('Ir a Finanzas','data-view="ag_finanzas"','outline sm')}</p>`;
  const selector=gs.length>1?`<div class="tms-camiones">${gs.map(x=>`<button class="btn sm ${x.id===g.id?'primary':'outline'}" data-tms-camion="${e(x.id)}">Camión ${x.transporte.camion} · ${e(x.transporte.vehiculo)} ${e(x.transporte.placa)} · ${e(x.numero)}</button>`).join('')}</div>`:'';
  const incid=g.estado==='DESPACHADA'&&!tel.llegada?Object.entries(INCIDENTES).map(([k,v])=>h.button(`${v.icono} ${v.nombre}`,`data-tms-incidente="${k}" data-guia="${e(g.id)}"`,'outline sm')).join(''):'<span class="ef-muted">Los incidentes se simulan con el camión en ruta.</span>';
  const card=`<section class="card tms-card"><small>VEHÍCULO ACTIVO</small><h2>${e(t.vehiculo)} · <span>${e(t.placa)}</span></h2><p class="ef-muted">${e(t.vehiculo_tipo)}</p>
    <div class="tms-kpis" id="tmsKpis">${kpis(tel,g)}</div>
    <div class="tms-botones">${h.button('🚛 Ver interior del camión','data-tms-interior="'+e(g.id)+'"','secondary')}${h.button('+ Más detalle','data-tms-detalle','outline')}</div>
    <div class="tms-crew"><div><small>CONDUCTOR</small><b>${e(t.conductor)}</b></div>${t.ayudante?`<div><small>AYUDANTE</small><b>${e(t.ayudante.nombre)}</b></div>`:''}<div><small>TORRE DE CONTROL</small><b>Fernando Ruiz</b></div></div></section>`;
  const alt=(t.ruta?.alternativas||[]).map(a=>`<tr class="${a.id===t.ruta.id?'sel':''}"><td>${e(a.id)}${a.id===t.ruta.id?' ⭐':''}</td><td>${e(a.via)}</td><td>${a.km} km</td><td>${a.min} min${a.min_sin_trafico?` <small>(${a.min_sin_trafico} sin tráfico)</small>`:''}</td><td>${a.galones} gal</td><td>S/ ${Number(a.peajes||0).toFixed(2)}</td><td><b>S/ ${Number(a.costo).toFixed(2)}</b></td><td>${a.llega?`✓ ${e(a.eta_prevista)}`:'✗ fuera de ventana'}</td></tr>`).join('');
  const ps=palletsCamion(g,rec).filter(p=>!p.consolidado),desc=tel?.descarga?Math.floor(ps.length*tel.descarga.pct/100):g.estado==='ENTREGADA'?ps.length:0;
  const eventos=(rec.bitacora||[]).filter(b=>['TRANSPORTE_PLANIFICADO','RUTA_OPTIMA','INCIDENTE_TRANSPORTE','ALERTA_ETA','DESVIO_APROBADO','PAGO_CONTRA_ENTREGA','GUIA_EMITIDA','POD_ACEPTADO'].includes(b.detalle?.tipo)||/despach|salida/i.test(b.accion||'')).slice(-12).reverse();
  const detalle=`<details class="card wms-detalle-pedido" id="tmsDetalle" ${ui.detalle?'open':''}><summary>Más detalle · costos de rutas, lotes, eventos GPS y documentos</summary>
    <h3>Comparativa de rutas (Google Maps · costo = combustible S/ 16,50/gal + peajes + S/ 28/h tripulación)</h3>${alt?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Ruta</th><th>Vía</th><th>Distancia</th><th>Tiempo</th><th>Diésel</th><th>Peajes</th><th>Costo</th><th>Ventana ${e(t.ventana)}</th></tr></thead><tbody>${alt}</tbody></table></div>`:'<p class="ef-muted">Aún sin rutas de Google.</p>'}
    ${t.consolidado?`<p><b>Parada consolidada:</b> ${e(t.consolidado.cliente)} · ${t.consolidado.cajas} cajas de ${e(t.consolidado.producto)} (se atiende después de tu cliente, carga LIFO).</p>`:''}
    <h3>Lotes transportados</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Pallet</th><th>Producto</th><th>Lote</th><th>Cajas</th><th>Descarga</th></tr></thead><tbody>${ps.map((p,i)=>`<tr><td>${i+1}</td><td>${e(n[p.producto]||p.producto)}</td><td>${e(p.lote)}</td><td>${p.cajas}</td><td>${i>=ps.length-desc?h.badge('Entregado','success'):tel?.descarga?h.badge('En camión','warn'):h.badge('En camión','neutral')}</td></tr>`).join('')}</tbody></table></div>
    <h3>Historial de eventos</h3><ul class="tms-eventos">${eventos.map(b=>`<li><span>${e(String(b.ahora_sim||b.creado_en||'').slice(5,16).replace('T',' '))}</span>${e(b.accion)}</li>`).join('')||'<li>Sin eventos.</li>'}</ul>
    <h3>Documentos</h3><div class="tms-docs">${docs(g,rec).map(([p,c,nombre,ok])=>`<div class="${ok?'ok':'pend'}"><b>${e(c)}</b><span>${e(nombre)}</span>${h.badge(ok?'Emitido':'Pendiente',ok?'success':'neutral')}</div>`).join('')}</div></details>`;
  return head+(ui.historico?`<div class="wms-historico" style="margin-bottom:12px"><b>Modo histórico · ${e(String(ahora).slice(11,16))}</b> El camión, la descarga, el POD y la factura se muestran como estaban a esta hora. No se puede operar hasta volver al presente simulado (control de fecha/hora en Almacén).</div>`:'')+`<section class="card tms-top"><div class="tms-top-fila"><div class="wms-etapas">${conParadas?ETAPAS_PLAN.map((s,i)=>{const k=g.estado==='EMITIDA'?3:g.estado==='DESPACHADA'?(tel.estado==='EN_CLIENTE'||tel.descarga?5:4):(cobrado||!contra?6:5);return `<span class="${i<k?'done':''} ${i===k?'actual':''}">${i+1} · ${s}</span>`;}).join(''):ETAPAS_TMS.map((s,i)=>`<span class="${et.hechos[i]?'done':''} ${i===et.idx?'actual':''}">${i+1} · ${s}</span>`).join('')}</div>${selector}</div>
    <div class="wms-siguiente"><small>SIGUIENTE PASO · ${e(g.numero)}</small>${paso}</div>${alertas}</section>
    <div class="tms-grid"><section class="card tms-mapa-card"><div class="tms-incidentes"><small>TORRE DE CONTROL · SIMULAR</small>${incid}</div><div id="tmsMapaHost" class="tms-mapa-host"></div></section>${card}</div>
    ${conParadas?htmlParadas(g,tel,h):''}${detalle}${chatHtml}<dialog class="wms-modal tms-modal" id="tmsModal"></dialog>`;
}
export function kpis(tel,g){
  const t=g.transporte,est=ESTADO_TXT[tel?.estado]||tel?.estado||'—';
  const k=(l,v,id)=>`<div><small>${l}</small><b ${id?`data-tms="${id}"`:''}>${v}</b></div>`;
  return k('Placa',t.placa)+k('Velocidad',`${tel?.vel??0} km/h`)+k('Recorrido',`${tel?.km??0} / ${tel?.km_total||t.ruta?.km||0} km · ${tel?.pct??0} %`)+k('ETA',hhmm(tel?.eta)||t.eta_prevista)+k('Diésel',`${tel?.galones??0} gal`)+k('Temperatura',t.modo==='seco'?'Ambiente':`${String(tel?.temp_c??3.6).replace('.',',')} °C`)+
    k('Estado',`<span class="tms-estado ${tel?.estado||''}">${est}</span>`)+(tel?.descarga?k('Descarga',`${tel.descarga.pct} % · fin ${hhmm(tel.descarga.fin)}`):'');
}
