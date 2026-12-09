// Reglas puras del Agente de Finanzas (Fase 1: FIN-01, 02, 03, 04, 06, 08 y 09).
// NO consultan la base ni usan IA: reciben datos y parámetros (finanzas-parametros.js) y devuelven una decisión con la
// regla aplicada, que la acción escribe en la bitácora. Los errores se lanzan como Error simple con un mensaje en español.
import {sumarDias} from './rules.js';

const dinero=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
const soles=n=>`S/ ${dinero(n).toFixed(2)}`;
export const NIVELES={N1:'N1 Consulta',N2:'N2 Decide dentro de su facultad',N3:'N3 Ejecuta por reglas',N4:'N4 Escala'};
export const JEFATURA_FINANZAS='Jefatura de Finanzas';
export const AGENTE_FINANZAS='Agente de Finanzas';

// Regla de oro 10: la IA solo interpreta. Ningún importe, saldo ni aprobación puede venir de ella.
export function rechazarDecisionIA(origen){
  if(String(origen||'').toUpperCase()==='IA')throw new Error('La IA solo interpreta: importes, saldos y aprobaciones los deciden las reglas o una persona.');
}

// Regla de oro 5: nadie aprueba su propia excepción. Lo escalado lo decide una persona distinta de quien lo escaló,
// y nunca el propio agente.
export function validarQuienDecide({escalado_por,decide}){
  const d=String(decide||'').trim();
  if(!d)throw new Error('Indica quién decide.');
  if(/agente/i.test(d))throw new Error('Un caso escalado no lo puede decidir un agente: lo decide la Jefatura de Finanzas.');
  if(escalado_por&&d.toLowerCase()===String(escalado_por).trim().toLowerCase())throw new Error('Nadie aprueba su propia excepción: decide una persona distinta de quien escaló.');
  return true;
}

// ---------- FIN-01 · Crédito disponible por pedido (N1/N3) ----------
// línea − deuda vigente ≥ total. SUSPENDIDO queda representado (se activará con FIN-05, mora).
export function creditoDisponible({linea,deuda,total,suspendido=false,motivo_suspension=null}){
  const l=dinero(linea||0),d=dinero(deuda||0),t=dinero(total||0),disponible=dinero(l-d);
  if(suspendido)return {resultado:'SUSPENDIDO',linea:l,deuda_vigente:d,total:t,disponible,motivo:motivo_suspension||'Crédito suspendido por mora.',
    alternativas:['CONTADO','ANTICIPO'],regla:'FIN-01: crédito suspendido; Comercial ofrece contado o anticipo.',nivel:'N1'};
  if(disponible>=t)return {resultado:'SUFICIENTE',linea:l,deuda_vigente:d,total:t,disponible,regla:'FIN-01: línea − deuda vigente ≥ total del pedido.',nivel:'N1'};
  return {resultado:'INSUFICIENTE',linea:l,deuda_vigente:d,total:t,disponible,faltante:dinero(t-disponible),
    alternativas:['CONTADO','ANTICIPO','AMPLIACION'],motivo:`El crédito disponible es ${soles(disponible)}, menor al total ${soles(t)}.`,
    regla:'FIN-01: línea − deuda vigente < total; nadie rechaza: Comercial ofrece contado, anticipo o ampliación.',nivel:'N1'};
}

// ---------- FIN-02 · Línea de crédito: validación, expediente y decisión (N2/N4) ----------
export function validarSolicitudLinea({ruc,monto,plazo,linea_actual=0},P){
  if(!/^\d{11}$/.test(String(ruc||'')))throw new Error('El RUC del cliente debe tener 11 dígitos.');
  const m=Number(monto),p=Number(plazo);
  if(!Number.isFinite(m)||m<=0||m>P.credito_monto_max_solicitud)throw new Error(`El monto solicitado debe ser mayor que cero y no superar ${soles(P.credito_monto_max_solicitud)}.`);
  if(!Number.isInteger(p)||p<=0||p>P.credito_plazo_max_solicitud)throw new Error(`El plazo debe ser un entero entre 1 y ${P.credito_plazo_max_solicitud} días.`);
  if(Number(linea_actual)>0&&m<=Number(linea_actual))throw new Error(`Para ampliar crédito solicita una línea TOTAL mayor que los ${soles(linea_actual)} actuales.`);
  return {monto:dinero(m),plazo:p,tipo:Number(linea_actual)>0?'AMPLIACION':'NUEVA'};
}

