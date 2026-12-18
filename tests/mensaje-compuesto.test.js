import test from 'node:test';
import assert from 'node:assert/strict';
import {dividirMensaje,siguienteParte,partesMencionadas} from '../lib/mensaje-compuesto.js';
test('Reconoce todos los datos de un mensaje largo, en cualquier orden',()=>{
  const p=dividirMensaje('quiero 400 cajas de leche entera para el 31 de 2 a 3 pm a la misma direccion de siempre, con descuento del 10 y a credito');
  assert.equal(p.producto,'quiero 400 cajas de leche entera');assert.equal(p.fecha,'para el 31');assert.equal(p.ventana,'de 2 a 3 pm');
  assert.equal(p.direccion,'MISMA');assert.equal(p.pago,'a crédito');assert.equal(p.descuento,'quiero un descuento del 10%');
  const q=dividirMensaje('a credito y con el maximo descuento posible, necesito 200 cajas de evaporada y 100 de fresca entre 8 y 11 am');
  assert.match(q.producto,/200 cajas de evaporada y 100 de fresca/);assert.equal(q.ventana,'de 8 a 11 am');assert.match(q.descuento,/máximo/);
  assert.equal(dividirMensaje('quiero 300 cajas de uht para el 20'),null,'producto + fecha lo resuelve el flujo de siempre');
});
test('Cada dato se entrega solo cuando el flujo lo pide; las dudas reales se preguntan',()=>{
  const p={producto:'x',fecha:'para el 30',pago:'a crédito',direccion:'MISMA',ventana:'de 2 a 3 pm',descuento:'quiero un descuento del 8%'};
  assert.deepEqual(siguienteParte('ELEGIR_FECHA',p,['producto'],''),{k:'fecha',texto:'para el 30'});
  assert.deepEqual(siguienteParte('ACEPTAR_ENTREGA',p,['producto','fecha'],'Podemos entregarte las 400 cajas el 30 de diciembre. ¿Aceptas?'),{k:'aceptar',texto:'sí'});
  assert.equal(siguienteParte('ACEPTAR_ENTREGA',p,['producto','fecha'],'A) En dos entregas… B) Solo lo disponible… C) Todo junto'),null,'reparto: decide el cliente');
  assert.deepEqual(siguienteParte('CONFIRMAR_DIRECCION',p,[],''),{k:'direccion',texto:'sí'});
  assert.deepEqual(siguienteParte('CONFIRMAR_PEDIDO',p,[],''),{k:'descuento',texto:'quiero un descuento del 8%'});
  assert.equal(siguienteParte('CONFIRMAR_PEDIDO',{...p,descuento:undefined},[],''),null,'la confirmación final siempre la da el cliente');
  assert.deepEqual(partesMencionadas('mejor quiero 9%'),['descuento'],'lo último que dice el cliente reemplaza lo pendiente');
});
