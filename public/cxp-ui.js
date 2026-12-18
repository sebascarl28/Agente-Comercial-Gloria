// Cuentas por pagar y proveedores: tres vistas separadas, cada una con su responsabilidad.
//  · Agente de Finanzas (Finanzas · CxP): cotejo a 3 vías ya hecho, propone y aplica lotes de pago dentro de sus topes.
//  · Jefatura de Finanzas: decide los casos escalados y fija los topes FIN. El agente no puede aprobar sus propias excepciones.
//  · Portal del proveedor: sus datos, catálogo, órdenes (con el estado real de Abastecimiento), facturas y pagos.
import {INSUMOS} from './abas-modelo.js?v=5';
const S=c=>'S/ '+(Number(c||0)/100).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const fh=iso=>iso?`${String(iso).slice(8,10)}/${String(iso).slice(5,7)} ${String(iso).slice(11,16)}`:'—';
const CONDICIONES=['Contado','Crédito 15 días','Crédito 30 días','Crédito 60 días','Contado / adelanto 50 %'];
const idProv=o=>o.origen_id||INSUMOS[o.insumo]?.origen;
const ESTADO_FACT={APROBADA:['Aprobada · cotejo conforme','success'],INCIDENCIA:['En incidencia','error'],REEMPLAZADA:['Reemplazada','neutral'],ANULADA:['Anulada','neutral']};
const cargando=(h,t,sub,ui)=>h.head('▤',t,sub)+(ui.error?`<div class="notice error">${h.esc(ui.error)}</div>`:'<div class="loader"><div class="spin"></div><p>Cargando…</p></div>');

