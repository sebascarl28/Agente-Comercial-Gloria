// Apoyo gerencial del Agente de Finanzas: queda FUERA del centro de la demo S13/S14 (el profesor pidió dejar fuera
// IGV, códigos de cuenta, EBITDA y estados financieros completos). Se muestra en una pestaña aparte para no mezclarlo
// con la decisión de facturación, la cobranza, el cotejo y la caja.
import {BASE,FIJOS,PRESUPUESTO_MES,CAJA_INICIAL,WMS_CAJA,PRECIO_LISTA,NOMBRE_PRD} from './fin-modelo.js?v=5';

const N=n=>(Number(n)||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const S=n=>(n<0?'− ':'')+'S/ '+N(Math.abs(n));
const K=n=>{const a=Math.abs(n);return (n<0?'− ':'')+'S/ '+(a>=1e6?(a/1e6).toFixed(2)+' M':a>=1e4?(a/1e3).toFixed(1)+' mil':N(a));};
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const kpi=(t,v,sub,cls='')=>`<article class="fin-kpi ${cls}"><small>${t}</small><strong>${v}</strong><span>${sub}</span></article>`;

function gerencial(fin,h,ui){
  const g=fin.general,e=h.esc,pr=g.presupuesto,ej=Math.min(100,pr.ejecucion_pct);
  const kpisGer=`<section class="fin-kpis">
    ${kpi('📈 EBITDA',K(g.ebitda),`Margen EBITDA ${g.margen_ebitda_pct} % · operativo ${g.margen_operativo_pct} %`,g.ebitda<0?'malo':'bueno')}
    ${kpi('🧾 Utilidad neta',K(g.utilidad_neta),`Después de IR 29.5 % · ROE anualizado ${g.indicadores.roe_anual_pct} %`,g.utilidad_neta<0?'malo':'')}
    <article class="fin-kpi ${pr.ejecucion_pct>105?'alerta':''}"><small>🎯 Ejecución presupuestal</small><strong>${pr.ejecucion_pct} %</strong><div class="fin-barra"><i style="width:${ej}%"></i></div><span>Real ${K(pr.real)} vs. plan ${K(pr.plan)} (de ${K(pr.mensual)}/mes)</span></article>
  </section>
  <div class="fin-indicadores"><span>Liquidez corriente <b>${g.indicadores.liquidez}</b></span><span>Capital de trabajo <b>${K(g.indicadores.capital_trabajo)}</b></span><span>Inventario de insumos <b>${K(g.indicadores.inventario)}</b></span><span>Periodo <b>${e(g.periodo.nombre)}</b> · día ${Math.floor(g.periodo.dias_transcurridos)+1} de ${g.periodo.dias_mes} (${Math.round(g.periodo.fraccion*100)} % del mes)</span></div>`;
  const alertas=g.alertas.length?`<div class="notice warn fin-alertas"><b>Control de gestión (Mg. Patricia Delgado):</b><ul>${g.alertas.slice(0,6).map(a=>`<li>${e(a)}</li>`).join('')}</ul></div>`:'';
  const filas=g.pl.map(x=>`<tr class="${x.total?'fin-total':''} ${x.final?'fin-final':''}"><td>${e(x.t)}</td><td class="num">${S(x.v)}</td><td class="num">${x.pct!==undefined?x.pct+' %':''}</td></tr>`).join('');
  const det=g.pl.filter(x=>x.det).map(x=>`<tr class="fin-subtit"><td colspan="2">${e(x.t)}</td></tr>${x.det.map(([t,v])=>`<tr><td class="fin-sang">${e(t)}</td><td class="num">${S(v)}</td></tr>`).join('')}`).join('');
  const pyl=`<section class="card ef-panel"><h2>Estado de Resultados Gerencial <small>· mes en curso, en tiempo real con el reloj de la simulación</small></h2>
    <div class="table-wrap"><table class="data-table fin-pl"><thead><tr><th>Concepto</th><th class="num">S/</th><th class="num">% ventas</th></tr></thead><tbody>${filas}</tbody></table></div>
    <details class="fin-mas" ${ui.det_pl?'open':''} data-fin-det="pl"><summary>+ Más detalle · composición de cada partida</summary><div class="table-wrap"><table class="data-table fin-pl"><tbody>${det}</tbody></table></div>
    <p class="ef-muted">Costos de producción (inventariables, NIIF/PCGE): MD + MOD + CIF + mantenimiento → Costo de Ventas. Gastos operativos (OPEX): almacenamiento, distribución, administración y ventas. La base corporativa representa el resto del portafolio de Gloria (supuesto de la demo: ventas de ${K(BASE.ventas_mes)}/mes con margen bruto de ${BASE.margen_bruto*100} %).</p></details></section>`;
  const presup=`<section class="card ef-panel"><h2>Control presupuestario · real vs. presupuesto</h2><p class="ef-muted">Presupuesto operativo mensual (OPEX + compras de insumos) ${S(PRESUPUESTO_MES)}, prorrateado al ${Math.round(g.periodo.fraccion*100)} % del mes.</p>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Partida</th><th class="num">Presupuesto</th><th class="num">Real</th><th class="num">Desviación</th></tr></thead><tbody>${pr.partidas.map(p=>`<tr><td>${e(p.nombre)}</td><td class="num">${S(p.plan)}</td><td class="num">${S(p.real)}</td><td class="num ${p.desv_pct>10?'fin-mal':p.desv<0?'fin-bien':''}">${p.desv>=0?'+':''}${p.desv_pct} %</td></tr>`).join('')}</tbody><tfoot><tr><td><b>Total</b></td><td class="num"><b>${S(pr.plan)}</b></td><td class="num"><b>${S(pr.real)}</b></td><td class="num"><b>${pr.ejecucion_pct} %</b></td></tr></tfoot></table></div></section>`;
  return alertas+kpisGer+`<div class="fin-grid">${pyl}${presup}</div>`;
}
// Margen bruto por producto (costo estándar) y puente desde la utilidad bruta a precio de lista hasta la real.
function margenProductos(fin,h){
  const e=h.esc,m=fin.margen;if(!m||!m.filas.length)return '';
  const f=m.filas.map(x=>`<tr><td><b>${e(x.nombre)}</b></td><td class="num">${N(x.cajas)}</td><td class="num">${S(x.ventas)}</td><td class="num">${S(x.costo)}</td><td class="num">${S(x.utilidad)}</td><td class="num">${N(x.margen_pct)} %</td></tr>`).join('');
  const p=m.puente,paso=(t,v)=>`<tr><td>${e(t)}</td><td class="num">${v?S(v):'—'}</td></tr>`;
  return `<section class="card ef-panel"><h2>Margen bruto por producto</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th class="num">Cajas</th><th class="num">Ventas netas</th><th class="num">Costo estándar</th><th class="num">Utilidad bruta</th><th class="num">Margen</th></tr></thead><tbody>${f}</tbody>
    <tfoot><tr class="fila-total"><td>Total</td><td class="num">${N(m.total.cajas)}</td><td class="num">${S(m.total.ventas)}</td><td class="num">${S(m.total.costo)}</td><td class="num">${S(m.total.utilidad)}</td><td class="num">${N(m.total.margen_pct)} %</td></tr></tfoot></table></div>
    <h3>De la utilidad bruta a precio de lista a la real</h3><div class="table-wrap"><table class="data-table"><tbody><tr class="fila-total"><td>Utilidad bruta a precio de lista y costo estándar</td><td class="num">${S(p.inicio)}</td></tr>${p.pasos.map(x=>paso(x.t,x.v)).join('')}<tr class="fila-total"><td>Utilidad bruta real</td><td class="num">${S(p.fin)}</td></tr></tbody></table></div>
    <p class="ef-muted">Con un solo periodo con datos no se puede separar volumen de tasa: este puente explica la brecha contra la lista. La variación de precio de insumos viene del kardex (compras a proveedores alternos).</p></section>`;
}
function cartera(fin,h){
  const e=h.esc;if(!fin.pedidos.length)return '';
  return `<section class="card ef-panel"><h2>Rentabilidad por pedido</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>Pedido</th><th>Cliente</th><th>Base</th><th class="num">Venta neta</th><th class="num">Contribución</th><th class="num">Utilidad neta</th><th></th></tr></thead><tbody>${fin.pedidos.map(p=>`<tr><td><b>#${e(p.pedido)}</b></td><td>${e(p.cliente)}</td><td><small>${e(p.base==='PROYECTADO'?'Proyectado':p.base==='ENTREGADO'?'Entregado':'Facturado')}</small></td><td class="num">${S(p.venta_neta||0)}</td><td class="num ${p.cumple?'fin-bien':'fin-mal'}">${S(p.contribucion||0)} · ${p.margen_contribucion_pct} %</td><td class="num">${S(p.utilidad_neta||0)}</td><td>${h.button('Ver pedido →',`data-fin-pedido="${e(p.id_pedido)}"`,'outline sm')}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function supuestos(fin,h,ui){
  const e=h.esc;
  return `<details class="card wms-detalle-pedido" ${ui.det_sup?'open':''} data-fin-det="sup"><summary>+ Más detalle · parámetros maestros, costo estándar por caja y supuestos corporativos</summary>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th class="num">Precio lista FP&A</th><th class="num">MD</th><th class="num">MOD</th><th class="num">CIF</th><th class="num">Costo total</th><th>Línea / CIF</th></tr></thead><tbody>${Object.entries(fin.costos).map(([k,c])=>`<tr><td><b>${k}</b> ${e(NOMBRE_PRD[k])}<br><small>${c.md_detalle.map(x=>`${x.concepto} ${x.cant} × ${x.precio.toFixed(2)}`).join(' + ')}</small></td><td class="num">${S(PRECIO_LISTA[k])}</td><td class="num">${S(c.md)}</td><td class="num">${S(c.mod)}</td><td class="num">${S(c.cif)}</td><td class="num"><b>${S(c.total)}</b></td><td><small>${e(c.linea)} · ${e(c.cif_txt)}</small></td></tr>`).join('')}</tbody></table></div>
    <p class="ef-muted">Gastos logísticos variables: WMS ${S(WMS_CAJA.frio)}/caja en cámara fría (ALM-FRIO) y ${S(WMS_CAJA.seco)}/caja en cámara seca (ALM-ATE); TMS con el costo real de la ruta de Google Maps (diésel S/ 16.50/gal + peajes + tripulación S/ 28/h + desvíos). Mantenimiento PM: S/ 1,450 semanal y S/ 4,800 mensual.</p>
    <p class="ef-muted">Gastos fijos mensuales: ${FIJOS.map(f=>`${e(f.nombre)} ${S(f.mes)}`).join(' · ')} · intereses S/ 28,000. Caja inicial ${S(CAJA_INICIAL)}. Supuestos de balance de la demo: patrimonio ${K(BASE.patrimonio)}, deuda de corto plazo ${K(BASE.deuda_cp)}, CxC corporativas ${K(BASE.cxc_corp)}, inventario corporativo ${K(BASE.inventario_corp)}, CxP corporativas ${K(BASE.cxp_corp)}.</p></details>`;
}

function contabilidad(fin,h){
  const e=h.esc,c=fin.conta;
  if(!c)return '<p class="ef-muted">Sin datos contables.</p>';
  const b=c.balance,M=x=>S(x/100),dia=iso=>String(iso).startsWith('0000')?'Apertura':String(iso).slice(8,10)+'/'+String(iso).slice(5,7)+' '+String(iso).slice(11,16);
  const filas=b.filas.map(f=>`<tr><td><b>${e(f.cuenta)}</b> ${e(f.nombre)}</td><td class="num">${M(f.debe_cent)}</td><td class="num">${M(f.haber_cent)}</td><td class="num">${f.saldo_deudor_cent?M(f.saldo_deudor_cent):'—'}</td><td class="num">${f.saldo_acreedor_cent?M(f.saldo_acreedor_cent):'—'}</td></tr>`).join('');
  const diario=c.diario.map(a=>`<details class="fin-mas"><summary><b>${e(a.id)}</b> · ${dia(a.fecha_sim)} · ${e(a.tipo)} · ${e(a.glosa)}</summary><div class="table-wrap"><table class="data-table"><thead><tr><th>Cuenta</th><th class="num">Debe</th><th class="num">Haber</th><th>Nota</th></tr></thead><tbody>${a.lineas.map(l=>`<tr><td>${e(l.cuenta)} ${e((c.plan.find(p=>p.c===l.cuenta)||{}).n||'')}</td><td class="num">${l.debe_cent?M(l.debe_cent):''}</td><td class="num">${l.haber_cent?M(l.haber_cent):''}</td><td><small>${e(l.nota||'')}</small></td></tr>`).join('')}</tbody></table></div></details>`).join('');
  const E=c.estados,tbl=(cab,filas,pie)=>`<div class="table-wrap"><table class="data-table"><thead><tr>${cab}</tr></thead><tbody>${filas}</tbody>${pie||''}</table></div>`;
  const fv=(t,v,cls)=>`<tr${cls?` class="${cls}"`:''}><td>${e(t)}</td><td class="num">${M(v)}</td></tr>`;
  const estadoRes=tbl('<th>Concepto</th><th class="num">Periodo</th>',E.resultados.filas.map(f=>fv(f.t,f.v,f.total?'fila-total':'')).join(''));
  const g=E.balance,sec=(t,l)=>l.length?`<tr><th colspan="2">${t}</th></tr>`+l.map(x=>fv(`${x.cuenta} ${x.nombre}`,x.v)).join(''):'';
  const balGen=tbl('<th>Concepto</th><th class="num">Importe</th>',sec('ACTIVO CORRIENTE',g.activo_corriente)+fv('Total activo corriente',g.total_activo_corriente,'fila-total')+sec('ACTIVO NO CORRIENTE',g.activo_no_corriente)+fv('TOTAL ACTIVO',g.total_activo,'fila-total')
    +sec('PASIVO CORRIENTE',g.pasivo_corriente)+fv('TOTAL PASIVO',g.total_pasivo,'fila-total')+sec('PATRIMONIO',g.patrimonio)+fv('TOTAL PATRIMONIO',g.total_patrimonio,'fila-total')+fv('TOTAL PASIVO + PATRIMONIO',g.total_pasivo+g.total_patrimonio,'fila-total'));
  const fl=E.flujo,blq=(t,l,tot)=>`<tr><th colspan="2">${t}</th></tr>`+(l.length?l.map(x=>fv(x.t,x.v)).join(''):'<tr><td colspan="2"><small>Sin movimientos</small></td></tr>')+fv('Flujo de '+t.toLowerCase(),tot,'fila-total');
  const flujo=tbl('<th>Concepto</th><th class="num">Importe</th>',fv('Saldo de efectivo al inicio del periodo',fl.saldo_inicial)+blq('Actividades de operación',fl.operacion,fl.total_operacion)+blq('Actividades de inversión',fl.inversion,fl.total_inversion)+blq('Actividades de financiamiento',fl.financiamiento,fl.total_financiamiento)+fv('Variación neta del efectivo',fl.variacion,'fila-total')+fv('SALDO DE EFECTIVO AL CIERRE',fl.saldo_final,'fila-total'));
  const pt=E.patrimonio,patr=tbl('<th>Movimiento</th><th class="num">Capital</th><th class="num">Resultados acumulados</th><th class="num">Resultado del periodo</th><th class="num">Total</th>',pt.filas.map((f,i)=>`<tr${i===0||i===pt.filas.length-1?' class="fila-total"':''}><td>${e(f.t)}</td><td class="num">${M(f.capital)}</td><td class="num">${M(f.acumulados)}</td><td class="num">${M(f.resultado)}</td><td class="num">${M(f.total)}</td></tr>`).join(''));
  const ok=(v,t)=>`<div class="notice ${v?'success':'error'}">${v?'✅':'⛔'} ${t}</div>`;
  const pr=c.proyeccion;
  const semanas=pr?[0,1,2,3,4].map(i=>pr.dias.slice(i*7,i*7+7)).filter(x=>x.length).map(d=>({desde:d[0].fecha,hasta:d[d.length-1].fecha,ent:d.reduce((a,x)=>a+x.entradas_cent,0),sal:d.reduce((a,x)=>a+x.salidas_cent,0),saldo:d[d.length-1].saldo_cent,bajo:d.some(x=>x.bajo_minimo)})):[];
  const proy=pr?`<div class="notice ${pr.alerta?'error':'success'}">${pr.alerta?`⚠️ ALERTA DE CAJA: el saldo cae por debajo de la caja mínima desde el ${e(pr.primer_dia_bajo_minimo)}.`:'✅ La caja se mantiene sobre la mínima en todo el horizonte.'} Saldo más bajo: <b>${M(pr.minimo.saldo_cent)}</b> el ${e(pr.minimo.fecha)}.</div>
    ${tbl('<th>Semana</th><th class="num">Entradas</th><th class="num">Salidas</th><th class="num">Saldo al cierre</th>',semanas.map(w=>`<tr${w.bajo?' class="fila-alerta"':''}><td>${e(w.desde)} → ${e(w.hasta)}</td><td class="num">${M(w.ent)}</td><td class="num">${M(w.sal)}</td><td class="num">${M(w.saldo)}</td></tr>`).join(''))}
    <p class="ef-muted">Parte del efectivo del libro (${M(pr.saldo_inicial_cent)}) y proyecta ${pr.horizonte} días: cobros de las cuentas por cobrar según su vencimiento, pagos a proveedores según el vencimiento de las cuentas por pagar (las vencidas, el primer día), planilla y gastos generales, intereses y el flujo neto del resto del portafolio. Lo vencido por cobrar (${M(pr.vencido_por_cobrar_cent)}) no se proyecta hasta que se cobre. El horizonte y la caja mínima los fija la Jefatura de Finanzas.</p>`:'';
  const cajaF=c.caja_finanzas,dif=cajaF==null?null:Math.round((c.caja_libro-cajaF)*100);
  const cp=c.conc_proveedores,pf=c.puente_flujo,kx=c.kardex25;
  const controles=`<section class="card ef-panel"><h2>Controles y análisis</h2>
    <h3>Cuenta 42 contra la lista de cuentas por pagar</h3>${cp?`${ok(cp.cuadra,cp.cuadra?'El libro de proveedores coincide con la lista de cuentas por pagar':'Diferencia de '+M(cp.diferencia_cent)+' entre el libro y la lista')}
    <div class="table-wrap"><table class="data-table"><tbody><tr><td>Libro: compras de insumos y leche menos pagos (cuenta 42)</td><td class="num">${M(cp.ledger_cent)}</td></tr><tr><td>Lista de cuentas por pagar (saldo)</td><td class="num">${M(cp.cxp_saldo_cent)}</td></tr><tr><td>(−) Anticipos pagados sin factura todavía</td><td class="num">${M(-cp.anticipos_cent)}</td></tr><tr class="fila-total"><td>Diferencia</td><td class="num">${M(cp.diferencia_cent)}</td></tr></tbody></table></div>
    <p class="ef-muted">No incluye el portafolio de apertura ni los devengos de personal y servicios, que también viven en la 42.</p>`:'<p class="ef-muted">Sin datos.</p>'}
    <h3>Kardex de insumos contra la cuenta 25</h3>${kx?`${ok(kx.cuadra,kx.cuadra?'El kardex concilia con el movimiento de la cuenta 25':'Diferencia de '+M(kx.diferencia_cent)+' entre el kardex y el libro')}
    <div class="table-wrap"><table class="data-table"><tbody><tr><td>Kardex: entradas menos salidas del periodo (sin saldo inicial)</td><td class="num">${M(kx.kardex_cent)}</td></tr><tr><td>(−) Recibido y conforme, aún sin factura del proveedor</td><td class="num">${M(-kx.entradas_sin_factura_cent)}</td></tr><tr><td>(+) Consumo del kardex de órdenes en curso, aún sin asiento</td><td class="num">${M(kx.salidas_sin_asiento_cent)}</td></tr><tr class="fila-total"><td>Movimiento esperado en el libro</td><td class="num">${M(kx.esperado_cent)}</td></tr><tr><td>Movimiento real de la cuenta 25 (compras, consumo y variación)</td><td class="num">${M(kx.libro_cent)}</td></tr></tbody></table></div>
    <p class="ef-muted">No incluye ${kx.compras_previas_n} compras anteriores al inicio de la simulación (${M(kx.compras_previas_cent)}), que ya forman parte del saldo inicial del kardex.</p>`:'<p class="ef-muted">Sin datos.</p>'}
    <h3>Puente del flujo operativo · mes anterior → periodo actual</h3>${pf?`${pf.sin_periodo_anterior?'<p class="ef-muted">El mes anterior no tiene movimientos: la simulación empezó en este periodo, así que todo el flujo aparece como variación.</p>':''}
    <div class="table-wrap"><table class="data-table"><tbody><tr class="fila-total"><td>Flujo operativo del mes anterior</td><td class="num">${M(pf.inicio)}</td></tr>${pf.pasos.map(x=>`<tr><td>${e(x.t)}</td><td class="num">${x.v>0?'+':''}${M(x.v)}</td></tr>`).join('')}<tr class="fila-total"><td>Flujo operativo del periodo actual</td><td class="num">${M(pf.fin)}</td></tr></tbody></table></div>`:''}</section>`;
  return `<section class="card ef-panel"><h2>Estados financieros <small>· ${e(c.periodo?.nombre||'')} · derivados del libro diario</small></h2>
    <p class="ef-muted">Se arman solos con los asientos: no hay cifras aparte. Los devengos del mes (planilla, depreciación, intereses, impuesto y el resto del portafolio) se prorratean con el reloj, igual que el P&amp;L gerencial, y el mes anterior se cierra completo.</p>
    <h3>1 · Estado de resultados</h3>${estadoRes}
    <h3>2 · Balance general</h3>${ok(g.cuadra,g.cuadra?'Activo = Pasivo + Patrimonio ('+M(g.total_activo)+')':'Descuadrado: activo '+M(g.total_activo)+' ≠ pasivo + patrimonio '+M(g.total_pasivo+g.total_patrimonio))}${balGen}
    <h3>3 · Flujo de efectivo (método directo)</h3>${ok(fl.cuadra,fl.cuadra?'El flujo concilia con el saldo de la cuenta 10 Efectivo':'El flujo no concilia con la cuenta 10')}${flujo}
    <h3>4 · Cambios en el patrimonio</h3>${ok(pt.cuadra,pt.cuadra?'Concilia con el patrimonio del balance general':'No concilia con el balance general')}${patr}</section>
    ${controles}
    <section class="card ef-panel"><h2>Balance de comprobación <small>· ${c.total_asientos} asientos</small></h2>
    <div class="notice ${b.cuadra?'success':'error'}">${b.cuadra?'✅ Cuadra: total debe = total haber ('+M(b.total_debe_cent)+')':'⛔ Descuadrado: debe '+M(b.total_debe_cent)+' ≠ haber '+M(b.total_haber_cent)}</div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Cuenta</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Saldo deudor</th><th class="num">Saldo acreedor</th></tr></thead><tbody>${filas}</tbody><tfoot><tr><th>Totales</th><th class="num">${M(b.total_debe_cent)}</th><th class="num">${M(b.total_haber_cent)}</th><th class="num">${M(b.total_deudor_cent)}</th><th class="num">${M(b.total_acreedor_cent)}</th></tr></tfoot></table></div>
    <p class="ef-muted">Cada movimiento económico deja su asiento al ocurrir: ventas, cobros, compras, leche, pagos, producción, costo de ventas, almacén, transporte, mantenimiento y los devengos mensuales. Cuentas de 2 dígitos (PCGE).</p></section>
    <section class="card ef-panel"><h2>Libro diario <small>· últimos ${c.diario.length} asientos</small></h2>${diario||'<p class="ef-muted">Aún no hay asientos.</p>'}</section>`;
}

export function vistaGerencial(fin,h,ui={}){
  return `<div class="notice fin-fuera"><b>Apoyo gerencial · fuera del centro de la demo.</b> El curso (S13/S14) pide mostrar cómo se registra el dinero de una entrega y quién lo autoriza; IGV, cuentas contables, EBITDA y estados financieros completos quedan como consulta para la gerencia. Nada de esta pestaña decide una factura, un cobro o un pago.</div>
  <details class="card fin-ger" data-fin-det="ger" ${ui.det_ger?'open':''}><summary><b>Vista gerencial</b><span>EBITDA, utilidad, presupuesto y estado de resultados del mes</span></summary>${gerencial(fin,h,ui)}</details>
  ${margenProductos(fin,h)}
  ${cartera(fin,h)}
  <details class="card fin-ger" data-fin-det="conta" ${ui.det_conta?'open':''}><summary><b>Contabilidad</b><span>Estados financieros, balance de comprobación y libro diario (cuentas PCGE a 2 dígitos)</span></summary>${contabilidad(fin,h)}</details>
  ${supuestos(fin,h,ui)}`;
}
