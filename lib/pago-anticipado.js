// Política académica: anticipo negociado en porcentaje entero, 1–100. 100 = contado anticipado.
// El monto se calcula sobre el total con IGV. El dinero se representa en céntimos para no duplicar redondeos.
export function porcentajeAnticipo(valor){
 if(valor===null||valor===undefined||!['number','string'].includes(typeof valor)||String(valor).trim()==='')throw Error('Indica qué porcentaje de adelanto deseas (1 a 100 %).');
 const n=Number(valor);if(!Number.isInteger(n)||n<1||n>100)throw Error('El adelanto debe ser un porcentaje entero entre 1 y 100 %.');return n;
}
export const centimos=n=>Math.round(Number(n)*100);
export const soles=n=>n/100;
export const montoAnticipo=(total,pct)=>soles(Math.round(centimos(total)*porcentajeAnticipo(pct)/100));
export function interpretarAnticipo(texto,esperando){
 const m=String(texto||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
 const tema=/\b(?:anticip\w*|adelant\w*)\b/.test(m)||/\b(?:contado|pago|pagar)\b.*\b(?:antes del despacho|antes de la entrega|por adelantado)\b/.test(m);
 const pctSolo=esperando==='PEDIR_ANTICIPO'&&/^\s*\d+(?:[.,]\d+)?\s*(?:%|por\s*ciento)?[.!]?$/.test(m);
 if(!tema&&!pctSolo){if(esperando==='PEDIR_ANTICIPO'&&/^[+−-]\s*\d/.test(m))return {tipo:'aclarar'};return null;}
 if(/[?¿]/.test(m)||/\b(?:no|sin|quizas|tal vez|podria|si pago|si adelanto)\b/.test(m)||/\b(?:descuento|rebaja)\b/.test(m))return {tipo:'consulta'};
 if(/\b(?:o|siempre que|a condicion de|si me|si nos|si aceptan|dependiendo|en caso de)\b/.test(m))return {tipo:'aclarar'};
 if(/[-+−]\s*\d/.test(m))return {tipo:'aclarar'};
 const ns=[...m.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(?:%|por\s*ciento\b)/g)].map(x=>Number(x[1].replace(',','.')));
 if(ns.length===2&&/\b(?:saldo|resto|restante)\b/.test(m)&&/\b(?:anticipo|adelanto)\b/.test(m)&&ns[0]+ns[1]===100&&/\b(?:anticip\w*|adelant\w*)\b[^%]*%[^%]*\b(?:saldo|resto|restante)\b/.test(m))return {tipo:'anticipo',pct:ns[0]};
 if(ns.length>1)return {tipo:'aclarar'};
 if(ns.length===1)return {tipo:'anticipo',pct:ns[0]};
 if(pctSolo)return {tipo:'anticipo',pct:Number(m.match(/\d+(?:[.,]\d+)?/)[0].replace(',','.'))};
 if(/\b(?:contado anticipado|contado por adelantado|pago total anticipado|pagar todo por adelantado|pago completo antes del despacho|contado antes del despacho|contado antes de la entrega)\b/.test(m))return {tipo:'anticipo',pct:100};
 return {tipo:'anticipo',pct:null};
}
export function estadoAnticipo(pedido,d){
 const anticipos=(d.bitacora||[]).filter(e=>e.detalle?.tipo==='ANTICIPO_VALIDADO').map(e=>e.detalle);
 const cobrado=soles(anticipos.reduce((n,e)=>n+centimos(e.monto),0));
 const pct=pedido.forma_pago==='ANTICIPO'?Number(pedido.porcentaje_anticipo??40):0;
 const requerido=pct?(pedido.monto_anticipo!=null?Number(pedido.monto_anticipo):montoAnticipo(pedido.total,pct)):0;
 const pendiente=soles(Math.max(0,centimos(requerido)-centimos(cobrado)));
 return {porcentaje:pct,requerido,validado:cobrado,pendiente,liberado:pendiente===0,anticipos};
}
export function referenciaPago(v){
 const ref=String(v||'').trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9._/-]{2,79}$/.test(ref))throw Error('Indica una referencia de operación de 3 a 80 caracteres (letras, números, guion, punto o barra).');
 return ref;
}
