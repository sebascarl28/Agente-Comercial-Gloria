// Finanzas de UN pedido (S13: registrar el dinero; S14: usarlo para decidir).
// 1) Decisión de facturación con el formato de 6 puntos del curso; la autoriza una persona.
// 2) Los tres momentos que no se mezclan: movimiento físico (POD) → obligación (factura y CxC) → efectivo (cobros).
// 3) Cobranza del pedido y cobro previsto (cambiar la previsión no registra cobro ni asiento).
// 4) Hoja de costos: lo que cuesta este pedido en cada agente (Abastecimiento, Producción, Mantenimiento, Almacén,
//    Transporte, Administración y Finanzas), separando costo/gasto y directo/indirecto.
// 5) Bitácora financiera del pedido.
import {hojaCostosPedido} from './fin-modelo.js?v=5';

const N=n=>(Number(n)||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const S=n=>(n<0?'− ':'')+'S/ '+N(Math.abs(n));
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const dm=x=>x?String(x).slice(8,10)+'/'+String(x).slice(5,7):'—';
const hhmm=x=>String(x||'').slice(11,16);
const ESTADO={PUEDE_FACTURARSE:['Se puede facturar','success'],NO_PUEDE_FACTURARSE:['No se puede facturar','warn'],INCONSISTENCIA:['Inconsistencia','error']};

function decision(rec,h,hist){
  const d=rec.decision_factura;if(!d)return '';
  const e=h.esc,i=d.impacto,contado=rec.pedido.forma_pago==='CONTADO',facturado=(rec.facturas||[]).reduce((t,f)=>t+Number(f.total),0);
  const listo=d.estado==='NO_PUEDE_FACTURARSE'&&!(d.pendientes_facturar>0)&&facturado>0;
  const [et,ec]=listo?['Facturado','success']:ESTADO[d.estado]||[d.estado,'neutral'];
  const pods=(rec.recepciones||[]).filter(r=>d.ids_recepcion.includes(r.id)).map(r=>`${e((rec.guias||[]).find(g=>g.id===r.id_guia)?.numero||'guía')} · recibió ${e(r.constancia?.recibido_por||'—')} ${e(r.constancia?.hora||'')} (${dm(r.fecha)})`);
  const ev=(rec.bitacora||[]).filter(b=>['FACTURA_RECOMENDADA','REVISION_FACTURA','FACTURA_AUTORIZADA','FACTURA_EMITIDA','PAGO_CONTRA_ENTREGA'].includes(b.detalle?.tipo)).slice(-4).reverse();
  const una=d.estado==='PUEDE_FACTURARSE'&&i?`Se puede facturar ${S(i.total)} (${i.cajas} cajas aceptadas).`:d.estado==='INCONSISTENCIA'?'No facturar: hay una inconsistencia que debe revisar una persona.':d.pendientes_facturar>0?'No se puede facturar todavía.':listo?`Todo lo aceptado ya está facturado (${S(facturado)}).`:'Nada pendiente de facturar.';
  const puede=d.estado==='PUEDE_FACTURARSE'&&d.pendientes_facturar>0&&!hist;
  const fila=(n,t,c)=>`<tr><th><span class="fd-n">${n}</span>${t}</th><td>${c}</td></tr>`;
  return `<section class="card ef-panel fin-decision ${d.estado.toLowerCase()}"><h2><span class="fd-n">1</span>¿Se puede facturar? ${h.badge(et,ec)} <small>· el agente recomienda; una persona de Finanzas autoriza</small></h2>
    <table class="fin-6p"><tbody>
    ${fila(1,'Estado',`<b>${e(una)}</b>`)}
    ${fila(2,'Datos consultados',`Pedido <b>#${e(corto(d.id_pedido))}</b> (ERP, estado ${e(d.estado_erp)}) · ${d.aceptadas} de ${d.pedido} cajas aceptadas${d.pendientes_entregar?` · faltan entregar ${d.pendientes_entregar}`:''}<br><small>Entrega aceptada (TMS): ${pods.length?pods.join(' · '):'ninguna'} · Facturas: ${e((rec.facturas||[]).map(f=>f.numero).join(', ')||'ninguna')}<br>Fuentes: ${e(d.fuentes.join(' · '))} · Consulta: ${dm(d.hora_consulta||d.fecha_consulta)} ${e(hhmm(d.hora_consulta))}</small>`)}
    ${fila(3,'Regla aplicada',`<b>${e(d.regla_texto||d.regla||'—')}</b><br><small>${e(d.motivo)}</small>`)}
    ${fila(4,'Impacto financiero',i?`Importe a facturar: <b>${S(i.total)}</b> (${i.cajas} cajas aceptadas)<br><small>${contado?'Al contado: no nace deuda; ':`Nace una cuenta por cobrar de ${S(i.cxc)} que vence el ${dm(i.vencimiento)}. `}${e(i.caja)}</small>`:listo?`<small>Ya facturado ${S(facturado)}; el impacto pendiente está en la cobranza.</small>`:'<small>Sin importe pendiente de facturar.</small>')}
    ${fila(5,'Recomendación y quién autoriza',`${e(d.recomendacion)}<br><small>Autoriza: <b>Responsable de Finanzas</b> (persona). El agente no emite facturas ni registra pagos por sí solo.</small>${puede?`<div class="rc-acciones">${h.button(contado?'Autorizar factura y confirmar pago al contado':'Autorizar y emitir factura','data-rec="facturar"','primary')}${h.button('Simular falla TMS → ERP (excepción 2)','data-fin-integracion="falla_integracion"','outline sm')}</div>`:''}${!hist&&d.estado==='INCONSISTENCIA'&&d.regla==='R3'?`<div class="rc-acciones">${h.button('Sistemas: restablecer integración TMS → ERP','data-fin-integracion="restablecer_integracion"','secondary')}</div>`:''}`)}
    ${fila(6,'Bitácora',ev.length?`<ul class="fin-bit">${ev.map(b=>`<li><time>${dm(b.ahora_sim||b.fecha_sim)} ${e(hhmm(b.ahora_sim)||'')}</time> <b>${e(b.actor)}</b>: ${e(b.accion)}${b.detalle?.decision?.version_reglas?` <small>(${e(b.detalle.decision.version_reglas)})</small>`:''}</li>`).join('')}</ul>`:`<small>Sin decisiones registradas aún · ${e(d.version_reglas||'')}</small>`)}
    </tbody></table></section>`;
}

function momentos(rec,h){
  const e=h.esc,emit=(rec.bitacora||[]).filter(b=>b.detalle?.tipo==='FACTURA_EMITIDA');
  const facDe=r=>{const ev=emit.find(b=>b.detalle.recepciones?.some(x=>x.id_recepcion===r.id));return ev?(rec.facturas||[]).find(f=>f.id===ev.detalle.id_factura):null;};
  const filas=(rec.recepciones||[]).map((r,k)=>{
    const g=(rec.guias||[]).find(x=>x.id===r.id_guia),f=facDe(r),c=f&&(rec.cuentas_por_cobrar||[]).find(x=>x.id_factura===f.id),cob=c?(rec.cobros||[]).filter(x=>x.id_cxc===c.id):[];
    const cajas=(r.lineas||[]).reduce((s,l)=>s+Number(l.cajas),0);
    return `<tr><td><b>Entrega ${k+1}</b></td>
      <td>${h.badge('POD','success')} ${cajas} cajas · ${e(g?.numero||'guía')}<br><small>Recibió ${e(r.constancia?.recibido_por||'—')} · ${dm(r.fecha)} ${e(r.constancia?.hora||'')}</small></td>
      <td>${f?`${h.badge(f.numero,'neutral')} ${S(f.total)}<br><small>${rec.pedido.forma_pago==='CONTADO'?'Contado':`Cuenta por cobrar · vence ${dm(c?.vencimiento)}`}</small>`:`<span class="ef-muted">Sin factura: espera autorización</span>`}</td>
      <td>${cob.length?cob.map(x=>`${S(x.monto)} <small>${dm(x.fecha)} · ${e(String(x.medio||'').replace(/^SIMULADO:/,''))}</small>`).join('<br>')+(c?`<br><small>Saldo ${S(c.saldo)}</small>`:''):f?'<span class="ef-muted">Aún sin cobro</span>':'—'}</td></tr>`;}).join('');
  return `<section class="card ef-panel"><h2>Los tres momentos del pedido <small>· no se mezclan: cada uno tiene su propia evidencia</small></h2>
    ${filas?`<div class="table-wrap"><table class="data-table"><thead><tr><th></th><th>1 · Movimiento físico<br><small>entrega aceptada (POD)</small></th><th>2 · Obligación<br><small>factura y cuenta por cobrar</small></th><th>3 · Efectivo<br><small>cobro aplicado</small></th></tr></thead><tbody>${filas}</tbody></table></div>`:'<p class="ef-muted">Aún no hay entregas aceptadas. Sin POD no hay factura ni cobro.</p>'}
    <p class="ef-muted">Generan asiento: la factura, la salida de inventario, el cobro y el pago. No lo generan: el pedido, la cotización ni la proyección de caja. Solo el cobro mueve efectivo.</p></section>`;
}

function cobranza(rec,h,hist){
  const e=h.esc,cxc=rec.cuentas_por_cobrar||[],hoy=String(rec.hoy||'').slice(0,10),fin=rec.finanzas||{};
  if(!cxc.length)return '';
  const dias=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/864e5);
  const tramo=c=>{if(Number(c.saldo)<=0)return h.badge('Cobrada','success');const d=dias(c.vencimiento,hoy);return d<=0?h.badge(`Por vencer (${-d} d)`,'neutral'):h.badge(d<=30?'Vencida 1–30':d<=60?'Vencida 31–60':'Vencida +60','error');};
  const prev=new Map((fin.proyeccion_cobros||[]).map(x=>[x.id_cxc,x.fecha_prevista]));
  return `<section class="card ef-panel"><h2><span class="fd-n">2</span>Cobranza de este pedido <small>· ${rec.pedido.forma_pago==='CREDITO'?`crédito ${rec.cliente?.plazo_credito_dias||30} días, pago por abonos`:'contado'}</small></h2>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Factura</th><th class="num">Importe</th><th class="num">Cobrado</th><th class="num">Saldo</th><th>Vence</th><th>Antigüedad</th><th>Cobro previsto</th></tr></thead><tbody>
    ${cxc.map(c=>{const f=(rec.facturas||[]).find(x=>x.id===c.id_factura),cob=Number(c.monto)-Number(c.saldo);return `<tr><td>${e(f?.numero||'—')}</td><td class="num">${S(c.monto)}</td><td class="num">${S(cob)}</td><td class="num"><b>${S(c.saldo)}</b></td><td>${dm(c.vencimiento)}</td><td>${tramo(c)}</td>
      <td>${Number(c.saldo)>0&&!hist?`<input type="date" data-proyeccion="${e(c.id)}" value="${e(prev.get(c.id)||c.vencimiento)}" min="${e(hoy)}"> ${h.button('Actualizar',`data-rec="proyectar_cobro" data-cxc="${e(c.id)}"`,'outline sm')}`:Number(c.saldo)>0?dm(prev.get(c.id)||c.vencimiento):'—'}</td></tr>`;}).join('')}</tbody></table></div>
    <p class="ef-muted">Cambiar el cobro previsto solo actualiza la proyección de caja: no registra un cobro, no cambia el vencimiento ni genera asiento (regla R5). Un abono sin referencia válida se bloquea y pasa a una persona.</p></section>`;
}

function costos(rec,h){
  const c=hojaCostosPedido(rec);if(!c)return '';
  const e=h.esc,base={PROYECTADO:'proyección con lo pedido (aún sin entrega)',ENTREGADO:'sobre lo entregado con POD',FACTURADO:'sobre lo facturado'}[c.base];
  const grupo=(g,t)=>{const fs=c.filas.filter(f=>f.grupo===g);return fs.length?`<tr class="fin-subtit"><td colspan="5">${t}</td></tr>`+fs.map(f=>`<tr><td><b>${e(f.agente)}</b></td><td>${e(f.concepto)}<br><small>${e(f.doc)}</small></td><td><small>${e(f.clase)}</small></td><td><small>${e(f.cuando)}</small></td><td class="num">${S(f.importe)}</td></tr>`).join(''):'';};
  const tot=(t,v,p,cls='fin-total')=>`<tr class="${cls}"><td colspan="4">${t}${p!=null?` <small>(${p} % de la venta)</small>`:''}</td><td class="num"><b>${S(v)}</b></td></tr>`;
  const max=Math.max(...c.por_agente.map(a=>a.importe),1);
  return `<section class="card ef-panel"><h2>Hoja de costos del pedido <small>· ${c.cajas} cajas · ${e(base)} · montos sin IGV</small></h2>
    <div class="fin-agentes">${c.por_agente.map(a=>`<div><span>${e(a.agente)}</span><div class="fin-cbar"><i style="width:${Math.max(2,Math.round(100*a.importe/max))}%"></i></div><b>${S(a.importe)}</b><small>${a.pct} %</small></div>`).join('')}</div>
    <div class="table-wrap"><table class="data-table fin-hoja"><thead><tr><th>Agente</th><th>Concepto y documento</th><th>Clase</th><th>Cuándo sale el dinero</th><th class="num">S/</th></tr></thead><tbody>
      <tr><td colspan="4">Venta a precio del pedido</td><td class="num">${S(c.venta_bruta)}</td></tr>
      ${c.descuento?`<tr><td colspan="4">(−) Descuento comercial (Comercial)</td><td class="num">${S(-c.descuento)}</td></tr>`:''}
      ${tot('(=) Venta neta',c.venta_neta)}
      ${grupo('directo','Costos y gastos directos del pedido')}${tot('(=) Margen directo',c.margen_directo,c.margen_directo_pct)}
      ${grupo('indirecto','Costos indirectos de fabricación')}${tot('(=) Margen operativo del pedido',c.margen_operativo,c.margen_operativo_pct)}
      ${grupo('general','Gastos generales asignados')}${tot('(=) Resultado del pedido (antes de impuestos)',c.resultado,c.resultado_pct,'fin-final')}
    </tbody></table></div>
    <div class="notice ${c.cumple_umbral?'success':'warn'}">Margen operativo ${c.margen_operativo_pct} % ${c.cumple_umbral?'≥ 18 %: el pedido cumple el margen mínimo.':'< 18 %: bajo el margen mínimo; una excepción comercial la decide la Jefatura.'}</div>
    <p class="ef-muted">Costo: se incorpora al producto (insumos, planilla de operarios, CIF, mantenimiento). Gasto: se consume al vender o distribuir (almacén, transporte, administración, intereses). Directo: se identifica con este pedido; indirecto: se asigna. Insumos, planilla y CIF son costos estándar por caja; transporte usa la ruta real; el mantenimiento se reparte por caja con el volumen estándar de la línea (supuesto de la demo).</p></section>`;
}

export function vistaPedidoFin(rec,h,{historico=false}={}){
  if(!rec?.pedido)return '<div class="card empty">Selecciona un pedido para ver sus finanzas.</div>';
  return decision(rec,h,historico)+momentos(rec,h)+cobranza(rec,h,historico)+costos(rec,h);
}
