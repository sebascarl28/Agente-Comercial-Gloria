// Comercial ve (sin modificar) cómo se están cumpliendo los pagos: estado de cuenta, semáforo por factura y alertas.
const SEM={pagada:['🟢','Pagada','success'],al_dia:['🟢','Al día','success'],por_vencer:['🟡','Por vencer','warn'],vencida:['🔴','Vencida','error']};
export function semaforoPedido(cuenta,idPedido,h){
  const fs=(cuenta?.facturas||[]).filter(f=>f.id_pedido===idPedido);
  if(!fs.length)return '<small class="ef-muted">Sin factura aún</small>';
  const peor=fs.find(f=>f.semaforo==='vencida')||fs.find(f=>f.semaforo==='por_vencer')||fs.find(f=>f.semaforo==='al_dia')||fs[0];
  const [i,t,c]=SEM[peor.semaforo];const saldo=fs.reduce((s,f)=>s+f.saldo,0);
  return `${h.badge(`${i} ${t}`,c)}<br><small>${saldo>0?`Saldo ${h.money(saldo)} · vence ${h.day(peor.vencimiento)}${peor.dias_atraso?` · ${peor.dias_atraso} d de atraso`:''}`:'Cobrado completo'}</small>`;
}
export function alertaCobranza(cuenta,h){
  if(!cuenta?.alerta)return '';
  return cuenta.alerta==='VENCIDA'?`<div class="notice error cuenta-alerta"><b>⚠️ ${h.esc(cuenta.razon_social)} tiene ${h.money(cuenta.vencido)} vencido.</b> Puedes cotizar, pero Finanzas evaluará la condición de pago (adelanto o crédito) antes de liberar el pedido. Crédito disponible: ${h.money(cuenta.disponible)}.</div>`
    :`<div class="notice warn cuenta-alerta"><b>🟡 Factura por vencer.</b> Recuérdale al cliente el pago para mantener su línea de crédito al día.</div>`;
}
export function htmlEstadoCuenta(cuenta,h,{titulo='Estado de cuenta (Finanzas · solo lectura)'}={}){
  if(!cuenta)return '';
  const a=cuenta.antiguedad,p=cuenta.puntualidad,uso=cuenta.linea?Math.min(100,Math.round(100*cuenta.deuda/cuenta.linea)):0;
  return `<section class="card ef-panel cuenta"><h2>${h.esc(titulo)}</h2>
    <div class="cuenta-kpis"><div><small>Línea de crédito</small><b>${h.money(cuenta.linea)}</b><div class="fin-barra"><i style="width:${uso}%"></i></div><span>Usada ${h.money(cuenta.deuda)} · disponible ${h.money(cuenta.disponible)}</span></div>
      <div><small>Saldo por cobrar</small><b>${h.money(cuenta.saldo)}</b><span>${cuenta.vencido?`🔴 Vencido ${h.money(cuenta.vencido)}`:'🟢 Sin deuda vencida'}</span></div>
      <div><small>Antigüedad de la deuda</small><span>Al día ${h.money(a.al_dia)} · 1–30 d ${h.money(a.d1_30)}</span><span>31–60 d ${h.money(a.d31_60)} · +60 d ${h.money(a.d60)}</span></div>
      <div><small>Comportamiento de pago</small><b>${p.pagadas?`${p.a_tiempo} de ${p.pagadas} a tiempo`:'Sin historial'}</b><span>${p.atraso_promedio?`Atraso promedio ${p.atraso_promedio} días`:'Sin atrasos registrados'}</span></div></div>
    ${cuenta.facturas.length?`<details class="fin-mas"><summary>+ Ver ${cuenta.facturas.length} factura(s)</summary><div class="table-wrap"><table class="data-table"><thead><tr><th>Factura</th><th>Pedido</th><th>Emisión</th><th>Vence</th><th class="num">Monto</th><th class="num">Cobrado</th><th class="num">Saldo</th><th>Estado</th></tr></thead><tbody>${cuenta.facturas.map(f=>{const [i,t,c]=SEM[f.semaforo];return `<tr><td>${h.esc(f.factura)}</td><td>#${h.esc(f.pedido)}</td><td>${f.emision?h.day(f.emision):'—'}</td><td>${h.day(f.vencimiento)}</td><td class="num">${h.money(f.monto)}</td><td class="num">${h.money(f.cobrado)}</td><td class="num"><b>${h.money(f.saldo)}</b></td><td>${h.badge(`${i} ${t}`,c)}${f.dias_atraso?` <small>${f.dias_atraso} d</small>`:f.semaforo==='por_vencer'?` <small>en ${f.dias_para_vencer} d</small>`:''}</td></tr>`;}).join('')}</tbody></table></div></details>`:'<p class="ef-muted">Aún no tiene facturas: el pago se controla cuando se entregue y facture su pedido.</p>'}
    <p class="ef-muted">Los cobros los registra Finanzas (C.P.C. Roberto Chávez). Comercial solo consulta y avisa al cliente.</p></section>`;
}