// ---------------- Agente de Finanzas ----------------
export function vistaAgenteCxP(abas,h,ui={}){
  const e=h.esc,head=h.head('▤','Finanzas · Cuentas por pagar','Agente de Finanzas: paga por lote dentro de sus topes · lo que los excede lo decide la Jefatura de Finanzas');
  if(!abas||abas.sin_iniciar)return cargando(h,'Finanzas · Cuentas por pagar','Agente de Finanzas',ui);
  const cx=abas.cxp||[],cp=abas.cxp_prov||{lotes:[],casos:[],facturas:[]},hist=abas.historico;
  const saldo=cx.reduce((s,x)=>s+x.saldo_cent,0);
  // Orden y agilidad: arriba solo las cuentas de lo que hiciste tú (simulación u OC propias); las automáticas, resumidas aparte.
  const propia=new Set([...(abas.ocs||[]).filter(o=>['MANUAL','SIMULACION'].includes(o.origen)).map(o=>o.id_oc),...(abas.cisternas||[]).filter(c=>c.origen==='SIMULACION').map(c=>c.id)]);
  const mias=cx.filter(x=>propia.has(x.ref)&&(x.saldo_cent>0||ui.verPagadas)),autos=cx.filter(x=>!propia.has(x.ref)&&x.saldo_cent>0);
  const comprometidas=(abas.ocs||[]).filter(o=>['MANUAL','SIMULACION'].includes(o.origen)&&!cx.some(x=>x.ref===o.id_oc)&&!['RECHAZADA'].includes(o.estado));
  const resumenAuto=autos.length?`<details class="card wms-detalle-pedido"><summary>Cuentas automáticas de la operación diaria · ${autos.length} · ${S(autos.reduce((t,x)=>t+x.saldo_cent,0))} (se pagan solas al vencer)</summary><div class="table-wrap"><table class="data-table"><thead><tr><th>Cuenta</th><th>Proveedor</th><th>Vence</th><th class="num">Saldo</th></tr></thead><tbody>${autos.map(x=>`<tr><td>${e(x.id)}</td><td>${e(x.proveedor)}</td><td>${e(x.vencimiento||'—')}</td><td class="num">${S(x.saldo_cent)}</td></tr>`).join('')}</tbody></table></div></details>`:'';
  const resumenComp=comprometidas.length?`<section class="card ef-panel"><h2>OC emitidas · por pagar al recibir y facturar</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>OC</th><th>Proveedor</th><th>Estado</th><th class="num">Monto</th></tr></thead><tbody>${comprometidas.map(o=>`<tr><td><b>${e(o.id_oc)}</b></td><td>${e(o.proveedor||'')}</td><td>${e(o.texto||o.estado||'')}</td><td class="num">${S(o.total_cent||0)}</td></tr>`).join('')}</tbody></table></div></section>`:'';
  const abiertos=new Set(cp.casos.filter(c=>c.tipo==='PAGO_ESCALADO'&&c.estado==='ABIERTO').map(c=>c.ref));
  const lim=(cp.parametros.find(p=>p.clave==='lote_pago_max')||{}).valor;
  const propuestos=cp.lotes.filter(l=>l.estado==='PROPUESTO');
  const lotes=cp.lotes.slice(-6).reverse().map(l=>`<tr><td><b>${e(l.id)}</b></td><td>${fh(l.propuesto_sim)}</td><td class="num">${S(l.total_cent)}</td><td>${(l.items||[]).map(i=>e(i.id_cxp)+(i.referencia?' · '+e(i.referencia):'')).join('<br>')}</td>
    <td>${l.estado==='APLICADO'?h.badge('Pagado '+fh(l.aplicado_sim),'success'):hist?h.badge('Propuesto','warn'):h.button('Aplicar pago del lote',`data-abas="aplicar_lote" data-lote="${e(l.id)}"`,'primary sm')}</td></tr>`).join('');
  return head+`<div class="toolbar">${h.button('Ver Abastecimiento','data-view="compras"','outline')}${hist?'':h.button('Proponer lote de pago','data-abas="proponer_lote"','primary')}${h.button('Jefatura de Finanzas','data-view="jefatura_fin"','outline')}</div>
    <div class="ef-kpis"><div class="card ef-kpi"><small>Saldo por pagar</small><strong>${S(saldo)}</strong></div><div class="card ef-kpi"><small>Cuentas</small><strong>${cx.length}</strong></div>
    <div class="card ef-kpi"><small>Tope del agente por lote</small><strong>${lim!==undefined?'S/ '+Number(lim).toLocaleString('es-PE'):'—'}</strong></div>
    <div class="card ef-kpi"><small>Esperan a la Jefatura</small><strong>${abiertos.size}</strong></div></div>
    <p class="ef-muted">La factura la emite el <b>proveedor</b> y el cotejo a 3 vías (orden · recepción · factura) decide si nace la cuenta. El pago no se registra libremente: el agente propone un lote, lo aplica si cabe en sus topes y la caja alcanza, y escala el resto. Las compras de reposición automática son una <b>operación de fondo simulada</b>: se pagan solas solo dentro de los topes que autoriza la Jefatura de Finanzas; las órdenes de compra que creas tú las pagas tú.</p>
    ${propuestos.length||cp.lotes.length?`<section class="card ef-panel"><h2>Lotes de pago</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>Lote</th><th>Propuesto</th><th class="num">Total</th><th>Cuentas</th><th></th></tr></thead><tbody>${lotes}</tbody></table></div></section>`:''}`+
    resumenComp+(mias.length?mias.map(x=>`<section class="card ef-panel" id="cxp-${e(x.id)}"><h2>${e(x.id)} · ${e(x.proveedor)}</h2><p>${e(x.concepto)}</p>
      <div class="abas-cxp"><div><small>Condición</small><b>${e(x.condicion)}</b></div><div><small>Vence</small><b>${e(x.vencimiento||'—')}</b></div><div><small>Monto original</small><b>${S(x.original_cent)}</b></div><div><small>Descuento nota de reclamo</small><b>${x.descuento_cent?'− '+S(x.descuento_cent):'—'}</b></div><div><small>Abonos</small><b>${S(x.pagado_cent)}</b></div><div><small>Saldo pendiente</small><b>${S(x.saldo_cent)}</b></div></div>
      ${x.factura?`<p class="ef-muted">Factura del proveedor ${e(x.factura)} · cotejo conforme</p>`:''}${(x.abonos||[]).map(a=>`<p class="ef-muted">${fh(a.fecha)} · ${e(a.referencia)} · ${S(a.monto_cent)} · ${e(a.actor||'')}</p>`).join('')}
      ${x.saldo_cent>0?(abiertos.has(x.id)?`<div class="notice warn">⚖️ Escalado a la Jefatura de Finanzas: el pago espera su decisión.</div>`:hist?'':`<div class="abas-acc">${h.button('Proponer pago por lote',`data-abas="proponer_lote" data-cxp="${e(x.id)}"`,'primary sm')}</div>`):h.badge(x.estado==='ADELANTO_PAGADO'?'Adelanto pagado':'Pagada','success')}</section>`).join(''):'<div class="card empty">Sin cuentas pendientes de tus OC o de la simulación.</div>')+resumenAuto;
}

