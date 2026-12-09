// Agente de Finanzas · FIN-04 (facturación por entrega aceptada) y FIN-06 (cobros y aplicación).
import test from 'node:test';
import assert from 'node:assert/strict';
import {facturar,registrarCobro,recibirAbono,identificarAbonoPendiente,conciliarPedido} from '../lib/recorrido.js';
import {controlFacturacion,autorizarCondicionFacturacion,revisarAbonosPorIdentificar,decidirEscalamiento} from '../lib/finanzas.js';
import {verificarPOD,condicionFacturacion,alertaSinFactura,elegirCuenta,validarAplicacion} from '../lib/finanzas-reglas.js';
import {parametrosEfectivos} from '../lib/finanzas-parametros.js';
import {casoPC4,entregar340,ID,LUN} from './fin_caso_pc4.mjs';

const P=parametrosEfectivos();
const eventos=repo=>repo.tablas.bitacora_eventos.filter(e=>e.evento).map(e=>e.evento);

test('Reglas FIN-04: POD obligatorio, condición de facturación y alerta de más de 24 h sin factura',()=>{
  assert.equal(verificarPOD({constancia:{recibido_por:'Jorge Quispe',hora:'10:30'}}).valida,true);
  assert.equal(verificarPOD({constancia:{recibido_por:'',hora:'10:30'}}).valida,false);
  assert.equal(verificarPOD({}).valida,false);
  assert.equal(condicionFacturacion({modo:'POR_ENTREGA',entregado_total:340,pedido_total:360}).permitido,true);
  assert.equal(condicionFacturacion({modo:'ENTREGA_COMPLETA',entregado_total:340,pedido_total:360}).permitido,false);
  const e=condicionFacturacion({modo:'POR_ENTREGA',modo_solicitado:'ENTREGA_COMPLETA',entregado_total:340,pedido_total:360});
  assert.equal(e.escalar,true);
  const rec=[{fecha:LUN,constancia:{hora:'10:30'},lineas:[{cajas:340}]}];
  assert.equal(alertaSinFactura({recepciones:rec,facturado_cajas:0,ahora:'2026-12-15T10:00:00'},P).alerta,false);
  assert.equal(alertaSinFactura({recepciones:rec,facturado_cajas:0,ahora:'2026-12-15T11:00:00'},P).alerta,true);
  assert.equal(alertaSinFactura({recepciones:rec,facturado_cajas:340,ahora:'2026-12-20T11:00:00'},P).alerta,false);
});

test('Demo normal: 340 cajas con POD → FAC-001 de S/ 24 260,80 con evento FACTURA_EMITIDA y evidencia POD',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  const {factura,cuenta_por_cobrar}=await facturar(repo,h);
  assert.equal(factura.numero,'FAC-001');assert.equal(factura.total,24260.8);
  assert.equal(cuenta_por_cobrar.vencimiento,'2027-01-13'); // 14/12 + 30 días de crédito
  const e=repo.tablas.bitacora_eventos.find(x=>x.evento==='FACTURA_EMITIDA');
  assert.equal(e.id_documento,factura.id);assert.equal(e.detalle.evidencia_pod[0].recibido_por,'Jorge Quispe');assert.match(e.detalle.regla,/POR_ENTREGA/);
  assert.ok(eventos(repo).includes('ENTREGA_ACEPTADA'));assert.ok(eventos(repo).includes('PREPARACION_CON_FALTANTE'));
});

test('Demo excepción: intentar facturar 360 cajas con 340 entregadas → bloqueo con alerta en bitácora',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  await assert.rejects(()=>facturar(repo,{...h,lineas:[{id_producto:'PRD-001',cajas:180},{id_producto:'PRD-002',cajas:60},{id_producto:'PRD-003',cajas:120}]}),
    /No se puede facturar 60 cajas de PRD-002: solo hay 40 entregadas sin facturar/);
  assert.equal(repo.tablas.facturas.length,0);
  const alerta=repo.tablas.bitacora_eventos.find(x=>x.evento==='ALERTA_FINANZAS');
  assert.match(alerta.accion,/Bloqueó la factura/);assert.match(alerta.detalle.regla,/más de lo entregado/);
});

test('Sin POD no se factura: se genera alerta',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  repo.tablas.recepciones[0].constancia=null; // el TMS registró la entrega pero sin constancia (caso Andina)
  await assert.rejects(()=>facturar(repo,h),/sin constancia POD/);
  assert.equal(repo.tablas.facturas.length,0);
  const c=await controlFacturacion(repo,{...h,ahora:'2026-12-14T12:00:00'});
  assert.equal(c.alertas[0].tipo,'SIN_POD');
});

test('Control: entrega aceptada sin factura por más de 24 h genera ALERTA_FINANZAS',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  const c=await controlFacturacion(repo,{...h,ahora:'2026-12-15T11:00:00'});
  assert.equal(c.alertas[0].tipo,'SIN_FACTURA');assert.match(c.alertas[0].motivo,/más de 24 h/);
});

