export function totalCompraCent(cantidad,precioCent){
 const base=cantidad*precioCent;return base+Math.round(base*18/100);
}
export function validarFacturaCompra(oc,{cantidad,monto,referencia}){
 if(oc.estado!=='RECIBIDA')throw Error('Primero registra la recepción conforme de los insumos.');
 if(!Number.isInteger(cantidad)||cantidad!==oc.cantidad||cantidad!==oc.cantidad_recibida)throw Error('La cantidad de factura debe coincidir con la orden y la recepción.');
 if(!Number.isFinite(monto)||Math.abs(monto*100-Math.round(monto*100))>0.000001||Math.round(monto*100)!==totalCompraCent(oc.cantidad,oc.precio_cent))throw Error('El total de la factura (IGV incluido) no coincide con la orden.');
 if(typeof referencia!=='string'||!referencia.trim()||referencia.trim().length>80)throw Error('Indica la referencia de factura.');
 return totalCompraCent(oc.cantidad,oc.precio_cent);
}
