// Reglas puras de cuentas por pagar: cotejo a tres vías (FIN-10), lote de pago con topes (FIN-11) y control de quién decide.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cotejarTresVias,armarLotePago,validarQuienDecide,parametrosEfectivos,validarParametro,rechazarDecisionIA,proveedorRequiereJefatura} from '../lib/cxp-reglas.js';

const P=parametrosEfectivos();
const oc={precio_unitario:28,cantidad:100};
test('Cotejo: facturar más de lo recibido o a otro precio es INCIDENCIA; lo conforme se aprueba',()=>{
  const r=cotejarTresVias({oc,recibido:90,factura:{cantidad:100,precio_unitario:28}},P);
  assert.equal(r.resultado,'INCIDENCIA');assert.equal(r.diferencias[0].cantidad,10);assert.equal(r.diferencias[0].importe,280);
  assert.equal(cotejarTresVias({oc,recibido:90,factura:{cantidad:90,precio_unitario:28}},P).resultado,'APROBADA');
  assert.equal(cotejarTresVias({oc,recibido:100,factura:{cantidad:100,precio_unitario:30}},P).diferencias[0].tipo,'PRECIO_DISTINTO');
  assert.equal(cotejarTresVias({oc,recibido:100,factura:{cantidad:101,precio_unitario:28}},{...P,cotejo_tolerancia_cantidad:1}).resultado,'APROBADA','la tolerancia es un parámetro');
});
const cuentas=(...m)=>m.map((monto,i)=>({id:'CXP-'+i,id_proveedor:'P1',numero:'CXP-'+i,saldo:monto,vencimiento:'2026-12-15'}));
const provs=[{id:'P1',estado:'ACTIVO',cuenta_verificada:true}];
test('Lote: el agente autoriza hasta su tope; lo que lo excede escala a la Jefatura',()=>{
  const l=armarLotePago({cuentas:cuentas(12000,9000,500),proveedores:provs,hoy:'2026-12-15',caja_disponible:100000},P);
  assert.deepEqual(l.autorizar.map(x=>x.monto),[12000,500].length?[12000,500]:[]);
  assert.equal(l.escalar.length,1);assert.match(l.escalar[0].motivos.join(' '),/tope del agente/);
});
test('Lote: sin caja suficiente o sin saber la caja nada se autoriza; proveedor sin verificar escala',()=>{
  assert.equal(armarLotePago({cuentas:cuentas(5000),proveedores:provs,hoy:'2026-12-15',caja_disponible:null},P).autorizar.length,0);
  assert.equal(armarLotePago({cuentas:cuentas(5000),proveedores:provs,hoy:'2026-12-15',caja_disponible:1000},P).escalar.length,1);
  assert.equal(armarLotePago({cuentas:cuentas(5000),proveedores:[{...provs[0],cuenta_verificada:false}],hoy:'2026-12-15',caja_disponible:100000},P).escalar.length,1);
  assert.equal(proveedorRequiereJefatura({proveedor:{estado:'BLOQUEADO'}}).requiere,true);
});
test('Lote: solo entran las cuentas vencidas o que vencen dentro de la ventana',()=>{
  const lejos=[{id:'X',id_proveedor:'P1',numero:'X',saldo:100,vencimiento:'2027-01-30'}];
  assert.equal(armarLotePago({cuentas:lejos,proveedores:provs,hoy:'2026-12-15',caja_disponible:100000},P).autorizar.length,0);
});
test('Control: nadie aprueba su excepción, un agente no decide casos y la IA no fija importes',()=>{
  assert.throws(()=>validarQuienDecide({escalado_por:'Agente de Finanzas',decide:'Agente de Finanzas'}),/agente/i);
  assert.throws(()=>validarQuienDecide({escalado_por:'Ana',decide:'ana'}),/propia excepción/);
  assert.ok(validarQuienDecide({escalado_por:'Agente de Finanzas',decide:'Jefatura de Finanzas'}));
  assert.throws(()=>rechazarDecisionIA('IA'),/solo interpreta/);
  assert.throws(()=>validarParametro('lote_pago_max',-1),/no negativo/);
  assert.equal(validarParametro('lote_pago_max','15000'),15000);
});
