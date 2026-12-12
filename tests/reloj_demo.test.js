import test from 'node:test';
import assert from 'node:assert/strict';
import {ejecutarConFechaSimulada,ejecutarEnEscenarioPC3} from '../lib/escenario.js';
import {fechaLimaHoy} from '../lib/rules.js';
import {capacidadPicking} from '../lib/almacen-chat.js';
test('fecha de sesión se propaga y se restaura al terminar; PC3 conserva corte',async()=>{
 const real=fechaLimaHoy();
 await ejecutarConFechaSimulada('2026-12-18',async()=>{await Promise.resolve();assert.equal(fechaLimaHoy(),'2026-12-18');});
 assert.equal(fechaLimaHoy(),real);
 await ejecutarEnEscenarioPC3(true,()=>ejecutarConFechaSimulada('2026-12-18',()=>assert.equal(fechaLimaHoy(),'2026-11-13')),'2026-11-13');
});
test('reloj activo impide recoger producción liberada con fecha futura',()=>{
 const rec={hoy:'2026-12-12',reloj_simulado:true,lineas:[{id_producto:'PRD-001',pedido:300,despachado:250}],lotes:[],produccion:[{id_producto:'PRD-001',estado:'LIBERADA',cajas:50,fecha_disponibilidad:'2026-12-18',fecha_liberacion:'2026-12-18'}],tramo_picking:{fecha:'2026-12-18'}};
 assert.equal(capacidadPicking(rec,'PRD-001'),250);
 assert.equal(capacidadPicking({...rec,hoy:'2026-12-18'},'PRD-001'),300);
});