// ---------------- Jefatura de Finanzas ----------------
export function vistaJefatura(abas,h,ui={}){
  const e=h.esc,head=h.head('⚖','Jefatura de Finanzas','Decide lo que excede los topes del Agente de Finanzas y fija los parámetros de pago · persona, no agente');
  if(!abas||abas.sin_iniciar)return cargando(h,'Jefatura de Finanzas','',ui);
  const cp=abas.cxp_prov||{casos:[],parametros:[]},hist=abas.historico;
  const cab=ui.sinCabecera?'':head;
  const abiertos=cp.casos.filter(c=>c.estado==='ABIERTO'),cerrados=cp.casos.filter(c=>c.estado!=='ABIERTO').slice(-6).reverse();
  const NOM={PAGO_ESCALADO:'Pago escalado',FACTURA_INCIDENCIA:'Factura en incidencia'};
  const caso=c=>`<article class="card ef-panel"><h2>${e(c.id)} · ${e(NOM[c.tipo]||c.tipo)} <small>· ${e(c.ref)} · ${S(c.monto_cent)}</small></h2>
    <p class="ef-muted">Escalado por ${e(c.escalado_por)} · ${fh(c.creado_sim)}</p><ul>${(c.motivos||[]).map(m=>`<li>${e(m)}</li>`).join('')}</ul>
    ${hist?'':`<div class="abas-acc"><input data-caso-nota="${e(c.id)}" placeholder="Nota (obligatoria al rechazar)" maxlength="300">
      ${c.tipo==='PAGO_ESCALADO'?h.button('Aprobar pago',`data-abas="decidir_caso" data-caso="${e(c.id)}" data-decision="APROBAR"`,'primary sm'):'<small>Una factura con diferencias no se aprueba por excepción: se rechaza y el proveedor envía la corregida.</small>'}${h.button('Rechazar',`data-abas="decidir_caso" data-caso="${e(c.id)}" data-decision="RECHAZAR"`,'danger sm')}</div>`}</article>`;
  const par=`<section class="card ef-panel" id="topes-fin"><h2>Topes y tolerancias FIN</h2><p class="ef-muted">Los fija la Jefatura de Finanzas; el agente solo los aplica y la IA nunca los cambia.</p>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Parámetro</th><th>Regla</th><th>Valor</th><th></th></tr></thead><tbody>${cp.parametros.map(p=>`<tr><td><b>${e(p.clave)}</b>${p.ajustado?' ✎':''}<br><small>${e(p.flujo)}</small></td><td><small>${e(p.descripcion)}</small></td>
      <td>${hist?e(p.valor):`<input type="number" step="any" min="0" data-param="${e(p.clave)}" value="${e(p.valor)}" aria-label="${e(p.clave)}">`}</td><td>${hist?'':h.button('Guardar',`data-abas="fijar_parametro" data-clave="${e(p.clave)}"`,'primary sm')}</td></tr>`).join('')}</tbody></table></div></section>`;
  return cab+`<div class="toolbar">${h.button('Ver Finanzas · Cuentas por pagar','data-view="cxp"','outline')}</div>
    <section class="ef-panel"><h2>Casos por decidir (${abiertos.length})</h2>${abiertos.length?abiertos.map(caso).join(''):'<div class="card empty">Sin casos pendientes: el agente resolvió todo dentro de sus topes.</div>'}</section>${par}
    ${cerrados.length?`<section class="card ef-panel"><h2>Últimas decisiones</h2><ul>${cerrados.map(c=>`<li><b>${e(c.id)}</b> · ${e(NOM[c.tipo]||c.tipo)} · ${e(c.ref)} · ${e(c.decision||c.estado)} por ${e(c.decidido_por||'—')}${c.nota?' · '+e(c.nota):''}</li>`).join('')}</ul></section>`:''}`;
}

