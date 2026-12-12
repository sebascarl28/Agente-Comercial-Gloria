// Reloj simulado: adelantar «hoy» solo dentro de la simulación y verlo reflejado en las reglas que dependen de la fecha.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ejecutarConDesfase,desfaseDias,normalizarDias,ahoraSimulado,MAX_DIAS_SIMULADOS} from '../lib/reloj.js';
import {fechaLimaHoy,sumarDias} from '../lib/rules.js';
import {ejecutarEnEscenarioPC3} from '../lib/escenario.js';
import {facturar} from '../lib/recorrido.js';
import {revisarCartera} from '../lib/finanzas-fase2.js';
import {casoPC4,entregar340} from './fin_caso_pc4.mjs';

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

test('Reloj + FIN-05: tras adelantar el reloj, la factura vence y el agente detecta la mora',async()=>{
  const repo=casoPC4();
  repo.clientes.push({id_cliente:'CLI-LA-001',razon_social:'La Alameda',ruc:'20100000001',linea_credito:30000,deuda_vigente:24260.8,plazo_credito_dias:30,credito_suspendido:false});
  const h=await entregar340(repo);
  const f=await facturar(repo,h,{hoy:'2026-12-14'});
  assert.ok(f.cuenta_por_cobrar);
  const antes=await revisarCartera(repo,{hoy:'2026-12-20'});
  assert.equal(antes.antiguedad.vencido,0);
  const despues=await ejecutarConDesfase(60,()=>revisarCartera(repo,{}));
  assert.equal(despues.hoy,sumarDias(fechaLimaHoy(),60));
  assert.equal(despues.antiguedad.vencido,24260.8,'con el reloj adelantado la factura ya está vencida');
});
