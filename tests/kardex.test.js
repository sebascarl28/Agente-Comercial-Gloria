import test from 'node:test';
import assert from 'node:assert/strict';
import {kardex,inventario} from '../public/abas-modelo.js';
import {htmlKardex} from '../public/abas-ui.js';

const base={inicio:'2026-12-15T00:00:00',ops:[{id_plan:'P1',id_producto:'PRD-002',cajas:100,inicio:'2026-12-15T10:00:00'}],
  ocs:[{id_oc:'OC1',insumo:'INS-LATA',recibida_sim:'2026-12-15T06:00:00',creada_sim:'2026-12-14T00:00:00',conformes:15000,precio_cent:25,proveedor:'Empaques del Sur'}],cisternas:[]};
const AHORA='2026-12-15T23:00:00';

test('kardex: entradas al precio de la OC y salidas a costo promedio ponderado',()=>{
  const k=kardex(base,AHORA)['INS-LATA'];
  assert.deepEqual(k.movimientos.map(m=>m.tipo),['INICIAL','ENTRADA','SALIDA']);
  const [ini,ent,sal]=k.movimientos;
  assert.equal(ini.valor,5580);assert.equal(ent.cu,0.25);assert.equal(ent.valor,3750);
  assert.equal(ent.cpp,Math.round(9330/33000*10000)/10000);
  assert.equal(sal.cu,ent.cpp);
  assert.equal(k.saldo_valor,Math.round((9330-sal.valor)*100)/100);
});
test('kardex: las cantidades coinciden con el inventario en unidades',()=>{
  const inv=inventario(base,AHORA),K=kardex(base,AHORA);
  for(const k of Object.keys(K))assert.equal(K[k].saldo_cant,inv[k].stock,k);
});
test('kardex: respeta el reloj simulado (la entrada aún no llega)',()=>{
  const k=kardex(base,'2026-12-15T06:30:00')['INS-LATA'];
  assert.ok(!k.movimientos.some(m=>m.tipo==='ENTRADA'));
});
test('kardex: se dibuja sin undefined/NaN',()=>{
  const h={esc:x=>String(x??'')};
  const t=htmlKardex({kardex:kardex(base,AHORA)},h);
  assert.match(t,/Kardex valorizado/);assert.match(t,/Empaques del Sur/);assert.doesNotMatch(t,/undefined|NaN/);
});

test('El ajuste manual entra al kardex al costo promedio y la conciliación con la cuenta 25 lo incluye',async()=>{
  const {kardex}=await import('../public/abas-modelo.js');
  const {conciliarKardex25}=await import('../public/fin-indicadores.js');
  const k=kardex({inicio:'2026-12-01T00:00:00',ops:[],ocs:[],ajustes:[{id:'AJ-001',insumo:'INS-LATA',cantidad:-200,motivo:'MERMA',sim:'2026-12-05T10:00:00'},{id:'X',insumo:'INS-LATA',cantidad:5000,sim:'2026-12-02T00:00:00'}]},'2026-12-10T00:00:00');
  const aj=k['INS-LATA'].movimientos.filter(m=>m.tipo==='AJUSTE');
  assert.equal(aj.length,1,'el ajuste de arranque de la simulación (sin motivo) no es un movimiento de almacén');
  assert.ok(aj[0].valor<0&&aj[0].cant===-200);
  assert.equal(k['INS-LATA'].saldo_cant,k['INS-LATA'].movimientos[0].cant-200);
  const c=conciliarKardex25({movs:[{tipo:'ENTRADA',ref:'OC-1',valor_cent:100000},{tipo:'SALIDA',ref:'OP-1',valor_cent:30000},{tipo:'AJUSTE',ref:'AJ-001',valor_cent:-5000}],facturadas:new Set(['OC-1']),producidas:new Set(['OP-1']),libro_cent:65000});
  assert.equal(c.esperado_cent,65000);assert.ok(c.cuadra);
  assert.equal(conciliarKardex25({movs:[{tipo:'ENTRADA',ref:'OC-2',valor_cent:80000}],libro_cent:0}).entradas_sin_factura_cent,80000);
  assert.equal(conciliarKardex25({movs:[{tipo:'ENTRADA',ref:'OC-1',valor_cent:100000}],facturadas:new Set(['OC-1']),libro_cent:90000}).cuadra,false);
});
