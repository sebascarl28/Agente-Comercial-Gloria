// Indicadores gerenciales de Finanzas (funciones puras, sin acceso a datos): DSO, margen por producto y control de proveedores. Los importes de entrada ya vienen en soles, salvo los marcados «_cent».
const r2=n=>Math.round((Number(n)||0)*100)/100;
const DIA_MS=864e5;
const ms=iso=>Date.parse(String(iso||'').slice(0,19)+'Z');

// DSO = cuentas por cobrar abiertas / ventas facturadas en la ventana × días de la ventana. La ventana es de 30 días, o los que lleva la simulación si son menos.
// facturas: [{ahora_sim|fecha,total}] con IGV, como la cuenta por cobrar. cxc: [{saldo}].
export function dsoCobranza({facturas=[],cxc=[],ahora,inicio=null,ventana=30}){
  const t=ms(ahora),dias=Math.max(1,Math.min(ventana,inicio?Math.ceil((t-ms(inicio))/DIA_MS):ventana)),desde=t-dias*DIA_MS;
  const saldo=r2(cxc.reduce((s,c)=>s+Number(c.saldo||0),0));
  const facturado=r2(facturas.filter(f=>ms(f.ahora_sim||f.fecha)>=desde&&ms(f.ahora_sim||f.fecha)<=t).reduce((s,f)=>s+Number(f.total||0),0));
  return {dso:facturado>0?Math.round(saldo/facturado*dias*10)/10:null,dias_ventana:dias,saldo_cxc:saldo,facturado_ventana:facturado};
}

// Control de la cuenta 42 contra la lista de cuentas por pagar. El libro de proveedores son las compras de insumos y de leche menos sus pagos
// (sin el portafolio de apertura ni los devengos de la operación). Los pagos de anticipo sin factura aún no tienen cuenta por pagar: bajan el 42 antes de que nazca la deuda.
export function conciliarProveedores({ledger_cent,cxp_saldo_cent,anticipos_cent}){
  const esperado=cxp_saldo_cent-anticipos_cent,dif=ledger_cent-esperado;
  return {ledger_cent,cxp_saldo_cent,anticipos_cent,esperado_cent:esperado,diferencia_cent:dif,cuadra:Math.abs(dif)<=1};
}

// Kardex valorizado contra el movimiento de la cuenta 25 (compras al facturar, consumo al terminar la OP, más el ajuste VARC).
// movs: [{tipo:'ENTRADA'|'SALIDA',ref,valor_cent}] del kardex sin el saldo inicial. facturadas/producidas: referencias (OC / OP) que ya tienen asiento.
// Lo que el kardex ya movió y el libro todavía no (OC recibida sin factura, OP en curso) es una partida conciliatoria, no un error.
export function conciliarKardex25({movs=[],facturadas=new Set(),producidas=new Set(),libro_cent=0,compras_previas_cent=0,compras_previas_n=0}){
  const sum=f=>movs.filter(f).reduce((s,m)=>s+m.valor_cent,0);
  const kardex_cent=sum(m=>m.tipo==='ENTRADA')-sum(m=>m.tipo==='SALIDA')+sum(m=>m.tipo==='AJUSTE');
  const entradas_sin_factura_cent=sum(m=>m.tipo==='ENTRADA'&&!facturadas.has(m.ref));
  const salidas_sin_asiento_cent=sum(m=>m.tipo==='SALIDA'&&!producidas.has(m.ref));
  const esperado_cent=kardex_cent-entradas_sin_factura_cent+salidas_sin_asiento_cent;
  const diferencia_cent=libro_cent-esperado_cent,base=sum(m=>m.tipo==='ENTRADA')||1;
  return {compras_previas_cent,compras_previas_n,kardex_cent,entradas_sin_factura_cent,salidas_sin_asiento_cent,esperado_cent,libro_cent,diferencia_cent,cuadra:Math.abs(diferencia_cent)<=Math.max(100,Math.round(base*0.005))};
}

// Margen bruto por producto (a costo estándar) y puente de la utilidad bruta a precio de lista hasta la utilidad bruta real.
// lineas: líneas de economiaPedido {id_producto,nombre,cajas,precio,precio_lista,bruta,descuento,neta,costo}. variacion_costo: variación de precio de insumos (kardex), en soles; positivo = costó más que el estándar.
export function margenPorProducto(lineas=[],{variacion_costo=0}={}){
  const m=new Map();
  for(const l of lineas){
    if(!(l.cajas>0))continue;
    const a=m.get(l.id_producto)||{id_producto:l.id_producto,nombre:l.nombre,cajas:0,lista:0,precio:0,descuento:0,ventas:0,costo:0};
    const lista=Number(l.precio_lista||l.precio||0)*l.cajas;
    a.cajas+=l.cajas;a.lista+=lista;a.precio+=l.bruta-lista;a.descuento+=l.descuento;a.ventas+=l.neta;a.costo+=l.costo;m.set(l.id_producto,a);
  }
  const filas=[...m.values()].map(a=>({...a,lista:r2(a.lista),precio:r2(a.precio),descuento:r2(a.descuento),ventas:r2(a.ventas),costo:r2(a.costo),utilidad:r2(a.ventas-a.costo),margen_pct:a.ventas?Math.round(1000*(a.ventas-a.costo)/a.ventas)/10:0})).sort((x,y)=>y.ventas-x.ventas);
  const sum=k=>r2(filas.reduce((s,f)=>s+f[k],0));
  const ventas=sum('ventas'),costo=sum('costo'),lista=sum('lista'),precio=sum('precio'),descuento=sum('descuento');
  const ubLista=r2(lista-costo),ubReal=r2(ventas-costo-variacion_costo);
  return {filas,total:{cajas:sum('cajas'),ventas,costo,utilidad:r2(ventas-costo),margen_pct:ventas?Math.round(1000*(ventas-costo)/ventas)/10:0},
    puente:{inicio:ubLista,pasos:[{t:'Precio negociado distinto de la lista',v:precio},{t:'Descuentos otorgados',v:-descuento},{t:'Variación de precio de insumos (kardex)',v:-r2(variacion_costo)}],fin:ubReal,
      cuadra:Math.abs(ubLista+precio-descuento-variacion_costo-ubReal)<0.01}};
}
