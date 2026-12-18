import test from 'node:test';
import assert from 'node:assert/strict';
import {redaccionFiel,esConfirmacion,esCancelacion,redactarNatural} from '../lib/ia-chat.js';

test('La redacción natural no puede cambiar cifras ni códigos',()=>{
  const o='✅ Cobro de S/ 4,779.20 registrado en F001-000001 (ref. OP-55). Saldo S/ 4,000.00.';
  assert.ok(redaccionFiel(o,'Listo: registré el cobro de S/ 4,779.20 en la factura F001-000001 (ref. OP-55).\n• Saldo pendiente: S/ 4,000.00'));
  assert.ok(!redaccionFiel(o,'Registré el cobro de S/ 4,780.00 en F001-000001.'),'cambió el monto');
  assert.ok(!redaccionFiel(o,'Registré el cobro en F001-000002.'),'cambió la factura');
});
test('Confirmar y cancelar se reconocen solo como respuestas cortas',()=>{
  for(const m of ['Confirmar','✅ Confirmar','sí','ok, dale','confirmo'])assert.ok(esConfirmacion(m),m);
  for(const m of ['✖ Cancelar','no','mejor no'])assert.ok(esCancelacion(m),m);
  assert.ok(!esConfirmacion('¿Cómo va la rentabilidad del pedido?'));
});
test('Sin clave de IA se conserva la respuesta de las reglas',async()=>{
  const r=await redactarNatural({area:'finanzas',pregunta:'x',respuesta:'Resumen financiero con datos suficientes para redactar.',env:{}});
  assert.equal(r.motor,'reglas');
});
test('DeepSeek en Finanzas: solo comandos permitidos y sin inventar montos, referencias ni pedidos',async()=>{
  const {comandoFinValido}=await import('../lib/finanzas.js');
  const ped=[{pedido:'804BFC84'}];
  assert.ok(comandoFinValido('Registrar cobro pedido #804BFC84 ref OP-55','cóbrale a la alameda lo que debe, operación OP-55',ped));
  assert.ok(!comandoFinValido('Registrar cobro pedido #804BFC84 ref OP-99','cóbrale lo que debe, operación OP-55',ped),'referencia inventada');
  assert.ok(!comandoFinValido('Ampliar crédito pedido #804BFC84 por S/ 9000','amplíale el crédito',ped),'monto inventado');
  assert.ok(!comandoFinValido('Autorizar factura pedido #ABCDEF12','factura eso',ped),'pedido inexistente');
  assert.ok(!comandoFinValido('Borrar todo','borra todo',ped));
});
test('Una orden nueva no se toma como «confirmar» de la propuesta anterior',()=>{assert.ok(!esConfirmacion('Aprobar OC-2026-005'));assert.ok(!esCancelacion('no tengo la referencia'));});
