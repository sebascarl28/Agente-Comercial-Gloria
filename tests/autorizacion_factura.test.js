// Venta del examen (S13/S14): el agente evalúa y recomienda; una persona autoriza la factura.
// La POD la firma quien recibe (nombre escrito), al contado la factura queda pagada al autorizarla
// y a crédito el cliente paga por abonos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,despachar,entregaTMS,autorizarFactura,cobroCredito,seguimiento} from '../lib/recorrido.js';

const fecha='2026-12-22',l=c=>[{id_producto:'PRD-001',cajas:c}];
const nuevo=pago=>repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',total:21240,forma_pago:pago,lineas:[{...l(200)[0],precio_unitario:90,descuento_pct:0}],entregas:[{...l(200)[0],fecha}]},reservado:l(200)});
const A={id_pedido:'p',hoy:fecha,requiere_autorizacion:true,tms:true};
async function entregado(pago){
  const r=nuevo(pago);await prepararPedido(r,A);const g=await despachar(r,A);
  return {r,g};
}

test('la entrega exige el nombre de quien recibe y no emite la factura',async()=>{
  const {r,g}=await entregado('CREDITO');
  await assert.rejects(()=>entregaTMS(r,{...A,id_guia:g.id,hora:'10:30'}),/nombre de quien recibe/);
  const x=await entregaTMS(r,{...A,id_guia:g.id,hora:'10:30',recibido_por:'Ana Torres'});
  assert.match(x.mensaje,/recibió Ana Torres a las 10:30/);
  const s=await seguimiento(r,'p',A);
  assert.equal(s.facturas.length,0,'el agente no factura solo');
  assert.equal(s.decision_factura.estado,'PUEDE_FACTURARSE');
  assert.equal(s.decision_factura.pendientes_facturar,200);
  assert.ok(!(s.bitacora||[]).some(e=>/autom/i.test(e.actor)&&/Emitió la factura/.test(e.accion)));
});

test('sin autorización explícita no hay factura; con autorización nace la cuenta por cobrar',async()=>{
  const {r,g}=await entregado('CREDITO');
  await entregaTMS(r,{...A,id_guia:g.id,hora:'10:30',recibido_por:'Ana Torres'});
  const sin=await autorizarFactura(r,{...A});
  assert.equal(sin.bloqueado,true);
  const con=await autorizarFactura(r,{...A,autoriza:true});
  assert.equal(con.factura.total,21240);
  assert.equal(con.cuenta_por_cobrar.saldo,21240);
  const s=await seguimiento(r,'p',A);
  assert.equal(s.cobros.length,0,'a crédito no se registra cobro al facturar');
  assert.ok((s.bitacora||[]).some(e=>e.actor==='Responsable de Finanzas (demo)'&&/Emitió la factura/.test(e.accion)));
});

test('al contado, autorizar emite la factura y la deja pagada',async()=>{
  const {r,g}=await entregado('CONTADO');
  await entregaTMS(r,{...A,id_guia:g.id,hora:'10:30',recibido_por:'Ana Torres'});
  const x=await autorizarFactura(r,{...A,autoriza:true});
  assert.equal(x.pagado,21240);
  const s=await seguimiento(r,'p',A);
  assert.equal(s.cuentas_por_cobrar[0].saldo,0);
  assert.ok((s.bitacora||[]).some(e=>e.detalle?.tipo==='PAGO_CONTRA_ENTREGA'));
});

test('a crédito, cada cobro es un abono del 50 % hasta cancelar',async()=>{
  const {r,g}=await entregado('CREDITO');
  await entregaTMS(r,{...A,id_guia:g.id,hora:'10:30',recibido_por:'Ana Torres'});
  await autorizarFactura(r,{...A,autoriza:true});
  const a1=await cobroCredito(r,{...A,hoy:'2027-01-06'});
  assert.equal(a1.monto,10620);assert.equal(a1.saldo_pedido,10620);assert.match(a1.referencia,/^ABONO-FAC-001-1$/);
  const a2=await cobroCredito(r,{...A,hoy:'2027-01-21'});
  assert.equal(a2.monto,10620);assert.equal(a2.saldo_pedido,0);
  assert.match((await cobroCredito(r,{...A,hoy:'2027-01-22'})).mensaje,/ya está pagado/);
});

test('Excepción 2 (R3): falla TMS → ERP bloquea la factura hasta que Sistemas restablece la integración',async()=>{
  const {repoMemoria}=await import('./repo_memoria.mjs');const R=await import('../lib/recorrido.js');
  const l=c=>[{id_producto:'PRD-001',cajas:c}],fecha='2026-12-22';
  const r=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',total:21240,forma_pago:'CREDITO',lineas:[{...l(200)[0],precio_unitario:90,descuento_pct:0}],entregas:[{...l(200)[0],fecha}]},reservado:l(200)});
  const A={id_pedido:'p',hoy:fecha,requiere_autorizacion:true,tms:true};
  await R.prepararPedido(r,A);const g=await R.despachar(r,A);
  await R.entregaTMS(r,{...A,id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:30'});
  await R.simularFallaIntegracion(r,A);
  let s=await R.seguimiento(r,'p',A);
  assert.equal(s.decision_factura.estado,'INCONSISTENCIA');assert.equal(s.decision_factura.regla,'R3');
  const x=await R.autorizarFactura(r,{...A,autoriza:true});assert.ok(x.bloqueado);
  s=await R.seguimiento(r,'p',A);assert.equal(s.facturas.length,0);
  assert.ok(s.bitacora.some(b=>b.detalle?.tipo==='INTEGRACION_FALLIDA'));
  await R.restablecerIntegracion(r,A);
  s=await R.seguimiento(r,'p',A);assert.equal(s.decision_factura.estado,'PUEDE_FACTURARSE');
  await assert.rejects(()=>R.restablecerIntegracion(r,A),/nada que sincronizar/);
});

test('a crédito, al vencimiento el cliente salda todo el saldo de la factura en un solo abono',async()=>{
  const {r,g}=await entregado('CREDITO');
  await entregaTMS(r,{...A,id_guia:g.id,hora:'10:30',recibido_por:'Ana Torres'});
  await autorizarFactura(r,{...A,autoriza:true});
  const a1=await cobroCredito(r,{...A,hoy:'2027-01-21',saldar:true});
  assert.equal(a1.monto,21240);assert.equal(a1.saldo_pedido,0);
});