// Expediente: lo que la Jefatura ve si se escala. Todo sale de datos verificados.
export function armarExpediente({cliente,facturas=[],pagos=[],hoy}){
  const vencidas=facturas.filter(f=>Number(f.saldo)>0&&f.vencimiento&&f.vencimiento<hoy);
  const pagadas=facturas.filter(f=>Number(f.saldo)===0&&f.fecha_pago);
  const diasCobro=pagadas.map(f=>Math.round((Date.parse(f.fecha_pago)-Date.parse(f.fecha))/864e5));
  const plazo=Number(cliente.plazo_credito_dias||0);
  const tardias=pagadas.filter(f=>f.vencimiento&&f.fecha_pago>f.vencimiento).length;
  return {
    cliente:{id_cliente:cliente.id_cliente,razon_social:cliente.razon_social||null,ruc:cliente.ruc||null},
    linea_actual:dinero(cliente.linea_credito||0),plazo_actual:plazo,deuda_vigente:dinero(cliente.deuda_vigente||0),
    facturas_vencidas:vencidas.length,monto_vencido:dinero(vencidas.reduce((t,f)=>t+Number(f.saldo),0)),
    historial:{facturas_pagadas:pagadas.length,pagos_tardios:tardias,dias_cobro_promedio:diasCobro.length?Math.round(diasCobro.reduce((a,b)=>a+b,0)/diasCobro.length):null,plazo},
    volumen_compra:dinero((pagos.length?pagos:facturas).reduce((t,f)=>t+Number(f.total??f.monto??0),0))
  };
}

// Decide según la política y la facultad. Devuelve APROBAR (oferta al cliente) o ESCALAR con motivo.
// El documento no fija una regla numérica para que el agente contraoferte o rechace por sí mismo: esas salidas quedan
// para la Jefatura sobre lo escalado (validarDecisionLinea). Nunca se reduce una línea aprobada.
export function decidirLinea({solicitud,expediente},P){
  const {monto,plazo,tipo}=solicitud;
  const base={monto_solicitado:monto,plazo_solicitado:plazo,tipo};
  if(expediente.facturas_vencidas>0)return {...base,decision:'ESCALAR',nivel:'N4',motivo:`El cliente tiene ${expediente.facturas_vencidas} factura(s) vencida(s) por ${soles(expediente.monto_vencido)}.`,
    regla:'FIN-02: con facturas vencidas (mora) escala a la Jefatura de Finanzas.'};
  if(tipo==='NUEVA'){
    if(monto>P.linea_nueva_max_monto||plazo>P.linea_nueva_max_plazo_dias)return {...base,decision:'ESCALAR',nivel:'N4',
      motivo:`Supera la facultad del agente (línea nueva hasta ${soles(P.linea_nueva_max_monto)} y ${P.linea_nueva_max_plazo_dias} días).`,
      regla:'FIN-02: línea nueva sobre el tope escala a la Jefatura de Finanzas.'};
    return {...base,decision:'APROBAR',nivel:'N2',monto,plazo,motivo:'Dentro de la política y de la facultad del agente.',
      regla:`FIN-02: línea nueva ≤ ${soles(P.linea_nueva_max_monto)} y ≤ ${P.linea_nueva_max_plazo_dias} días.`};
  }
  // Ampliación: hasta +X % de la línea vigente con buen historial (pagos registrados y ninguno tardío).
  const tope=dinero(expediente.linea_actual*(1+P.ampliacion_max_pct/100));
  const buenHistorial=expediente.historial.facturas_pagadas>0&&expediente.historial.pagos_tardios===0;
  const plazoMax=Math.max(expediente.plazo_actual,P.linea_nueva_max_plazo_dias);
  if(monto>tope)return {...base,decision:'ESCALAR',nivel:'N4',motivo:`La ampliación supera +${P.ampliacion_max_pct} % de la línea vigente (tope ${soles(tope)}).`,
    regla:`FIN-02: ampliación sobre +${P.ampliacion_max_pct} % escala a la Jefatura de Finanzas.`};
  if(plazo>plazoMax)return {...base,decision:'ESCALAR',nivel:'N4',motivo:`El plazo pedido (${plazo} días) supera la facultad del agente (${plazoMax} días).`,
    regla:'FIN-02: plazo sobre la facultad escala a la Jefatura de Finanzas.'};
  if(!buenHistorial)return {...base,decision:'ESCALAR',nivel:'N4',
    motivo:expediente.historial.facturas_pagadas?`El cliente tiene ${expediente.historial.pagos_tardios} pago(s) fuera de plazo.`:'Sin historial de pagos: la política no da un resultado claro.',
    regla:'FIN-02: ampliación sin buen historial de pago escala a la Jefatura de Finanzas.'};
  return {...base,decision:'APROBAR',nivel:'N2',monto,plazo,motivo:'Ampliación dentro de la facultad con buen historial de pago.',
    regla:`FIN-02: ampliación ≤ +${P.ampliacion_max_pct} % con buen historial.`};
}