test('Condición de facturación: la autoriza una vez una persona de Jefatura Comercial; ENTREGA_COMPLETA espera; otra condición escala',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  await assert.rejects(()=>autorizarCondicionFacturacion(repo,{...h,modo:'ENTREGA_COMPLETA',actor:'Agente Comercial'}),/una persona/);
  await autorizarCondicionFacturacion(repo,{...h,modo:'ENTREGA_COMPLETA',actor:'Carla Jefa Comercial'});
  await assert.rejects(()=>autorizarCondicionFacturacion(repo,{...h,modo:'POR_ENTREGA',actor:'Carla Jefa Comercial'}),/ya fue autorizada/);
  await assert.rejects(()=>facturar(repo,h),/entrega completa: van 340 de 360/);
  await assert.rejects(()=>facturar(repo,{...h,modo:'POR_ENTREGA'}),/distinta de la autorizada/);
  assert.equal(repo.tablas.casos_finanzas[0].responsable,'Jefatura de Finanzas');
  assert.ok(eventos(repo).includes('ESCALAMIENTO_FINANZAS'));
});

test('Reglas FIN-06: referencia o factura más antigua; no supera el saldo; fecha no anterior a la factura',()=>{
  const abiertas=[{id:'b',numero:'FAC-002',fecha:'2026-12-20'},{id:'a',numero:'FAC-001',fecha:'2026-12-14'}];
  assert.equal(elegirCuenta({abiertas,referencia:'pago fac-002',identificado:true},P).cuenta.id,'b');
  assert.equal(elegirCuenta({abiertas,referencia:'transferencia',identificado:true},P).cuenta.id,'a');
  assert.equal(elegirCuenta({abiertas,referencia:'???',identificado:false},P).cuenta,null);
  assert.throws(()=>validarAplicacion({monto:101,saldo:100}),/supera el saldo/);
  assert.throws(()=>validarAplicacion({monto:10,saldo:100,fecha:'2026-12-01',fecha_factura:'2026-12-14'}),/anterior a la factura/);
  assert.deepEqual(validarAplicacion({monto:60,saldo:100}),{monto:60,saldo:40,estado:'PARCIAL'});
});

test('Demo: abono parcial deja saldo, libera deuda vigente; luego cobro total y conciliación sin discrepancias',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  await facturar(repo,h);
  repo.inventario.deuda=25629.6; // deuda comprometida al confirmar el pedido a crédito
  const r=await recibirAbono(repo,{...h,monto:10000,referencia:'Abono FAC-001',fecha:LUN});
  assert.equal(r.estado,'APLICADO');assert.equal(r.cuenta_por_cobrar.saldo,14260.8);assert.equal(r.cuenta_por_cobrar.estado,'PARCIAL');
  assert.equal(repo.inventario.deuda,15629.6);
  await assert.rejects(()=>recibirAbono(repo,{...h,monto:20000,fecha:LUN}),/supera el saldo/);
  await recibirAbono(repo,{...h,monto:14260.8,fecha:LUN});
  assert.equal(repo.tablas.cuentas_por_cobrar[0].saldo,0);
  const c=await conciliarPedido(repo,h);
  assert.equal(c.estado,'PARCIAL_AUTORIZADO');assert.equal(c.discrepancias.length,0);
  assert.ok(eventos(repo).includes('ABONO_RECIBIDO'));
});

test('Abono sin identificar: no se aplica; a los 10 días escala a la Jefatura; luego se identifica y aplica',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  const {cuenta_por_cobrar}=await facturar(repo,h);
  const r=await recibirAbono(repo,{monto:500,referencia:'DEP 0099',fecha:LUN,hoy:LUN});
  assert.equal(r.estado,'POR_IDENTIFICAR');
  assert.equal(repo.tablas.cuentas_por_cobrar[0].saldo,cuenta_por_cobrar.saldo); // no se aplicó
  assert.equal((await revisarAbonosPorIdentificar(repo,{hoy:'2026-12-23'})).escalados.length,0);
  const {escalados}=await revisarAbonosPorIdentificar(repo,{hoy:'2026-12-24'});
  assert.equal(escalados.length,1);assert.equal(escalados[0].responsable,'Jefatura de Finanzas');
  assert.equal((await revisarAbonosPorIdentificar(repo,{hoy:'2026-12-25'})).escalados.length,0); // una sola vez
  await assert.rejects(()=>decidirEscalamiento(repo,{id_caso:escalados[0].id,decision:'APROBAR',comentario:'ok',actor:'Agente de Finanzas'}),/agente/);
  await decidirEscalamiento(repo,{id_caso:escalados[0].id,decision:'APROBAR',comentario:'Es de La Alameda',actor:'Ana Jefa',id_pedido:ID});
  const ap=await identificarAbonoPendiente(repo,{id_abono:r.abono.id,id_pedido:ID,hoy:'2026-12-24'});
  assert.equal(ap.cuenta_por_cobrar.saldo,23760.8);
});

test('El cobro explícito por cuenta sigue funcionando y deja evento con la regla FIN-06',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  const {cuenta_por_cobrar:cxc}=await facturar(repo,h);
  await registrarCobro(repo,{...h,id_cxc:cxc.id,monto:1000});
  const e=repo.tablas.bitacora_eventos.at(-1);
  assert.equal(e.evento,'DECISION_FINANZAS');assert.match(e.detalle.regla,/FIN-06/);assert.equal(e.agente,'Agente de Finanzas');
});
