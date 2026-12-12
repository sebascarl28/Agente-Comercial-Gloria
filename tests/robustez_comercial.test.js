import test from 'node:test';
import assert from 'node:assert/strict';
import {repartoDosFechas,repartoPorProducto} from '../lib/entregas-conversacion.js';
import {interpretarAnticipo} from '../lib/pago-anticipado.js';
import {interpretarVentana,extraerVentana} from '../lib/ventana-recepcion.js';
import {aceptaRepartoPropuesto} from '../lib/dialogo.js';
const h='2026-12-12',u='PRD-001',e='PRD-002';
const q={estado:'BORRADOR',cantidad:300,items:[{id_producto:u,cantidad:300}],entregas:[{id_producto:u,cajas:250,fecha:'2026-12-15'},{id_producto:u,cajas:50,fecha:'2026-12-18'}]};
const multi={estado:'BORRADOR',items:[{id_producto:u,cantidad:100},{id_producto:e,cantidad:60}]};
test('tres y cuatro tramos conservan total y fechas',()=>{
 for(const [m,ns] of [['200 cajas el 15 de diciembre y 50 el 18 y 50 el 20',[200,50,50]],['150 cajas el 15 y 50 el 18 y 50 el 20 y el resto el 22',[150,50,50,50]]]){
 const x=repartoDosFechas(m,q,h);assert.deepEqual(x.partes.map(f=>f.cajas),ns);}
 assert.ok(repartoDosFechas('100 cajas el 15 y 50 el 18 y 50 el 20 y 50 el 22 y 50 el 23',q,h).error);
});
test('no se transforman negativos, hipótesis ni fechas alternativas en pedidos',()=>{
 for(const m of ['-250 cajas el 15 y 50 el 18','Quiero saber si hay 250 cajas el 15 y 50 el 18','250 cajas el 15 y 50 el 18 o el 20','250 cajas el 15 y 50 el 18 si me dan descuento','250 cajas el 15 y 25 el 18','250.5 cajas el 15 y 49.5 el 18'])assert.ok(repartoDosFechas(m,q,h).error,m);
});
test('multiproducto no descarta cantidades o tramos y permite repartir una leche',()=>{
 const incompleto='Quiero recibir 80 cajas UHT el 15 de diciembre y 60 cajas de evaporada el 18 de diciembre';
 assert.equal(repartoPorProducto(incompleto,multi,h),null);assert.ok(repartoDosFechas(incompleto,multi,h).error);
 const repetido='Recibir UHT el 15 de diciembre y UHT el 17 de diciembre y evaporada el 18 de diciembre';
 assert.equal(repartoPorProducto(repetido,multi,h),null);assert.ok(repartoDosFechas(repetido,multi,h).error);
 const x=repartoDosFechas('Quiero recibir 80 cajas UHT el 15 de diciembre y 20 cajas UHT el 17 de diciembre y 60 cajas de evaporada el 18 de diciembre',multi,h);
 assert.deepEqual(x.partes.map(f=>[f.id_producto,f.cajas,f.fecha]),[[u,80,'2026-12-15'],[u,20,'2026-12-17'],[e,60,'2026-12-18']]);
});
test('aceptar un reparto exacto no recalcula y no ignora el mes',()=>{
 assert.equal(repartoDosFechas('Acepto 250 cajas el 15 de diciembre y 50 el 18 de diciembre',q,h).aceptar,true);
 assert.equal(aceptaRepartoPropuesto('Acepto 250 cajas el 15 de enero y 50 cajas el 18 de enero',q.entregas),false);
 assert.equal(aceptaRepartoPropuesto('Acepto 250 cajas el 15 de diciembre y 50 cajas el 18 de diciembre',q.entregas),true);
});
test('anticipo negativo y alternativas nunca confirman un porcentaje',()=>{
 for(const m of ['Adelanto -20%','Adelanto −20%','Adelanto 20 o 30%','Adelanto de 20% o al contado','Adelanto 20% si me aprueban'])assert.equal(interpretarAnticipo(m,'ELEGIR_PAGO').tipo,'aclarar',m);
 assert.equal(interpretarAnticipo('-20%','PEDIR_ANTICIPO').tipo,'aclarar');
 assert.deepEqual(interpretarAnticipo('Adelanto del 25% y el saldo del 75%'),{tipo:'anticipo',pct:25});
 assert.equal(interpretarAnticipo('Adelanto del 25% y el saldo del 60%').tipo,'aclarar');
});
test('ventanas negadas, alternativas, inválidas o cantidades no se confirman',()=>{
 for(const m of ['No puedo recibir de 9 a 12','¿Puedo recibir de 9 a 12?','de 10 a 20 cajas','de 9 a 123','de 9:00 a 12:75','de 9 a 12 o de 14 a 16','de 13pm a 16pm','de 9 a 12 y de 14 a 16'])assert.ok(interpretarVentana(m)?.error,m);
 assert.deepEqual(interpretarVentana('ese día solo puedo de 10 a 12'),{desde:'10:00',hasta:'12:00'});
 assert.deepEqual(interpretarVentana('de 9 a 1 pm'),{desde:'09:00',hasta:'13:00'});
 assert.equal(extraerVentana('de 9 a 123'),null);
});

test('día de la semana junto a fecha no se interpreta como tramo adicional',()=>{
 assert.equal(repartoDosFechas('Quiero recibir el martes 15 de diciembre',q,h),null);
 const x=repartoDosFechas('250 cajas el martes 15 de diciembre y 50 cajas el viernes 18 de diciembre',q,h);
 assert.deepEqual(x.partes.map(f=>f.fecha),['2026-12-15','2026-12-18']);
 assert.ok(repartoDosFechas('250 cajas el lunes 15 de diciembre y 50 el viernes 18 de diciembre',q,h).error);
 assert.ok(repartoDosFechas('−250 cajas el 15 y 50 el 18',q,h).error);
});
test('aceptación de fechas no admite producto diferente aunque coincida la cantidad',()=>{
 assert.equal(aceptaRepartoPropuesto('Acepto 250 cajas de evaporada el 15 de diciembre y 50 cajas UHT el 18 de diciembre',q.entregas),false);
 assert.equal(aceptaRepartoPropuesto('Acepto 250 cajas UHT el 15 de diciembre y 50 cajas UHT el 18 de diciembre',q.entregas),true);
});