// Decisión de una persona (Jefatura de Finanzas) sobre una solicitud escalada: mismas reglas de forma.
export function validarDecisionLinea({decision,monto,plazo,motivo,linea_actual=0},P){
  if(!['APROBAR','CONTRAOFERTA','RECHAZAR'].includes(decision))throw new Error('Decisión inválida: usa APROBAR, CONTRAOFERTA o RECHAZAR.');
  if(decision!=='APROBAR'&&!String(motivo||'').trim())throw new Error('El motivo es obligatorio cuando no se aprueba lo solicitado.');
  if(decision==='RECHAZAR')return {decision,monto:null,plazo:null};
  const m=Number(monto),p=Number(plazo);
  if(!Number.isFinite(m)||m<=0||m>P.credito_monto_max_solicitud)throw new Error('Monto autorizado inválido.');
  if(!Number.isInteger(p)||p<=0||p>P.credito_plazo_max_solicitud)throw new Error('Plazo autorizado inválido.');
  if(m<Number(linea_actual))throw new Error('Nunca se reduce una línea ya aprobada.');
  return {decision,monto:dinero(m),plazo:p};
}

// Vigencia de la oferta (horas hábiles aproximadas por días hábiles de 24 h; parámetro).
export function ofertaVencida({ofrecido_en,ahora},P){
  if(!ofrecido_en)return false;
  return (Date.parse(ahora)-Date.parse(ofrecido_en))/36e5>P.vigencia_oferta_horas;
}

