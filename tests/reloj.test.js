// Reloj simulado: adelantar «hoy» solo dentro de la simulación.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ejecutarConDesfase,desfaseDias,normalizarDias,ahoraSimulado,MAX_DIAS_SIMULADOS} from '../lib/reloj.js';
import {fechaLimaHoy,sumarDias} from '../lib/rules.js';
import {ejecutarEnEscenarioPC3} from '../lib/escenario.js';

test('Reloj: sin desfase la fecha es la real; con desfase se adelanta y no se filtra fuera del contexto',()=>{
  const real=fechaLimaHoy();
  assert.equal(desfaseDias(),0);
  assert.equal(ejecutarConDesfase(7,()=>fechaLimaHoy()),sumarDias(real,7));
  assert.equal(ejecutarConDesfase(0,()=>fechaLimaHoy()),real);
  assert.equal(fechaLimaHoy(),real);
});

test('Reloj: valores inválidos se ignoran y hay un tope',()=>{
  for(const v of [undefined,null,'',-3,'x',NaN,0])assert.equal(normalizarDias(v),0);
  assert.equal(normalizarDias('7'),7);assert.equal(normalizarDias(2.9),2);
  assert.equal(normalizarDias(99999),MAX_DIAS_SIMULADOS);
});

test('Reloj: el escenario PC3 también se adelanta desde su fecha de corte',()=>{
  const f=ejecutarEnEscenarioPC3(true,()=>ejecutarConDesfase(3,()=>fechaLimaHoy()),'2026-11-13');
  assert.equal(f,'2026-11-16');
});

test('Reloj: el instante simulado avanza días completos',()=>{
  const d=ejecutarConDesfase(2,()=>Date.parse(ahoraSimulado())-Date.now());
  assert.ok(Math.abs(d-2*86400000)<5000);
});
