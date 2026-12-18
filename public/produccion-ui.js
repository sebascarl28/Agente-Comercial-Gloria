// Producción (PP-PI): OP desde su emisión hasta la entrega y recepción del lote en almacén.
// La tabla es la vista principal; los documentos (OP, SEM, RFC, ICO, TRP) y el detalle se abren con sus botones.
// Reloj operativo: fecha de la simulación + hora actual de Lima.
import {LINEAS_OP,HORIZONTE_DIAS,aMin} from './produccion-plan.js?v=6';
import {documentosOP,materialesOP,BOM} from './produccion-docs.js?v=2';
import {svgMaquina} from './maquinas-svg.js?v=1';
import {ahoraSim} from './reloj-sim.js?v=2';

// Reloj operativo compartido (reloj-sim): hora de Lima + fecha simulada + velocidad elegida en Almacén.
export function ahoraOperativo(fecha){
  const a=ahoraSim();
  return !fecha||a.slice(0,10)>=fecha?a:`${fecha}T${a.slice(11)}`;
}
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const hms=iso=>{if(!iso)return '—';const t=String(iso).slice(11,19);return t.endsWith(':00')?t.slice(0,5):t;};
const dmy=iso=>{const d=String(iso||'').slice(0,10).split('-');return d.length===3?`${d[2]}/${d[1]}/${d[0]}`:'—';};
const fh=iso=>iso?`${dmy(iso)} ${hms(iso)}`:'—';
// Días que la simulación va por delante de hoy (fecha real de Lima).
export function avisoSimulada(fecha){const real=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const n=Math.round((Date.parse(fecha+'T12:00:00Z')-Date.parse(real+'T12:00:00Z'))/864e5);return n>0?`<span class="pp-simulada">Fecha simulada · ${n} día${n>1?'s':''} adelante de hoy</span>`:'';}
const DIAS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const diaNombre=iso=>DIAS[new Date(String(iso).slice(0,10)+'T12:00:00Z').getUTCDay()];
const dur=min=>{const s=Math.round(min*60),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;return `${h?h+' h ':''}${m} min${r?` ${r} s`:''}`;};
const num=(x,d=0)=>Number(x).toLocaleString('es-PE',{minimumFractionDigits:d,maximumFractionDigits:2});
const esOP=p=>p.inicio&&!String(p.id_plan).startsWith('INSP-');
const sumarDias=(iso,n)=>{const d=new Date(String(iso).slice(0,10)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const claseOP={'PROGRAMADA':'neutral','LIBERADA PARA PRODUCCIÓN':'info','EN EJECUCIÓN':'warn','FABRICADA':'success','CERRADA':'success'};
const claseDoc={'Pendiente de generación':'pend','Generado':'gen','En actualización':'act','Completado':'ok','Observado':'obs','Anulado':'anu'};
const claseMaq={'PENDIENTE':'espera','EN EJECUCIÓN':'activa','COMPLETADA':'lista'};

let ultimo={datos:null,fecha:null,abierto:null};
const buscar=id=>(ultimo.datos?.planes||[]).find(p=>p.id_plan===id);

function chips(op,d){
  // Resumen compacto: los documentos se abren uno por uno desde «Detalle».
  const gen=d.docs.filter(x=>x.estado!=='Pendiente de generación').length,ok=d.docs.every(x=>x.estado==='Completado');
  return `<span class="pd-resumen ${ok?'ok':gen?'gen':'pend'}">${gen} de ${d.docs.length} generados</span>`;
}
export function vistaProduccion(datos,h,fecha){
  ultimo={...ultimo,datos,fecha};
  const ahora=ahoraOperativo(fecha);
  const ops=(datos.planes||[]).filter(esOP).sort((a,b)=>a.inicio.localeCompare(b.inicio));
  const sinHorario=(datos.planes||[]).filter(p=>!p.inicio&&!String(p.id_plan).startsWith('INSP-'));
  const resumen=Object.entries(LINEAS_OP).map(([id,c])=>{const o=ops.filter(x=>x.id_producto===id);return `<div class="pp-kpi"><span class="pp-dot pp-${c.cod.toLowerCase()}"></span><div><small>${esc(c.linea)} · ${esc(c.nombre)}</small><b>${o.length} OP · ${o.reduce((a,x)=>a+Number(x.cajas),0)} cajas</b><em>${c.R*60} cajas/h · OP ${c.min}–${c.max} cajas</em></div></div>`;}).join('');
  let diaPrevio='';
  const filas=ops.map(op=>{
    const c=LINEAS_OP[op.id_producto],d=documentosOP(op,ahora),dia=op.inicio.slice(0,10),pct=Math.round(d.fabricadas/op.cajas*100);
    const sep=dia!==diaPrevio?`<tr class="pp-sep"><td colspan="10">${diaNombre(dia)} ${dmy(dia)}</td></tr>`:'';diaPrevio=dia;
    return `${sep}<tr data-op-fila="${esc(op.id_plan)}">
      <td><b>${esc(d.docs[0].codigo||op.referencia_pp_pi)}</b><small class="pp-sub">${esc(op.lote||'')}</small></td>
      <td><span class="pp-dot pp-${c.cod.toLowerCase()}"></span>${esc(c.nombre)}<small class="pp-sub">${esc(op.linea||c.linea)}</small></td>
      <td class="pp-num">${hms(op.inicio)} – ${hms(op.fin)}<small class="pp-sub">${dur(aMin(op.fin)-aMin(op.inicio))}</small></td>
      <td class="pp-num">${op.disponible_estimado?`${diaNombre(op.disponible_estimado)} ${dmy(op.disponible_estimado)}<small class="pp-sub">desde ${hms(op.disponible_estimado)}</small>`:'—'}</td>
      <td class="pp-num">${op.cajas}</td>
      <td class="pp-num" data-op-fab>${d.fabricadas}</td>
      <td><span class="badge ${claseOP[d.estadoOP]}" data-op-estado>${esc(d.estadoOP)}</span></td>
      <td><div class="pp-barra"><i data-op-barra style="width:${pct}%"></i></div><small class="pp-sub" data-op-pct>${pct} %</small></td>
      <td data-op-chips>${chips(op,d)}</td>
      <td><button type="button" class="btn sm secondary" data-op-detalle="${esc(op.id_plan)}">Detalle</button></td></tr>`;
  }).join('');
  return `${h.head('▥','Producción · Órdenes de producción','Programación de las OP, su avance y sus documentos hasta la entrega del lote a almacén.')}
  <div class="card pp-reloj"><div><small>RELOJ OPERATIVO</small><b data-reloj-op>${diaNombre(ahora)} ${dmy(ahora)} · ${String(ahora).slice(11,19)}</b>${avisoSimulada(fecha)}</div><div><small>HORIZONTE</small><b>${HORIZONTE_DIAS} días</b></div><div><small>DOCUMENTOS POR OP</small><b>OP · SEM · RFC · ICO · TRP</b></div></div>
  <div class="pp-kpis">${resumen}</div>
  <div class="table-wrap pp-tabla"><table class="data-table"><thead><tr><th>OP · Lote</th><th>Producto · Línea</th><th>Horario</th><th>Liberación estimada (Calidad)</th><th>Cajas plan.</th><th>Fabricadas</th><th>Estado OP</th><th>Avance</th><th>Documentos</th><th></th></tr></thead><tbody>${filas||'<tr><td colspan="10">No hay OP programadas.</td></tr>'}</tbody></table></div>
  ${sinHorario.length?`<div class="notice warn" style="margin-top:12px">${sinHorario.length} OP sin horario (simulación anterior a la programación detallada). Abre una simulación nueva.</div>`:''}`;
}

// ---------- contenido de cada documento ----------
const fila=(k,v)=>`<div><small>${k}</small><b>${v}</b></div>`;
function tablaMateriales(mats,cols){
  const nombres={requerido:'Requerido',reservado:'Reservado',entregado:'Entregado',pendiente:'Pendiente',consumido:'Consumido',devuelto:'Devuelto',merma:'Merma'};
  return `<div class="table-wrap"><table class="data-table pd-tabla"><thead><tr><th>Material</th><th>UM</th>${cols.map(c=>`<th>${nombres[c]}</th>`).join('')}<th>Origen</th></tr></thead><tbody>${mats.map(m=>`<tr><td><b>${esc(m.nombre)}</b><small class="pp-sub">${esc(m.codigo)} · ${num(m.por_caja)} por caja</small></td><td>${esc(m.unidad)}</td>${cols.map(c=>`<td class="pp-num">${num(m[c])}</td>`).join('')}<td><small>${esc(m.origen)}<br>${esc(m.estado_sanitario)}</small></td></tr>`).join('')}</tbody></table></div>`;
}
function docOP(op,d,ahora){
  const c=LINEAS_OP[op.id_producto],mats=materialesOP(op,ahora),ped=Array.isArray(op.pedidos)?op.pedidos:[];
  return `<div class="pd-grid">${fila('Código',esc(d.docs[0].codigo))}${fila('Emisión',fh(d.emitida))}${fila('Estado',`<span class="badge ${claseOP[d.estadoOP]}">${esc(d.estadoOP)}</span>`)}${fila('Producto',`${esc(op.sku||op.id_producto)} · ${esc(op.producto||c.nombre)}`)}
    ${fila('Presentación',esc(op.presentacion||'—'))}${fila('Cantidad',`${op.cajas} cajas · ${num(op.cajas*(op.unidades_caja||12))} unidades`)}${fila('Motivo',ped.length?`Pedido confirmado (${ped.length})`:'Reposición / demanda prevista')}${fila('Línea',esc(op.linea||c.linea))}
    ${fila('Inicio previsto',fh(op.inicio))}${fila('Fin previsto',fh(op.fin))}${fila('Duración programada',dur(aMin(op.fin)-aMin(op.inicio)))}${fila('Lote previsto',esc(op.lote||'—'))}
    ${fila('Versión del BOM',BOM[op.id_producto].version)}${fila('Costo estimado',op.costo_caja?`S/ ${num(op.cajas*op.costo_caja,2)} (S/ ${num(op.costo_caja,2)} por caja)`:'No disponible')}</div>
    ${ped.length?`<p class="pd-p"><b>Pedidos relacionados:</b> ${ped.map(p=>`${esc(String(p.id_pedido).slice(0,8))} (${p.cajas} cajas)`).join(' · ')}</p>`:''}
    <p class="pd-p"><b>Trazabilidad:</b> pedido → <b>${esc(d.docs[0].codigo)}</b> → lote ${esc(op.lote||'previsto')} → liberación de Calidad → Almacén (WMS) → plan de carga y guía de remisión → POD → factura.
      <br><b>Restricciones respetadas:</b> la ventana de la OP no se cruza con el mantenimiento preventivo de ${esc(op.linea||c.linea)} ni con su liberación (Mantenimiento entrega esa disponibilidad); los insumos salen del stock de Abastecimiento.
      <br><b>Costo para Finanzas:</b> insumos (BOM) + planilla de operarios (MOD) + CIF de la línea + mantenimiento asignado por caja; se ve en la hoja de costos de cada pedido.</p>
    <h4 class="pd-h4">Materiales requeridos (BOM × cajas)</h4>${tablaMateriales(mats,['requerido'])}
    <h4 class="pd-h4">Secuencia de máquinas programada</h4><div class="table-wrap"><table class="data-table pd-tabla"><thead><tr><th>#</th><th>Máquina</th><th>Inicio</th><th>Fin</th><th>Ventana</th></tr></thead><tbody>${d.maquinas.map((m,i)=>`<tr><td>${i+1}</td><td>${esc(m.codigo)} · ${esc(m.nombre)}</td><td>${hms(m.ingreso)}</td><td>${hms(m.ultima_salida)}</td><td>${dur(m.ventana_min)}</td></tr>`).join('')}</tbody></table></div>`;
}
function docSEM(op,d,ahora){
  const mats=materialesOP(op,ahora),est=d.docs[1].estado_documento;
  return `<div class="pd-grid">${fila('Código',esc(d.docs[1].codigo))}${fila('OP',esc(d.docs[0].codigo))}${fila('Solicitud',fh(d.docs[1].generado))}${fila('Estado',`<span class="badge ${est==='RECIBIDA'?'success':'warn'}">${esc(est)}</span>`)}
    ${fila('Producto',`${esc(op.producto)} · ${op.cajas} cajas`)}${fila('Entrega efectiva',d.sem.pasos[4].hecho?fh(d.sem.pasos[4].hora):'Pendiente')}${fila('Confirmación WMS / Acopio',d.sem.pasos[3].hecho?'Entregado':'Pendiente')}${fila('Recepción Producción',d.sem.pasos[4].hecho?'Conforme':'Pendiente')}</div>
    <div class="pd-pasos">${d.sem.pasos.map(p=>`<div class="pd-paso ${p.hecho?'hecho':''}"><span>${hms(p.hora)}</span><b>${esc(p.estado)}</b><small>${esc(p.texto)}</small></div>`).join('')}</div>
    ${tablaMateriales(mats,['requerido','reservado','entregado','pendiente'])}
    <p class="pd-p pd-nota">La leche cruda se alimenta desde el silo según avanza el proceso. El sistema no registra lotes de acopio ni inventario de insumos por lote: se indica el origen sin inventar códigos.</p>`;
}
function docRFC(op,d,ahora){
  const c=LINEAS_OP[op.id_producto],mats=materialesOP(op,ahora),est=d.docs[2].estado_documento,t=aMin(ahora);
  return `<div class="pd-grid">${fila('Código',esc(d.docs[2].codigo))}${fila('OP',esc(d.docs[0].codigo))}${fila('Lote',esc(op.lote))}${fila('Estado',`<span class="badge ${est==='COMPLETADO'?'success':'warn'}">${esc(est)}</span>`)}
    ${fila('Inicio efectivo',fh(op.inicio))}${fila('Avance',`${Math.round(d.fabricadas/op.cajas*100)} %`)}${fila('Cajas terminadas',`${d.fabricadas} de ${op.cajas}`)}${fila('Cajas pendientes',op.cajas-d.fabricadas)}</div>
    <h4 class="pd-h4">Habilitación de la línea</h4><ul class="pd-check"><li>Máquinas disponibles: sin mantenimiento ni liberación en su horario</li><li>Estado sanitario y limpieza vigentes de la campaña</li><li>Materiales recibidos (${esc(d.docs[1].codigo||'SEM')})</li><li>Habilitada a las ${hms(op.inicio)}</li></ul>
    <h4 class="pd-h4">Operaciones por máquina</h4><div class="table-wrap"><table class="data-table pd-tabla"><thead><tr><th>Máquina</th><th>Programado</th><th>Inicio efectivo</th><th>Fin efectivo</th><th>Tránsito</th><th>Presencia</th><th>Tiempo</th><th>Cajas</th><th>Estado</th></tr></thead><tbody>${d.maquinas.map(m=>`<tr><td>${esc(m.codigo)} · ${esc(m.nombre)}</td><td>${hms(m.ingreso)}–${hms(m.ultima_salida)}</td><td>${hms(m.inicio_efectivo)}</td><td>${hms(m.fin_efectivo)}</td><td>${dur(m.transito_min)}</td><td>${dur(m.ventana_min)}</td><td>${m.estado==='EN EJECUCIÓN'?`${dur(m.transcurrido_min)} · faltan ${dur(m.restante_min)}`:m.estado==='COMPLETADA'?dur(m.transcurrido_min):'—'}</td><td>${m.procesadas}</td><td><span class="pd-est ${claseMaq[m.estado]}">${m.estado}</span></td></tr>`).join('')}</tbody></table></div>
    <h4 class="pd-h4">Control de Calidad en proceso</h4><div class="table-wrap"><table class="data-table pd-tabla"><thead><tr><th>Parámetro</th><th>Máquina</th><th>Hora</th><th>Criterio</th><th>Resultado</th></tr></thead><tbody>${d.controles.map(x=>`<tr><td>${esc(x.parametro)}</td><td>${esc(x.maquina)}</td><td>${hms(x.hora)}</td><td><small>${esc(x.criterio)}</small></td><td><span class="pd-est ${x.estado==='Conforme'?'lista':'espera'}">${esc(x.estado)}</span><small class="pp-sub">${esc(x.resultado)}</small></td></tr>`).join('')}</tbody></table></div>
    <h4 class="pd-h4">Consumo de materiales por etapa</h4>${tablaMateriales(mats,['requerido','consumido','merma'])}
    <h4 class="pd-h4">Incidencias</h4><p class="pd-p">Sin incidencias registradas.</p>`;
}
function docICO(op,d,ahora){
  const mats=materialesOP(op,ahora),c=LINEAS_OP[op.id_producto],nom=BOM[op.id_producto].nominal(op.cajas),vence=op.vida_util_dias?sumarDias(op.fin,op.vida_util_dias):null;
  const leche=mats.find(m=>m.codigo==='MP-LECHE');
  return `<div class="pd-grid">${fila('Código',esc(d.docs[3].codigo))}${fila('OP',esc(d.docs[0].codigo))}${fila('Lote generado',esc(op.lote))}${fila('Emisión',fh(op.fin))}
    ${fila('Producto',`${esc(op.sku||'')} · ${esc(op.producto)}`)}${fila('Presentación',esc(op.presentacion||'—'))}${fila('Fabricación',dmy(op.fin))}${fila('Vencimiento',vence?`${dmy(vence)} (${op.vida_util_dias} días)`:'—')}
    ${fila('Programado / fabricado',`${op.cajas} / ${d.fabricadas} cajas`)}${fila('Rechazado / pendiente','0 / 0 cajas')}${fila('Inicio prev. / efectivo',`${hms(op.inicio)} / ${hms(op.inicio)}`)}${fila('Fin prev. / efectivo',`${hms(op.fin)} / ${hms(op.fin)}`)}
    ${fila('Duración prev. / efectiva',`${dur(aMin(op.fin)-aMin(op.inicio))} / ${dur(aMin(op.fin)-aMin(op.inicio))}`)}${fila('Cumplimiento',`${Math.round(d.fabricadas/op.cajas*100)} %`)}${fila('Desviación de tiempo','0 min')}${fila('Producto nominal',`${num(nom.cantidad)} ${nom.unidad}`)}
    ${fila('Rendimiento leche',`${num(leche.consumido)} L → ${num(nom.cantidad)} ${nom.unidad}${op.id_producto==='PRD-002'?' (agua evaporada, no merma)':''}`)}${fila('Costo estimado',op.costo_caja?`S/ ${num(op.cajas*op.costo_caja,2)} · S/ ${num(op.costo_caja,2)}/caja`:'No disponible')}${fila('Estado de fabricación','FABRICADA')}${fila('Estado inicial del lote','PENDIENTE DE RECEPCIÓN EN ALMACÉN')}</div>
    <h4 class="pd-h4">Materiales: requerido, consumido, devuelto y merma</h4>${tablaMateriales(mats,['requerido','consumido','devuelto','merma'])}
    <h4 class="pd-h4">Controles durante la fabricación</h4><p class="pd-p">${d.controles.filter(x=>x.estado==='Conforme').length} de ${d.controles.length} conformes. Sin incidencias. La conformidad en proceso no es la liberación sanitaria del lote (la emite Calidad tras la cuarentena).</p>`;
}
function docTRP(op,d,ahora){
  const vence=op.vida_util_dias?sumarDias(op.fin,op.vida_util_dias):null,est=d.docs[4].estado_documento;
  return `<div class="pd-grid">${fila('Código',esc(d.docs[4].codigo))}${fila('OP',esc(d.docs[0].codigo))}${fila('Lote',esc(op.lote))}${fila('Estado',`<span class="badge ${est==='UBICADO'?'success':'warn'}">${esc(est)}</span>`)}
    ${fila('Producto',esc(op.producto))}${fila('Fabricación / vencimiento',`${dmy(op.fin)} / ${vence?dmy(vence):'—'}`)}${fila('Cantidad entregada',`${op.cajas} cajas`)}${fila('Cantidad recibida',d.trp.recibido?`${op.cajas} cajas`:'Pendiente')}
    ${fila('Diferencias',d.trp.recibido?'0':'—')}${fila('Pallets','No determinado (sin maestro de embalaje)')}${fila('Línea de origen',esc(op.linea))}${fila('Almacén destino',esc(op.almacen_destino||'—'))}
    ${fila('Salida de Producción',fh(d.trp.salida))}${fila('Recepción',fh(d.trp.recibido))}${fila('Ubicación definitiva',fh(d.trp.ubicado))}${fila('Estado sanitario',d.trp.ubicado?'CUARENTENA (pendiente de liberación de Calidad)':'—')}</div>
    <div class="pd-pasos">${d.trp.pasos.map(p=>`<div class="pd-paso ${p.estado==='Hecho'?'hecho':p.estado==='En curso'?'curso':''}"><span>${hms(p.inicio)}–${hms(p.fin)}</span><b>${esc(p.texto)}</b><small>${esc(p.estado)}</small></div>`).join('')}</div>
    <p class="pd-p pd-nota">La disponibilidad comercial solo cambia cuando Calidad libera el lote (disponible estimado ${fh(op.disponible_estimado)}). La liberación se registra en Calidad; el paso del tiempo por sí solo no libera el lote.</p>`;
}
const RENDER={OP:docOP,SEM:docSEM,RFC:docRFC,ICO:docICO,TRP:docTRP};
function htmlDocumento(op,clave,ahora){
  const d=documentosOP(op,ahora),x=d.docs.find(y=>y.clave===clave);
  if(!x.visible)return `<div class="modal-head"><h2>${esc(x.nombre)}</h2><button class="close-x" data-op-cerrar aria-label="Cerrar">×</button></div><div class="modal-body"><p>Este documento aún no se ha generado.</p></div>`;
  return `<div class="modal-head"><div><small class="pd-kicker">${esc(x.nombre)}</small><h2>${esc(x.codigo)}</h2></div><div class="pd-head-meta"><span class="pd-chip ${claseDoc[x.estado]}">${esc(x.estado)}</span><small>Generado ${fh(x.generado)}${x.concluido?` · concluido ${fh(x.concluido)}`:''}</small></div><button class="close-x" data-op-cerrar aria-label="Cerrar">×</button></div>
  <div class="modal-body">${RENDER[clave](op,d,ahora)}</div>`;
}
function htmlDetalle(op,ahora){
  const c=LINEAS_OP[op.id_producto],d=documentosOP(op,ahora),t=aMin(ahora);
  const ini=aMin(op.inicio),fin=aMin(op.fin),total=fin-ini,pos=x=>((aMin(x)-ini)/total*100).toFixed(2),pct=Math.round(d.fabricadas/op.cajas*100);
  const marcador=t>=ini&&t<=fin?`<span class="pp-ahora" style="left:${((t-ini)/total*100).toFixed(2)}%"></span>`:'';
  const gantt=d.maquinas.map(m=>`<div class="pp-gantt-fila"><div class="pp-gantt-maq">${svgMaquina(m.nombre,'sm')}<div><b>${esc(m.codigo)}</b><small>${esc(m.nombre)}</small></div></div>
    <div class="pp-gantt-pista">${marcador}<span class="pp-gantt-barra ${claseMaq[m.estado]}" style="left:${pos(m.ingreso)}%;width:${(pos(m.ultima_salida)-pos(m.ingreso)).toFixed(2)}%"></span></div>
    <div class="pp-gantt-hora">${hms(m.ingreso)} → ${hms(m.ultima_salida)}<small>${dur(m.ventana_min)} · <span class="pd-est ${claseMaq[m.estado]}">${m.estado}</span></small></div></div>`).join('');
  const mats=materialesOP(op,ahora);
  return `<div class="modal-head"><div><small class="pd-kicker">Seguimiento de OP</small><h2>${esc(d.docs[0].codigo)} · ${esc(c.nombre)}</h2></div><button class="close-x" data-op-cerrar aria-label="Cerrar">×</button></div>
  <div class="modal-body">
    <div class="pp-det-resumen">${fila('Lote',esc(op.lote||'—'))}${fila('Línea',esc(op.linea||c.linea))}${fila('Fecha',`${diaNombre(op.inicio)} ${dmy(op.inicio)}`)}${fila('Horario',`${hms(op.inicio)} – ${hms(op.fin)}`)}
      ${fila('Cajas planificadas',op.cajas)}${fila('Cajas fabricadas',d.fabricadas)}${fila('Estado OP',`<span class="badge ${claseOP[d.estadoOP]}">${esc(d.estadoOP)}</span>`)}${fila('Etapa actual',esc(d.etapa))}</div>
    <div class="pp-det-estado"><div class="pp-barra grande"><i style="width:${pct}%"></i></div><b>${pct} %</b></div>
    <h3 class="pp-h3">Documentos de la OP</h3>
    <div class="pd-linea">${d.docs.map((x,i)=>`<div class="pd-doc ${claseDoc[x.estado]}"><span class="pd-num">${i+1}</span><b>${esc(x.nombre)}</b><code>${esc(x.codigo||'Código al generarse')}</code><span class="pd-chip ${claseDoc[x.estado]}">${esc(x.estado)}</span>
      <small>${x.generado?`Generado ${fh(x.generado)}`:'Aún no generado'}${x.concluido?`<br>Concluido ${fh(x.concluido)}`:''}</small>${x.visible?`<button type="button" class="btn sm secondary" data-doc-abrir="${esc(op.id_plan)}|${x.clave}">Ver documento</button>`:''}</div>`).join('')}</div>
    <details class="pd-sec" open><summary>Recorrido del lote por máquina</summary><div class="pp-gantt"><div class="pp-gantt-escala"><span>${hms(op.inicio)}</span><span>${hms(op.fin)}</span></div>${gantt}</div></details>
    <details class="pd-sec"><summary>Materiales (BOM ${BOM[op.id_producto].version})</summary>${tablaMateriales(mats,['requerido','reservado','entregado','consumido'])}</details>
    <details class="pd-sec"><summary>Historial de acontecimientos (${d.historial.length})</summary><ol class="pd-hist">${d.historial.map(e=>`<li><span>${fh(e.hora)}</span><em>${esc(e.quien)}</em>${esc(e.texto)}</li>`).join('')}</ol></details>
    <p class="pp-nota">Estado del lote: ${d.estadoOP==='CERRADA'?`en almacén (cuarentena) · Calidad lo libera desde ${fh(op.disponible_estimado)}`:d.estadoOP==='FABRICADA'?'en transferencia a almacén':'aún no fabricado'}.</p>
  </div>`;
}
function dialogo(){
  let d=document.getElementById('opDialog');
  if(!d){d=document.createElement('dialog');d.id='opDialog';d.className='modal pp-dialog';document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target.closest('[data-op-cerrar]'))d.close();});d.addEventListener('close',()=>{ultimo.abierto=null;});}
  return d;
}
function pintar(d,html){
  // Conserva el desplazamiento y las secciones abiertas al refrescar en vivo.
  const cuerpo=d.querySelector('.modal-body'),y=cuerpo?.scrollTop||0,abiertos=[...d.querySelectorAll('details')].map(x=>x.open);
  d.innerHTML=html;
  d.querySelectorAll('details').forEach((x,i)=>{if(abiertos.length)x.open=!!abiertos[i];});
  const nuevo=d.querySelector('.modal-body');if(nuevo)nuevo.scrollTop=y;
}
export function abrirDetalleOP(id){const op=buscar(id);if(!op)return;const d=dialogo();ultimo.abierto={tipo:'detalle',id};d.innerHTML=htmlDetalle(op,ahoraOperativo(ultimo.fecha));if(!d.open)d.showModal();}
export function abrirDocumentoOP(clave){const [id,doc]=String(clave).split('|');const op=buscar(id);if(!op)return;const d=dialogo();ultimo.abierto={tipo:'doc',id,doc};d.innerHTML=htmlDocumento(op,doc,ahoraOperativo(ultimo.fecha));if(!d.open)d.showModal();}

