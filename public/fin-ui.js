import {chipsHtml} from './chat-sugerencias.js?v=3';
// Agente de Finanzas. Dos vistas que no se mezclan:
//  · «Este pedido»: decisión de facturación (formato de 6 puntos), los 3 momentos (POD → factura → cobro), cobranza y la hoja de costos con todos los agentes.
//  · «Gloria · visión general»: caja, CxC/CxP, indicadores del curso, proyección de caja, control de compras y rentabilidad por pedido.
import {vistaPedidoFin} from './fin-pedido-ui.js?v=3';
import {vistaGerencial} from './fin-gerencial-ui.js?v=2';

const N=n=>(Number(n)||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const S=n=>(n<0?'− ':'')+'S/ '+N(Math.abs(n));
const K=n=>{const a=Math.abs(n);return (n<0?'− ':'')+'S/ '+(a>=1e6?(a/1e6).toFixed(2)+' M':a>=1e4?(a/1e3).toFixed(1)+' mil':N(a));};
const corto=id=>String(id||'').slice(0,8).toUpperCase();


function tabs(tab,h){
  return `<div class="fin-tabs">${[['pedido','Este pedido','1 · ¿Se puede facturar? · 2 · su cobro · sus costos'],['general','Control de Finanzas (S13–S14)','Cobranza, cotejo de compras, banco y caja de Gloria'],['gerencial','Apoyo gerencial','EBITDA, estados financieros y libro diario · fuera de la demo']].map(([k,t,s])=>`<button type="button" class="fin-tab ${tab===k?'activa':''}" data-fin-tab="${k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>`;
}
const kpi=(t,v,sub,cls='')=>`<article class="fin-kpi ${cls}"><small>${t}</small><strong>${v}</strong><span>${sub}</span></article>`;
const dm=x=>x?String(x).slice(8,10)+'/'+String(x).slice(5,7):'—';

// ---------- Control de Finanzas: las ideas del curso y las secciones 2 a 5 para toda Gloria ----------
function ideas(h){
  return `<details class="card fin-ideas" data-fin-det="ideas" open><summary><b>Cómo se registra el dinero</b><span>Tres momentos que no se mezclan · qué genera asiento · qué hace el agente</span></summary>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Momento</th><th>Ventas</th><th>Compras</th></tr></thead><tbody>
      <tr><td><b>Movimiento físico</b></td><td>Entrega aceptada (constancia de entrega, POD)</td><td>Recepción aceptada</td></tr>
      <tr><td><b>Obligación</b></td><td>Factura al cliente → cuenta por cobrar</td><td>Factura del proveedor validada → cuenta por pagar</td></tr>
      <tr><td><b>Efectivo</b></td><td>Cobro aplicado</td><td>Pago aplicado</td></tr></tbody></table></div>
    <ul class="fin-reglas"><li><b>Generan asiento:</b> la factura, la cuenta por pagar, la salida de inventario, el cobro y el pago. <b>No generan asiento:</b> el pedido, la cotización, la orden de compra ni la proyección. <b>Solo el cobro y el pago mueven efectivo.</b></li>
      <li><b>El agente</b> consulta, compara, detecta, recomienda y escala. No emite facturas, no paga y no decide una excepción: una persona autoriza y todo queda en la bitácora.</li>
      <li><b>Vender no es cobrar:</b> la caja depende de cuándo paga el cliente.</li></ul></details>`;
}
function seccion2(fin,h){
  const e=h.esc,i=fin.indicadores;if(!i)return '';
  const a=i.antiguedad,tf=i.tiempo_factura,sf=i.sin_factura,hoy=String(fin.ahora||'').slice(0,10);
  const barra=(t,v,cls)=>`<div class="fin-ant ${cls}"><small>${t}</small><b>${S(v)}</b><i style="width:${a.total>0?Math.round(v/a.total*100):0}%"></i></div>`;
  const dias=c=>Math.round((Date.parse(hoy+'T12:00:00Z')-Date.parse(String(c.vencimiento).slice(0,10)+'T12:00:00Z'))/864e5);
  const tramo=c=>{if(c.saldo<=0)return h.badge('Cobrada','success');const d=dias(c);return d<=0?h.badge(`Por vencer (${-d} d)`,'neutral'):h.badge(d<=30?'0–30 d vencida':d<=60?'31–60 d vencida':'+60 d vencida','error');};
  const abiertas=fin.cxc.filter(c=>c.saldo>0);
  return `<section class="card ef-panel fin-sec"><h2><span class="fd-n">2</span>Cuentas por cobrar y cobro previsto</h2>
    <section class="fin-kpis">
      ${kpi('⏱️ Tiempo hasta la factura',tf.promedio_h==null?'—':`${tf.promedio_h} h`,tf.n?`Promedio de ${tf.n} entrega(s): del POD a la factura autorizada`:'Aún no hay entregas facturadas')}
      ${kpi('⏳ DSO',i.dso?.dso==null?'—':`${i.dso.dso} días`,i.dso?.dso==null?'Sin ventas facturadas en la ventana':`Por cobrar ÷ facturado en ${i.dso.dias_ventana} d (${S(i.dso.facturado_ventana)})`)}
      ${kpi('📦 Entregas aceptadas sin factura',String(sf.length),sf.length?'Mercadería entregada que aún no es obligación del cliente':'Todo lo entregado ya está facturado',sf.length?'alerta':'')}
      ${kpi('📥 Saldo por cobrar',S(a.total),a.d31_60+a.d60>0?`⚠️ ${S(a.d31_60+a.d60)} con más de 30 días vencido`:'Sin saldos con más de 30 días vencidos',a.d31_60+a.d60>0?'alerta':'')}
    </section>
    <h3>Antigüedad de saldos</h3><div class="fin-antig">${barra('Por vencer',a.por_vencer,'ok')}${barra('0–30 días vencido',a.d0_30,'')}${barra('31–60 días vencido',a.d31_60,'alerta')}${barra('Más de 60 días',a.d60,'malo')}</div>
    ${abiertas.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Factura</th><th>Pedido · cliente</th><th class="num">Saldo</th><th>Vence</th><th>Cobro previsto</th><th>Antigüedad</th><th></th></tr></thead><tbody>${abiertas.map(c=>`<tr class="${c.vencida?'fin-vencida':''}"><td>${e(c.factura)}</td><td><b>#${e(c.pedido)}</b> · ${e(c.cliente)}</td><td class="num"><b>${S(c.saldo)}</b></td><td>${dm(c.vencimiento)}</td><td>${dm(c.prevista)}</td><td>${tramo(c)}</td><td>${h.button('Ver pedido →',`data-fin-pedido="${e(c.id_pedido)}"`,'outline sm')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="ef-muted">No hay facturas con saldo por cobrar.</p>'}
    ${sf.length?`<h3>Entregas aceptadas sin factura</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Pedido</th><th>Cliente</th><th class="num">Cajas</th><th>POD</th><th class="num">Horas sin factura</th><th>Decisión</th><th></th></tr></thead><tbody>${sf.map(x=>`<tr><td><b>#${e(x.pedido)}</b></td><td>${e(x.cliente)}</td><td class="num">${x.cajas}</td><td>${e(x.pod.replace('T',' '))}</td><td class="num">${x.horas}</td><td>${x.decision?h.badge(x.decision.replace(/_/g,' '),x.decision==='PUEDE_FACTURARSE'?'warn':''):'—'}</td><td>${h.button('Autorizar en el pedido →',`data-fin-pedido="${e(x.id_pedido)}"`,'outline sm')}</td></tr>`).join('')}</tbody></table></div>`:''}
    <p class="ef-muted">Cambiar la fecha prevista de cobro solo actualiza la proyección de caja, sin asiento (R5); se cambia dentro de cada pedido. El cobro lo registra o confirma una persona.</p></section>`;
}
function seccion3(fin,h){
  const e=h.esc,c=fin.indicadores?.cotejo;if(!c)return '';
  const fila=x=>`<tr class="${x.estado==='INCIDENCIA'?'fin-vencida':''}"><td>${e(x.numero)}<br><small>${e(x.proveedor)}</small></td><td>${e(x.id_oc)}</td><td class="num">${x.oc??'—'}</td><td class="num">${x.recibido??'—'}</td><td class="num">${x.facturado}</td><td>${x.estado==='INCIDENCIA'?`${h.badge('Pago bloqueado','error')}<br><small>${e(x.detalle)} · diferencia ${S(x.diferencia)} · escalado (R6)</small>`:h.badge(x.estado==='APROBADA'?'Cuadra':x.estado,'success')}</td></tr>`;
  const filas=[...c.incidencias,...c.ultimas];
  return `<section class="card ef-panel fin-sec"><h2><span class="fd-n">3</span>Cotejo a tres vías de las compras</h2>
    <p>La orden de compra, la recepción y la factura del proveedor deben coincidir en cantidad y precio (tolerancia configurable por la Jefatura). Si no coinciden, el pago se bloquea, se indica la diferencia y se escala (R6). <b>Ejemplo del curso:</b> OC 100, recibidas 90, facturadas 100 → bloquea y escala la diferencia de 10.</p>
    ${filas.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Factura del proveedor</th><th>OC</th><th class="num">Pedido (OC)</th><th class="num">Recibido</th><th class="num">Facturado</th><th>Resultado</th></tr></thead><tbody>${filas.map(fila).join('')}</tbody></table></div>`:'<p class="ef-muted">Aún no hay facturas de proveedor.</p>'}
    ${c.casos_abiertos.length?`<p><b>Casos abiertos para la Jefatura:</b> ${c.casos_abiertos.map(x=>`${e(x.tipo)} · ${e(x.ref)}${x.monto?` · ${S(x.monto)}`:''}`).join(' | ')}</p>`:''}
    <p class="ef-muted">Para verlo en vivo: crea una OC en Abastecimiento y regístrala con faltantes; el proveedor factura lo pedido y el cotejo la bloquea. El pago de tus OC lo apruebas tú en «Cuentas por pagar»; las compras de reposición automática son una operación de fondo simulada que solo se paga dentro de los topes que autoriza la Jefatura.</p></section>`;
}
function seccion4(fin,h){
  const e=h.esc,b=fin.banco,hist=fin.historico;
  if(!b)return '';
  const ESTADO={CONCILIADO:'✅ Conciliado',SOLO_ERP:'⏳ Solo en el ERP',SOLO_BANCO:'🏦 Solo en el banco',DUPLICADO_BANCO:'⚠️ Duplicado en el banco',IMPORTE_DISTINTO:'⚠️ Importe distinto',FECHA_FUERA:'⚠️ Fecha fuera de plazo'};
  const conc=b.filas.filter(x=>x.estado==='CONCILIADO').length,sin=b.sin_identificar.length;
  const abiertas=(fin.cxc||[]).filter(c=>c.saldo>0);
  const puente=(t,p)=>`<tr><td><b>${t}</b></td><td class="num">${S(p.erp)}</td><td class="num">${S(p.banco)}</td><td class="num">${S(p.brecha)}</td><td class="num">${S(p.solo_banco)}</td><td class="num">${S(-p.solo_erp)}</td><td class="num">${S(p.duplicados)}</td><td class="num">${S(p.diferencias_comunes)}</td><td class="num"><b>${S(p.control)}</b></td></tr>`;
  const accion=f=>{
    if(!f.sin_identificar)return '';
    if(hist)return '<small>Solo lectura (historial)</small>';
    const esc=f.escalada?`<small>📨 Escalada a Jefatura${f.escalada.nota?`: ${e(f.escalada.nota)}`:''}</small>`:`<button class="btn small" data-fin-accion="banco_escalar" data-linea="${e(f.banco.id)}">Escalar a Jefatura</button>`;
    const ident=abiertas.filter(c=>c.saldo>=f.banco.importe-0.005);
    return `<div class="fin-accion">${ident.length?`<select data-banco-cxc="${e(f.banco.id)}" aria-label="Factura a la que aplicar">${ident.map(c=>`<option value="${e(c.id)}">#${e(c.pedido)} · ${e(c.factura)} · saldo ${S(c.saldo)}</option>`).join('')}</select><button class="btn small primary" data-fin-accion="banco_identificar" data-linea="${e(f.banco.id)}">Aplicar a factura</button>`:'<small>No hay factura abierta con saldo suficiente.</small>'}${esc}</div>`;
  };
  const fila=f=>{const x=f.banco||f.erp;return `<tr class="${f.estado==='CONCILIADO'?'':'fin-vencida'}"><td>${dm(x.fecha)}</td><td>${f.tipo==='ABONO'?'Ingreso':'Egreso'}</td><td><code>${e(f.ref||'—')}</code></td><td class="num">${f.erp?S(f.erp.importe):'—'}</td><td class="num">${f.banco?S(f.banco.importe):'—'}</td><td>${ESTADO[f.estado]||e(f.estado)}<br><small>${e(f.detalle)}</small></td><td>${accion(f)}</td></tr>`;};
  return `<section class="card ef-panel fin-sec"><h2><span class="fd-n">4</span>Conciliación con el banco <small>· extracto simulado</small></h2>
    <p>Se cruza el extracto del banco contra los cobros y pagos del ERP por <b>referencia, importe y fecha</b> (tolerancia ${b.tolerancia_dias} días y ajuste de S/ ${N(b.ajuste_max)}, configurables en la Jefatura). Lo que no cruza queda como partida para revisar; un abono sin identificar <b>no se aplica a ninguna factura</b> hasta que una persona lo identifique.</p>
    <section class="fin-kpis">${kpi('✅ Conciliadas',conc,`de ${b.filas.length} líneas`)}${kpi('🔎 Por revisar',b.por_revisar,'partidas pendientes',b.por_revisar?'malo':'')}${kpi('❓ Abonos sin identificar',sin,sin?'esperan a una persona':'ninguno',sin?'malo':'')}${kpi('⚖️ Puente',b.cuadra?'Cuadra':'No cuadra',`Neto banco − ERP: ${S(b.neto_banco_menos_erp)}`,b.cuadra?'':'malo')}</section>
    <h3>Puente de saldos</h3>
    <div class="table-wrap"><table class="data-table"><thead><tr><th></th><th class="num">ERP</th><th class="num">Banco</th><th class="num">Brecha</th><th class="num">Solo banco</th><th class="num">Solo ERP</th><th class="num">Duplicados</th><th class="num">Dif. en comunes</th><th class="num">Control (=0)</th></tr></thead><tbody>${puente('Ingresos',b.ingresos)}${puente('Egresos',b.egresos)}</tbody></table></div>
    ${b.filas.length?`<h3>Detalle de partidas</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Referencia</th><th class="num">ERP</th><th class="num">Banco</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${b.filas.map(fila).join('')}</tbody></table></div>`:'<p class="ef-muted">Aún no hay movimientos que conciliar.</p>'}
    <p class="ef-muted">Límites: el extracto es sintético (derivado del ERP con fallas sembradas); solo se concilian cobros y pagos a proveedores, y las comisiones del banco se muestran pero no generan asiento automático.</p></section>`;
}
function seccion5(fin,h){
  const pr=fin.conta?.proyeccion;if(!pr?.dias?.length)return '';
  const sem=[];for(let i=0;i<pr.dias.length;i+=7){const d=pr.dias.slice(i,i+7),f=d[d.length-1];sem.push({desde:d[0].fecha,hasta:f.fecha,ent:d.reduce((t,x)=>t+x.entradas_cent,0)/100,sal:d.reduce((t,x)=>t+x.salidas_cent,0)/100,saldo:f.saldo_cent/100,bajo:d.some(x=>x.bajo_minimo)});}
  const g=fin.general;
  return `<section class="card ef-panel fin-sec"><h2><span class="fd-n">5</span>Proyección de caja · ${pr.horizonte} días</h2>
    <section class="fin-kpis">${kpi('💰 Caja hoy',K(g.caja.saldo),`Cobros +${K(g.caja.cobros)} · pagos −${K(g.caja.pagos)}`,g.caja.saldo<0?'malo':'')}${kpi('📉 Saldo más bajo',K(pr.minimo.saldo_cent/100),`el ${dm(pr.minimo.fecha)}`,pr.alerta?'malo':'')}${kpi('📤 Por pagar',K(g.cxp.pendiente),'Proveedores de insumos y leche')}</section>
    <div class="notice ${pr.alerta?'error':'success'}">${pr.alerta?`⚠️ La caja cae por debajo del colchón mínimo desde el ${dm(pr.primer_dia_bajo_minimo)}.`:'✅ La caja se mantiene sobre el colchón mínimo en todo el horizonte.'}</div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Semana</th><th class="num">Entra</th><th class="num">Sale</th><th class="num">Saldo al cierre</th></tr></thead><tbody>${sem.map(s=>`<tr class="${s.bajo?'fin-vencida':''}"><td>${dm(s.desde)} – ${dm(s.hasta)}</td><td class="num">${S(s.ent)}</td><td class="num">${S(s.sal)}</td><td class="num"><b>${S(s.saldo)}</b>${s.bajo?' ⚠️':''}</td></tr>`).join('')}</tbody></table></div>
    <p class="ef-muted">Usa la fecha prevista de cobro de cada factura (R5) y el vencimiento de cada cuenta por pagar.${pr.vencido_por_cobrar_cent>0?` No se proyecta el cobro de ${S(pr.vencido_por_cobrar_cent/100)} ya vencido: hay que gestionarlo.`:''}</p></section>`;
}
export const avisosControl=(fin,h)=>(fin?.alertas||[]).length?`<div class="notice error"><b>⚠️ Controles que no cuadran</b><ul>${fin.alertas.map(a=>`<li>${h.esc(a.mensaje)}</li>`).join('')}</ul></div>`:'';
function general(fin,h){
  return avisosControl(fin,h)+ideas(h)+`<div class="notice">La sección <b>1 · ¿Se puede facturar?</b> es de cada pedido: está en la pestaña «Este pedido».</div>`+seccion2(fin,h)+seccion3(fin,h)+seccion4(fin,h)+seccion5(fin,h);
}


function cobranzas(fin,h,ui){
  const e=h.esc,hist=fin.historico;
  const cxc=fin.cxc.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Pedido / cliente</th><th>Factura</th><th>Condición</th><th class="num">Monto</th><th class="num">Cobrado</th><th class="num">Saldo</th><th>Vence</th><th>Línea de crédito</th><th>Acción</th></tr></thead><tbody>${fin.cxc.map(c=>`<tr class="${c.vencida?'fin-vencida':''}"><td><b>#${e(c.pedido)}</b><br><small>${e(c.cliente)}</small></td><td>${e(c.factura)}</td><td>${e(c.condicion==='CREDITO'?'Crédito':c.condicion==='ANTICIPO'?'Adelanto':'Contado')}</td><td class="num">${S(c.monto)}</td><td class="num">${S(c.cobrado)}</td><td class="num"><b>${S(c.saldo)}</b></td><td>${h.day(c.vencimiento)}${c.vencida?' ⚠️':''}</td><td><small>${c.linea?`${S(c.deuda)} de ${S(c.linea)}`:'Sin línea'}</small></td>
      <td>${c.saldo>0&&!hist?`<div class="fin-accion"><input type="number" step="0.01" min="0.01" max="${c.saldo}" value="${c.saldo}" data-fin-monto="${e(c.id)}" aria-label="Monto"><input data-fin-ref="${e(c.id)}" placeholder="Ref. OP-123" maxlength="40" aria-label="Referencia">${h.button('Registrar cobro / abono',`data-fin-accion="cobro" data-id="${e(c.id)}" data-pedido="${e(c.id_pedido)}"`,'primary sm')}</div>`:c.saldo>0?'—':h.badge('Cobrada','success')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="ef-muted">Aún no hay facturas con cuenta por cobrar en esta simulación.</p>';
  const adel=fin.adelantos.length?`<h3>Adelantos por validar (bloquean la salida en TMS)</h3><div class="table-wrap"><table class="data-table"><tbody>${fin.adelantos.map(a=>`<tr><td><b>#${e(a.pedido)}</b><br><small>${e(a.cliente)}</small></td><td>${a.porcentaje} % · requerido ${S(a.requerido)} · validado ${S(a.validado)}</td><td><b>Pendiente ${S(a.pendiente)}</b></td><td>${hist?'—':`<div class="fin-accion"><input data-fin-ref="ADEL-${e(a.id_pedido)}" placeholder="Ref. del abono" maxlength="40">${h.button('Validar adelanto',`data-fin-accion="adelanto" data-pedido="${e(a.id_pedido)}" data-monto="${a.pendiente}"`,'primary sm')}</div>`}</td></tr>`).join('')}</tbody></table></div>`:'';
  const fac=fin.por_facturar.length?`<h3>Entregas con POD listas para facturar (SUNAT)</h3><div class="table-wrap"><table class="data-table"><tbody>${fin.por_facturar.map(a=>`<tr><td><b>#${e(a.pedido)}</b> · ${e(a.cliente)}</td><td>${a.cajas} cajas aceptadas en el POD</td><td>${hist?'—':h.button('Autorizar factura electrónica',`data-fin-accion="facturar" data-pedido="${e(a.id_pedido)}"`,'primary sm')}</td></tr>`).join('')}</tbody></table></div>`:'';
  return `<section class="card ef-panel fin-tesoreria"><h2>Bandeja operativa de Cuentas por cobrar <small>· C.P.C. Roberto Chávez (OP-FIN-02)</small></h2>
    <h3>Cuentas por cobrar (clientes)</h3>${cxc}${adel}${fac}</section>`;
}
export function vistaCuentasPorCobrar(fin,h,ui={}){
  const head=h.head('▤','Finanzas · Cuentas por cobrar','Cobros, adelantos por validar y entregas listas para facturar · Agente de Finanzas');
  if(ui.error)return head+`<div class="notice error">${h.esc(ui.error)}</div>`;
  if(!fin)return head+'<div class="loader"><div class="spin"></div><p>Consolidando cuentas por cobrar…</p></div>';
  const hist=fin.historico?`<div class="wms-historico" style="margin-bottom:12px"><b>Modo histórico</b> Se muestran los cobros y facturas hasta la hora elegida; lo posterior no se borra.</div>`:'';
  const t=cobranzas(fin,h,ui),saldo=fin.general?.cxc?.pendiente;
  return head+hist+(saldo!=null?`<div class="notice">Por cobrar a clientes: <b>${S(saldo)}</b>${fin.general.cxc.vencido?` · vencido ${S(fin.general.cxc.vencido)}`:''}. Las cuentas por pagar están en «Finanzas · Cuentas por pagar».</div>`:'')+t;
}

function chat(fin,h,ui){
  const e=h.esc,msgs=fin?.chat||[];
  return `<section class="card ef-panel ef-wms-chat"><h2>Chat SIE · Finanzas</h2><p class="ef-muted">Mg. Patricia Delgado (OP-FIN-01, FP&A) · C.P.C. Roberto Chávez (OP-FIN-02, Crédito y Tesorería). Reglas + DeepSeek; las acciones quedan en la bitácora del pedido.</p>
    <div class="chat-messages fin-chat">${msgs.length?msgs.map(m=>`<div class="chat-row ${m.rol==='usuario'?'client':'agent'}"><div class="avatar">${m.rol==='usuario'?'F':'A'}</div><div class="bubble">${e(m.texto).replace(/\n/g,'<br>')}<div class="msg-meta">${e(String(m.ahora_sim).slice(11,16))}${m.id_pedido?' · #'+e(corto(m.id_pedido)):''}</div></div></div>`).join(''):`<div class="chat-row agent"><div class="avatar">A</div><div class="bubble">Hola, soy el agente de Finanzas. Puedo darte un resumen financiero, contarte cómo va la rentabilidad de un pedido, validar adelantos, autorizar facturas, registrar cobros y pagar cuentas por pagar. Cuéntame qué necesitas con tus palabras; si es sobre un pedido o un pago, dime el número y, si hay una operación bancaria, su referencia.</div></div>`}</div>
    ${fin?.pendiente_chat?`<div class="notice warn chat-pend"><b>Esperando tu confirmación:</b> ${h.esc(fin.pendiente_chat.desc)}</div>`:''}${chipsHtml(fin?.sugerencias||['Resumen financiero'],'data-fin-msg',h,{destino:'#finChatMsg'})}
    ${fin?.historico?'<p class="ef-muted">Modo histórico: solo lectura.</p>':`<form class="composer" id="finChatForm"><textarea id="finChatMsg" name="mensaje" required maxlength="500" aria-label="Mensaje de finanzas" placeholder="Ej. Registrar cobro pedido #${e(corto(ui.id_pedido||''))} ref OP-123"></textarea><button type="submit" aria-label="Enviar">➤</button></form>`}</section>`;
}

export function vistaFinanzasModulo(fin,rec,h,ui={}){
  const tab=['general','gerencial'].includes(ui.tab)?ui.tab:'pedido';
  const head=h.head('🏦','Agente de Finanzas','Consulta, compara, detecta, recomienda y escala · una persona autoriza facturas, cobros y pagos');
  if(ui.error)return head+`<div class="notice error">${h.esc(ui.error)}</div>`;
  if(!fin)return head+tabs(tab,h)+'<div class="loader"><div class="spin"></div><p>Consolidando finanzas…</p></div>';
  const hist=fin.historico?`<div class="wms-historico" style="margin-bottom:12px"><b>Modo histórico</b> Se muestran facturas, cobros y pagos hasta la hora elegida; lo posterior no se borra.</div>`:'';
  const cuerpo=tab==='general'?general(fin,h):tab==='gerencial'?vistaGerencial(fin,h,ui):(ui.estado||'')+vistaPedidoFin(rec,h,{historico:fin.historico})+(ui.operacion||'');
  return head+hist+tabs(tab,h)+cuerpo+chat(fin,h,ui);
}
