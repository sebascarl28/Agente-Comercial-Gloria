import test from 'node:test';
import assert from 'node:assert/strict';
import {documentosOP,materialesOP} from '../public/produccion-docs.js';
import {tiemposOP} from '../public/produccion-plan.js';

const op=(id_producto,cajas,inicio,extra={})=>({id_plan:'P',id_producto,cajas,referencia_pp_pi:`OP-${{'PRD-001':'UHT','PRD-002':'EVA','PRD-003':'FRE'}[id_producto]}-007`,lote:'L-X',emitida:'2026-12-15T09:00:00',...tiemposOP(id_producto,cajas,inicio),...extra});
const req=(o,c)=>materialesOP(o,o.inicio).find(m=>m.codigo===c).requerido;
const estados=(o,h)=>Object.fromEntries(documentosOP(o,h).docs.map(d=>[d.clave,d.estado]));

test('BOM: UHT 80 cajas = 992 L y 960 envases; evaporada 100 = 4.000 L y 4.800 latas; fresca 50 = 620 L y 600 botellas',()=>{
  const u=op('PRD-001',80,'2026-12-15T13:00:00'),e=op('PRD-002',100,'2026-12-16T12:30:00'),f=op('PRD-003',50,'2026-12-14T10:00:00');
  assert.equal(req(u,'MP-LECHE'),992);assert.equal(req(u,'ENV-ASE-1L'),960);assert.equal(req(u,'CAJ-12'),80);
  assert.equal(req(e,'MP-LECHE'),4000);assert.equal(req(e,'LATA-400'),4800);assert.equal(req(e,'TAPA-LATA'),4800);
  assert.equal(req(f,'MP-LECHE'),620);assert.equal(req(f,'BOT-1L'),600);assert.equal(req(f,'TAPA-BOT'),600);
});

test('Cada documento nace en su acontecimiento (OP UHT de 80 cajas a las 13:00)',()=>{
  const o=op('PRD-001',80,'2026-12-15T13:00:00');
  assert.deepEqual(estados(o,'2026-12-15T10:00:00'),{OP:'Generado',SEM:'Pendiente de generación',RFC:'Pendiente de generación',ICO:'Pendiente de generación',TRP:'Pendiente de generación'});
  assert.equal(estados(o,'2026-12-15T12:35:00').SEM,'En actualización');
  assert.equal(estados(o,'2026-12-15T12:50:00').SEM,'Completado');
  assert.equal(documentosOP(o,'2026-12-15T12:50:00').estadoOP,'LIBERADA PARA PRODUCCIÓN');
  // 13:40: termina la fabricación; el ICO se emite y la transferencia empieza (en ese orden).
  const f=documentosOP(o,'2026-12-15T13:40:00');
  assert.equal(f.estadoOP,'FABRICADA');assert.equal(f.docs[2].estado,'Completado');assert.equal(f.docs[3].estado,'Completado');assert.equal(f.docs[4].estado,'En actualización');
  const h=f.historial.map(e=>e.texto);assert.ok(h.findIndex(x=>/ICO emitido/.test(x))<h.findIndex(x=>/TRP generado/.test(x)));
  // 13:52: recibido y ubicado → OP cerrada, lote en cuarentena.
  const c=documentosOP(o,'2026-12-15T13:52:00');assert.equal(c.estadoOP,'CERRADA');assert.equal(c.docs[4].estado,'Completado');assert.equal(c.docs[4].estado_documento,'UBICADO');
  assert.deepEqual(c.docs.map(d=>d.codigo),['OP-UHT-007','SEM-UHT-007','RFC-UHT-007','ICO-UHT-007','TRP-UHT-007']);
});

test('A las 13:15 (OP UHT de las 13:00): estado de cada máquina y documentos futuros pendientes',()=>{
  const d=documentosOP(op('PRD-001',80,'2026-12-15T13:00:00'),'2026-12-15T13:15:00');
  const m=Object.fromEntries(d.maquinas.map(x=>[x.codigo,x.estado]));
  assert.equal(d.estadoOP,'EN EJECUCIÓN');
  assert.equal(m['UHT-01'],'COMPLETADA');assert.equal(m['UHT-02'],'COMPLETADA');
  assert.equal(m['UHT-03'],'EN EJECUCIÓN');assert.equal(m['UHT-04'],'EN EJECUCIÓN');assert.equal(m['UHT-05'],'EN EJECUCIÓN');
  for(const k of ['UHT-06','UHT-07','UHT-08','UHT-09','UHT-10'])assert.equal(m[k],'PENDIENTE');
  assert.equal(d.docs[1].estado,'Completado');assert.equal(d.docs[2].estado,'En actualización');
  assert.equal(d.docs[3].codigo,null);assert.equal(d.docs[4].codigo,null);
  assert.equal(d.fabricadas,0,'aún no hay cajas paletizadas');
  // No se registra el fin efectivo de una máquina que no terminó.
  assert.equal(d.maquinas.find(x=>x.codigo==='UHT-04').fin_efectivo,null);
});

test('Consumo por etapa: las cajas secundarias no se consumen mientras la leche está en tratamiento',()=>{
  const o=op('PRD-001',80,'2026-12-15T13:00:00'),mats=materialesOP(o,'2026-12-15T13:15:00');
  assert.ok(mats.find(x=>x.codigo==='MP-LECHE').consumido>0);
  assert.equal(mats.find(x=>x.codigo==='CAJ-12').consumido,0);
  assert.equal(mats.find(x=>x.codigo==='ENV-ASE-1L').entregado,960);
  const fin=materialesOP(o,'2026-12-15T13:40:00');assert.ok(fin.every(x=>x.consumido===x.requerido));
});

test('Saltar el reloj varias horas procesa los acontecimientos en orden, sin duplicar ni omitir',()=>{
  const o=op('PRD-002',100,'2026-12-16T12:30:00');
  const h=documentosOP(o,'2026-12-17T08:00:00').historial;
  assert.equal(new Set(h.map(e=>e.hora+e.texto)).size,h.length);
  assert.ok(h.some(e=>/OP cerrada/.test(e.texto)));
  for(let i=1;i<h.length;i++)assert.ok(h[i-1].hora<=h[i].hora);
  // Evaporada: fin 14:56:40, recepción de 18 min → ubicada 15:14:40.
  assert.equal(documentosOP(o,'2026-12-17T08:00:00').trp.ubicado,'2026-12-16T15:14:40');
});