// Actualización en vivo (cada segundo) de la tabla y del documento o detalle abierto.
export function actualizarProduccion(datos,fecha){
  ultimo={...ultimo,datos,fecha};
  const ahora=ahoraOperativo(fecha);
  document.querySelectorAll('[data-reloj-op]').forEach(x=>{x.textContent=`${diaNombre(ahora)} ${dmy(ahora)} · ${String(ahora).slice(11,19)}`;});
  for(const tr of document.querySelectorAll('[data-op-fila]')){
    const op=buscar(tr.dataset.opFila);if(!op)continue;
    const d=documentosOP(op,ahora),b=tr.querySelector('[data-op-estado]'),pct=Math.round(d.fabricadas/op.cajas*100);
    b.textContent=d.estadoOP;b.className='badge '+claseOP[d.estadoOP];
    tr.querySelector('[data-op-barra]').style.width=pct+'%';tr.querySelector('[data-op-pct]').textContent=pct+' %';tr.querySelector('[data-op-fab]').textContent=d.fabricadas;
    tr.querySelector('[data-op-chips]').innerHTML=chips(op,d);
  }
  const dlg=document.getElementById('opDialog'),a=ultimo.abierto;
  if(dlg?.open&&a){const op=buscar(a.id);if(op)pintar(dlg,a.tipo==='doc'?htmlDocumento(op,a.doc,ahora):htmlDetalle(op,ahora));}
}
// Documento desde el detalle: abre el documento en el mismo diálogo.
document.addEventListener('click',e=>{const b=e.target.closest('[data-doc-abrir]');if(b&&!b.disabled)abrirDocumentoOP(b.dataset.docAbrir);});