// ---------------- Portal del proveedor ----------------
export function vistaProveedor(abas,h,ui={}){
  const e=h.esc,head=h.head('🚚','Portal del proveedor','Tus órdenes, tu factura y tus cobros · la factura la emites tú');
  if(!abas||abas.sin_iniciar)return cargando(h,'Portal del proveedor','',ui);
  const cp=abas.cxp_prov||{proveedores:[],facturas:[]},hist=abas.historico;
  if(!cp.proveedores.length)return head+'<div class="card empty">Sin proveedores registrados.</div>';
  const sel=cp.proveedores.find(p=>p.id===ui.proveedor)||cp.proveedores[0];
  const mis=(abas.ocs||[]).filter(o=>idProv(o)===sel.id&&o.estado!=='RECHAZADA'&&!(o.estado==='PENDIENTE_APROBACION'&&!o.programada)),cuentas=(abas.cxp||[]).filter(c=>c.tipo==='oc'&&mis.some(o=>o.id_oc===c.ref));
  const libres=Object.keys(INSUMOS).filter(k=>k!=='INS-LECHE'&&!sel.catalogo.some(c=>c.insumo===k));
  const factDe=id=>cp.facturas.filter(f=>f.id_oc===id);
  const oc=o=>{const fs=factDe(o.id_oc),inc=fs.find(f=>f.estado==='INCIDENCIA'),p=o.precio_cent!=null?o.precio_cent/100:INSUMOS[o.insumo].precio;let acc='';
    if(o.estado==='ESPERANDO_ACEPTACION'&&!hist)acc=`<div class="abas-factura"><span>Gloria te emitió esta orden: ${o.cantidad.toLocaleString('es-PE')} × S/ ${p.toFixed(2)}. Acéptala para que se coordine el despacho.</span>${h.button('Aceptar orden',`data-abas="aceptar_oc" data-oc="${e(o.id_oc)}"`,'primary sm')}</div>`;
    if(['RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado)&&!o.factura&&!hist){
      acc=`<div class="abas-factura">${inc?`<span>Corrige la factura ${e(inc.numero)}: ${(inc.cotejo?.diferencias||[]).map(d=>e(d.detalle)).join('; ')}</span>`:'<span>Emite tu factura (el cotejo la compara con la orden y la recepción)</span>'}
        <input data-fnum="${e(o.id_oc)}" placeholder="F001-8820" maxlength="30" aria-label="Número de factura"><input type="number" min="1" step="1" data-fcant="${e(o.id_oc)}" value="${inc?o.conformes:o.cantidad}" aria-label="Cantidad facturada" style="width:90px"><input type="number" min="0.01" step="0.01" data-fprec="${e(o.id_oc)}" value="${p.toFixed(2)}" aria-label="Precio unitario (sin IGV)" style="width:80px">
        ${h.button(inc?'Enviar factura corregida':'Enviar factura',`data-abas="factura_proveedor" data-oc="${e(o.id_oc)}"${inc?` data-reemplaza="${inc.id}"`:''}`,'primary sm')}</div>`;}
    const fl=fs.slice(-3).map(f=>{const [t,c]=ESTADO_FACT[f.estado]||[f.estado,'neutral'];return `<small>${e(f.numero)} · ${f.cantidad} × S/ ${(f.precio_cent/100).toFixed(2)} · ${h.badge(t,c)}</small>`;}).join('<br>');
    return `<tr><td><b>${e(o.id_oc)}</b><br><small>${e(INSUMOS[o.insumo].nombre)}</small></td><td>${o.cantidad.toLocaleString('es-PE')}</td><td>${o.conformes!=null?`${o.conformes} conformes${o.danadas?` · ${o.danadas} dañadas`:''}`:'—'}</td><td><small>${e(o.texto||o.estado)}</small></td><td>${fl||'—'}${acc?'<br>'+acc:''}</td></tr>`;};
  const cobros=cuentas.map(c=>{const o=mis.find(x=>x.id_oc===c.ref),venc=c.vencimiento||'—',vencida=c.saldo_cent>0&&c.vencimiento&&String(c.vencimiento)<String(ui.hoy||'9999');
    return `<tr><td><b>${e(o?.factura||'—')}</b><br><small>${e(c.ref)}</small></td><td>${e(venc)}</td><td class="num">${S(c.neto_cent)}</td><td class="num">${S(c.pagado_cent)}</td><td class="num"><b>${S(c.saldo_cent)}</b></td><td>${c.saldo_cent<=0?h.badge('Pagada','success'):vencida?h.badge('Vencida','error'):h.badge('Por cobrar','neutral')}${(c.abonos||[]).map(a=>`<br><small>${fh(a.fecha)} · ${e(a.referencia)} · ${S(a.monto_cent)}</small>`).join('')}</td></tr>`;}).join('');
  return head+`<div class="toolbar"><small style="align-self:center">Simulación: estás actuando como</small>${cp.proveedores.map(p=>h.button(p.razon_social,`data-abas="prov_sel" data-prov="${e(p.id)}"`,p.id===sel.id?'primary sm':'outline sm')).join('')}</div>
    <section class="card ef-panel"><h2>${e(sel.razon_social)}</h2><div class="abas-cxp"><div><small>RUC</small><b>${e(sel.ruc)}</b></div><div><small>Cuenta de cobro (CCI)</small><b>···${e(sel.cuenta.slice(-4))}</b></div><div><small>Verificación de la cuenta</small><b>${sel.cuenta_verificada?'Verificada':'Pendiente de verificar por Gloria'}</b></div><div><small>Estado</small><b>${e(sel.estado)}</b></div></div>
      <p class="ef-muted">Para cambiar tu cuenta de cobro o tus datos, comunícate con Gloria: el cambio debe ser verificado antes de tu siguiente pago.</p></section>
    <section class="card ef-panel"><h2>Mi catálogo y mis precios</h2>${sel.catalogo.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Producto de Gloria</th><th>Condición de pago</th><th>Entrega</th><th class="num">Mi precio (sin IGV)</th><th></th></tr></thead><tbody>${sel.catalogo.map(c=>`<tr><td>${e(c.nombre)}${c.habitual?' <small>(tu producto habitual con Gloria)</small>':''}<br><small>Referencia de Gloria: S/ ${c.precio_referencia.toFixed(2)} / ${e(c.unidad)}</small></td><td><small>${e(c.condicion)}</small></td><td><small>${c.plazo_h?c.plazo_h+' h':'—'}</small></td>
        <td class="num">${hist?'S/ '+c.precio.toFixed(2):`<input type="number" min="0.01" step="0.01" value="${c.precio.toFixed(2)}" data-pc-precio="${e(c.insumo)}" aria-label="Precio de ${e(c.nombre)}" style="width:90px"> / ${e(c.unidad)}`}</td>
        <td>${hist?'':h.button('Actualizar precio',`data-abas="ofrecer_producto" data-prov="${e(sel.id)}" data-ins="${e(c.insumo)}"`,'outline sm')}${!hist&&!c.habitual?h.button('Retirar',`data-abas="quitar_producto" data-prov="${e(sel.id)}" data-ins="${e(c.insumo)}"`,'outline sm'):''}</td></tr>`).join('')}</tbody></table></div><p class="ef-muted">Tú manejas tu precio; el plazo de entrega y la condición de pago los define Gloria. Un cambio de precio rige solo para las órdenes nuevas: cada orden conserva el precio con el que se emitió.</p>`:'<p class="ef-muted">Aún no ofreces ningún producto a Gloria.</p>'}
      ${hist||!libres.length?'':`<h3>Ofrecer otro producto</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:12px"><label class="field"><span>Producto que Gloria compra</span><select id="pcInsumo">${libres.map(k=>`<option value="${e(k)}">${e(INSUMOS[k].nombre)} · ref. S/ ${INSUMOS[k].precio.toFixed(2)}</option>`).join('')}</select></label><label class="field"><span>Mi precio unitario (S/, sin IGV)</span><input id="pcPrecio" type="number" min="0.01" step="0.01"></label></div>${h.button('Ofrecer producto',`data-abas="ofrecer_producto" data-prov="${e(sel.id)}"`,'primary')}`}</section>
    <section class="card ef-panel"><h2>Mis órdenes y facturas</h2>${mis.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Orden</th><th>Cantidad</th><th>Recepción</th><th>Estado</th><th>Factura</th></tr></thead><tbody>${mis.map(oc).join('')}</tbody></table></div>`:'<p class="ef-muted">Sin órdenes de compra.</p>'}</section>
    <section class="card ef-panel"><h2>Mis cobros</h2>${cobros?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Factura</th><th>Vence</th><th class="num">Monto neto</th><th class="num">Cobrado</th><th class="num">Saldo</th><th>Estado</th></tr></thead><tbody>${cobros}</tbody></table></div>`:'<p class="ef-muted">Aún no tienes facturas por cobrar: aparecen cuando Gloria aprueba tu factura.</p>'}</section>`;
}

// ---------------- Proveedores (lado de Gloria, como «Clientes»): lista, datos y alta ----------------
export function vistaProveedores(abas,h,ui={}){
  const e=h.esc,head=h.head('🚚','Portal de proveedores','Registro de proveedores de Gloria: datos, cuenta bancaria y su actividad.');
  if(!abas||abas.sin_iniciar)return cargando(h,'Portal de proveedores','',ui);
  const cp=abas.cxp_prov||{proveedores:[]},hist=abas.historico,ocs=abas.ocs||[],cxp=abas.cxp||[];
  const fila=p=>{const mis=ocs.filter(o=>idProv(o)===p.id&&o.estado!=='RECHAZADA'),ids=new Set(mis.map(o=>o.id_oc)),deuda=cxp.filter(c=>c.tipo==='oc'&&ids.has(c.ref)).reduce((t,c)=>t+(c.saldo_cent||0),0);
    return `<tr><td><b>${e(p.id)}</b></td><td>${e(p.razon_social)}<br><small>${p.contacto?e(p.contacto)+' · ':''}${e(p.correo||'')}${p.telefono?' · '+e(p.telefono):''}</small></td><td>${e(p.ruc)}</td>
      <td>···${e(p.cuenta.slice(-4))}<br>${p.cuenta_verificada?h.badge('Verificada','success'):h.badge('Sin verificar','warn')}</td><td>${p.catalogo.length?p.catalogo.map(c=>`${e(c.nombre)} · S/ ${c.precio.toFixed(2)}`).join('<br>'):'<small>Sin productos</small>'}</td><td class="num">${mis.length}</td><td class="num">${S(deuda)}</td>
      <td>${hist?'—':`<div class="fin-accion">${p.cuenta_verificada?'':h.button('Verificar cuenta (Finanzas)',`data-abas="verificar_cuenta_proveedor" data-prov="${e(p.id)}"`,'primary sm')}<input data-pv-cuenta="${e(p.id)}" placeholder="Nueva cuenta (CCI)" maxlength="24" aria-label="Nueva cuenta de ${e(p.razon_social)}">${h.button('Cambiar cuenta',`data-abas="cambiar_cuenta_proveedor" data-prov="${e(p.id)}"`,'outline sm')}</div>`}</td></tr>`;};
  const campo=(id,t,ph,extra='')=>`<label class="field"><span>${t}</span><input id="${id}" placeholder="${ph}" ${extra}></label>`;
  return head+(ui.error?`<div class="notice error">${e(ui.error)}</div>`:'')+`<section class="card ef-panel"><h2>Registrar proveedor</h2>${hist?'<p class="ef-muted">Modo histórico: no se registran proveedores.</p>':`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:12px">
      ${campo('pvRuc','RUC','20123456789','maxlength="11" inputmode="numeric"')}${campo('pvRazon','Razón social','Ej. Empaques del Sur S.A.C.','maxlength="120"')}${campo('pvContacto','Contacto','Nombre y apellido','maxlength="80"')}
      ${campo('pvCorreo','Correo','ventas@proveedor.pe','maxlength="80"')}${campo('pvTel','Teléfono','999 888 777','maxlength="20"')}${campo('pvCuenta','Cuenta bancaria (CCI)','20 dígitos','maxlength="24" inputmode="numeric"')}</div>
      ${h.button('Registrar proveedor','data-abas="alta_proveedor"','primary')}<p class="ef-muted">Queda activo con la cuenta <b>sin verificar</b>: Finanzas la verifica antes del primer pago. Sus productos los agrega el propio proveedor desde su portal (rol «Proveedor»).</p>`}</section>
    <section class="card ef-panel"><h2>Lista de proveedores <small>· ${cp.proveedores.length}</small></h2><div class="table-wrap"><table class="data-table"><thead><tr><th>Código</th><th>Proveedor</th><th>RUC</th><th>Cuenta</th><th>Productos</th><th class="num">Órdenes</th><th class="num">Por pagar</th><th>Acciones</th></tr></thead><tbody>${cp.proveedores.map(fila).join('')}</tbody></table></div>
    <p class="ef-muted">El proveedor emite sus facturas desde su propio portal (rol «Proveedor»); aquí solo se administran sus datos.</p></section>`;
}
