import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretarAlmacen,borradorPicking,capacidadPicking} from '../lib/almacen-chat.js';
import {chatAlmacen,seguimiento} from '../lib/recorrido.js';
import {repoMemoria} from './repo_memoria.mjs';
const ids=['PRD-001','PRD-002'];
test('entiende consulta y contexto de producto',()=>{
  assert.deepEqual(interpretarAlmacen('¿Dónde están las cajas de leche evaporada?',ids),{tipo:'ubicacion',producto:'PRD-002'});
  assert.deepEqual(interpretarAlmacen('Solo encontré 50 cajas de las 60 solicitadas',ids,'PRD-002'),{tipo:'cantidad',producto:'PRD-002',cajas:50});
});
test('no suma ambiguamente ni confirma sin orden explícita',()=>{
  assert.equal(interpretarAlmacen('Recogí otras 10 cajas',ids,'PRD-002').tipo,'ayuda');
  assert.equal(interpretarAlmacen('Ya terminé',ids).tipo,'resumen');
  assert.equal(interpretarAlmacen('No confirmar picking',ids).tipo,'ayuda');
  assert.equal(interpretarAlmacen('Confirmar picking',ids).tipo,'cerrar');
});
test('consulta alternativa usa contexto y exige producto del pedido',()=>{
  assert.equal(interpretarAlmacen('¿Existe otro lote disponible?',ids,'PRD-002').tipo,'alternativas');
  assert.equal(interpretarAlmacen('Encontré 10 cajas de fresca',ids).tipo,'ayuda');
});
test('no acepta consulta, decimales ni más de una cantidad',()=>{
  for(const m of ['¿Tengo 10 cajas de UHT?','Encontré 1.5 cajas de UHT','Encontré 20 cajas y 10 cajas de UHT'])assert.equal(interpretarAlmacen(m,ids).tipo,'ayuda');
});
test('avance no equivale a preparación y el cierre no duplica',async()=>{
  const lineas=[{id_producto:'PRD-001',cajas:10,precio_unitario:60,descuento_pct:0},{id_producto:'PRD-002',cajas:60,precio_unitario:58,descuento_pct:0}];
  const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:4814.4,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,vence:'2027-01-01'}))});
  const a={id_pedido:'p',hoy:'2026-12-11'};
  const m=mensaje=>chatAlmacen(repo,{...a,mensaje});
  await m('Encontré 50 cajas de evaporada');
  let s=await seguimiento(repo,'p',a);
  assert.equal(s.cifras.preparado,0);assert.equal(s.picking_borrador.find(x=>x.id_producto==='PRD-002').cajas,50);
  await m('Confirmar picking');assert.equal(repo.tablas.preparaciones.length,0);
  await m('Encontré 61 cajas de evaporada');
  assert.equal((await seguimiento(repo,'p',a)).picking_borrador.find(x=>x.id_producto==='PRD-002').cajas,50);
  await m('Tengo 60 cajas de evaporada en total');await m('Recogí 10 cajas de UHT');
  await m('Ya terminé');assert.equal(repo.tablas.preparaciones.length,0);
  await m('Confirmar picking');await m('Confirmar picking');
  s=await seguimiento(repo,'p',a);
  assert.equal(s.cifras.preparado,70);assert.equal(s.orquestacion.codigo,'CARGA_LISTA');assert.equal(repo.tablas.preparaciones.length,1);
});
