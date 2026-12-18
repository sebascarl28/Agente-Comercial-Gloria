import test from 'node:test';
import assert from 'node:assert/strict';
import {asignarFlota,consolidado,tripulacion,minutosDescarga,costoRuta,elegirRuta,telemetria,rutaProvisional,PLANTA,horarioRuta} from '../public/tms-modelo.js';

const L=(...x)=>x.map(([p,c])=>({id_producto:p,cajas:c}));
test('Flota: frío solo en refrigerados, mínimo de camiones y bi-temperatura para mezclas',()=>{
  assert.deepEqual(asignarFlota(L(['PRD-003',120])).map(c=>c.vehiculo),['VEH-01']);
  assert.deepEqual(asignarFlota(L(['PRD-001',300])).map(c=>c.vehiculo),['VEH-02']);
  const mix=asignarFlota(L(['PRD-003',300],['PRD-001',500]));assert.deepEqual(mix.map(c=>[c.vehiculo,c.modo]),[['VEH-03','bitemp']]);
  // Nunca leche fresca en el furgón seco.
  for(const c of asignarFlota(L(['PRD-003',700],['PRD-001',900],['PRD-002',500])))if(c.vehiculo==='VEH-02')assert.ok(!c.lineas.some(l=>l.id_producto==='PRD-003'));
  assert.deepEqual(asignarFlota(L(['PRD-001',2400])).map(c=>c.vehiculo),['VEH-04']);
  const total=asignarFlota(L(['PRD-003',700],['PRD-001',900],['PRD-002',500])).reduce((s,c)=>s+c.cajas,0);assert.equal(total,2100);
});
test('Consolidado ≥25 % libre (120–220 cajas compatibles) y tripulación con ayudante',()=>{
  const c=asignarFlota(L(['PRD-001',300]))[0],k=consolidado(c,'x',{lat:-12.07,lng:-77});
  assert.ok(k.cajas>=120&&k.cajas<=220);assert.ok(['PRD-001','PRD-002'].includes(k.producto));
  assert.equal(consolidado(asignarFlota(L(['PRD-001',600]))[0],'x',{lat:-12,lng:-77}),null);
  const t=tripulacion({...c,cajas:350},{mayorista:false});assert.equal(t.conductor.nombre,'Luis Cárdenas');assert.match(t.ayudante.motivo,/300/);
  assert.equal(tripulacion({vehiculo:'VEH-01',cajas:100},{mayorista:false}).ayudante,null);
});
test('Descarga 15 + 2 min por cada 50 cajas; costo de ruta y ventana',()=>{
  assert.deepEqual([100,700,1250].map(minutosDescarga),[19,43,65]);
  assert.equal(costoRuta(24,60,5,12),((24/12)*16.5+5+28));
  const r=elegirRuta([{km:20,min:200,peajes:0},{km:30,min:60,peajes:10}],'08:00–12:00','VEH-02');assert.equal(r.elegida,'R2');
  assert.equal(elegirRuta([{km:20,min:400}],'08:00–12:00','VEH-02').coordinar_ventana,true);
  assert.equal(horarioRuta('08:00–12:00',30).hora_salida,'07:30');assert.equal(horarioRuta('08:00–12:00',200).hora_salida,'06:00');
});
test('Telemetría por reloj simulado: avanza, se detiene en accidente, descarga y es reproducible al retroceder',()=>{
  const t={vehiculo:'VEH-02',modo:'seco',cajas:100,ruta:rutaProvisional(PLANTA,{lat:-12.07,lng:-77.03}),salida_sim:'2026-12-15T08:00:00',incidentes:[]};
  const a=telemetria(t,'2026-12-15T08:20:00'),b=telemetria(t,'2026-12-15T08:40:00');assert.ok(b.km>a.km&&a.km>0);
  assert.deepEqual(telemetria(t,'2026-12-15T08:20:00'),a,'misma hora, mismo punto');
  const acc={...t,incidentes:[{tipo:'ACCIDENTE',inicio:'2026-12-15T08:20:00'}]};
  assert.equal(telemetria(acc,'2026-12-15T08:50:00').km,telemetria(acc,'2026-12-15T08:21:00').km);
  const fin=telemetria(t,'2026-12-15T12:00:00');assert.equal(fin.pct,100);assert.equal(fin.descarga.min,19);assert.equal(fin.descarga.completa,true);
  assert.equal(telemetria(t,'2026-12-15T07:59:00').estado,'PROGRAMADO');
});