// ---------- FIN-03 · Forma de pago y cronograma de cobros (N3) ----------
const ultimaFecha=entregas=>(entregas||[]).map(e=>String(e.fecha).slice(0,10)).sort().at(-1)||null;
export function cronogramaPagos({forma_pago,total,hoy,plazo_dias,entregas=[]},P){
  const t=dinero(total);
  if(!(t>0))throw new Error('El total del pedido debe ser mayor que cero.');
  if(forma_pago==='CONTADO')return {pagos:[{tipo:'CONTADO',monto:t,fecha_vencimiento:hoy}],deuda_a_comprometer:0,regla:'FIN-03: contado vence hoy.'};
  if(forma_pago==='ANTICIPO'){
    const a=dinero(t*P.anticipo_pct/100);
    return {pagos:[{tipo:`ANTICIPO_${P.anticipo_pct}`,monto:a,fecha_vencimiento:hoy},{tipo:`SALDO_${100-P.anticipo_pct}`,monto:dinero(t-a),fecha_vencimiento:ultimaFecha(entregas)||hoy}],
      deuda_a_comprometer:0,regla:`FIN-03: anticipo ${P.anticipo_pct} % hoy y ${100-P.anticipo_pct} % contra entrega.`};
  }
  if(forma_pago==='CREDITO'){
    const dias=Number(plazo_dias)>0?Number(plazo_dias):P.plazo_credito_defecto_dias;
    return {pagos:[{tipo:'CREDITO',monto:t,fecha_vencimiento:sumarDias(hoy,dias)}],deuda_a_comprometer:t,regla:`FIN-03: crédito vence a los ${dias} días.`};
  }
  throw new Error('Forma de pago inválida.');
}
// Promesa renegociada (v2): las fechas esperadas se desplazan lo mismo que se movió la última entrega.
export function recalcularCronograma({pagos,entregas_v1,entregas_v2}){
  const a=ultimaFecha(entregas_v1),b=ultimaFecha(entregas_v2);
  if(!a||!b)throw new Error('Faltan las fechas de entrega para recalcular el cronograma.');
  const dias=Math.round((Date.parse(b)-Date.parse(a))/864e5);
  return {desplazamiento_dias:dias,pagos:pagos.map(p=>{
    const contraEntrega=/^SALDO_/.test(p.tipo)||p.tipo==='CREDITO';
    return {...p,fecha_vencimiento:contraEntrega&&dias?sumarDias(String(p.fecha_vencimiento).slice(0,10),dias):p.fecha_vencimiento};
  }),regla:'FIN-03: promesa v2 desplaza las fechas esperadas de factura y cobro.'};
}
// Compuerta financiera (decisión abierta 2, parámetro apagado por defecto).
export function compuertaFinanciera({forma_pago,pagos=[]},P){
  if(!P.compuerta_financiera||forma_pago==='CREDITO')return {retenido:false};
  const previo=pagos.filter(p=>p.tipo==='CONTADO'||/^ANTICIPO_/.test(p.tipo));
  const pendiente=previo.filter(p=>p.estado!=='PAGADO');
  return pendiente.length?{retenido:true,motivo:`Pedido retenido por Finanzas: falta acreditar ${pendiente.map(p=>`${p.tipo} ${soles(p.monto)}`).join(' y ')} antes de despachar.`,regla:'FIN-03: compuerta financiera activa.'}:{retenido:false};
}

// ---------- FIN-04 · Facturación por entrega aceptada (N3/N4) ----------
// Regla de oro 1: no se factura sin POD (nombre de quien recibe y hora real).
export function verificarPOD(recepcion){
  const c=recepcion?.constancia;
  const nombre=String(c?.recibido_por||'').trim(),hora=String(c?.hora||'');
  if(nombre.length<3||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora))return {valida:false,motivo:'La entrega no tiene constancia POD (nombre de quien recibe y hora): no se factura sin evidencia.'};
  return {valida:true,recibido_por:nombre,hora};
}
// Condición de facturación autorizada por Jefatura Comercial (o el parámetro por defecto).
export function condicionFacturacion({modo,modo_solicitado=null,entregado_total,pedido_total}){
  if(modo_solicitado&&modo_solicitado!==modo)return {permitido:false,escalar:true,motivo:`La condición pedida (${modo_solicitado}) es distinta de la autorizada (${modo}).`,regla:'FIN-04: condición distinta de la autorizada escala.'};
  if(modo==='ENTREGA_COMPLETA'&&entregado_total<pedido_total)return {permitido:false,escalar:false,motivo:`La condición autorizada es facturar con la entrega completa: van ${entregado_total} de ${pedido_total} cajas.`,regla:'FIN-04: modo ENTREGA_COMPLETA.'};
  return {permitido:true,regla:`FIN-04: modo ${modo}.`};
}
// Pedidos con entrega aceptada sin factura por más de N horas (control de S14).
export function alertaSinFactura({recepciones=[],facturado_cajas=0,ahora},P){
  let acumulado=0;
  for(const r of [...recepciones].sort((a,b)=>marca(a).localeCompare(marca(b)))){
    acumulado+=(r.lineas||[]).reduce((t,l)=>t+Number(l.cajas),0);
    if(acumulado>facturado_cajas){
      const horas=(Date.parse(ahora)-Date.parse(marca(r)))/36e5;
      return horas>P.alerta_sin_factura_horas?{alerta:true,horas:Math.floor(horas),desde:marca(r),motivo:`Entrega aceptada sin factura hace ${Math.floor(horas)} h (más de ${P.alerta_sin_factura_horas} h).`}:{alerta:false};
    }
  }
  return {alerta:false};
}
const marca=r=>`${String(r.fecha).slice(0,10)}T${r.constancia?.hora||'00:00'}:00`;

