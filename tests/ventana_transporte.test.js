import test from 'node:test';
import assert from 'node:assert/strict';
import {planHorario,leerVentana,ventanaValida,ventanaDePedido,VENTANAS} from '../lib/transporte.js';
import {prepararPedido,despachar,confirmarEmbalaje,planificarTransporte,salirConGuia,seguimiento} from '../lib/recorrido.js';
import {repoMemoria} from './repo_memoria.mjs';

const VIE='2026-12-11',LUN='2026-12-14',ID='ped-v';
const repoCon=ventana=>repoMemoria({
  pedido:{id_pedido:ID,id_cliente:'CLI-LA-001',estado:'REGISTRADO',total:7080,forma_pago:'CONTADO',
    cliente:{razon_social:'La Alameda S.A.C.',direccion:'Av. Industrial 123',distrito:'Ate',...(ventana||{})},
    lineas:[{id_producto:'PRD-001',cajas:100,precio_unitario:60,descuento_pct:0}],entregas:[{id_producto:'PRD-001',cajas:100,fecha:LUN,origen:'STOCK'}]},
  reservado:[{id_producto:'PRD-001',cajas:100}]
});

test('La ventana del cliente se lee y se valida con el formato de Transporte',()=>{
  assert.deepEqual(leerVentana('09:00–13:00'),{desde:'09:00',hasta:'13:00'});
  assert.deepEqual(leerVentana('09:00-13:00'),{desde:'09:00',hasta:'13:00'});
  assert.equal(leerVentana('13:00–09:00'),null);
  assert.equal(leerVentana('9am-1pm'),null);
  assert.equal(ventanaValida('08:00–12:00'),true);
  assert.equal(ventanaValida('09:00–13:00'),true);
  assert.equal(ventanaValida('algo'),false);
  assert.equal(ventanaDePedido({cliente:{ventana_desde:'09:00',ventana_hasta:'13:00'}}),'09:00–13:00');
  assert.equal(ventanaDePedido({cliente:{}}),null);
});

test('Con ventana del cliente, la salida se programa para llegar al abrir su ventana',()=>{
  const h=planHorario('09:00–13:00',undefined,55,{delCliente:true});
  assert.equal(h.hora_salida,'08:05');assert.equal(h.eta_prevista,'09:00');
});
test('Sin salir antes de las 06:00 y sin llegar antes de las 08:00',()=>{
  const h=planHorario('06:00–08:00',undefined,55,{delCliente:true});
  assert.equal(h.hora_salida,'07:05');assert.equal(h.eta_prevista,'08:00');
  assert.throws(()=>planHorario('06:00–10:00','05:55',55,{delCliente:true}),/antes de las 06:00/);
  assert.throws(()=>planHorario('06:00–10:00','06:00',55,{delCliente:true}),/no cumple la ventana/);
});
test('Si la llegada no cabe en la ventana del cliente, se explica y se pide coordinar con él',()=>{
  assert.throws(()=>planHorario('06:00–06:30',undefined,55,{delCliente:true}),/no cumple la ventana de recepción 06:00–06:30 que indicó el cliente/);
  assert.throws(()=>planHorario('09:00–13:00','12:30',55,{delCliente:true}),/no cumple la ventana/);
});
test('Sin ventana del cliente el comportamiento anterior no cambia (sale al abrir la ventana por defecto)',()=>{
  const h=planHorario(VENTANAS[0],undefined,55);
  assert.equal(h.hora_salida,'08:00');assert.equal(h.eta_prevista,'08:55');
});

test('Despacho con ventana del cliente: la guía lleva SU ventana',async()=>{
  const repo=repoCon({ventana_desde:'09:00',ventana_hasta:'13:00'});
  const h={id_pedido:ID,hoy:VIE};
  await prepararPedido(repo,h);
  const guia=await despachar(repo,h);
  assert.equal(guia.transporte.ventana,'09:00–13:00');
});
test('Transporte no puede cambiar la ventana que fijó el cliente',async()=>{
  const repo=repoCon({ventana_desde:'09:00',ventana_hasta:'13:00'});
  const h={id_pedido:ID,hoy:VIE};
  await prepararPedido(repo,h);
  await assert.rejects(()=>despachar(repo,{...h,ventana:'12:00–16:00'}),/El cliente solo puede recibir entre 09:00 y 13:00/);
  const guia=await despachar(repo,{...h,ventana:'09:00–13:00'});
  assert.equal(guia.transporte.ventana,'09:00–13:00');
});
test('Sin ventana del cliente, Transporte usa la suya como antes',async()=>{
  const repo=repoCon();
  const h={id_pedido:ID,hoy:VIE};
  await prepararPedido(repo,h);
  const guia=await despachar(repo,{...h,ventana:'12:00–16:00'});
  assert.equal(guia.transporte.ventana,'12:00–16:00');
});

test('El flujo activo emite guía con ventana fija antes de la salida y conserva horario al despachar',async()=>{
 const repo=repoCon({ventana_desde:'09:00',ventana_hasta:'13:00'}),a={id_pedido:ID,hoy:VIE};
 await prepararPedido(repo,a);await confirmarEmbalaje(repo,{...a,conforme:true});
 await assert.rejects(()=>planificarTransporte(repo,{...a,ventana:'12:00–16:00'}),/El cliente solo puede recibir/);
 const g=await planificarTransporte(repo,a);
 assert.equal(g.estado,'EMITIDA');assert.equal(g.transporte.ventana,'09:00–13:00');assert.equal(g.transporte.hora_salida,'08:05');assert.equal(g.transporte.eta_prevista,'09:00');
 assert.equal((await seguimiento(repo,ID,a)).cifras.despachado,0);
 const salida=await salirConGuia(repo,{...a,id_guia:g.id});assert.equal(salida.transporte.ventana,'09:00–13:00');assert.equal(salida.transporte.eta_prevista,'09:00');
});
