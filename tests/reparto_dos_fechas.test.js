import test from 'node:test';
import assert from 'node:assert/strict';
import {repartoDosFechas} from '../lib/entregas-conversacion.js';
import {cantidadesParciales} from '../lib/dialogo.js';
const hoy='2026-12-12',id='PRD-001';
const q={estado:'BORRADOR',cantidad:300,items:[{id_producto:id,cantidad:300}],entregas:[{id_producto:id,cajas:250,fecha:'2026-12-13'},{id_producto:id,cajas:50,fecha:'2026-12-18'}]};
const esperado={partes:[{id_producto:id,cajas:250,fecha:'2026-12-15'},{id_producto:id,cajas:50,fecha:'2026-12-18'}]};
test('Delia: fechas no son cantidades',()=>{
 const m='quiero las primera entrega el 15 de diciembre y la segunda el 18 de diciembre';
 assert.equal(cantidadesParciales(m),null);
 assert.deepEqual(repartoDosFechas(m,q,hoy),esperado);
});
test('Delia: disponibles y restantes no se interpretan como consulta de stock',()=>{
 assert.deepEqual(repartoDosFechas('quiero las 250 cajas disponibles el 15 de diciembre y la 50 restantes el 18 de diciembre',q,hoy),esperado);
});
test('fechas ISO, cortas y resto sin número',()=>{
 for(const m of ['250 cajas el 2026-12-15 y 50 cajas el 2026-12-18','250 cajas el 15/12 y 50 cajas el 18/12','250 cajas el 15 de diciembre y el resto el 18 de diciembre'])assert.deepEqual(repartoDosFechas(m,q,hoy),esperado);
});
test('reparto inválido no cambia cotización',()=>{
 for(const m of ['250 cajas el 15 de diciembre y 40 cajas el 18 de diciembre','250 cajas el 18 de diciembre y 50 cajas el 15 de diciembre','250 cajas el 11 de diciembre y 50 cajas el 18 de diciembre','250 cajas el 15 de diciembre y 50 de fresca el 18 de diciembre','¿Hay 250 cajas el 15 de diciembre y 50 el 18 de diciembre?'])assert.ok(repartoDosFechas(m,q,hoy).error);
 assert.equal(repartoDosFechas('quiero 20 cajas',q,hoy),null);
 assert.equal(repartoDosFechas('250 cajas el 15 de diciembre y 50 el 18 de diciembre',{...q,estado:'CONFIRMADA'},hoy),null);
});
test('sin reparto previo no inventa cantidades',()=>{
 assert.ok(repartoDosFechas('primera entrega el 15 de diciembre y segunda el 18 de diciembre',{...q,entregas:[]},hoy).error);
});
test('se conserva la interpretación anterior de cantidades sin fechas',()=>{
 assert.deepEqual(cantidadesParciales('200 ahora y 100 luego'),[200,100]);
});
