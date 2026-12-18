// Modelo contable: partida doble, plan de 2 dígitos, asientos por evento y balance de comprobación.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,validarAsiento,asientoVenta,asientoCobro,asientoCompra,asientoLiquidacionLeche,asientoPagoProveedor,asientoApertura,balanceComprobacion,libroMayor,asientoProduccion,asientoCostoVenta,asientoMerma,asientoServicio,reverso,estadosFinancieros,proyectarCaja} from '../public/conta-modelo.js';

test('Plan de cuentas: todas las cuentas son de 2 dígitos y no se repiten',()=>{
  assert.ok(PLAN.every(p=>/^\d{2}$/.test(p.c)));assert.equal(new Set(PLAN.map(p=>p.c)).size,PLAN.length);
});
test('Partida doble: debe = haber, cuentas del plan y una sola columna por línea',()=>{
  assert.ok(validarAsiento(asientoVenta({subtotal:10000,igv:1800,total:11800})));
  assert.throws(()=>validarAsiento([{cuenta:'10',debe_cent:100},{cuenta:'12',haber_cent:99}]),/no cuadra/);
  assert.throws(()=>validarAsiento([{cuenta:'101',debe_cent:100},{cuenta:'12',haber_cent:100}]),/no existe en el plan/);
  assert.throws(()=>validarAsiento([{cuenta:'10',debe_cent:100,haber_cent:100},{cuenta:'12',haber_cent:0}]),/solo al debe o solo al haber/);
  assert.throws(()=>validarAsiento([{cuenta:'10',debe_cent:10.5},{cuenta:'12',haber_cent:10.5}]),/enteros/);
  assert.throws(()=>validarAsiento([{cuenta:'10',debe_cent:100}]),/al menos dos líneas/);
});
test('Asientos por evento cuadran (venta, cobro, compra con y sin IGV, pago, apertura)',()=>{
  for(const l of [asientoVenta({subtotal:100000,igv:18000,total:118000}),asientoCobro({monto:5000}),asientoCompra({cuenta_inventario:'25',base:84746,igv:15254,total:100000}),
    asientoCompra({cuenta_inventario:'24',base:5000,igv:0,total:5000}),asientoLiquidacionLeche({total:4050000}),asientoPagoProveedor({monto:777}),
    asientoApertura({caja:45000000,cxc:900000000,inventario:500000000,deuda:600000000,cxp:450000000,patrimonio:4500000000})])assert.ok(validarAsiento(l));
  assert.throws(()=>asientoApertura({caja:1e12,cxc:0,inventario:0,deuda:0,cxp:0,patrimonio:1}),/negativo/);
});
test('Asientos de producción, costo de ventas, merma, servicios y reverso cuadran',()=>{
  const prod=asientoProduccion({md_leche:4100,md_otros:900,mod:300,cif:700});
  assert.ok(validarAsiento(prod));
  assert.equal(prod.find(l=>l.cuenta==='21').debe_cent,6000);assert.equal(prod.find(l=>l.cuenta==='79').haber_cent,1000,'MOD+CIF se absorben');
  const b=balanceComprobacion(prod);assert.equal(b.filas.filter(f=>['62','63','79'].includes(f.cuenta)).reduce((s,f)=>s+f.saldo_deudor_cent-f.saldo_acreedor_cent,0),0,'el gasto de MOD/CIF queda neutralizado por la 79');
  for(const l of [asientoCostoVenta({monto:500}),asientoMerma({monto:50}),asientoServicio({monto:70}),asientoServicio({monto:70,gasto:'69'}),reverso(asientoCostoVenta({monto:500}))])assert.ok(validarAsiento(l));
  assert.equal(reverso(asientoCostoVenta({monto:500})).find(l=>l.cuenta==='21').debe_cent,500);
});
test('Balance de comprobación y mayor: venta, cobro parcial y pago',()=>{
  const l=[...asientoVenta({subtotal:1000,igv:180,total:1180}),...asientoCobro({monto:500}),...asientoCompra({cuenta_inventario:'25',base:100,igv:18,total:118}),...asientoPagoProveedor({monto:118})];
  const b=balanceComprobacion(l);
  assert.ok(b.cuadra);assert.equal(b.filas.find(f=>f.cuenta==='12').saldo_deudor_cent,680);assert.equal(b.filas.find(f=>f.cuenta==='42').saldo_acreedor_cent,0);
  assert.equal(b.filas.find(f=>f.cuenta==='10').saldo_deudor_cent,500-118);assert.equal(b.filas.find(f=>f.cuenta==='70').saldo_acreedor_cent,1000);
  assert.deepEqual(libroMayor(l,'12').map(x=>x.saldo_cent),[1180,680]);
});

test('Estados financieros derivados del libro: cuadran y concilian entre sí',()=>{
  const L=[];let n=0;const as=(f,tipo,ls)=>{validarAsiento(ls);for(const l of ls)L.push({fecha_sim:f,tipo,debe_cent:0,haber_cent:0,...l});n++;};
  as('2026-01-01T00:00:00','APERTURA',asientoApertura({caja:100000,cxc:50000,inventario:20000,deuda:0,cxp:30000,patrimonio:210000}));
  as('2026-02-03T10:00:00','VENTA',asientoVenta({subtotal:100000,igv:18000,total:118000}));
  as('2026-02-04T10:00:00','COBRO',asientoCobro({monto:118000}));
  as('2026-02-05T10:00:00','GASTO_FIJO',[{cuenta:'62',debe_cent:20000},{cuenta:'10',haber_cent:20000}]);
  as('2026-02-06T10:00:00','DEPRECIACION',[{cuenta:'68',debe_cent:5000},{cuenta:'39',haber_cent:5000}]);
  as('2026-02-07T10:00:00','IMPUESTO',[{cuenta:'88',debe_cent:1000},{cuenta:'40',haber_cent:1000}]);
  const E=estadosFinancieros(L,{inicio:'2026-02-01T00:00:00',ahora:'2026-02-28T23:59:59'});
  assert.equal(E.resultados.ventas,100000);assert.equal(E.resultados.neta,100000-20000-5000-1000);
  assert.ok(E.balance.cuadra,'activo = pasivo + patrimonio');assert.ok(E.flujo.cuadra);assert.ok(E.patrimonio.cuadra);
  assert.equal(E.flujo.total_operacion,118000-20000);
});
test('Proyección de caja: usa vencimientos, trata lo vencido por pagar el primer día y alerta bajo la mínima',()=>{
  const p=proyectarCaja({saldo_cent:100000,hoy:'2026-12-15',horizonte:7,caja_minima_cent:20000,cxc:[{ref:'A',vencimiento:'2026-12-16',saldo_cent:10000},{ref:'V',vencimiento:'2026-12-01',saldo_cent:99999}],cxp:[{ref:'P',vencimiento:'2026-12-01',saldo_cent:70000},{ref:'Q',vencimiento:'2026-12-19',saldo_cent:30000}],fijos_dia_cent:1000});
  assert.equal(p.dias[0].salidas_cent,71000);assert.equal(p.vencido_por_cobrar_cent,99999);
  assert.ok(p.alerta);assert.equal(p.minimo.saldo_cent,p.dias.reduce((m,d)=>Math.min(m,d.saldo_cent),Infinity));
});
