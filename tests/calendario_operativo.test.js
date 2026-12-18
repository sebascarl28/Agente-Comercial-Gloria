import test from 'node:test';
import assert from 'node:assert/strict';
import {fechaPrimeraEntrega,siguienteLaborable,esDiaLaborable,fechaCobertura} from '../lib/rules.js';
import {mensajeClienteNatural} from '../lib/mensaje-cliente.js';
test('inicio sábado 19: entrega lunes 21, feriado 25 pasa al 28',()=>{assert.equal(fechaPrimeraEntrega('2026-12-19'),'2026-12-21');assert.equal(siguienteLaborable('2026-12-25'),'2026-12-28');assert.equal(esDiaLaborable('2026-12-20'),false);});
test('no promete entregas durante feriados ni altera cantidad disponible',()=>assert.equal(fechaCobertura([{libres:50,fecha_disponibilidad:'2026-12-25'}],50),'2026-12-28'));
test('mensaje comercial preserva cantidades y condición sin jerga',()=>{const s=mensajeClienteNatural('20 cajas sujetas a la liberación de Calidad y a la confirmación del despacho.');assert.match(s,/20 cajas/);assert.match(s,/pendiente de confirmación/);assert.doesNotMatch(s,/Calidad|liberación/);});

test('confirmación comercial conserva el compromiso y no revela producción ni Calidad',()=>{const s=mensajeClienteNatural('Pedido registrado. Una parte viene de producción y queda sujeta a la liberación de Calidad y a la confirmación del despacho.');assert.match(s,/Pedido registrado/);assert.doesNotMatch(s,/producción|Calidad|liberación/);});
