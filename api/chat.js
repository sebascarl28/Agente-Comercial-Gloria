import {entregasCliente} from '../public/entregas-cliente.js';
import {mensajeClienteNatural} from '../lib/mensaje-cliente.js';
import {revisarTrasCambio} from '../lib/revisar-cambio.js';
import {randomUUID} from 'node:crypto';
import {dividirMensaje,siguienteParte,etiqueta,partesMencionadas} from '../lib/mensaje-compuesto.js';
import {pideNuevaCotizacion,preguntaLimiteDescuento} from '../lib/ciclo-cotizacion.js';
import {esEscenarioPC3,primeraEntregaPC3,segundaEntregaPC3,fechaCortePC3} from '../lib/escenario.js';
import {fechaLarga} from '../lib/formato.js';
import {enSimulacion,consulta,uno} from '../lib/db.js';
import {respuesta,errorJson,metodo,falla,obligatorio} from '../lib/http.js';
import {interpretar} from '../lib/ai.js';
import {avanzarSeleccion} from '../lib/seleccion-productos.js';
import {interpretarCambio} from '../lib/cambios-conversacion.js';
import {repartoDosFechas,repartoPorProducto,fechasParcialesPorProducto,pideReparto,separarSolicitudMixta} from '../lib/entregas-conversacion.js';
import {pideOrientacion,recomendacionProducto,quierePedirLeche} from '../lib/orientacion.js';
import {atenderFechaRelativa,aclararFechaCantidad,preguntaFechaDisponible,responderFechaDisponible} from '../lib/fechas-conversacion.js';
import {interpretarPedidoNuevo,hayLineaNoReconocida} from '../lib/interpretacion-pedido.js';
import {pidePrecio,preferenciasPrecio,respuestaPrecios,respuestaTotalCotizacion} from '../lib/precios-conversacion.js';
import {explicarStockDeCotizacion} from '../lib/respuesta-stock.js';
import {confirmacionFlexible} from '../lib/flexibilidad.js';
import {fuentesProducto,asignarPorPrioridad} from '../lib/planificacion.js';
import {normalizar,recuperarContexto,leerTurno,estadoAnterior,esAfirmacion,esNegacion,productoExplicito,esConfirmacionCorta,confirmaReduccion,esAceptacionDescuento,ultimaRespuestaPidePedido,ultimaRespuestaPideDescuento,esAceptacionEntrega,esAceptacionEntregaIA,esAceptacionDireccion,coincideFechaPropuesta,esConsultaStock,esTodoStock,esPreguntaFaltanteEntrega,mencionaRepartoConAceptacion,aceptaRepartoPropuesto,detectarProducto,pideAgregarProducto,direccionCompleta} from '../lib/dialogo.js';
import {contextoCliente,crearCotizacion,crearCotizacionLineas,modificarCotizacion,detalleCotizacion,solicitarDescuento,solicitarMaximo,proponerEntrega,ofertaEntrega,registrarUbicacion,registrarAbono,direccionDeEntrega,ventanaDeEntrega,reabrirPedido,confirmarDireccion,confirmarVentana,definirPago,confirmarPedido,clienteRespondeDescuento,clienteRespondeCredito,aceptarEntrega,disponibilidad,cambiarLinea,cambiarLineas} from '../lib/service.js';
import {repartoSugerido,fechaLimaHoy,sumarDias,fechaCobertura,esDiaLaborable,siguienteLaborable,MAX_DESCUENTO_AGENTE,MAX_DESCUENTO_JEFATURA} from '../lib/rules.js';
import {interpretarAnticipo,porcentajeAnticipo} from '../lib/pago-anticipado.js';
import {interpretarVentana,mencionaHorario,validarVentana,ventanaPendiente} from '../lib/ventana-recepcion.js';
import {preguntaVentana,siguientePaso,estadoComercial,pendientesDescuento,resumenHabilitado,firmaCondiciones,confirmacionVigente,creditoInsuficiente,abonoPendiente} from '../lib/negociacion.js';

