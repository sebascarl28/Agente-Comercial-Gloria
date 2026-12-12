import test from 'node:test';
import assert from 'node:assert/strict';
import {fechaInicialReparto,recordarReparto,decidirRepartoPendiente} from '../lib/entregas-conversacion.js';
const hoy='2026-12-12',id='PRD-001';
const q={id_cotizacion:'q1',estado:'BORRADOR',id_producto:id,cantidad:300,items:[{id_producto:id,cantidad:300,disponibilidad:{disponibles:250,planificadas:50,planes:[{libres:50,fecha_disponibilidad:'2026-12-18'}]}}],entregas:[],entrega_aceptada:false};
const m='quiero 300 cajas de leche uht para el 15 de diciembre';
const estado={hoy,esperando:'ELEGIR_ENTREGA',preferencia_reparto:fechaInicialReparto(m,q,hoy)};
const esperado=[{id_producto:id,cajas:250,fecha:'2026-12-15'},{id_producto:id,cajas:50,fecha:'2026-12-18'}];
test('conversación reportada: otras cajas el 18, luego aceptación de entrega separado',()=>{
 assert.equal(estado.preferencia_reparto.primera,'2026-12-15');
 const x=decidirRepartoPendiente('las otras cajas el 18 por favor',q,estado);
 assert.equal(x.tipo,'proponer');assert.deepEqual(x.partes,esperado);
 const z=decidirRepartoPendiente('Acepto la entrega separado',{...q,entregas:x.partes},{...estado,esperando:'ACEPTAR_ENTREGA'});
 assert.equal(z.tipo,'aceptar');assert.deepEqual(z.partes,esperado);
});
test('sesión antigua recupera la fecha original sin reiniciar la cotización',()=>{
 const p=recordarReparto(q,{hoy,esperando:'ELEGIR_ENTREGA'},[{rol:'cliente',texto:m},{rol:'agente',texto:'¿Por partes o juntas?'},{rol:'cliente',texto:'sí'}]);
 assert.equal(p.primera,'2026-12-15');
 assert.equal(recordarReparto({...q,id_cotizacion:'otra'},{...estado,esperando:'ELEGIR_PAGO'},[]),null);
});
test('separado, fraccionadas y por partes seleccionan reparto, no aceptan pedido',()=>{
 for(const s of ['por partes','acepto la entrega separado','entregas fraccionadas','por separado','entrega parcial','en partes']){
 const x=decidirRepartoPendiente(s,q,estado);assert.equal(x.tipo,'proponer',s);assert.deepEqual(x.partes,esperado);}
 assert.equal(decidirRepartoPendiente('sí',q,estado),null);
});
test('no se cambia fecha, producto o cantidad por una consulta, condición o falta de cobertura',()=>{
 for(const s of ['las otras cajas el 17','las 40 restantes el 18','no quiero por partes','¿puedo recibir las restantes el 18?','por partes o juntas','las 50 restantes de fresca el 18','las otras cajas el 18 si me dan crédito']){
 const x=decidirRepartoPendiente(s,q,estado);if(s.includes('credito')||s.includes('crédito'))assert.equal(x,null);else assert.equal(x.tipo,'aclarar',s);}
});
test('fechas variables no se fijan al ejemplo ni se acepta una propuesta modificada sin confirmar',()=>{
 for(const [s,f] of [['las otras cajas el 18/12','2026-12-18'],['las 50 restantes el 21 de diciembre','2026-12-21'],['las 50 restantes el 2026-12-22','2026-12-22']]){
 const x=decidirRepartoPendiente(s,q,estado);assert.equal(x.partes[0].fecha,'2026-12-15');assert.equal(x.partes[1].fecha,f);}
 const x=decidirRepartoPendiente('Acepto las restantes el 21 de diciembre',{...q,entregas:esperado},{...estado,esperando:'ACEPTAR_ENTREGA'});
 assert.equal(x.tipo,'proponer');assert.equal(x.partes[1].fecha,'2026-12-21');
});
test('usa cantidades y fechas de producción actuales, no números de Delia',()=>{
 const z={...q,id_cotizacion:'q2',cantidad:160,items:[{id_producto:id,cantidad:160,disponibilidad:{disponibles:100,planificadas:60,planes:[{libres:60,fecha_disponibilidad:'2026-12-23'}]}}]};
 const h={hoy,esperando:'ELEGIR_ENTREGA',preferencia_reparto:fechaInicialReparto('quiero 160 cajas de UHT el 19 de diciembre',z,hoy)};
 assert.deepEqual(decidirRepartoPendiente('las restantes el 24',z,h).partes,[{id_producto:id,cajas:100,fecha:'2026-12-19'},{id_producto:id,cajas:60,fecha:'2026-12-24'}]);
 assert.equal(decidirRepartoPendiente('por partes',{...z,estado:'CONFIRMADA'},h),null);
});