// ---------- FIN-06 · Cobros y aplicación (N3/N4) ----------
// Elige la factura a la que se aplica el abono: la que nombre la referencia o, si no, la más antigua (parámetro).
export function elegirCuenta({abiertas,referencia='',identificado},P){
  const ref=String(referencia||'').toUpperCase();
  const porRef=abiertas.find(c=>c.numero&&ref.includes(String(c.numero).toUpperCase()));
  if(porRef)return {cuenta:porRef,regla:'FIN-06: la referencia indica la factura.'};
  if(!identificado||!abiertas.length)return {cuenta:null,regla:'FIN-06: abono no identificable; queda por identificar y no se aplica.'};
  const orden=[...abiertas].sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha))||String(a.numero).localeCompare(String(b.numero)));
  return {cuenta:P.aplicar_a_mas_antigua?orden[0]:orden.at(-1),regla:'FIN-06: se aplica a la factura abierta más antigua.'};
}
// Regla de oro 2: no se cobra más que el saldo; la fecha no puede ser anterior a la factura.
export function validarAplicacion({monto,saldo,fecha,fecha_factura}){
  const m=dinero(monto);
  if(!Number.isFinite(m)||m<=0)throw new Error('El monto del cobro debe ser mayor que cero.');
  if(m>dinero(saldo)+1e-9)throw new Error(`El cobro (${soles(m)}) supera el saldo pendiente (${soles(saldo)}).`);
  if(fecha_factura&&fecha<fecha_factura)throw new Error(`La fecha del abono no puede ser anterior a la factura (${fecha_factura}).`);
  const nuevo=dinero(Number(saldo)-m);
  return {monto:m,saldo:nuevo,estado:nuevo===0?'COBRADA':'PARCIAL'};
}
export function abonoPorEscalar({fecha,hoy},P){
  return Math.floor((Date.parse(hoy)-Date.parse(fecha))/864e5)>=P.abono_sin_identificar_dias;
}

// ---------- FIN-08 · Ruta de resolución de discrepancias (tabla del documento) ----------
export const RUTAS_DISCREPANCIA=Object.freeze({
  PRODUCTO_FUERA_DEL_PEDIDO:{accion:'Bloquear la factura, consultar a Comercial y Almacén y resolver con su respuesta',decide:'Agente',consultar:['Agente Comercial','Agente de Almacén'],bloquea_factura:true},
  GUIA_MAYOR_AL_PEDIDO:{accion:'No facturar el excedente; consultar a Transporte y Almacén',decide:'Agente',consultar:['Agente de Transporte','Agente de Almacén'],bloquea_factura:true},
  FACTURADO_MAS_QUE_ENTREGADO:{accion:'Emitir nota de crédito por la diferencia (FIN-09)',decide:'Agente, dentro del tope de NC',consultar:[],nota_credito:true},
  FACTURA_NO_COINCIDE_CON_GUIA:{accion:'Anular y reemitir, o NC más nueva factura',decide:'Agente',consultar:[],nota_credito:true},
  FALTANTE_SIN_AUTORIZACION:{accion:'Pedir a Comercial abrir la renegociación (F8)',decide:'Cliente y Jefatura Comercial',consultar:['Agente Comercial'],derivar:'Jefatura Comercial'},
  MONTO_NO_COINCIDE:{accion:'Recalcular precio, descuento e IGV; si supera la tolerancia, escalar',decide:'Agente; Jefatura de Finanzas fuera de tolerancia',consultar:[],recalcular:true}
});
// Decide la ruta de un motivo. montoNC: importe de la NC si la ruta la usa; diferencia: diferencia tras recalcular.
export function rutaDiscrepancia({motivo,montoNC=0,diferencia=0,tolerancia=0},P){
  const r=RUTAS_DISCREPANCIA[motivo];
  if(!r)throw new Error(`Motivo de discrepancia sin ruta definida (${motivo}): se escala a la Jefatura de Finanzas.`);
  let escalar=false,motivo_escala=null,responsable=AGENTE_FINANZAS;
  if(r.nota_credito&&dinero(montoNC)>P.nc_max_monto){escalar=true;motivo_escala=`La nota de crédito (${soles(montoNC)}) supera el tope del agente (${soles(P.nc_max_monto)}).`;}
  if(r.recalcular&&Math.abs(dinero(diferencia))>tolerancia+1e-9){escalar=true;motivo_escala=`Tras recalcular, la diferencia (${soles(diferencia)}) supera la tolerancia (${soles(tolerancia)}).`;}
  if(escalar)responsable=JEFATURA_FINANZAS;else if(r.derivar)responsable=r.derivar;
  return {motivo,...r,escalar,motivo_escala,responsable,nivel:escalar?'N4':'N3',regla:`FIN-08: ${motivo} → ${r.accion}.`};
}
// Estados del caso: ABIERTA → EN_REVISION → RESUELTA (también ABIERTA → RESUELTA). RESUELTA es final.
export function transicionCaso(actual,nuevo){
  const ok={ABIERTA:['EN_REVISION','RESUELTA'],EN_REVISION:['RESUELTA']};
  if(!(ok[actual]||[]).includes(nuevo))throw new Error(`No se puede pasar un caso de ${actual} a ${nuevo}.`);
  return nuevo;
}

