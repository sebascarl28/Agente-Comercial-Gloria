// Mensajes con varios datos a la vez («quiero 400 cajas de leche entera para el 30 de 2 a 3 pm a la misma
// dirección, con descuento del 10 y a crédito»). Se separan en partes y cada parte se entrega al flujo comercial
// cuando este la pide; solo se pregunta al cliente lo que de verdad queda en duda.
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const MESES='enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre';
const DIAS='lunes|martes|miercoles|jueves|viernes|sabado|domingo';
const PATRONES={
  ventana:/\b(?:de|entre|desde)\s+(?:las\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.?\s?m\.?|p\.?\s?m\.?|h|hrs|horas)?\s*(?:a|y|-|hasta)\s*(?:las\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.?\s?m\.?|p\.?\s?m\.?|h|hrs|horas)?(?:\s+de\s+la\s+(?:manana|tarde))?/,
  descuento:/\b(?:con\s+)?(?:un\s+)?descuento\s+(?:del?\s+)?(\d{1,2}(?:[.,]\d+)?)\s*(?:%|por\s*ciento)?|\b(\d{1,2}(?:[.,]\d+)?)\s*(?:%|por\s*ciento)\s+de\s+descuento/,
  descuento_max:/\b(?:con\s+)?(?:el\s+)?(?:maximo|mayor|mejor)\s+descuento(?:\s+posible)?|\bcon\s+(?:algun|un)\s+descuento\b/,
  anticipo:/\b(?:con\s+)?(?:un\s+)?(?:adelanto|anticipo)\s+(?:del?\s+)?(\d{1,2})\s*(?:%|por\s*ciento)?/,
  pago:/\b(?:a|al|con|por|en)\s+(?:mi\s+|la\s+)?(?:linea\s+de\s+)?credito\b|\b(?:al\s+)?contado\b|\bcontra\s*entrega\b/,
  direccion_misma:/\b(?:a|en|para)?\s*(?:la\s+)?(?:misma\s+direccion(?:\s+de\s+siempre)?|direccion\s+(?:de\s+siempre|habitual|registrada|principal|de\s+la\s+vez\s+pasada)|(?:a\s+)?la\s+de\s+siempre|al\s+mismo\s+(?:local|lugar|almacen)(?:\s+de\s+siempre)?)\b/,
  direccion_nueva:/\b(?:a|en|para)\s+(?:la\s+)?(?:direccion\s+)?((?:av|avenida|jr|jiron|calle|ca|psje|pasaje|mz|urb)\.?\s+[^,]+(?:,\s*[a-z ]{3,30})?)/,
  fecha:new RegExp(`\\b(?:para\\s+)?(?:el\\s+)?(?:dia\\s+)?(?:(?:${DIAS})\\s+)?(?:\\d{1,2}(?:\\s+de\\s+(?:${MESES}))?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)(?=\\s|,|\\.|$)|\\b(?:para\\s+)?(?:pasado\\s+manana|manana|hoy|el\\s+(?:${DIAS})(?:\\s+(?:que\\s+viene|proximo|de\\s+la\\s+proxima\\s+semana))?)\\b`)
};
// Partes reconocidas: {producto, fecha, ventana, direccion, pago, anticipo, descuento}. null si no es compuesto.
export function dividirMensaje(texto){
  let t=norm(texto).replace(/\s+/g,' ').trim();const p={};
  const sacar=(k,re,fn=m=>m[0])=>{const m=t.match(re);if(!m)return;p[k]=fn(m);t=(t.slice(0,m.index)+' , '+t.slice(m.index+m[0].length)).replace(/\s+/g,' ');};
  sacar('ventana',PATRONES.ventana,m=>m[0].replace(/^(?:de|entre|desde)\s+/,'de ').replace(/\s+y\s+/,' a '));
  sacar('descuento',PATRONES.descuento,m=>`quiero un descuento del ${(m[1]||m[2]).replace(',','.')}%`);
  if(!p.descuento)sacar('descuento',PATRONES.descuento_max,()=>'¿cuánto descuento me puedes dar como máximo?');
  sacar('anticipo',PATRONES.anticipo,m=>`con adelanto del ${m[1]}%`);
  if(!p.anticipo)sacar('pago',PATRONES.pago,m=>/credito/.test(m[0])?'a crédito':/contado/.test(m[0])?'al contado':'contra entrega');
  sacar('direccion',PATRONES.direccion_misma,()=>'MISMA');
  if(!p.direccion)sacar('direccion',PATRONES.direccion_nueva,m=>m[1].trim());
  // La cantidad del producto no debe confundirse con una fecha: se toma la fecha solo con «para el / el día / mes / día de semana».
  const conCajas=/\b\d+\s*(?:cajas?|cj|unidades)\b/.test(t)||/\b(?:uht|entera|evaporad\w*|fresc\w*)\b/.test(t);
  const m=t.match(new RegExp(`\\b(?:para\\s+el|el\\s+dia|para\\s+el\\s+dia|para)\\s+(?:(?:${DIAS})\\s+)?\\d{1,2}(?:\\s+de\\s+(?:${MESES}))?\\b|\\b\\d{1,2}\\s+de\\s+(?:${MESES})\\b|\\b(?:para\\s+)?(?:pasado\\s+manana|manana|hoy)\\b|\\b(?:para\\s+)?el\\s+(?:${DIAS})(?:\\s+(?:que\\s+viene|proximo))?\\b`));
  if(m){p.fecha=m[0].replace(/^para\s+/,'para ');t=(t.slice(0,m.index)+' , '+t.slice(m.index+m[0].length));}
  const resto=t.replace(/[ ,]+/g,' ').replace(/\b(?:y|e|con|a|al|por favor|porfa|gracias)\b\s*$/g,'').trim();
  if(conCajas&&/\d/.test(resto))p.producto=resto.replace(/\s+(?:y|con|a)$/,'').trim();
  const otros=['ventana','descuento','anticipo','pago','direccion'].filter(k=>p[k]);
  // Compuesto: hay leche y cantidad + al menos un dato que el primer paso no procesa (horario, dirección, pago o descuento).
  if(!p.producto||!otros.length)return null;
  return p;
}
const ETIQUETA={producto:'Producto y cantidad',fecha:'Fecha de entrega',aceptar:'Entrega propuesta',pago:'Forma de pago',anticipo:'Adelanto',direccion:'Dirección',ventana:'Horario de recepción',alcance:'Alcance del horario',direccion_multi:'Dirección para todas las entregas',ventana_multi:'Horario para todas las entregas',descuento:'Descuento solicitado'};
export const etiqueta=k=>ETIQUETA[k]||k;
// Qué parte del mensaje responde a la pregunta que hizo el flujo. null = el cliente debe decidir (se detiene).
export function siguienteParte(esperando,partes,usadas,ultimaRespuesta){
  const libre=k=>partes[k]&&!usadas.includes(k);
  const r=norm(ultimaRespuesta);
  switch(esperando){
    case 'ELEGIR_FECHA':case 'ACLARAR_FECHA':return libre('fecha')?{k:'fecha',texto:partes.fecha}:null;
    case 'ACEPTAR_ENTREGA':
      // Se acepta solo si la propuesta entrega todo en la fecha pedida (sin alternativas ni repartos).
      if(usadas.includes('fecha')&&!usadas.includes('aceptar')&&/podemos entregarte las \d+ cajas el /.test(r)&&!/\b(?:a\)|b\)|opcion|alternativa|resto|primera entrega|segunda entrega|parcial)\b/.test(r))return {k:'aceptar',texto:'sí'};
      return null;
    case 'ELEGIR_PAGO':return libre('anticipo')?{k:'anticipo',texto:partes.anticipo}:libre('pago')?{k:'pago',texto:partes.pago}:null;
    case 'PEDIR_ANTICIPO':return libre('anticipo')?{k:'anticipo',texto:partes.anticipo}:null;
    case 'CONFIRMAR_DIRECCION':if(!libre('direccion'))return null;return {k:'direccion',texto:partes.direccion==='MISMA'?'sí':partes.direccion};
    // Varias entregas: si el cliente dijo «la misma dirección» / un solo horario, vale para todas.
    case 'DIRECCION_MULTI':return usadas.includes('direccion')&&partes.direccion==='MISMA'&&!usadas.includes('direccion_multi')?{k:'direccion_multi',texto:'para todas'}:null;
    case 'VENTANA_MULTI':return usadas.includes('ventana')&&!usadas.includes('ventana_multi')?{k:'ventana_multi',texto:'sí, para todas'}:null;
    case 'PEDIR_DIRECCION':return libre('direccion')&&partes.direccion!=='MISMA'?{k:'direccion',texto:partes.direccion}:null;
    case 'PEDIR_VENTANA':case 'CONFIRMAR_VENTANA':case 'VENTANA_FECHA':return libre('ventana')?{k:'ventana',texto:partes.ventana}:null;
    case 'ALCANCE_VENTANA':return usadas.includes('ventana')&&!usadas.includes('alcance')?{k:'alcance',texto:'solo para este pedido'}:null;
    case 'CONFIRMAR_PEDIDO':case 'PEDIR_DESCUENTO':case 'DESCUENTO_OPCIONAL':return libre('descuento')?{k:'descuento',texto:partes.descuento}:null;
    default:return null;
  }
}
// Datos que el cliente vuelve a decir en un mensaje posterior: lo último que dice reemplaza lo pendiente.
export function partesMencionadas(texto){
  const t=norm(texto),k=[];
  if(PATRONES.ventana.test(t))k.push('ventana');
  if(PATRONES.descuento.test(t)||PATRONES.descuento_max.test(t)||/\b\d{1,2}(?:[.,]\d+)?\s*%/.test(t))k.push('descuento');
  if(PATRONES.anticipo.test(t))k.push('anticipo');
  if(PATRONES.pago.test(t))k.push('pago');
  if(PATRONES.direccion_misma.test(t)||PATRONES.direccion_nueva.test(t))k.push('direccion');
  return k;
}