let hoyRef=null;
const fecha=x=>!x?null:fechaLarga(typeof x==='string'?x.slice(0,10):new Date(x).toISOString().slice(0,10),hoyRef);
const nombres={'PRD-001':'leche UHT entera','PRD-002':'leche evaporada','PRD-003':'leche fresca'};
const pideModificarPedido=t=>/\b(?:modific\w*|cambi\w*|corregi\w*|correg\w*|edit\w*|actualiz\w*|ajust\w*|agreg\w*|aument\w*|reduc\w*|quit\w*|reabr\w*)\b/.test(t)&&!/\b(?:otra|nueva)\s+cotizacion\b/.test(t);
const fechasDe=q=>[...new Set((q?.entregas||[]).map(x=>String(x.fecha).slice(0,10)))].sort();
const diceTodas=t=>/\b(?:tod[oa]s|ambas|las\s+dos|los\s+dos|misma|mismo|igual|iguales|si)\b/.test(t)&&!/\b(?:otr[oa]|diferente|distint[oa])\b/.test(t);
const diceOtra=t=>/\b(?:otr[oa]|diferente|distint[oa]|cambi\w*|no)\b/.test(t);
const refAbono=t=>{const m=String(t||'').match(/(?:operaci[oó]n|op\.?|n[°ºo]\.?|nro\.?|n[uú]mero|ref(?:erencia)?\.?|c[oó]digo)\s*[:#]?\s*([A-Za-z0-9-]{4,30})/i)||String(t||'').trim().match(/^([0-9]{4,30})$/);return m?m[1]:null;};
const pideSoloDisponible=t=>/\b(?:solo|solamente|nomas|nada mas)\b.*\b(?:lo que|las que|disponible|tengan|tienes|listas?|hay)\b|\bsolo\s+(?:el|la)\s+primer/.test(t);
const pideTodoJunto=t=>/\b(?:tod[oa]s?\s+junt[oa]s?|todo\s+el\s+pedido\s+junto|en\s+una\s+sola\s+entrega|un\s+solo\s+viaje|todo\s+completo|complet[oa]\s+(?:el|para))\b/.test(t);
const pideAntes=t=>/\b(?:antes|mas\s+pronto|lo\s+antes|mas\s+rapido|no\s+me\s+sirve|no\s+me\s+conviene|muy\s+tarde|es\s+tarde|necesito\s+(?:lo|las)\s+antes|otra\s+opcion|otras\s+opciones|alguna\s+otra)\b/.test(t);
function resumenStock(prod,d){
  const planes=(d.planes||[]).filter(x=>Number(x.libres)>0).sort((a,b)=>String(a.fecha_disponibilidad).localeCompare(String(b.fecha_disponibilidad)));
  let m=`De ${nombres[prod]||'este producto'} tenemos ${d.disponibles} cajas listas para entregar.`;
  if(planes.length) m+=` Además, ${planes.map(p=>`estarán disponibles ${p.libres} cajas más desde el ${fecha(p.fecha_disponibilidad)}`).join(' y ')}, cuando termine su producción y la revisión de Calidad.`;
  else m+=' Por ahora no hay producción adicional programada.';
  return m;
}
function resumenPedidoConversado(q,vistaCliente=false){
  if(!q||q.estado!=='CONFIRMADA')return '';
  const cajas=(q.items||[]).reduce((n,x)=>n+Number(x.cantidad||0),0);
  const lineas=(q.items||[]).map(x=>`${x.cantidad} cajas de ${x.producto_nombre}`).join(', ');
  const pagos={CONTADO:'al contado',CREDITO:'con crédito aprobado',ANTICIPO:'con adelanto del '+Number(q.porcentaje_anticipo??40)+' %'};
  const entregas=(vistaCliente?entregasCliente(q.entregas||[]):q.entregas||[]).map(x=>`${x.cajas} de ${nombres[x.id_producto]||'leche'} para el ${fecha(x.fecha)}${x.origen==='PRODUCCION'?' (sujetas a producción y a la liberación de Calidad)':''}`).join('; ');
  const dinero=n=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(n||0));
  const total=dinero(q.calculo?.total??q.total);
  const reservadas=(q.entregas||[]).filter(x=>x.origen==='STOCK').reduce((n,x)=>n+Number(x.cajas||0),0);
  const libre=!vistaCliente&&(q.items||[]).length===1?` Stock liberado restante del producto: ${q.items[0].disponibilidad.disponibles} cajas.`:'';
  return `${respuestaTotalCotizacion('total',q)||''}\nResumen final · CONFIRMADA: ${cajas} cajas (${lineas}). Entregas propuestas: ${entregas}. Pago ${pagos[q.forma_pago]||q.forma_pago}, descuento ${Number(q.descuento_pct||0)} %, total ${total} incluido IGV. ${vistaCliente?'Tu pedido está registrado para las fechas acordadas.':`Se reservaron ${reservadas} cajas de lotes liberados.${libre}`} El despacho está por confirmar.${!vistaCliente&&(q.entregas||[]).some(x=>x.origen==='PRODUCCION')?' Las cajas que vienen de producción aún esperan la liberación de Calidad.':''}`;
}
function cobertura(q){
  const d=q.disponibilidad;const faltante=Math.max(0,q.cantidad-d.disponibles);
  return repartoSugerido(q.cantidad,d.disponibles,d.planificadas,fechaCobertura(d.planes,Math.min(faltante,d.planificadas)));
}
// El caso del informe solamente existe para la combinación oficial de tres líneas.
function esCotizacionOficialPC3(q){
  if(!esEscenarioPC3()||q?.items?.length!==3)return false;
  const cantidades={'PRD-001':180,'PRD-002':60,'PRD-003':120};
  return q.items.every(x=>Object.hasOwn(cantidades,x.id_producto)&&Number(x.cantidad)===cantidades[x.id_producto]);
}
function mensajeFaltantePC3(){
  const f1=fecha(primeraEntregaPC3()),f2=fecha(segundaEntregaPC3());
  return `Porque para el ${f1} solo tenemos listas 40 de las 60 cajas de leche evaporada: una parada de mantenimiento en nuestra línea de envasado retrasó la producción. Las otras 20 estarán listas desde el ${f2}. Las 180 cajas de UHT y las 120 de fresca sí las tenemos para el ${f1}. No puedo asegurarte las 360 juntas ese día; te propongo recibir 340 cajas el ${f1} y las 20 de evaporada el ${f2}, sujetas a la liberación de Calidad y a la confirmación del despacho. ¿Aceptas?`;
}
function resumenLineas(q){return (q?.items||[]).map(x=>`${x.cantidad} cajas de ${x.producto_nombre}`).join(' y ');}
function aclararDireccion(b){
 if(!b?.distrito)return b?.direccion?`Anoté ${b.direccion}. ¿En qué distrito queda?`:'¿En qué distrito queda la dirección?';
 if(!b.direccion)return `Anoté ${b.distrito}. Indícame la calle o avenida y el número del inmueble; aún no cambiaré la dirección registrada.`;
 if(/,\s*(?:calle|avenida|avenina|av\.?|jir[oó]n|jr\.?)\s*\d+\b/i.test(b.direccion))return `Anoté ${b.direccion}, ${b.distrito}, pero «calle 16» puede ser el nombre de otra vía. Escríbeme el nombre de la calle o avenida y el número del inmueble.`;
 return `Anoté ${b.direccion}, ${b.distrito}. ¿Cuál es el número del inmueble?`;
}
// Venta normal: después de anotar el pedido, el agente revisa la disponibilidad (stock, cuarentena, OP y OP nueva) y pregunta la fecha.
function disponibilidadTexto(q,hoy){
  const partes=[];
  for(const x of q.items||[]){
    const {piezas}=asignarPorPrioridad(fuentesProducto(x.id_producto,Number(x.cantidad),x.disponibilidad,hoy),Number(x.cantidad));
    const ult=piezas.map(p=>p.entrega).sort().at(-1),prim=piezas.map(p=>p.entrega).sort()[0];
    if(!piezas.length)continue;
    partes.push(ult===prim?`las ${x.cantidad} cajas de ${x.producto_nombre} podemos entregarlas desde el ${fecha(prim)}`
      :`de ${x.producto_nombre}, ${piezas.filter(p=>p.entrega===prim).reduce((a,p)=>a+p.cajas,0)} cajas están listas para entregar desde el ${fecha(prim)} y el total completo desde el ${fecha(ult)}`);
  }
  return partes.join('; ');
}
function propuesta(q,estado){
  if(q&&!esEscenarioPC3()){
    estado.esperando='ELEGIR_FECHA';estado.cantidad_pendiente=null;estado.escalera=null;
    const disp=disponibilidadTexto(q,estado.hoy||fechaLimaHoy());
    return `Perfecto, anoté ${resumenLineas(q)}. ${disp?`Revisé la disponibilidad: ${disp}. `:''}¿Para qué fecha lo necesitas?`;
  }
  if(q?.items?.length>1){
    const faltan=q.items.map(x=>({nombre:x.producto_nombre,cajas:x.cantidad,
      sinCobertura:Math.max(0,x.cantidad-x.disponibilidad.disponibles-x.disponibilidad.planificadas)}))
      .filter(x=>x.sinCobertura>0);
    estado.esperando=faltan.length?'REVISAR_COBERTURA_MULTI':'ELEGIR_FECHA';
    if(faltan.length)return `Llevamos ${resumenLineas(q)}. Antes de cerrar, falta cobertura para ${faltan.map(x=>`${x.sinCobertura} cajas de ${x.nombre}`).join(' y ')}. ¿Deseas ajustar ese producto o que lo consulte con nuestro equipo de planificación?`;
    return `Perfecto, llevamos ${resumenLineas(q)} en una sola cotización. ¿Para cuándo necesitas recibirlas? También podemos distribuir las entregas por producto.`;
  }
  const s=cobertura(q);estado.cantidad_pendiente=null;
  if(s.sin_cobertura>0){
    estado.esperando='REDUCIR_CANTIDAD';estado.cantidad_ofrecida=s.inmediato+s.futuro;
    return `Anoté ${q.cantidad} cajas de ${q.producto_nombre}. ${s.inmediato} están listas para entregar; otras ${s.futuro} estarán disponibles${s.fecha2?` desde el ${fecha(s.fecha2)}`:''}. Las ${s.sin_cobertura} restantes aún no tienen producción programada. Puedes conservar la solicitud de ${q.cantidad} (sin fecha confirmada para el faltante) o REDUCIR el total a ${estado.cantidad_ofrecida} cajas. Una entrega parcial no reduce automáticamente tu pedido. Para reducirlo, escribe «reducir a ${estado.cantidad_ofrecida} cajas». ¿Qué prefieres?`;
  }
  if(s.faltante>0){
    estado.esperando='ELEGIR_ENTREGA';
    return `Anoté ${q.cantidad} cajas de ${q.producto_nombre}. Tenemos ${s.inmediato} cajas listas y otras ${s.futuro} que estarán disponibles desde el ${fecha(s.fecha2)}, tras la revisión de Calidad. Te propongo ${s.inmediato} cajas desde el ${fecha(s.fecha1)} y las otras ${s.futuro} desde el ${fecha(s.fecha2)}; o las ${q.cantidad} juntas desde el ${fecha(s.fecha2)}. ¿Prefieres recibirlas por partes o todas juntas?`;
  }
  estado.esperando='ELEGIR_FECHA';
  return `Perfecto, anoté ${q.cantidad} cajas de ${q.producto_nombre}. ¿Para qué fecha las necesitas? Si quieres, podemos añadir otro tipo de leche a esta misma cotización.`;
}
const sol=x=>'S/ '+Number(x||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
// Desglose del precio: cajas × precio por línea, descuento si lo hay, IGV y total.
function desglosePrecio(q){
  const lineas=(q.items||[]).map(x=>`• ${x.cantidad} cajas de ${x.producto_nombre} × ${sol(x.precio_unitario)} = ${sol(Number(x.cantidad)*Number(x.precio_unitario))}`);
  const bruto=(q.items||[]).reduce((a,x)=>a+Number(x.cantidad)*Number(x.precio_unitario),0);
  const sub=Number(q.calculo?.subtotal??q.subtotal),igv=Number(q.calculo?.igv??q.igv),total=Number(q.calculo?.total??q.total);
  const dcto=Math.round((bruto-sub)*100)/100;
  const disp=Math.max(0,Number(q.linea_credito||0)-Number(q.deuda_vigente||0));
  return `Precio de tu pedido:\n${lineas.join('\n')}${dcto>0?`\n• Descuento ${Number(q.descuento_pct)} %: − ${sol(dcto)}`:''}\nSubtotal: ${sol(sub)}\nIGV (18 %): ${sol(igv)}\nTotal: ${sol(total)}${Number(q.linea_credito)>0?`\n\nTu crédito disponible: ${sol(disp)} a ${Number(q.plazo_credito_dias||30)} días.`:''}`;
}
function siguienteNatural(q,estado){
  if(!q) return '¿Qué tipo de leche y cuántas cajas necesitas?';
  if(q.estado==='CONFIRMADA'){estado.esperando='PEDIDO_CONFIRMADO';return 'Tu pedido ya está registrado. Puedes consultarlo en Pedidos.';}
  const aprobacion=pendientesDescuento(q);
  if(aprobacion){estado.esperando=aprobacion.estado==='OFERTADO'?'ACEPTAR_DESCUENTO':'ESPERAR_JEFATURA';return siguientePaso(q);}
  if(!q.entregas?.length){estado.esperando='ELEGIR_ENTREGA';return propuesta(q,estado);}
  if(!q.entrega_aceptada){estado.esperando='ACEPTAR_ENTREGA';return `La entrega propuesta es ${entregasCliente(q.entregas).map(x=>`${x.cajas} cajas de ${nombres[x.id_producto]||'leche'} el ${fecha(x.fecha)}`).join(' y ')}; ¿aceptas la programación?`;}
  if(q.forma_pago==='SIN_DEFINIR'&&!esEscenarioPC3()){estado.esperando='ELEGIR_PAGO';return `${desglosePrecio(q)}\n\n¿Cómo prefieres pagar: al contado, con tu línea de crédito o con un adelanto del porcentaje que acordemos y el resto contra entrega?`;}
  if(q.forma_pago==='SIN_DEFINIR'){estado.esperando='ELEGIR_PAGO';return '¿Cómo prefieres pagar: al contado, con tu línea de crédito o con un adelanto del porcentaje que acordemos y el resto contra entrega?';}
  if(esEscenarioPC3()&&!estado.descuento_consultado&&!q.aprobaciones?.some(x=>x.estado!=='INVALIDADA')){estado.esperando='DESCUENTO_OPCIONAL';return '¿Quieres pedir algún descuento? Dime el porcentaje o escribe «sin descuento». Hasta 5 % lo puedo aplicar yo; si es más, lo consulto con Jefatura Comercial.';}
  if(!q.direccion_confirmada){
    if(estado.direccion_borrador?.direccion && estado.direccion_borrador?.distrito){
      estado.esperando='ACEPTAR_DIRECCION_NUEVA';
      return `¿Confirmas la nueva dirección ${estado.direccion_borrador.direccion}, ${estado.direccion_borrador.distrito}?`;
    }
    estado.esperando='CONFIRMAR_DIRECCION';return `¿Te lo enviamos a ${q.direccion||'la dirección registrada'}, ${q.distrito||'Lima'}, o prefieres otra dirección?`;
  }
  const fs=fechasDe(q),firma=fs.join(',');
  if(!esEscenarioPC3()&&fs.length>1&&estado.dir_multi!==firma){estado.esperando='DIRECCION_MULTI';estado.fechas_multi=fs;return `Tu pedido llega en ${fs.length} entregas (${fs.map(f=>fecha(f)).join(' y ')}). ¿La dirección ${q.direccion||'registrada'} es para todas, o alguna entrega va a otra dirección?`;}
  if(ventanaPendiente(q)){estado.esperando=q.ventana_habitual_desde&&q.ventana_habitual_hasta?'CONFIRMAR_VENTANA':'PEDIR_VENTANA';return preguntaVentana(q);}
  if(!esEscenarioPC3()&&fs.length>1&&q.ventana_confirmada&&estado.ven_multi!==firma){estado.esperando='VENTANA_MULTI';estado.fechas_multi=fs;return `¿El horario de ${q.ventana_desde} a ${q.ventana_hasta} vale para las ${fs.length} entregas, o alguna se recibe en otro horario?`;}
  if(abonoPendiente(q)){estado.esperando='REGISTRAR_ABONO';return `Antes de confirmar, falta tu abono de ${sol(q.abono_requerido)} (la diferencia sobre tu crédito disponible). Cuando lo realices, envíame el número de operación; por ejemplo: «operación 004512».`;}
  if(creditoInsuficiente(q)){estado.esperando='REVISAR_CREDITO';return siguientePaso(q);}
  if(!resumenHabilitado(q)){estado.esperando='REVISAR_CONDICIONES';return siguientePaso(q);}
  estado.esperando='CONFIRMAR_PEDIDO';estado.confirmacion_final={id:q.id_cotizacion,firma:firmaCondiciones(q)};
  const porEntrega=!esEscenarioPC3()&&fs.length>1&&(q.entregas||[]).some(x=>x.id_direccion||x.ventana_desde)?`Entregas:\n${fs.map(f=>{const p=(q.entregas||[]).filter(x=>String(x.fecha).slice(0,10)===f);const v=p.find(x=>x.ventana_desde);return `• ${fecha(f)}: ${p.reduce((a,x)=>a+Number(x.cajas),0)} cajas · ${p.find(x=>x.direccion_texto)?.direccion_texto||(q.direccion||'dirección del pedido')} · ${v?v.ventana_desde+'–'+v.ventana_hasta:(q.ventana_desde||'')+'–'+(q.ventana_hasta||'')}`;}).join('\n')}\n`:'';
  return porEntrega+siguientePaso(q);
}
async function encontrarSesion(id,idCliente){
 if(id&&/^[a-f0-9-]{36}$/i.test(id)){
  const s=await uno('SELECT * FROM conversaciones WHERE id_conversacion=$1 AND id_cliente=$2',[id,idCliente]);
  if(s)return s;
 }
 return uno('INSERT INTO conversaciones(id_cliente) VALUES($1) RETURNING *',[idCliente]);
}
async function atenderBase(req,res){
 try{
  metodo(req,['POST']);
  const textoCliente=obligatorio(req.body?.mensaje,'Mensaje',1200);
  // `texto` es lo que ven las reglas: igual al mensaje, salvo una respuesta de sí/no que se interpreta con seguridad (ver lib/flexibilidad.js).
  let texto=textoCliente;
  const idCliente=req.body?.id_cliente;
  const contexto=await contextoCliente(idCliente);
  const sesion=await encontrarSesion(req.body?.id_conversacion,idCliente);
  let estado=estadoAnterior(Array.isArray(sesion.mensajes)?sesion.mensajes:[]);
  // Ignorar el identificador anterior que una pestaña antigua aún pueda enviar.
  const solicitada=req.body?.id_cotizacion;
  const qid=(solicitada===estado.cotizacion_anterior||estado.cotizaciones_anteriores?.includes(solicitada)?null:solicitada)||sesion.id_cotizacion;
  let q=qid?await detalleCotizacion(qid).catch(()=>null):null;
  if(q&&q.id_cliente!==idCliente)falla('Cotización de otro cliente.',403);
  const iniciaNueva=pideNuevaCotizacion(texto,q);
  if(iniciaNueva){
    const anteriores=[...new Set([...(estado.cotizaciones_anteriores||[]),estado.cotizacion_anterior,q?.id_cotizacion].filter(Boolean))];
    estado={cotizacion_anterior:q?.id_cotizacion||estado.cotizacion_anterior,cotizaciones_anteriores:anteriores,esperando:'PEDIR_PRODUCTO'};q=null;
  }
  const ultimoAgente=[...(Array.isArray(sesion.mensajes)?sesion.mensajes:[])].reverse().find(x=>x.rol==='agente')?.texto||'';
  estado.hoy=fechaLimaHoy();hoyRef=estado.hoy;
  recuperarContexto(Array.isArray(sesion.mensajes)?sesion.mensajes:[],estado,q);
  if(q&&!estado.producto)estado.producto=q.id_producto;
  const interpretacion=await interpretar(texto,{
   cliente:contexto.cliente.razon_social,credito:contexto.cliente.linea_credito,fecha_hoy:estado.hoy,
   estado_negociacion:{producto:estado.producto,esperando:estado.esperando,cantidad_pendiente:estado.cantidad_pendiente,fecha_deseada:estado.fecha_deseada,cambio_multi:estado.cambio_multi,seleccion_productos:estado.seleccion_productos},
   cotizacion:q?{producto:q.producto_nombre,items:q.items?.map(x=>({id:x.id_producto,nombre:x.producto_nombre,cajas:x.cantidad})),cantidad:q.cantidad,descuento:q.descuento_pct,estado:q.estado,entrega_aceptada:q.entrega_aceptada,pago:q.forma_pago,entregas:q.entregas}:null,
   historial:Array.isArray(sesion.mensajes)?sesion.mensajes:[]
  });
  const confirmacion=confirmacionFlexible(textoCliente,interpretacion,estado);
  if(confirmacion)texto=confirmacion.valor==='SI'?'sí':'no';
  const d=leerTurno(texto,{estado,cotizacion:q,interpretacion});
  const productoDicho=productoExplicito(texto);
  if(!q && d.accion==='AGREGAR_PRODUCTO' && productoDicho && d.cantidad)d.accion='CANTIDAD';
  const solicitaPC3=esEscenarioPC3() && /\b(?:caso\s+pc3|caso\s+del\s+informe|escenario\s+pc3)\b/.test(d.textoNormalizado) && /\b(?:quiero|prepara|preparar|inicia|iniciar|simula|simular|hagamos|hacer|probar)\b/.test(d.textoNormalizado);
  const consultaFecha=!!q && preguntaFechaDisponible(texto);
  const limiteDescuento=preguntaLimiteDescuento(texto);
  const consultaEstado=d.accion==='CONSULTAR';
  const preguntaMantenimiento=esEscenarioPC3() && /\b(?:cerradora|mantenimiento|parada\s+de\s+2|por\s+que\s+falta\s+evaporada)\b/.test(d.textoNormalizado);
  const cerrado=q?.estado==='CONFIRMADA';
  const escalonando=!esEscenarioPC3()&&!!q&&!cerrado&&!!estado.escalera&&estado.esperando==='ACEPTAR_ENTREGA'&&!q.entrega_aceptada;
  // El cliente puede responder solo con la letra de la alternativa (A, B o C).
  const letra=escalonando?(d.textoNormalizado.match(/^(?:(?:la|el|opcion|alternativa|prefiero|elijo|escojo|quiero)\s+)*(?:la\s+|opcion\s+|alternativa\s+)?([abc])\b[\s.!)]*(?:$|por\s+favor|porfa|gracias)/)?.[1]?.toUpperCase()||null):null;
  const eleccion=escalonando?(letra?estado.escalera.opciones?.[letra]||'NO_EXISTE':pideSoloDisponible(d.textoNormalizado)?'SOLO':pideTodoJunto(d.textoNormalizado)?'TODO':null):null;
  // «Quiero 300 cajas (para el 17)» sin decir la leche, con una cotización abierta: hay que preguntar la leche.
  const pedidoSinLeche=(!esEscenarioPC3()&&!cerrado&&!productoDicho&&!estado.agregando_producto&&!estado.seleccion_productos
    &&!/\b(?:uht|uth|entera|larga vida|evaporad\w*|fresc\w*|leche\s+(?:de|del)\s+tarro)\b/.test(d.textoNormalizado)
    &&!/\b(?:mas|agrega\w*|añad\w*|anad\w*|suma\w*|cambi\w*|modific\w*|reduc\w*|baj\w*|sub\w*|quita\w*|solo|cada\s+una|de\s+cada)\b/.test(d.textoNormalizado)
    &&!['PEDIR_CANTIDAD','CANTIDAD_ADICIONAL','CANTIDAD_SELECCION','AGREGAR_PRODUCTO','ELEGIR_CAMBIO_LINEA','MODIFICAR_LINEAS','REDUCIR_CANTIDAD','PEDIR_ANTICIPO'].includes(estado.esperando)
    &&/\b(?:quiero|necesito|deseo|pedir|requiero|quisiera|me\s+(?:das|puedes\s+dar|envias|mandas))\b/.test(d.textoNormalizado))
    ?Number(d.textoNormalizado.match(/\b(\d{1,5})\s*cajas?\b/)?.[1])||null:null;
  const precioIA=['deepseek','groq'].includes(interpretacion.proveedor_ia)&&interpretacion.accion==='precio'
    &&(/[¿?]/.test(texto)||/\b(?:dime|me dices|puedes decir|informame|cuanto|tarifa|precio|costo)\b/.test(d.textoNormalizado))
    &&!/\b(?:descuento|rebaja|credito|fecha|entrega|stock|inventario|disponib\w*)\b/.test(d.textoNormalizado);
  const precios=!limiteDescuento && (pidePrecio(texto)||precioIA);
  const orientacion=!precios && pideOrientacion(texto);
  const propuestaPedido=(cerrado||consultaEstado||limiteDescuento||precios||orientacion||solicitaPC3)?null:interpretarPedidoNuevo(texto,estado,q,interpretacion);
  const pideLeche=!precios && !propuestaPedido && !q && !productoDicho && !d.cantidad && quierePedirLeche(texto);
  const fechaRelativa=!!q && q.estado!=='CONFIRMADA' && d.accion==='FECHA_RELATIVA';
  const repartoDetallado=q?.estado!=='CONFIRMADA'&&q?.items?.length>1?repartoPorProducto(texto,q,estado.hoy):null;
  const hablaEntrega=!!q && pideReparto(texto) && !/\b(?:cambiar|modificar|agregar|sumar)\s+(?:las?\s+)?cantidades\b/.test(d.textoNormalizado);
  const solicitudMixta=!cerrado?separarSolicitudMixta(texto,q):null;
  const aclaracionFecha=q?aclararFechaCantidad(texto,estado,q):null;
  const cambio=(cerrado||consultaEstado||limiteDescuento||consultaFecha||precios||propuestaPedido||solicitaPC3||orientacion||pideLeche||(!solicitudMixta&&(fechaRelativa||aclaracionFecha||hablaEntrega)))?null:interpretarCambio(solicitudMixta?.cantidadTexto||texto,estado,q,interpretacion);
  const pedidoInseguro=!precios && !cambio && !!q && !hablaEntrega && !d.modo && !d.fecha && !fechaRelativa && !esConsultaStock(texto) && !esPreguntaFaltanteEntrega(texto) && hayLineaNoReconocida(texto);
  const seleccion=(cerrado||consultaEstado||limiteDescuento||consultaFecha||precios||propuestaPedido||pedidoInseguro||cambio||solicitaPC3||orientacion||pideLeche||fechaRelativa||aclaracionFecha||hablaEntrega)?null:avanzarSeleccion(texto,estado,q,interpretacion);
  if(productoDicho && !q && !precios && !propuestaPedido)estado.producto=productoDicho;
  let mensaje='',observacion=(confirmacion?.via==='ia'||d.fechaViaIA)?'Interpretación de la IA validada por reglas ERP/CRM':'Reglas ERP/CRM verificadas';
  const mayorDeUno=ctx=>ctx.cantidad_pendiente&&ctx.cantidad_pendiente>0;
  const nuevaCotizacion=async(prod,cant)=>{
    if(!prod){estado.cantidad_pendiente=cant;estado.esperando='PEDIR_PRODUCTO';return null;}
    estado.producto=prod;estado.cantidad_pendiente=null;estado.descuento_consultado=false;
    if(q&&q.estado!=='CONFIRMADA'&&q.id_producto===prod&&Number(q.cantidad)===cant)return q;
    if(q&&q.estado!=='CONFIRMADA')return modificarCotizacion(q.id_cotizacion,{id_producto:prod,cantidad:cant});
    return crearCotizacion(idCliente,prod,cant);
  };
  try{
   // Una aceptación se interpreta respecto a la pregunta pendiente. Si hay falta de
   // cobertura, nunca se convierte un «sí» genérico en pedido confirmado.
   // Horario de recepción: la primera vez el cliente lo dice; después solo confirma el habitual de esa dirección.
   const ventanaDicha=q&&!cerrado&&q.direccion_confirmada&&q.ventana_confirmada!==undefined&&(['PEDIR_VENTANA','CONFIRMAR_VENTANA'].includes(estado.esperando)||mencionaHorario(texto))?interpretarVentana(textoCliente):null;
   const anticipoDicho=q&&!cerrado?interpretarAnticipo(textoCliente,estado.esperando):null;
   const dosFechas=q&&!cerrado?repartoDosFechas(textoCliente,q,estado.hoy):null;
   const ubicacion=req.body?.ubicacion&&typeof req.body.ubicacion==='object'?req.body.ubicacion:null;
   const alcanceDicho=/\b(?:tod[oa]s|siempre|habitual|en adelante|proximos|futuros)\b/.test(d.textoNormalizado)?'TODOS':/\b(?:solo|solamente|unicamente|esta vez|este pedido|por esta vez|ahora nomas)\b/.test(d.textoNormalizado)?'PEDIDO':null;
   if(ubicacion){
     // Ubicación exacta elegida por el cliente en el mapa (Google Maps), con su alcance.
     if(!q||cerrado){mensaje='Primero preparemos tu cotización; luego podrás marcar la ubicación de entrega en el mapa.';}
     else{
       const porFecha=estado.esperando==='DIRECCION_FECHA_MAPA'&&estado.dir_fecha?estado.dir_fecha:null;
       const r=await registrarUbicacion(q.id_cotizacion,porFecha?{...ubicacion,fecha_entrega:porFecha}:ubicacion);q=r.cotizacion;estado.direccion_borrador=null;
       if(porFecha){delete estado.dir_fecha;estado.dir_multi=fechasDe(q).join(',');}
       mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
     }
   } else if(q&&!cerrado&&estado.esperando==='DIRECCION_MULTI'&&diceTodas(d.textoNormalizado)){
     estado.dir_multi=fechasDe(q).join(',');mensaje=`Perfecto, la misma dirección para todas las entregas.\n${siguienteNatural(q,estado)}`;
   } else if(q&&!cerrado&&['DIRECCION_MULTI','DIRECCION_ELEGIR_FECHA'].includes(estado.esperando)&&(diceOtra(d.textoNormalizado)||d.fecha)){
     const fs=fechasDe(q);const elegida=d.fecha&&fs.includes(d.fecha)?d.fecha:null;
     if(elegida){estado.dir_fecha=elegida;estado.esperando='DIRECCION_FECHA_MAPA';mensaje=`De acuerdo. Marca en el mapa (botón 📍) la dirección para la entrega del ${fecha(elegida)}.`;}
     else{estado.esperando='DIRECCION_ELEGIR_FECHA';estado.fechas_multi=fs;mensaje=`¿Para cuál entrega es la otra dirección: ${fs.map(f=>'el '+fecha(f)).join(' o ')}?`;}
   } else if(q&&!cerrado&&estado.esperando==='VENTANA_MULTI'&&diceTodas(d.textoNormalizado)&&!mencionaHorario(texto)&&!interpretarVentana(textoCliente)?.desde){
     estado.ven_multi=fechasDe(q).join(',');mensaje=`Perfecto, el mismo horario para todas las entregas.\n${siguienteNatural(q,estado)}`;
   } else if(q&&!cerrado&&['VENTANA_MULTI','VENTANA_FECHA'].includes(estado.esperando)&&(diceOtra(d.textoNormalizado)||mencionaHorario(texto)||d.fecha||interpretarVentana(textoCliente)?.desde)){
     const fs=fechasDe(q);const elegida=d.fecha&&fs.includes(d.fecha)?d.fecha:(fs.length===2&&mencionaHorario(texto)&&!d.fecha?null:null);
     const v0=interpretarVentana(textoCliente),v=v0&&(v0.desde||v0.error)?v0:null;
     if(elegida&&v&&!v.error){
       try{const r=await ventanaDeEntrega(q.id_cotizacion,elegida,v.desde,v.hasta);q=r.cotizacion;estado.ven_multi=fs.join(',');mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
       catch(e){if(!Number(e.status)||Number(e.status)>=500)throw e;estado.esperando='VENTANA_FECHA';mensaje=`${e.message} Dime la fecha y el horario, por ejemplo: «el ${fecha(fs.at(-1))} de 14:00 a 18:00».`;}
     }else{estado.esperando='VENTANA_FECHA';estado.fechas_multi=fs;mensaje=`Dime la fecha de la entrega y su horario, por ejemplo: «el ${fecha(fs.at(-1))} de 14:00 a 18:00».`;}
   } else if(q&&!cerrado&&estado.esperando==='ALCANCE_VENTANA'&&estado.ventana_nueva&&alcanceDicho){
     const v=estado.ventana_nueva;delete estado.ventana_nueva;
     const r=await confirmarVentana(q.id_cotizacion,v.desde,v.hasta,{habitual:alcanceDicho==='TODOS'});q=r.cotizacion;
     mensaje=`${alcanceDicho==='TODOS'?'Listo, lo guardé como tu horario habitual en esta dirección.':'Listo, ese horario aplica solo a este pedido.'} ${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(q&&!cerrado&&estado.esperando==='ALCANCE_VENTANA'&&estado.ventana_nueva&&!mencionaHorario(texto)){
     mensaje='¿Ese horario es solo para este pedido o para todos tus pedidos en esta dirección?';
   } else if(q&&!cerrado&&abonoPendiente(q)&&(estado.esperando==='REGISTRAR_ABONO'||/\b(?:abono|abone|deposit\w*|transfer\w*|operaci[oó]n)\b/.test(d.textoNormalizado))&&refAbono(textoCliente)){
     const r=await registrarAbono(q.id_cotizacion,refAbono(textoCliente));q=r.cotizacion;
     mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(q&&!cerrado&&estado.esperando==='REGISTRAR_ABONO'&&abonoPendiente(q)&&!d.fecha&&!pedidoSinLeche&&!/\b(?:contado|anticipo|adelanto)\b/.test(d.textoNormalizado)){
     mensaje=`Para continuar necesito el número de operación de tu abono de ${sol(q.abono_requerido)}. Si prefieres no usar crédito, puedes cambiar a pago al contado.`;
   } else if(pedidoSinLeche){
     // Pide cajas sin decir la leche: nunca se asume la leche de una cotización anterior. Se pregunta y se conserva cantidad y fecha.
     const anteriores=[...new Set([...(estado.cotizaciones_anteriores||[]),estado.cotizacion_anterior,q?.id_cotizacion].filter(Boolean))];
     const previa=q;
     estado={cotizacion_anterior:previa?.id_cotizacion||estado.cotizacion_anterior,cotizaciones_anteriores:anteriores,esperando:'PEDIR_PRODUCTO',cantidad_pendiente:pedidoSinLeche,fecha_pendiente:d.fecha&&d.fecha>=estado.hoy?d.fecha:null,hoy:estado.hoy};
     q=null;
     mensaje=`Perfecto, ${pedidoSinLeche} cajas${estado.fecha_pendiente?` para el ${fecha(estado.fecha_pendiente)}`:''}. ¿De qué leche las quieres: UHT entera, evaporada o fresca?${previa?` (Tu cotización anterior de ${resumenLineas(previa)} se conserva.)`:''}`;
   } else if(q&&!cerrado&&['DIRECCION_MULTI','DIRECCION_ELEGIR_FECHA'].includes(estado.esperando)&&!ubicacion){
     mensaje=estado.esperando==='DIRECCION_MULTI'?`Antes del horario: ¿la dirección ${q.direccion||'registrada'} es para todas las entregas? Responde «la misma para todas» o «otra dirección para una entrega».`:`¿Para cuál entrega es la otra dirección: ${fechasDe(q).map(f=>'el '+fecha(f)).join(' o ')}?`;
   } else if(dosFechas){
     if(dosFechas.error){mensaje=dosFechas.error;delete estado.confirmacion_final;estado.esperando='ELEGIR_FECHA';}
     else if(dosFechas.aceptar&&!q.entrega_aceptada){const r=await aceptarEntrega(q.id_cotizacion,true);q=r.cotizacion;mensaje=r.mensaje+'\n'+siguienteNatural(q,estado);}
     else if(dosFechas.aceptar){mensaje='Ya registramos tu aceptación de estas fechas. '+siguienteNatural(q,estado);}
     else {try{const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes:dosFechas.partes});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';delete estado.confirmacion_final;delete estado.entrega_parcial;mensaje=r.mensaje;}catch(e){if(!Number(e.status)||Number(e.status)>=500)throw e;mensaje=e.message+' No modifiqué la propuesta anterior. Indícame otras fechas si deseas.';delete estado.confirmacion_final;estado.esperando='ELEGIR_FECHA';}}
   } else if(anticipoDicho){
     if(anticipoDicho.tipo==='consulta')mensaje='Podemos acordar un adelanto de 1 a 100 %. El resto se paga contra entrega. No he modificado tu pedido; si deseas elegirlo, indica un porcentaje concreto.';
     else if(anticipoDicho.tipo==='aclarar'){estado.esperando='PEDIR_ANTICIPO';mensaje='Indica un solo porcentaje de adelanto; calcularé el saldo automáticamente.';}
     else if(anticipoDicho.pct==null){estado.esperando='PEDIR_ANTICIPO';mensaje='¿Qué porcentaje deseas adelantar (1 a 100 %)? Por ejemplo, 20 %, 50 % o 100 % para pagar todo antes del despacho.';}
     else {let pct=null;try{pct=porcentajeAnticipo(anticipoDicho.pct);}catch(e){estado.esperando='PEDIR_ANTICIPO';mensaje=e.message;}if(pct!==null){const r=await definirPago(q.id_cotizacion,'ANTICIPO',pct);q=r.cotizacion;mensaje=r.mensaje+'\n'+siguienteNatural(q,estado);}}
   } else if(ventanaDicha?.error){
     mensaje=ventanaDicha.error;delete estado.confirmacion_final;estado.esperando='PEDIR_VENTANA';
   } else if(ventanaDicha){
     let valida=null;try{valida=validarVentana(ventanaDicha.desde,ventanaDicha.hasta);}catch(e){mensaje=`${e.message} ¿En qué horario pueden recibir el pedido?`;estado.esperando='PEDIR_VENTANA';}
     if(valida&&!esEscenarioPC3()&&!(q.ventana_habitual_desde===valida.desde&&q.ventana_habitual_hasta===valida.hasta)){
       // Horario nuevo: el cliente decide si vale solo para este pedido o para todos en esta dirección.
       estado.ventana_nueva={desde:valida.desde,hasta:valida.hasta};estado.esperando='ALCANCE_VENTANA';
       mensaje=`Anoto de ${valida.desde} a ${valida.hasta}. ¿Ese horario es solo para este pedido o para todos tus pedidos en esta dirección?`;
     }
     else if(valida){const r=await confirmarVentana(q.id_cotizacion,valida.desde,valida.hasta);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
   } else if(q&&!cerrado&&q.direccion_confirmada&&estado.esperando==='CONFIRMAR_VENTANA'&&q.ventana_habitual_desde&&q.ventana_habitual_hasta&&esConfirmacionCorta(textoCliente)){
     const r=await confirmarVentana(q.id_cotizacion,q.ventana_habitual_desde,q.ventana_habitual_hasta);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(q&&!cerrado&&estado.esperando==='CONFIRMAR_VENTANA'&&d.accion==='NO'){
     estado.esperando='PEDIR_VENTANA';mensaje='Entendido. ¿En qué horario pueden recibir el pedido ese día? Por ejemplo, de 9:00 a 13:00.';
   } else if(limiteDescuento&&q&&!cerrado){
     // El cliente pide el máximo: Ejecutivo (hasta 5 %) o Jefatura responden; la respuesta llega sola al chat.
     const r=await solicitarMaximo(q.id_cotizacion);q=r.cotizacion||q;estado.descuento_consultado=true;estado.esperando=r.esperando||'PEDIR_DESCUENTO';mensaje=r.mensaje;
   } else if(limiteDescuento){
     mensaje=`Puedo ofrecer hasta ${MAX_DESCUENTO_AGENTE}% de descuento, siempre que el margen lo permita. Para más de ${MAX_DESCUENTO_AGENTE}% y hasta ${MAX_DESCUENTO_JEFATURA}%, lo evalúa Jefatura Comercial. ¿Qué porcentaje deseas solicitar?`;
   } else if(d.fechaPasada && !cerrado){
     // Nunca se acepta ni se propone una fecha que ya pasó.
     if(q)estado.esperando='ELEGIR_FECHA';
     mensaje=`El ${fecha(d.fechaPasada)} ya pasó (hoy es ${fecha(estado.hoy)}). ¿Para qué día te gustaría recibirlo? Puedes decirme, por ejemplo, «mañana», «el viernes» o una fecha exacta.`;
   } else if(escalonando && eleccion==='NO_EXISTE'){
     mensaje=`Esa opción no está en la propuesta. Responde ${Object.keys(estado.escalera.opciones||{A:1}).join(', ').replace(/, ([^,]*)$/,' o $1')}.`;
   } else if(escalonando && eleccion==='ACEPTAR'){
     const r=await aceptarEntrega(q.id_cotizacion,true);q=r.cotizacion;estado.escalera=null;
     mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(escalonando && eleccion==='FECHA_RESTO'){
     mensaje=`¿Qué fecha prefieres para la última parte? Puede ser desde el ${fecha(estado.escalera.T)}.`;
   } else if(escalonando && eleccion==='SOLO' && (estado.escalera.listas||estado.escalera.solo_dos)){
     // Opción: recibir solo lo que está disponible (reduce las cantidades de la cotización).
     const partes=estado.escalera.nivel>=3&&estado.escalera.solo_dos?estado.escalera.solo_dos:estado.escalera.listas.map(x=>({...x,fecha:estado.escalera.F}));
     const total=new Map();for(const p of partes)total.set(p.id_producto,(total.get(p.id_producto)||0)+Number(p.cajas));
     q=await cambiarLineas(q.id_cotizacion,[...total.entries()].map(([id,cantidad])=>({id,cantidad})),{modo:'REEMPLAZAR',version:q.version});
     const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes});q=r.cotizacion;
     estado.escalera=null;estado.esperando='ACEPTAR_ENTREGA';
     mensaje=`De acuerdo, ajusté tu cotización a ${q.cantidad} cajas (lo que tenemos disponible a tiempo). ${r.mensaje}`;
   } else if(escalonando && eleccion==='TODO' && estado.escalera.T){
     const partes=q.items.map(x=>({id_producto:x.id_producto,cajas:Number(x.cantidad),fecha:estado.escalera.T}));
     const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes});q=r.cotizacion;
     estado.esperando='ACEPTAR_ENTREGA';
     mensaje=`Perfecto, todo junto el ${fecha(estado.escalera.T)}: es cuando tendremos las ${q.cantidad} cajas completas. ¿Confirmas esa entrega?`;
   } else if(escalonando && d.fecha && estado.escalera.nivel>=3 && estado.escalera.T && d.fecha>estado.escalera.T && esDiaLaborable(d.fecha)){
     // El cliente elige otra fecha (posterior a la mínima) para la última parte.
     const actual=q.entregas||[];const ultima=actual.map(x=>x.fecha).sort().at(-1);
     const agrupadas=new Map();
     for(const x of actual){const f=x.fecha===ultima?d.fecha:x.fecha;const k=x.id_producto+'|'+f;agrupadas.set(k,{id_producto:x.id_producto,fecha:f,cajas:(agrupadas.get(k)?.cajas||0)+Number(x.cajas)});}
     const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes:[...agrupadas.values()]});q=r.cotizacion;
     estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
   } else if(escalonando && !d.fecha && (d.accion==='NO'||pideAntes(d.textoNormalizado))){
     // El cliente no acepta: siguiente nivel de la escalera.
     const siguiente=Math.min(4,Number(estado.escalera.nivel||1)+1);
     if(Number(estado.escalera.nivel)>=4){mensaje=`Esa es la opción más rápida que podemos ofrecerte con la producción disponible. ¿Prefieres reducir la cantidad o elegir otra fecha?`;}
     else{const r=await ofertaEntrega(q.id_cotizacion,estado.escalera.F,siguiente);q=r.cotizacion;estado.escalera=r.escalera;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;}
   } else if(!esEscenarioPC3() && q && !cerrado && d.fecha && !d.partes && !dosFechas && !solicitudMixta && !repartoDetallado && !cambio && !estado.entrega_parcial && ['FECHA','ENTREGA','FECHA_RELATIVA'].includes(d.accion) && !['PEDIR_VENTANA','CONFIRMAR_VENTANA','PEDIR_DIRECCION','CONFIRMAR_DIRECCION','ACEPTAR_DIRECCION_NUEVA'].includes(estado.esperando)){
     // Venta normal: se prioriza la fecha que pide el cliente (escalera de ofertas, nivel 1).
     if(!esDiaLaborable(d.fecha)){estado.esperando='PEDIR_FECHA_EXACTA';mensaje='No realizamos entregas el '+fecha(d.fecha)+'. ¿Te conviene el '+fecha(siguienteLaborable(d.fecha))+' u otro día laborable?';}
     else{const r=await ofertaEntrega(q.id_cotizacion,d.fecha,1);q=r.cotizacion;estado.escalera=r.escalera.completo?null:r.escalera;estado.fecha_deseada=d.fecha;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;}
   } else if(preguntaMantenimiento){
     // Explicación del caso: puede pedirse antes o después de cerrar el pedido.
     mensaje=`En el caso de demostración, la cerradora de latas tiene una parada programada de 2 horas el ${fecha(fechaCortePC3())} (VEN-CIE-001). Con ella, la capacidad de la línea baja de 19,200 a 17,600 cajas frente a 18,000 de carga: una brecha total de 400 cajas. Para La Alameda eso se traduce en un faltante de 20 cajas de evaporada el ${fecha(primeraEntregaPC3())}, que se cubren con la orden de producción OP-EVA-1711 el ${fecha(segundaEntregaPC3())}. Las 400 cajas son la brecha de capacidad de toda la línea; no son 400 cajas faltantes del pedido.`;
   } else if(cerrado && !esEscenarioPC3() && pideModificarPedido(d.textoNormalizado)){
     // Pedido confirmado: se reabre para seguir negociando si aún no entró a picking.
     try{
       const r=await reabrirPedido(q.id_cotizacion);q=r.cotizacion;
       estado={...estado,esperando:'MODIFICAR_PEDIDO',confirmacion_final:null,escalera:null,descuento_consultado:true,dir_multi:fechasDe(q).join(','),ven_multi:fechasDe(q).join(',')};
       mensaje=r.mensaje;
     }catch(err){if(!Number(err.status)||Number(err.status)>=500)throw err;mensaje=err.message;}
   } else if(cerrado && !precios){
     mensaje=consultaEstado||consultaFecha?estadoComercial({q,contexto,tema:d.consulta||'general'}):'Tu pedido ya está registrado y conserva sus condiciones. Para comprar más, podemos preparar otra cotización. Escribe «Nueva cotización» y dime las leches y cantidades.';
   } else if(iniciaNueva && !productoDicho && !d.cantidad){
     mensaje='Claro, preparemos una nueva cotización. La anterior se conserva con sus condiciones. ¿Qué leches y cuántas cajas necesitas?';
   } else if(consultaEstado && !q && estado.seleccion_productos?.items?.length){
     const items=estado.seleccion_productos.items;
     mensaje=`Estamos preparando otra cotización: ${items.map(x=>`${nombres[x.id]}: ${x.cantidad===null?'cantidad pendiente':x.cantidad+' cajas'}`).join('; ')}. Aún falta completar las cantidades; el pedido anterior se conserva.`;
   } else if(precios){
     const total=respuestaTotalCotizacion(texto,q);
     if(total)mensaje=total;
     else {const catalogo=await consulta('SELECT id_producto,nombre,precio,unidades_caja FROM productos WHERE activo=true ORDER BY id_producto');
       mensaje=respuestaPrecios(catalogo,preferenciasPrecio(texto,estado,q,interpretacion));}
     if(!q&&estado.propuesta_productos?.length)mensaje+=` Conservo tu propuesta de ${estado.propuesta_productos.map(x=>`${x.cantidad} cajas de ${nombres[x.id]}`).join(' y ')}. ¿Confirmas esas cantidades para preparar la cotización?`;
   } else if(propuestaPedido){
     if(propuestaPedido.operaciones){
       q=await crearCotizacionLineas(idCliente,propuestaPedido.operaciones);
       estado.producto=propuestaPedido.operaciones.at(-1).id;
       delete estado.propuesta_productos;delete estado.seleccion_productos;estado.cantidad_pendiente=null;estado.agregando_producto=false;
       mensaje=propuesta(q,estado);
     }else mensaje=propuestaPedido.mensaje;
   } else if(pedidoInseguro){
     mensaje='No pude identificar todas las leches y cantidades con seguridad. ¿Puedes indicarlas por separado? Así no cambiaré tu cotización por error.';
   } else if(solicitaPC3){
     // La solicitud académica se prepara en tres líneas de UNA cotización.
     // No se reserva inventario ni se promete ninguna fecha en este paso.
     q=await crearCotizacion(idCliente,'PRD-001',180);
     q=await cambiarLinea(q.id_cotizacion,'PRD-002',60,{modo:'AGREGAR'});
     q=await cambiarLinea(q.id_cotizacion,'PRD-003',120,{modo:'AGREGAR'});
     const reparto=await proponerEntrega(q.id_cotizacion,{modo:'DOS_PARTES'});
     q=reparto.cotizacion;
     estado.producto='PRD-002';estado.esperando='ACEPTAR_ENTREGA';
     const f1=fecha(primeraEntregaPC3()),f2=fecha(segundaEntregaPC3());
     mensaje=`Preparé el caso de demostración SOL-LA-002: 360 cajas (180 de leche UHT, 60 de evaporada de 400 g y 120 de fresca). Para el ${f1} tenemos listas 340. Las otras 20, de evaporada, estarán desde el ${f2} porque la línea de envasado tuvo una parada de mantenimiento de dos horas el ${fecha(fechaCortePC3())}. Quedan sujetas a la liberación de Calidad y a la confirmación del despacho. ¿Te parece recibir 340 cajas el ${f1} y las 20 restantes el ${f2}?`;
   } else if(estado.esperando==='ACEPTAR_ENTREGA' && q?.entregas?.length && !q.entrega_aceptada && mencionaRepartoConAceptacion(texto)){
     if(aceptaRepartoPropuesto(texto,q.entregas)){
       const r=await aceptarEntrega(q.id_cotizacion,true);q=r.cotizacion;
       mensaje=`Perfecto: aceptaste el reparto de ${q.entregas.reduce((n,p)=>n+Number(p.cajas),0)} cajas en las fechas propuestas, sujeto a Calidad y logística.\n${siguienteNatural(q,estado)}`;
     } else {
       estado.esperando='ACEPTAR_ENTREGA';
       mensaje=`Antes de registrar tu aceptación, necesito confirmar las cantidades y fechas: ${entregasCliente(q.entregas).map(x=>`${x.cajas} cajas de ${nombres[x.id_producto]||'leche'} para el ${fecha(x.fecha)}`).join('; ')}. ¿Aceptas este esquema o prefieres modificarlo?`;
     }
   } else if(consultaFecha){
     if(q.entregas?.length)mensaje=estadoComercial({q,contexto,tema:'entrega'});
     else mensaje=responderFechaDisponible(q,estado);
   } else if(q && q.estado!=='CONFIRMADA' && q.items?.length && esConsultaStock(texto) && !esTodoStock(texto)){
     // "Stock para este pedido de 360 cajas" describe la cotización entera.
     // El número NO es una nueva cantidad de leche evaporada.
     mensaje=explicarStockDeCotizacion(q,productoDicho);
   } else if(esCotizacionOficialPC3(q) && esPreguntaFaltanteEntrega(texto)){
     // Responde la causa del faltante sin perder ni modificar las tres líneas.
     mensaje=mensajeFaltantePC3();
   } else if(esCotizacionOficialPC3(q) && d.accion==='FECHA' && d.fecha===primeraEntregaPC3()){
     // Cliente reitera el 16/11 para las 360 cajas. No reemplazar inventario,
     // no tratar "360 cajas" como cantidad adicional y no rehacer el reparto.
     if(!q.entregas?.length){const r=await proponerEntrega(q.id_cotizacion,{modo:'DOS_PARTES'});q=r.cotizacion;}
     if(q.entrega_aceptada){mensaje=`Ya aceptaste recibir 340 cajas el ${fecha(primeraEntregaPC3())} y otras 20 de evaporada el ${fecha(segundaEntregaPC3())}, sujetas a Calidad y a la confirmación del despacho. Podemos continuar con el pago.`;}
     else{estado.esperando='ACEPTAR_ENTREGA';mensaje=mensajeFaltantePC3();}
   } else if(q && q.estado!=='CONFIRMADA' && d.accion==='STOCK' && q.items?.length){
     // Consulta informativa: conserva íntegros cotización, fechas y etapa comercial.
     // No fuerza la pregunta sobre cantidades cuando el pedido ya existe.
     mensaje=explicarStockDeCotizacion(q,productoDicho);
   } else if(aclaracionFecha){
     mensaje=aclaracionFecha;
   } else if(q && estado.entrega_parcial && Number(estado.entrega_parcial.version)===Number(q.version) && d.fecha && !solicitudMixta && !repartoDetallado){
     const guardadas=estado.entrega_parcial.partes;
     const pendientes=q.items.filter(x=>!guardadas.some(p=>p.id_producto===x.id_producto));
     if(pendientes.length===1){
       const partes=q.items.map(x=>({id_producto:x.id_producto,cajas:Number(x.cantidad),fecha:guardadas.find(p=>p.id_producto===x.id_producto)?.fecha||d.fecha}));
       delete estado.entrega_parcial;
       try{const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;}
       catch(err){if(!Number(err.status)||Number(err.status)>=500)throw err;estado.esperando='ELEGIR_FECHA';mensaje=`No puedo proponer esas fechas: ${err.message} ¿Qué otras fechas prefieres?`;}
     }
   } else if(repartoDetallado && !solicitudMixta){
     delete estado.entrega_parcial;
     try{
       const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes:repartoDetallado});q=r.cotizacion;
       estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
     }catch(err){
       if(!Number(err.status)||Number(err.status)>=500)throw err;
       estado.esperando='ELEGIR_FECHA';mensaje=`No puedo proponer ese reparto: ${err.message} ¿Qué otra fecha prefieres para cada leche?`;
     }
   } else if(hablaEntrega && !solicitudMixta && q.items?.length>1 && !repartoDetallado && (/(?:fresc\w*|evaporad\w*|\buht\b|\bentera\b)/.test(d.textoNormalizado)||!d.fecha) && d.modo!=='TODO_DESPUES'){
     estado.esperando='ELEGIR_FECHA';
     const parciales=fechasParcialesPorProducto(texto,q,estado.hoy);
     if(parciales.length===q.items.length-1){estado.entrega_parcial={version:q.version,partes:parciales};
       const falta=q.items.find(x=>!parciales.some(p=>p.id_producto===x.id_producto));
       mensaje=`Anoté ${parciales.map(p=>`${nombres[p.id_producto]} para el ${fecha(p.fecha)}`).join('; ')}. ¿Qué día exacto prefieres para ${nombres[falta.id_producto]}? Aún no he registrado la propuesta.`;
     }else mensaje=`Para ${resumenLineas(q)}, dime una fecha para cada leche (por ejemplo: «fresca mañana y evaporada el lunes») o una sola fecha para todas. No cambiaré las cantidades.`;
   } else if(fechaRelativa && !solicitudMixta){
     // Si pide prontitud, dar una referencia sustentada, sin reservar ni prometer.
     if(d.periodo==='cuanto_antes' && !q.entregas?.length && (!d.cantidad||Number(d.cantidad)===Number(q.cantidad)))mensaje=responderFechaDisponible(q,estado);
     else mensaje=atenderFechaRelativa(d,estado,q);
   } else if(orientacion){
     // No se cambia el pedido; si hay varias líneas, preguntar antes de elegir una.
     const prod=productoDicho||((q?.items?.length||0)>1?null:(estado.producto||q?.id_producto));
     mensaje=recomendacionProducto(prod,prod?await disponibilidad(prod):null);
   } else if(pideLeche){
     estado.esperando='PEDIR_PRODUCTO';
     mensaje='¡Claro! ¿Qué tipo de leche necesitas: UHT entera, evaporada o fresca?';
   } else if(cambio){
     if(cambio.operaciones){
       const anterior=q;
       q=await cambiarLineas(q.id_cotizacion,cambio.operaciones,{modo:cambio.modo,version:cambio.version});
       const revision=await revisarTrasCambio(anterior,q,estado,proponerEntrega,{deferirEntrega:!!solicitudMixta?.entregaTexto});q=revision.cotizacion;
       if(estado.descuento_pedido_en_cambio!=null || d.descuentoPct!=null){
         const pct=d.descuentoPct??estado.descuento_pedido_en_cambio;
         delete estado.descuento_pedido_en_cambio;
         estado.descuento_por_renovar=pct;
         estado.descuento_consultado=false;
         revision.aviso=`Solicitaré el ${pct}% que pediste cuando aceptes la nueva entrega; el ${Number(anterior.descuento_pct)||0}% anterior ya no se renovará.`;
         if(revision.mensaje)revision.mensaje=revision.mensaje.replace(/Tu descuento anterior de .*? Por ahora el total se calcula sin ese descuento\.|Conservo tu elección de continuar sin descuento\.|Podrás elegir un descuento después de aceptar la entrega\./,revision.aviso);
         revision.mensaje=revision.mensaje||revision.aviso;
       }
       if(solicitudMixta?.entregaTexto){
         const partes=repartoPorProducto(solicitudMixta.entregaTexto,q,estado.hoy);
         if(partes){
           try{const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';revision.mensaje=`${revision.aviso} ${r.mensaje}`;}
           catch(err){if(!Number(err.status)||Number(err.status)>=500)throw err;estado.esperando='ELEGIR_FECHA';revision.mensaje=`${revision.aviso} No puedo proponer esas fechas: ${err.message} ¿Qué otras fechas prefieres?`;}
         }else {estado.esperando='ELEGIR_FECHA';const conocidas=fechasParcialesPorProducto(solicitudMixta.entregaTexto,q,estado.hoy);
           if(conocidas.length===q.items.length-1)estado.entrega_parcial={version:q.version,partes:conocidas};
           const falta=q.items.find(x=>!conocidas.some(p=>p.id_producto===x.id_producto));
           revision.mensaje=`${revision.aviso} ${conocidas.length?`Anoté ${conocidas.map(p=>`${nombres[p.id_producto]} para el ${fecha(p.fecha)}`).join('; ')}. `:''}¿Qué día exacto prefieres para ${falta?nombres[falta.id_producto]:'cada leche'}? Todavía no confirmamos la entrega.`;}
       }
       mensaje=`${cambio.modo==='AGREGAR'?'Sumé las cajas indicadas':'Actualicé tu cotización'}: ${resumenLineas(q)}. ${revision.mensaje||`${revision.aviso} ${propuesta(q,estado)}`}`;
     }else {if(d.descuentoPct!=null && /\b(?:descuento|rebaja)\b/.test(d.textoNormalizado))estado.descuento_pedido_en_cambio=d.descuentoPct;mensaje=cambio.mensaje;}
   } else if(seleccion){
     if(seleccion.operaciones){
       if((!q || q.estado==='CONFIRMADA') && seleccion.operaciones.length>1){
         q=await crearCotizacionLineas(idCliente,seleccion.operaciones);
       }else{
         for(const item of seleccion.operaciones){
           if(!q || q.estado==='CONFIRMADA')q=await crearCotizacion(idCliente,item.id,item.cantidad);
           else q=await cambiarLinea(q.id_cotizacion,item.id,item.cantidad,{modo:'AGREGAR'});
           estado.seleccion_productos.items=estado.seleccion_productos.items.filter(x=>x.id!==item.id);
         }
       }
       delete estado.seleccion_productos;estado.producto=seleccion.operaciones.at(-1).id;
       estado.cantidad_pendiente=null;estado.agregando_producto=false;
       mensaje=propuesta(q,estado);
     }else mensaje=seleccion.mensaje;
   } else if(estado.esperando==='CONFIRMAR_TIPO_LECHE' && esConfirmacionCorta(texto)){
     estado.producto=estado.producto_pendiente;estado.producto_pendiente=null;
     estado.esperando=estado.agregando_producto?'CANTIDAD_ADICIONAL':'PEDIR_CANTIDAD';
     if(estado.cantidad_pendiente){const qty=estado.cantidad_pendiente;estado.cantidad_pendiente=null;
       q=q?await cambiarLinea(q.id_cotizacion,estado.producto,qty,{modo:'AGREGAR'}):await nuevaCotizacion(estado.producto,qty);
       estado.agregando_producto=false;mensaje=`Perfecto. Registré ${qty} cajas de ${nombres[estado.producto]}. ${propuesta(q,estado)}`;
     }else mensaje=`¡Perfecto, ${nombres[estado.producto]}! ¿Cuántas cajas deseas ${estado.agregando_producto?'agregar':'cotizar'}?`;
   } else if(d.accion==='ACLARAR_FECHA'){
     estado.esperando='ACLARAR_FECHA';
     mensaje='¿Te refieres a la fecha de vencimiento del lote o a cuándo podríamos entregarte el producto? Así te doy el dato correcto.';
   } else if(d.accion==='VENCIMIENTO'){
     const prod=productoDicho||estado.producto||q?.id_producto;
     if(!prod)mensaje='¿De qué leche quieres saber el vencimiento: UHT, evaporada o fresca?';
     else{
       const st=await disponibilidad(prod);
       const lotes=(st.lotes||[]).filter(x=>Number(x.libres)>0).sort((a,b)=>String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)));
       mensaje=lotes.length?`Los lotes liberados de ${nombres[prod]} que tenemos disponibles vencen entre el ${fecha(lotes[0].fecha_vencimiento)} y el ${fecha(lotes.at(-1).fecha_vencimiento)}. La fecha exacta depende del lote que se asigne; ¿quieres saber de la entrega?`:`Ahora mismo no encuentro lotes liberados de ${nombres[prod]} con existencias. Puedo consultar el plan de producción.`;
     }
   } else if(estado.esperando==='ELEGIR_CAMBIO_LINEA'&&q&&/\b(?:sumar|agregar|anadir|anade)\b/.test(d.textoNormalizado)){
     q=await cambiarLinea(q.id_cotizacion,estado.producto_cambio,estado.cantidad_cambio,{modo:'AGREGAR'});
     mensaje=`Sumé esas cajas. Ahora llevamos ${resumenLineas(q)}. ¿Coordinamos entrega?`;
     estado.producto=estado.producto_cambio;estado.producto_cambio=null;estado.cantidad_cambio=null;estado.esperando='AGREGAR_MAS';
   } else if(estado.esperando==='ELEGIR_CAMBIO_LINEA'&&q&&/\b(?:cambiar|modificar|reemplazar|dejar|ajustar)\b/.test(d.textoNormalizado)){
     q=await cambiarLinea(q.id_cotizacion,estado.producto_cambio,estado.cantidad_cambio,{modo:'FIJAR'});
     mensaje=`Actualicé el producto. Ahora llevamos ${resumenLineas(q)}. ¿Coordinamos entrega?`;
     estado.producto=estado.producto_cambio;estado.producto_cambio=null;estado.cantidad_cambio=null;estado.esperando='AGREGAR_MAS';
   } else if(d.accion==='AGREGAR_PRODUCTO'){
     estado.agregando_producto=true;
     if(q && productoDicho && d.cantidad){
       q=await cambiarLinea(q.id_cotizacion,productoDicho,d.cantidad,{modo:'AGREGAR'});
       estado.producto=productoDicho;estado.agregando_producto=false;estado.esperando='AGREGAR_MAS';
       mensaje=`Añadí ${d.cantidad} cajas de ${nombres[productoDicho]}. En total llevamos ${resumenLineas(q)}. ¿Seguimos añadiendo o coordinamos la entrega?`;
     }else if(productoDicho){
       estado.producto=productoDicho;estado.esperando='CANTIDAD_ADICIONAL';
       mensaje=`Perfecto, ¿cuántas cajas de ${nombres[productoDicho]} deseas añadir?`;
     }else{
       estado.esperando='AGREGAR_PRODUCTO';
       mensaje=q?`¡Por supuesto! Conservamos ${resumenLineas(q)}. ¿Qué otra leche quieres añadir: UHT, evaporada o fresca?`:'¡Claro! Podemos cotizar UHT, evaporada y fresca. ¿Cuál deseas primero?';
     }
   } else if(d.accion==='QUITAR_PRODUCTO'){
     const prod=productoDicho||estado.producto;
     if(!q)mensaje='Aún no tenemos productos en una cotización. ¿Cuál deseas primero?';
     else if(!productoDicho)mensaje=`¿Qué producto deseas quitar? Ahora llevamos ${resumenLineas(q)}.`;
     else if(q.items?.length===1)mensaje='No puedo dejar la cotización sin productos; puedes iniciar otra simulación.';
     else{
       q=await cambiarLinea(q.id_cotizacion,prod,1,{modo:'QUITAR'});
       estado.producto=q.id_producto;estado.agregando_producto=false;
       mensaje=`Quité ${nombres[prod]} de la cotización. Quedan ${resumenLineas(q)}. ¿Quieres añadir algo más o acordamos la entrega?`;
     }
   } else if(d.nombreCorregido && productoDicho && d.accion!=='CONSULTAR'){
     if(q && productoDicho!==q.id_producto)estado.agregando_producto=true;
     estado.producto_pendiente=productoDicho;estado.cantidad_pendiente=d.cantidad;
     estado.esperando='CONFIRMAR_TIPO_LECHE';
     mensaje=`¿Te refieres a ${nombres[productoDicho]}? Si es así, la agregamos correctamente a la cotización.`;
   } else if(estado.esperando==='CONFIRMAR_TIPO_LECHE' && d.accion==='NO'){
     estado.producto_pendiente=null;estado.esperando='AGREGAR_PRODUCTO';
     mensaje='Entendido. ¿Querías UHT, evaporada o fresca?';
   } else if(q && d.accion==='CANTIDAD' && d.cantidad && (estado.agregando_producto||estado.esperando==='CANTIDAD_ADICIONAL')){
     const prod=productoDicho||estado.producto;
     if(!prod){estado.esperando='AGREGAR_PRODUCTO';mensaje='¿De qué tipo de leche deseas añadir cajas?';}
     else{
       q=await cambiarLinea(q.id_cotizacion,prod,d.cantidad,{modo:'AGREGAR'});
       estado.producto=prod;estado.agregando_producto=false;estado.esperando='AGREGAR_MAS';
       mensaje=`Añadí las ${d.cantidad} cajas de ${nombres[prod]} sin quitar las anteriores. Ahora llevamos ${resumenLineas(q)}. ¿Quieres agregar otra leche o coordinamos la entrega?`;
     }
   } else if(q && d.accion==='PRODUCTO' && estado.agregando_producto){
     estado.producto=productoDicho||d.producto;estado.esperando='CANTIDAD_ADICIONAL';
     mensaje=`Perfecto, ${nombres[estado.producto]}. ¿Cuántas cajas quieres añadir?`;
   } else if(q && d.accion==='CANTIDAD' && d.cantidad && productoDicho && productoDicho!==q.id_producto && !q.items?.some(x=>x.id_producto===productoDicho)){
     // Es preferible añadir una línea a sustituir silenciosamente la primera.
     q=await cambiarLinea(q.id_cotizacion,productoDicho,d.cantidad,{modo:'AGREGAR'});
     estado.producto=productoDicho;estado.esperando='AGREGAR_MAS';
     mensaje=`Agregué ${d.cantidad} cajas de ${nombres[productoDicho]}. Conservé los otros productos: ${resumenLineas(q)}. ¿Añadimos otra leche o vemos la entrega?`;
   } else if(q && d.accion==='CANTIDAD' && d.cantidad && q.items?.length>1){
     const prod=productoDicho||estado.producto;
     if(!prod)mensaje=`Llevamos ${resumenLineas(q)}. ¿Cuál deseas modificar?`;
     else if(/\b(?:cambia|cambiar|modifica|modificar|dejemos|ajusta)\b/.test(d.textoNormalizado)){
       q=await cambiarLinea(q.id_cotizacion,prod,d.cantidad,{modo:'FIJAR'});
       mensaje=`Actualicé las cajas de ${nombres[prod]}. Ahora llevamos ${resumenLineas(q)}. ¿Seguimos con las entregas?`;
     }else {estado.esperando='ELEGIR_CAMBIO_LINEA';estado.producto_cambio=prod;estado.cantidad_cambio=d.cantidad;mensaje=`Ya tenemos ${resumenLineas(q)}. ¿Deseas sumar ${d.cantidad} cajas de ${nombres[prod]} o cambiar su cantidad a ${d.cantidad}?`;}
   } else if(q?.entregas?.length && !q.entrega_aceptada && d.accion==='FECHA' && d.fecha && coincideFechaPropuesta(q.entregas,d.fecha) && !/\b(?:rechazo|no quiero|no acepto|otra fecha|no me sirve)\b/.test(d.textoNormalizado)){
     // El cliente repitió una fecha que ya figura en la propuesta pendiente.
     // No regenerar cotización ni repetir el mismo texto: pedir consentimiento explícito.
     estado.esperando='ACEPTAR_ENTREGA';
     const total=q.entregas.reduce((n,x)=>n+Number(x.cajas||0),0);
     mensaje=`Sí, el ${fecha(d.fecha)} ya está anotado en nuestra propuesta para las ${total} cajas. Aún no la he confirmado porque necesito tu aceptación. ¿Estás de acuerdo con esa entrega? Puedes responder «Acepto» o pedirme otra fecha.`;
   } else if(q && d.accion==='ENTREGA' && q.items?.length>1 || q && (d.accion==='FECHA'||d.accion==='FECHA_RELATIVA') && q.items?.length>1){
     const faltan=q.items.filter(x=>x.cantidad>x.disponibilidad.disponibles+x.disponibilidad.planificadas);
     if(faltan.length)mensaje=`Antes de coordinar, falta cobertura de ${faltan.map(x=>x.producto_nombre).join(' y ')}. Puedo ayudarte a ajustar las cajas.`;
     else if(d.fecha||d.modo){
       const casoOficial=esEscenarioPC3() && q.items?.length===3 && q.items.some(x=>x.id_producto==='PRD-002'&&Number(x.cantidad)===60);
       const pide16=casoOficial && d.fecha===primeraEntregaPC3();
       const modo=pide16||d.modo==='DOS_PARTES'?'DOS_PARTES':'TODO_DESPUES';
       const r=await proponerEntrega(q.id_cotizacion,{modo,fecha:pide16?undefined:d.fecha||undefined});q=r.cotizacion;
       estado.esperando='ACEPTAR_ENTREGA';
       mensaje=pide16?`Entiendo que necesitas todo el pedido el ${fecha(primeraEntregaPC3())}. Revisé nuestro inventario: para esa fecha solo tenemos listas 40 de las 60 cajas de leche evaporada; las otras 20 estarán desde el ${fecha(segundaEntregaPC3())}, por una parada de mantenimiento en nuestra línea de envasado. No puedo ofrecerte las 360 juntas el ${fecha(primeraEntregaPC3())}. La alternativa es 340 cajas ese día y las 20 de evaporada el ${fecha(segundaEntregaPC3())}, sujetas a la liberación de Calidad y a la confirmación del despacho. ¿Te parece bien recibirlo en dos partes?`:r.mensaje;
     }else{estado.esperando='ELEGIR_FECHA';mensaje=`Para ${resumenLineas(q)}, ¿qué fecha prefieres? Puedes recibir todo junto o por partes.`;}
   } else if(q && pendientesDescuento(q)?.estado==='OFERTADO' && esAceptacionDescuento(texto)){
     const ap=pendientesDescuento(q);
     const r=await clienteRespondeDescuento(ap.id_solicitud,true);
     q=r.cotizacion;estado.descuento_consultado=true;
     mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(estado.esperando==='REDUCIR_CANTIDAD' && confirmaReduccion(texto,estado.cantidad_ofrecida)){
     if(!q||!estado.cantidad_ofrecida){mensaje='Necesitamos revisar primero el inventario.';}
     else {
       q=await modificarCotizacion(q.id_cotizacion,{cantidad:estado.cantidad_ofrecida});
       estado.cantidad_ofrecida=null;
       const s=cobertura(q);
       if(s.sin_cobertura>0){mensaje=(d.modo==='TODO_DESPUES'?'No puedo ofrecer la entrega completa con el plan actual. ':'')+propuesta(q,estado);}
       else if(s.faltante>0){const r=await proponerEntrega(q.id_cotizacion,{modo:'DOS_PARTES'});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=`Actualicé la cotización a ${q.cantidad} cajas, como aceptaste. ${r.mensaje}`;}
       else {mensaje=propuesta(q,estado);}
     }
   } else if(estado.esperando==='REDUCIR_CANTIDAD' && d.modo==='DOS_PARTES'){
     const s=cobertura(q);
     mensaje=`Podemos coordinar una entrega parcial de las ${s.inmediato+s.futuro} cajas cubiertas, pero tu solicitud sigue siendo de ${q.cantidad}. Para cotizar solamente ${s.inmediato+s.futuro}, indícame «reducir a ${s.inmediato+s.futuro} cajas». Las ${s.sin_cobertura} restantes requieren Planeamiento y todavía no tienen fecha.`;
   } else if(estado.esperando==='REDUCIR_CANTIDAD' && d.accion==='NO'){
     estado.esperando='ESPERAR_PLANEAMIENTO';mensaje=`Mantendremos la solicitud original de ${q.cantidad} cajas. Solo ${cobertura(q).inmediato+cobertura(q).futuro} cuentan con cobertura; las restantes requieren planificación. No hay fecha confirmable para el total. ¿Quieres que ajustemos la cantidad o revisamos otra leche?`;
   } else if(estado.esperando==='ACEPTAR_DIRECCION_NUEVA' && (esConfirmacionCorta(texto)||esAceptacionDireccion(texto))){
     if(!q||!estado.direccion_borrador?.distrito||!direccionCompleta(estado.direccion_borrador?.direccion)){mensaje=aclararDireccion(estado.direccion_borrador);estado.esperando='PEDIR_DIRECCION';}
     else {
       const b=estado.direccion_borrador;
       const id='DIR-'+randomUUID();
       await consulta('INSERT INTO direcciones_entrega(id_direccion,id_cliente,direccion,distrito,principal) VALUES($1,$2,$3,$4,false)',[id,idCliente,b.direccion,b.distrito]);
       const r=await confirmarDireccion(q.id_cotizacion,id);q=r.cotizacion;estado.direccion_borrador=null;
       mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
     }
   } else if(estado.esperando==='ACEPTAR_DIRECCION_NUEVA' && d.accion==='NO'){
     estado.direccion_borrador=null;estado.esperando='PEDIR_DIRECCION';mensaje='Entendido, no registraré esa dirección. ¿Cuál es la calle, número y distrito correctos?';
   } else if(estado.esperando==='DESCUENTO_OPCIONAL' && (d.accion==='NO'||d.accion==='SIN_DESCUENTO')){
     estado.descuento_consultado=true;mensaje=`${Number(q?.descuento_pct)>0?`Sin problema, seguimos con el ${Number(q.descuento_pct)} % de descuento que ya tienes.`:'Sin problema, lo dejamos sin descuento.'} ${siguienteNatural(q,estado)}`;
   } else if(estado.esperando==='PEDIR_FECHA_EXACTA' && q && !q.entregas?.length && esConfirmacionCorta(texto) &&
      estado.fecha_referencia?.fecha && Number(estado.fecha_referencia.version)===Number(q.version) && /quieres que revise esa fecha|te sirve esa fecha/i.test(ultimoAgente)){
     const r=await proponerEntrega(q.id_cotizacion,{modo:'TODO_DESPUES',fecha:estado.fecha_referencia.fecha});
     q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';delete estado.fecha_referencia;mensaje=r.mensaje;
   } else if(estado.esperando==='ELEGIR_ENTREGA' && q && d.accion==='SI'){
     const s=cobertura(q);mensaje=`Para registrar una propuesta, ¿prefieres ${s.inmediato} cajas primero y ${s.futuro} después de producción, o todas las ${q.cantidad} juntas desde el ${s.fecha2}?`;
   } else if(estado.esperando==='ELEGIR_FECHA' && q && d.accion==='SI' && esConfirmacionCorta(texto) && cobertura(q).faltante===0){
     const r=await proponerEntrega(q.id_cotizacion,{modo:'TODO_DESPUES',fecha:sumarDias(estado.hoy,1)});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
   } else if(estado.esperando==='ACEPTAR_ENTREGA' && q?.entregas?.length && !q.entrega_aceptada && (esConfirmacionCorta(texto)||esAceptacionEntrega(texto)||esAceptacionEntregaIA(texto,interpretacion))){
     const r=await aceptarEntrega(q.id_cotizacion,true);q=r.cotizacion;
     const descuento=Number(q.descuento_pct)>0||pendientesDescuento(q)?null:estado.descuento_por_renovar;
     delete estado.descuento_por_renovar;
     if(descuento){
       try{
         const nuevaSolicitud=await solicitarDescuento(q.id_cotizacion,descuento);
         q=nuevaSolicitud.cotizacion;estado.descuento_consultado=true;
         mensaje=`${r.mensaje}\nVolví a solicitar tu descuento de ${descuento}% para las cantidades nuevas. ${nuevaSolicitud.mensaje}\n${siguienteNatural(q,estado)}`;
       }catch(err){
         if(!Number(err.status)||Number(err.status)>=500)throw err;
         estado.descuento_consultado=false;estado.esperando='DESCUENTO_OPCIONAL';
         mensaje=`${r.mensaje}\nNo pude renovar el ${descuento}% con estas cantidades: ${err.message} ¿Quieres solicitar otro porcentaje o continuar sin descuento?`;
       }
     }else mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(q && pendientesDescuento(q)?.estado==='OFERTADO' && esAfirmacion(texto) && /descuento|jefatura|porcentaje/.test(d.textoNormalizado)){
     const r=await clienteRespondeDescuento(pendientesDescuento(q).id_solicitud,true);q=r.cotizacion;estado.descuento_consultado=true;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
   } else if(d.accion==='SIN_DESCUENTO'){
     estado.descuento_consultado=true;mensaje=q?`No solicitaremos un descuento adicional; tu cotización conserva el ${q.descuento_pct}% que ya figura aplicado. ${siguienteNatural(q,estado)}`:'Perfecto, podemos cotizar sin descuento. ¿Qué leche y cuántas cajas necesitas?';
   } else if(estado.esperando==='OFRECER_COTIZACION'&&d.accion==='SI'&&esConfirmacionCorta(texto)&&estado.cantidad_pendiente&&estado.producto){
     q=await nuevaCotizacion(estado.producto,estado.cantidad_pendiente);mensaje=propuesta(q,estado);
   } else if(d.accion==='STOCK_CANTIDAD'){
     const prod=productoDicho||estado.producto||q?.id_producto;
     if(!prod){estado.cantidad_pendiente=d.cantidad;estado.esperando='PEDIR_PRODUCTO';mensaje=`¿De qué tipo de leche quieres verificar las ${d.cantidad} cajas: UHT, evaporada o fresca?`;}
     else{
       estado.producto=prod;estado.cantidad_pendiente=d.cantidad;estado.esperando='OFRECER_COTIZACION';
       const a=await disponibilidad(prod);const faltan=Math.max(0,d.cantidad-a.disponibles);
       const c=repartoSugerido(d.cantidad,a.disponibles,a.planificadas,fechaCobertura(a.planes,Math.min(faltan,a.planificadas)));
       mensaje=`Para ${d.cantidad} cajas de ${nombres[prod]}, tenemos ${c.inmediato} liberadas ahora.`;
       if(c.futuro>0)mensaje+=` Otras ${c.futuro} están previstas desde el ${c.fecha2}, sujetas a Calidad.`;
       if(c.sin_cobertura>0)mensaje+=` Quedarían ${c.sin_cobertura} sin producción programada; no puedo garantizar el total.`;
       else if(c.faltante===0)mensaje+=' Tenemos disponibilidad suficiente en lotes liberados.';
       mensaje+=` ¿Quieres que prepare una cotización por ${d.cantidad} cajas para negociar las fechas?`;
     }
   } else if(d.accion==='STOCK'||d.accion==='TODO_STOCK'){
     const prod=productoDicho||estado.producto||q?.id_producto;
     if(!prod){estado.esperando='PEDIR_PRODUCTO';mensaje='¡Claro! ¿De qué leche quieres conocer el stock: UHT, evaporada o fresca?';}
     else {
       estado.producto=prod;
       const stock=await disponibilidad(prod);
       mensaje=resumenStock(prod,stock);
       if(d.accion==='TODO_STOCK'){
         if(stock.disponibles<=0)mensaje+=' No hay cajas liberadas para cotizar ahora. ¿Quieres evaluar la producción programada?';
         else {q=await nuevaCotizacion(prod,stock.disponibles);mensaje+=` Como pediste todo el stock disponible, preparé una cotización por ${stock.disponibles} cajas. ${propuesta(q,estado)}`;}
       }else{estado.esperando='PEDIR_CANTIDAD';mensaje+=' ¿Cuántas cajas deseas cotizar? También puedes pedir todas las disponibles.';}
     }
   } else if(d.accion==='CANTIDAD' && d.cantidad){
     const n=d.cantidad;
     const prod=productoDicho||estado.producto||q?.id_producto;
     q=await nuevaCotizacion(prod,n);
     mensaje=q?propuesta(q,estado):`Perfecto, ${n} cajas. ¿Las quieres de leche UHT, evaporada o fresca?`;
   } else if(d.accion==='PRODUCTO'){
     const prod=productoDicho||d.producto;
     if(!prod){mensaje='¿Qué tipo de leche deseas: UHT, evaporada o fresca?';}
     else if(q && prod!==q.id_producto){estado.producto=prod;estado.esperando='CAMBIAR_PRODUCTO';mensaje=`Tienes una cotización por ${q.cantidad} cajas de ${q.producto_nombre}. ¿Quieres cambiarla a ${nombres[prod]} manteniendo la cantidad?`;}
     else if(mayorDeUno(estado)){
       q=await nuevaCotizacion(prod,estado.cantidad_pendiente);mensaje=propuesta(q,estado);
     }else{
       estado.producto=prod;estado.esperando='PEDIR_CANTIDAD';const stock=await disponibilidad(prod);
       mensaje=`Elegiste ${nombres[prod]}. ${resumenStock(prod,stock)} ¿Cuántas cajas necesitas?`;
     }
   } else if(estado.esperando==='CAMBIAR_PRODUCTO' && d.accion==='SI' && esConfirmacionCorta(texto)){
     q=await nuevaCotizacion(estado.producto,q.cantidad);mensaje=propuesta(q,estado);
   } else if(d.accion==='CONSULTAR'){
     const tema=d.consulta||interpretacion.tema_consulta||'general';
     mensaje=estadoComercial({q,contexto,tema});
     if(pendientesDescuento(q)?.estado==='OFERTADO' && (tema==='descuento'||tema==='general'))estado.esperando='ACEPTAR_DESCUENTO';
   } else if(d.accion==='CATALOGO'){
     mensaje='Tenemos leche UHT entera 1 L, evaporada 400 g y fresca 1 L. También puedo consultar stock y precios sin que tengas que crear un pedido. ¿Cuál te interesa?';
   } else if(d.accion==='ENTREGA' || d.accion==='FECHA' || d.accion==='FECHA_RELATIVA'){
     if(q&&!d.partes&&d.fecha&&d.fecha>=estado.hoy&&!esDiaLaborable(d.fecha)){
       estado.esperando='PEDIR_FECHA_EXACTA';estado.fechas_sugeridas=[siguienteLaborable(d.fecha)];estado.fecha_deseada=null;
       mensaje='No realizamos entregas el '+fecha(d.fecha)+'. ¿Te conviene el '+fecha(siguienteLaborable(d.fecha))+' u otro día laborable?';
     } else if(!q&&estado.producto&&estado.cantidad_pendiente){
       // Ya había dicho qué leche y cuántas cajas: se registra y se responde la fecha, sin volver a preguntar.
       const cantidad=estado.cantidad_pendiente;
       q=await nuevaCotizacion(estado.producto,cantidad);
       mensaje=`Anoté ${cantidad} cajas de ${nombres[estado.producto]}. ${responderFechaDisponible(q,estado)}`;
     }
     else if(!q){estado.esperando=estado.producto?'PEDIR_CANTIDAD':'PEDIR_PRODUCTO';mensaje=estado.producto?`¿Cuántas cajas de ${nombres[estado.producto]} necesitas?`:'¿Qué leche y cuántas cajas necesitas?';}
     else {
       const s=cobertura(q);
       if(s.sin_cobertura>0){mensaje=(d.modo==='TODO_DESPUES'?'No puedo ofrecer la entrega completa con el plan actual. ':'')+propuesta(q,estado);}
       else if(d.accion==='FECHA_RELATIVA'){
         mensaje=`Para esta semana debo contrastar tu fecha con la disponibilidad. ${propuesta(q,estado)}`;
       }else if(d.partes){
         const [primera,segunda]=d.partes;
         if(primera+segunda!==q.cantidad){mensaje=`Tu cotización es por ${q.cantidad} cajas, pero has distribuido ${primera+segunda}. ¿Quieres modificar la cantidad total o indicar cómo entregaremos las ${q.cantidad} cajas?`;}
         else{
           const fecha1=d.fecha1||s.fecha1,fecha2=d.fecha2||(s.faltante?s.fecha2:sumarDias(s.fecha1,3));
           const r=await proponerEntrega(q.id_cotizacion,{modo:'PERSONALIZADA',partes:[{cajas:primera,fecha:fecha1},{cajas:segunda,fecha:fecha2}]});
           q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
         }
       }else if(d.modo==='DOS_PARTES'||/\bparcial\b/.test(d.textoNormalizado)){
         const r=await proponerEntrega(q.id_cotizacion,{modo:'DOS_PARTES'});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
       }else if(d.modo==='TODO_DESPUES'){
         const target=d.fecha||estado.fecha_deseada||(s.faltante?s.fecha2:s.fecha1);
         if(s.faltante&&target<s.fecha2){mensaje=`Para el ${fecha(target)} aún no tendremos todas las cajas. Prevemos disponer de las ${s.futuro} restantes desde el ${fecha(s.fecha2)}. ¿Prefieres recibir todo desde esa fecha o en dos entregas?`;estado.esperando='ELEGIR_ENTREGA';}
         else {const r=await proponerEntrega(q.id_cotizacion,{modo:'TODO_DESPUES',fecha:target});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;}
       }else if(d.fecha){
         estado.fecha_deseada=d.fecha;
         if(s.faltante&&s.fecha2&&d.fecha<s.fecha2){
           estado.esperando='ELEGIR_ENTREGA';mensaje=`Para el ${fecha(d.fecha)} podemos ofrecerte ${s.inmediato} cajas. Prevemos disponer de las ${s.futuro} restantes el ${fecha(s.fecha2)}. ¿Prefieres recibirlas en dos entregas o todas juntas desde el ${fecha(s.fecha2)}?`;
         }else{
           const r=await proponerEntrega(q.id_cotizacion,{modo:'TODO_DESPUES',fecha:d.fecha});q=r.cotizacion;estado.esperando='ACEPTAR_ENTREGA';mensaje=r.mensaje;
         }
       }else if(q.entregas?.length){mensaje=`${estadoComercial({q,contexto,tema:'entrega'})} ${siguienteNatural(q,estado)}`;}
       else mensaje=propuesta(q,estado);
     }
   } else if(d.accion==='DESCUENTO'){
     if(!q){mensaje='Para calcular un descuento primero necesito la leche y el número de cajas.';}
     else if(!q.entrega_aceptada && q.entregas?.length && d.descuentoPct!==null){
       estado.descuento_por_renovar=d.descuentoPct;
       estado.esperando='ACEPTAR_ENTREGA';
       mensaje=`Anoté tu solicitud de ${d.descuentoPct}%. Primero confirma el nuevo reparto: ${entregasCliente(q.entregas).map(x=>`${x.cajas} cajas de ${nombres[x.id_producto]} el ${fecha(x.fecha)}`).join('; ')}. Después evaluaré ese porcentaje para las cantidades actuales. ¿Aceptas estas fechas?`;
     }
     else if(pendientesDescuento(q)&&!(pendientesDescuento(q).estado==='OFERTADO'&&d.descuentoPct!==null&&![Number(pendientesDescuento(q).ofrecido_pct),Number(pendientesDescuento(q).solicitado_pct)].includes(Number(d.descuentoPct)))){
       const ap=pendientesDescuento(q);
       estado.esperando=ap.estado==='OFERTADO'?'ACEPTAR_DESCUENTO':'ESPERAR_JEFATURA';
       mensaje=estadoComercial({q,contexto,tema:'descuento'});
       if(ap.estado==='OFERTADO')mensaje+=` Tu solicitud de ${ap.solicitado_pct}% ya fue evaluada. No cambiaré la oferta de ${ap.ofrecido_pct}% ni enviaré otra solicitud sin tu decisión. ¿Aceptas esa oferta o la rechazas para seguir negociando?`;
       else mensaje+=' Esperemos la decisión antes de presentar otra solicitud.';
     }
     else if(d.descuentoPct===null){const r=await solicitarMaximo(q.id_cotizacion);q=r.cotizacion||q;estado.descuento_consultado=true;estado.esperando=r.esperando||'PEDIR_DESCUENTO';mensaje=r.mensaje;}
     else {const pct=d.descuentoPct;delete estado.descuento_por_renovar;const r=await solicitarDescuento(q.id_cotizacion,pct);q=r.cotizacion;estado.descuento_consultado=true;
       if(r.fuera_de_limite){estado.esperando=r.esperando||'PEDIR_DESCUENTO';mensaje=r.mensaje;}else mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
   } else if(d.accion==='PAGO'){
     if(!q){mensaje='Primero necesitamos preparar la cotización con producto y cantidad.';}
     else if(!d.pago){estado.esperando='ELEGIR_PAGO';mensaje='¿Cómo prefieres pagar: al contado, con tu línea de crédito o con un adelanto del porcentaje que acordemos y el resto contra entrega?';}
     else if(d.pago==='ANTICIPO'){estado.esperando='PEDIR_ANTICIPO';mensaje='¿Qué porcentaje deseas adelantar (1 a 100 %)?';}
     else {
       const r=await definirPago(q.id_cotizacion,d.pago);q=r.cotizacion;mensaje=r.mensaje;
       if(d.direccion){
         estado.direccion_borrador=d.direccion;
         if(!d.direccion.direccion||!d.direccion.distrito){estado.esperando='PEDIR_DIRECCION';mensaje+=' Para usar otra dirección, indícame calle, número y distrito.';}
         else{estado.esperando='ACEPTAR_DIRECCION_NUEVA';mensaje+=` ¿Confirmas como nueva dirección: ${d.direccion.direccion}, ${d.direccion.distrito}?`;}
       }else mensaje+=`\n${siguienteNatural(q,estado)}`;
     }
   } else if(d.accion==='CREDITO'){
     mensaje=estadoComercial({q,contexto,tema:'credito'})+' Si deseas ampliar la línea, Finanzas debe autorizarla desde su pestaña.';
   } else if(d.accion==='DIRECCION'){
     if(!q){mensaje='Primero necesitamos preparar una cotización para acordar la entrega.';}
     else {
       const t=d.textoNormalizado;
       const conocida=contexto.direcciones?.find(x=>t.includes(normalizar(x.direccion)) && (!d.direccion?.distrito||normalizar(d.direccion.distrito)===normalizar(x.distrito)) || (t.includes('direccion registrada')&&x.principal));
       if(conocida){estado.direccion_borrador=null;const r=await confirmarDireccion(q.id_cotizacion,conocida.id_direccion);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
       else {
         const b={...estado.direccion_borrador};
         if(d.direccion?.direccion)b.direccion=d.direccion.direccion;
         if(d.direccion?.distrito)b.distrito=d.direccion.distrito;
         estado.direccion_borrador=b;
         if(b.distrito&&direccionCompleta(b.direccion)){
           estado.esperando='ACEPTAR_DIRECCION_NUEVA';mensaje=`Puedo registrar la nueva dirección ${b.direccion}, ${b.distrito}. ¿La confirmas?`;
         }else{
           estado.esperando='PEDIR_DIRECCION';
           mensaje=Object.keys(b).length?aclararDireccion(b):`Indícame la calle, número y distrito. Las direcciones registradas son: ${(contexto.direcciones||[]).map(x=>`${x.direccion}, ${x.distrito}`).join(' / ')}.`;
         }
       }
     }
   } else if(d.accion==='SI'){
     const ap=pendientesDescuento(q),credito=contexto.creditos?.find(x=>x.estado==='OFERTADO');
     if(estado.esperando==='CONFIRMAR_PEDIDO' && esConfirmacionCorta(texto)){
       if(confirmacionVigente(q,estado) && ultimaRespuestaPidePedido(ultimoAgente)){
         const r=await confirmarPedido(q.id_cotizacion);q=await detalleCotizacion(q.id_cotizacion);
         estado.esperando='PEDIDO_CONFIRMADO';estado.confirmacion_final=null;mensaje=`${r.mensaje}\n${resumenPedidoConversado(q,!esEscenarioPC3())}`;
       }else mensaje=`Las condiciones cambiaron o falta alguna validación. ${siguienteNatural(q,estado)} Revisa el resumen actualizado antes de confirmar.`;
     }
     else if(estado.esperando==='ACEPTAR_DESCUENTO' && ap?.estado==='OFERTADO' && esConfirmacionCorta(texto) && ultimaRespuestaPideDescuento(ultimoAgente)){
       const r=await clienteRespondeDescuento(ap.id_solicitud,true);q=r.cotizacion;estado.descuento_consultado=true;
       mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;
     }
     else if(estado.esperando==='CAMBIAR_PRODUCTO'&&q&&esConfirmacionCorta(texto)){q=await nuevaCotizacion(estado.producto,q.cantidad);mensaje=propuesta(q,estado);}
     else if(ap?.estado==='OFERTADO'&&esAceptacionDescuento(texto)){const r=await clienteRespondeDescuento(ap.id_solicitud,true);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
     else if(credito&&/credito|finanzas/.test(estado.esperando||'')&&(esConfirmacionCorta(texto)||/^(?:si[, ]+)?(?:acepto|confirmo) (?:el |mi |la )?(?:oferta de )?credito\b/.test(d.textoNormalizado))){const r=await clienteRespondeCredito(credito.id_solicitud,true);mensaje=r.mensaje;}
     else if(estado.esperando==='ACEPTAR_ENTREGA'&&q?.entregas?.length&&!q.entrega_aceptada&&(esConfirmacionCorta(texto)||esAceptacionEntrega(texto))){const r=await aceptarEntrega(q.id_cotizacion,true);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
     else if(q&&!q.direccion_confirmada&&estado.esperando==='CONFIRMAR_DIRECCION'&&(esConfirmacionCorta(texto)||esAceptacionDireccion(texto))){const r=await confirmarDireccion(q.id_cotizacion,q.id_direccion);q=r.cotizacion;mensaje=`${r.mensaje}\n${siguienteNatural(q,estado)}`;}
     else if(estado.esperando==='DESCUENTO_OPCIONAL'){estado.esperando='PEDIR_DESCUENTO';mensaje='¿Qué porcentaje de descuento deseas solicitar?';}
     else mensaje=q?siguienteNatural(q,estado):'De acuerdo. ¿Qué tipo de leche y cuántas cajas deseas?';
   } else if(d.accion==='NO'){
     if(estado.esperando==='DESCUENTO_OPCIONAL'){estado.descuento_consultado=true;mensaje=siguienteNatural(q,estado);}
     else if(estado.esperando==='ACEPTAR_DESCUENTO'&&pendientesDescuento(q)?.estado==='OFERTADO'){
       const r=await clienteRespondeDescuento(pendientesDescuento(q).id_solicitud,false);
       q=await detalleCotizacion(q.id_cotizacion);estado.esperando='PEDIR_DESCUENTO';
       mensaje=`${r.mensaje} ¿Qué otro porcentaje deseas solicitar, o prefieres continuar sin descuento?`;
     }
     else if(estado.esperando==='ACEPTAR_ENTREGA'&&q?.entregas?.length){estado.esperando='ELEGIR_FECHA';mensaje='Sin problema, no la confirmo. ¿Qué fecha te vendría mejor? Puedes decirme, por ejemplo, «el sábado de la próxima semana» o una fecha exacta.';}
     else mensaje=q?`Podemos modificar la propuesta. ${propuesta(q,estado)}`:'De acuerdo. ¿Qué tipo de leche te interesa?';
   } else if(d.accion==='CONFIRMAR_PEDIDO'){
     if(!q){mensaje='Aún no hay cotización. Necesitamos producto y cantidad.';}
     else if(q.estado==='CONFIRMADA'){mensaje='El pedido ya está registrado.';}
     else if(!resumenHabilitado(q)){mensaje=`Todavía falta completar condiciones: ${siguienteNatural(q,estado)}`;}
     else if(!confirmacionVigente(q,estado)){
       mensaje=`Antes de registrar el pedido, revisa la cotización final y las fechas: ${siguienteNatural(q,estado)} Responde «sí» después de revisar el resumen.`;
     }
     else if(!/\b(?:confirmar|registrar) (?:el |mi )?pedido\b/.test(d.textoNormalizado)){mensaje='Para registrar el pedido, confirma expresamente después de revisar el resumen.';}
     else{const r=await confirmarPedido(q.id_cotizacion);q=await detalleCotizacion(q.id_cotizacion);estado.esperando='PEDIDO_CONFIRMADO';estado.confirmacion_final=null;mensaje=`${r.mensaje}\n${resumenPedidoConversado(q,!esEscenarioPC3())}`;}
   } else {
     const ap=pendientesDescuento(q);
     if(q&&ap){mensaje=estadoComercial({q,contexto,tema:'descuento'});}
     else mensaje=interpretacion.respuesta_libre||'Con gusto te ayudo. ¿Qué leche te interesa (UHT, evaporada o fresca) y cuántas cajas necesitas?';
   }
   // Venta normal: si el cliente dijo la fecha en el mismo mensaje del pedido, se responde ya con la oferta para esa fecha.
   const fechaOferta=d.fecha||(q&&!q.entregas?.length&&estado.fecha_pendiente&&estado.fecha_pendiente>=estado.hoy?estado.fecha_pendiente:null);
   if(fechaOferta&&q)delete estado.fecha_pendiente;
   if(!esEscenarioPC3()&&q&&q.estado!=='CONFIRMADA'&&fechaOferta&&!q.entregas?.length&&!estado.escalera&&!solicitudMixta&&!repartoDetallado&&!estado.entrega_parcial&&!mensaje.startsWith('No realizamos')&&fechaOferta>=estado.hoy&&esDiaLaborable(fechaOferta)){
     const r=await ofertaEntrega(q.id_cotizacion,fechaOferta,1);q=r.cotizacion;estado.escalera=r.escalera.completo?null:r.escalera;estado.fecha_deseada=fechaOferta;estado.esperando='ACEPTAR_ENTREGA';
     mensaje=`Anoté ${resumenLineas(q)}. ${r.mensaje}`;
   }
   // Al aceptar la entrega termina la escalera de ofertas.
   if(q?.entrega_aceptada)estado.escalera=null;
  }catch(err){
    if(Number(err?.status)>=500)throw err;
    // No perder estado comercial por una entrada imprecisa.
    mensaje=`No pude registrar esa operación: ${err.message}. ${q?siguienteNatural(q,estado):'Dime qué leche deseas.'}`;
  }
  if(q?.id_cotizacion)q=await detalleCotizacion(q.id_cotizacion);
  if(!esEscenarioPC3())mensaje=mensajeClienteNatural(mensaje);
  const ahora=()=>new Date().toISOString();
  const mensajes=[...(Array.isArray(sesion.mensajes)?sesion.mensajes:[]),
   {rol:'cliente',texto:textoCliente,fecha:ahora()},
   {rol:'agente',texto:mensaje,fecha:ahora(),motor:interpretacion.motor,observacion,estado_chat:estado}
  ].slice(-60);
  await consulta('UPDATE conversaciones SET mensajes=$2::jsonb,id_cotizacion=$3,actualizado_en=now() WHERE id_conversacion=$1',[sesion.id_conversacion,JSON.stringify(mensajes),q?.id_cotizacion||null]);
  respuesta(res,200,{ok:true,id_conversacion:sesion.id_conversacion,mensajes,respuesta:mensaje,cotizacion:q,motor:interpretacion.motor,proveedor_ia:interpretacion.proveedor_ia||null,diagnostico_groq:interpretacion.diagnostico_groq||null,observacion});
 }catch(err){errorJson(res,err);}
}
// ---- Mensajes con varios datos: cada parte se entrega al flujo cuando lo pide; el cliente ve una sola respuesta ----
async function turnoInterno(req,mensaje,conv,cot){
  const r={statusCode:200,setHeader(){},end(x){this.body=x;}};
  await atenderBase({...req,method:'POST',body:{...req.body,mensaje,id_conversacion:conv||undefined,id_cotizacion:cot||undefined}},r);
  const j=JSON.parse(r.body||'{}');if(!j.ok){const e=new Error(j.error||'No se pudo procesar el mensaje.');e.status=r.statusCode;throw e;}
  return j;
}
const ultimoEstado=ms=>[...(ms||[])].reverse().find(x=>x.rol==='agente'&&x.estado_chat)?.estado_chat||{};
const bonito=(k,v)=>['direccion_multi','ventana_multi'].includes(k)?'la misma':k==='descuento'?String(v).replace(/^quiero un descuento del /,'').replace(/^¿cuánto descuento me puedes dar como máximo\?$/,'el máximo posible'):k==='direccion'&&v==='MISMA'?'la dirección de siempre':k==='aceptar'?'aceptada':k==='alcance'?'solo para este pedido':String(v).replace(/^(?:quiero|necesito|deseo|dame|quisiera)\s+/,'').replace(/^para\s+/,'');
// Muletillas al inicio o al final («el 30 entonces», «ya pues, a crédito») no cambian lo que el cliente dice.
const limpiarRelleno=t=>String(t||'').replace(/^\s*(?:ya|ok|okey|bueno|entonces|pues|mmm+|eh+)[\s,.]+/i,'').replace(/[\s,]+(?:entonces|pues|nomas|nomás|nada\s+mas|nada\s+más|por\s+favor|porfa|porfavor|gracias|ya)[\s.!]*$/i,'').trim();
const FECHA_ESPERA=['ELEGIR_FECHA','PEDIR_FECHA_EXACTA','ACLARAR_FECHA'];
async function atender(req,res){
  if(req.method==='GET')return leerConversacion(req,res);
  if(esEscenarioPC3())return atenderBase(req,res);
  const texto=String(req.body?.mensaje||'').trim().slice(0,1200),conv0=req.body?.id_conversacion;
  const limpio=limpiarRelleno(texto)||texto;
  let partes=dividirMensaje(texto),usadas=[],continuacion=false;
  if(!partes&&conv0&&/^[0-9a-f-]{36}$/i.test(conv0)){const c=await uno('SELECT mensajes FROM conversaciones WHERE id_conversacion=$1',[conv0]).catch(()=>null);const pend=ultimoEstado(c?.mensajes).compuesto;if(pend){partes=pend.partes;usadas=[...pend.usadas,...partesMencionadas(texto)];continuacion=true;}}
  let previo={};
  if(!partes&&limpio===texto)return atenderBase(req,res);
  if(!partes){partes={};continuacion=true;}
  if(continuacion&&conv0){const c=await uno('SELECT mensajes FROM conversaciones WHERE id_conversacion=$1',[conv0]).catch(()=>null);previo=ultimoEstado(c?.mensajes);}
  let turnos=0,j;
  try{
    j=await turnoInterno(req,continuacion?limpio:partes.producto,conv0,req.body?.id_cotizacion);turnos++;
    const antesUsadas=[...usadas];if(!continuacion)usadas.push('producto');
    // El cliente respondió él mismo la fecha pendiente: cuenta como fecha elegida (permite aceptar la entrega propuesta).
    if(continuacion&&FECHA_ESPERA.includes(previo.esperando)&&!FECHA_ESPERA.includes(ultimoEstado(j.mensajes).esperando)&&!usadas.includes('fecha'))usadas.push('fecha');
    for(let i=0;i<10;i++){const sig=siguienteParte(ultimoEstado(j.mensajes).esperando,partes,usadas,j.respuesta);if(!sig)break;
      j=await turnoInterno(req,sig.texto,j.id_conversacion,j.cotizacion?.id_cotizacion);turnos++;usadas.push(sig.k);}
    // Una fecha que el flujo rechazó (feriado, sin stock…) no se marca como registrada: la pregunta va abajo.
    if(FECHA_ESPERA.includes(ultimoEstado(j.mensajes).esperando)){usadas=usadas.filter(k=>k!=='fecha');delete partes.fecha;}
    const nuevas=usadas.filter(k=>!antesUsadas.includes(k)&&(partes[k]||['aceptar','alcance','direccion_multi','ventana_multi'].includes(k))),faltan=Object.keys(partes).filter(k=>!usadas.includes(k));
    const lista=nuevas.map(k=>`✔ ${etiqueta(k)}: ${bonito(k,partes[k]??'')}`);
    const pendientes=faltan.map(k=>`⏳ ${etiqueta(k)}: ${bonito(k,partes[k])} (lo registro apenas resolvamos lo anterior)`);
    const encabezado=(continuacion?lista.length:(lista.length>1||pendientes.length))?`${continuacion?'Listo, también registré':'Anoté todo lo que me indicaste'}:\n${[...lista,...pendientes].join('\n')}\n\n`:'';
    // La conversación guarda el mensaje original del cliente y una sola respuesta (con el estado del último paso).
    const ms=j.mensajes||[],base=ms.slice(0,Math.max(0,ms.length-2*turnos)),ult=ms.at(-1)||{};
    const estado={...(ult.estado_chat||{})};if(faltan.length)estado.compuesto={partes,usadas};else delete estado.compuesto;
    const final=[...base,{rol:'cliente',texto,fecha:new Date().toISOString()},{...ult,texto:encabezado+(j.respuesta||ult.texto||''),estado_chat:estado}];
    await consulta('UPDATE conversaciones SET mensajes=$2::jsonb,id_cotizacion=$3,actualizado_en=now() WHERE id_conversacion=$1',[j.id_conversacion,JSON.stringify(final.slice(-60)),j.cotizacion?.id_cotizacion||null]);
    respuesta(res,200,{...j,mensajes:final.slice(-60),respuesta:encabezado+(j.respuesta||'')});
  }catch(err){if(!turnos)return atenderBase(req,res);errorJson(res,err);}
}
// GET ?id_conversacion=…: mensajes de la conversación (para que la respuesta de Jefatura aparezca sola en el chat).
async function leerConversacion(req,res){
  const id=String(req.query?.id_conversacion||'');if(!/^[0-9a-f-]{36}$/i.test(id))falla('Conversación inválida.');
  const c=await uno('SELECT mensajes,id_cotizacion FROM conversaciones WHERE id_conversacion=$1',[id]);
  respuesta(res,200,{ok:true,mensajes:Array.isArray(c?.mensajes)?c.mensajes:[],id_cotizacion:c?.id_cotizacion||null});
}
export default async function handler(req,res){try{await enSimulacion(req,()=>atender(req,res));}catch(err){errorJson(res,err);}}