// ---------- FIN-09 · Notas de crédito, devoluciones, mermas y cancelaciones (N2/N3/N4) ----------
export const MOTIVOS_NC=['DEVOLUCION','MERMA','DISCREPANCIA','CANCELACION','LOTE_RECHAZADO','AJUSTE_PRECIO'];
// Regla de oro 2: no se emite una NC mayor que lo facturado (menos las NC previas).
export function validarNotaCredito({factura,nc_previas=0,monto,motivo}){
  if(!factura)throw new Error('La nota de crédito necesita una factura original válida.');
  if(factura.estado==='ANULADA')throw new Error(`La factura ${factura.numero} está anulada: no admite notas de crédito.`);
  if(!MOTIVOS_NC.includes(motivo))throw new Error(`Registra el motivo de la nota de crédito (${MOTIVOS_NC.join(', ')}).`);
  const m=dinero(monto),max=dinero(Number(factura.total)-Number(nc_previas));
  if(!Number.isFinite(m)||m<=0)throw new Error('El monto de la nota de crédito debe ser mayor que cero.');
  if(m>max+1e-9)throw new Error(`La nota de crédito (${soles(m)}) supera lo facturado menos las NC previas (${soles(max)}).`);
  return {monto:m,disponible:max};
}
export function facultadNotaCredito({monto},P){
  return dinero(monto)<=P.nc_max_monto
    ?{decision:'EMITIR',nivel:'N3',regla:`FIN-09: NC ≤ ${soles(P.nc_max_monto)} la emite el agente.`}
    :{decision:'ESCALAR',nivel:'N4',motivo:`La NC (${soles(monto)}) supera el tope del agente (${soles(P.nc_max_monto)}).`,regla:`FIN-09: NC > ${soles(P.nc_max_monto)} escala a la Jefatura de Finanzas.`};
}
// Efecto de la NC: primero reduce la CxC; lo que ya estaba cobrado queda como saldo a favor (o reembolso).
export function efectoNotaCredito({monto,saldo_cxc}){
  const reduce=dinero(Math.min(monto,Number(saldo_cxc)||0));
  return {reduce_cxc:reduce,saldo_cxc:dinero(Number(saldo_cxc||0)-reduce),saldo_a_favor:dinero(monto-reduce)};
}
// Cancelación: solo un pedido sin facturar se cancela directamente; con factura, va por NC.
export function validarCancelacion({estado,facturas=0,despachado=0}){
  if(['CANCELADO','CONCILIADO','COBRADO'].includes(estado))throw new Error(`El pedido está ${estado}: no se puede cancelar.`);
  if(facturas>0)throw new Error('El pedido ya tiene factura: se resuelve con nota de crédito, no con cancelación.');
  if(despachado>0)throw new Error('El pedido ya salió con guía: registra la devolución y la nota de crédito.');
  return true;
}
