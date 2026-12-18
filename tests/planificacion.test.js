import test from 'node:test';
import assert from 'node:assert/strict';
import {fuentesProducto,escalera,asignarParte,tamanoOP,LINEAS_OP} from '../lib/planificacion.js';
import {tiemposOP,detalleMaquinas,conflictos,mantenimientos,horarioEnDia,estadoOP,duracionOP,DIAS_OP,HORIZONTE_DIAS} from '../public/produccion-plan.js';
import {planHorizonte} from '../lib/programacion-sesion.js';
import {sumarDias,siguienteLaborable} from '../lib/rules.js';

// Día fijo: todo es relativo a «hoy», así que el resultado no depende de cuándo se ejecute.
const hoy='2026-12-14'; // lunes
const entrega=iso=>siguienteLaborable(sumarDias(String(iso).slice(0,10),1));

test('Duración de OP = tránsito acumulado + Q/R (fresca 30 min, UHT 40 min, evaporada 146 min 40 s)',()=>{
  assert.equal(duracionOP('PRD-003',50),30);assert.equal(duracionOP('PRD-001',80),40);
  assert.equal(Math.round(duracionOP('PRD-002',100)*60),146*60+40);
  const t=tiemposOP('PRD-002',100,'2026-12-16T12:30:00');
  assert.equal(t.fin,'2026-12-16T14:56:40');
});

test('Detalle por máquina de la OP UHT de 80 cajas que inicia a las 13:00 (especificación 13.2)',()=>{
  const m=detalleMaquinas('PRD-001',80,'2026-12-15T13:00:00');
  assert.deepEqual(m.map(x=>[x.codigo,x.ingreso.slice(11,16),x.ultima_salida.slice(11,16)]),[
    ['UHT-01','13:00','13:11'],['UHT-02','13:03','13:14'],['UHT-03','13:06','13:16'],['UHT-04','13:08','13:20'],['UHT-05','13:12','13:24'],
    ['UHT-06','13:16','13:30'],['UHT-07','13:22','13:34'],['UHT-08','13:26','13:36'],['UHT-09','13:28','13:38'],['UHT-10','13:30','13:40']]);
});

test('Disponible estimado = fin + recepción WMS + Calidad (fresca 24 h, UHT 72 h, evaporada 168 h)',()=>{
  assert.equal(tiemposOP('PRD-003',50,'2026-12-14T10:00:00').disponible,'2026-12-15T10:42:00');
  assert.equal(tiemposOP('PRD-001',80,'2026-12-15T13:00:00').disponible,'2026-12-18T13:52:00');
});

test('Calendario de mantenimiento: semanal y mensual, solo líneas y silos',()=>{
  const ev=mantenimientos('2026-12-14','2026-12-20');
  assert.ok(ev.some(e=>e.codigo==='UHT-07'&&e.fecha==='2026-12-16'&&e.disponible==='2026-12-16T10:30:00'));
  // 2.º jueves de diciembre 2026 = 10/12; 3.er jueves = 17/12: esterilizador UHT.
  assert.ok(ev.some(e=>e.codigo==='UHT-04'&&e.fecha==='2026-12-17'&&e.disponible==='2026-12-17T11:30:00'));
  const todos=mantenimientos('2026-12-01','2026-12-31');
  assert.ok(todos.every(e=>/^(?:FRE|UHT|EVA|MP)-/.test(e.codigo)),'PM no incluye almacén ni transporte');
  // Ejecutar el cálculo dos veces da las mismas OT (no se generan de nuevo al abrir la app).
  assert.deepEqual(mantenimientos('2026-12-14','2026-12-20'),ev);
});

test('Una OP nunca coincide con el mantenimiento ni la liberación de las máquinas de su ruta',()=>{
  // Miércoles 16/12: llenadora aséptica en mantenimiento hasta las 10:30 → la OP UHT pasa a las 13:00.
  assert.ok(conflictos('PRD-001',80,'2026-12-16T10:00:00').length);
  assert.equal(horarioEnDia('PRD-001',80,'2026-12-16',[]).inicio,'2026-12-16T13:00:00');
  // Horizonte completo de una sesión: ninguna OP con conflictos (mantenimiento u otra OP de la línea).
  const filas=[{id_plan:'PPPI-UHT-01',id_producto:'PRD-001',cajas:50,fecha_produccion:sumarDias(hoy,5)},{id_plan:'PPPI-EVA-01',id_producto:'PRD-002',cajas:80,fecha_produccion:sumarDias(hoy,7)},
    {id_plan:'PPPI-FRE-01',id_producto:'PRD-003',cajas:60,fecha_produccion:sumarDias(hoy,3)},{id_plan:'INSP-LOT-UHT-02',id_producto:'PRD-001',cajas:40,fecha_produccion:hoy}];
  const plan=planHorizonte(hoy,filas,`${hoy}T14:20:00`),ops=plan.filter(o=>!o.id_plan.startsWith('INSP-'));
  assert.equal(ops.length,Object.values(DIAS_OP).flat().length,'solo el calendario (las OP empiezan mañana)');
  // Ninguna OP nueva hoy: todas empiezan desde mañana (hoy + 1), con un solo formato de códigos.
  assert.equal(ops.filter(o=>o.inicio.startsWith(hoy)).length,0);
  for(const o of ops.filter(o=>o.nueva)){assert.match(o.id_plan,/^PPPI-(UHT|EVA|FRE)-\d{2}$/);assert.match(o.lote,/^LOT-(UHT|EVA|FRE)-\d{2}$/);assert.match(o.referencia_pp_pi,/^OP-(UHT|EVA|FRE)-\d{3}$/);}
  for(const o of ops){assert.deepEqual(conflictos(o.id_producto,o.cajas,o.inicio,ops,o.id_plan),[],o.id_plan);assert.ok(o.inicio.slice(0,10)<=sumarDias(hoy,HORIZONTE_DIAS));}
  assert.ok(plan.find(o=>o.id_plan==='INSP-LOT-UHT-02').disponible>hoy,'la cuarentena aún no termina');
});

test('Estado en vivo de una OP según el reloj operativo',()=>{
  const op={id_producto:'PRD-001',cajas:80,...tiemposOP('PRD-001',80,'2026-12-15T13:00:00')};
  assert.equal(estadoOP(op,'2026-12-15T12:59:00').fase,'PROGRAMADA');
  const e=estadoOP(op,'2026-12-15T13:20:00');assert.equal(e.fase,'EN_PROCESO');assert.equal(Math.round(e.pct*100),50);
  assert.equal(estadoOP(op,'2026-12-15T13:45:00').fase,'RECEPCION');
  assert.equal(estadoOP(op,'2026-12-18T00:00:00').fase,'CUARENTENA');
  assert.equal(estadoOP(op,'2026-12-24T00:00:00').fase,'DISPONIBLE');
  // Con los campos tal como vienen de la base (disponible_estimado).
  const db={id_producto:'PRD-001',cajas:80,inicio:op.inicio,fin:op.fin,recepcion_fin:op.recepcion_fin,disponible_estimado:op.disponible};
  assert.equal(estadoOP(db,'2026-12-18T00:00:00').fase,'CUARENTENA');
});

// Datos de un día cualquiera para el Agente Comercial: 250 UHT liberadas, 40 en cuarentena y dos OP programadas.
function uht({primeraReservada=false}={}){
  const op=(id,dia,cajas,libres=cajas)=>{const h=horarioEnDia('PRD-001',cajas,sumarDias(hoy,dia),[]);return {id_plan:id,cajas,libres,fecha_produccion:h.fecha,inicio:h.inicio,fin:h.fin,disponible_estimado:h.disponible,fecha_disponibilidad:h.disponible.slice(0,10)};};
  const insp=tiemposOP('PRD-001',40,`${sumarDias(hoy,-1)}T13:00:00`);
  return {disponibles:250,planes:[{id_plan:'INSP-LOT-UHT-02',cajas:40,libres:40,inicio:insp.inicio,disponible_estimado:insp.disponible,fecha_disponibilidad:insp.disponible.slice(0,10)},
    op('PPPI-UHT-D02',2,80,primeraReservada?0:80),op('PPPI-UHT-D10',10,80)]};
}

test('Prioridad: stock, cuarentena, OP programadas y, al final, una OP nueva',()=>{
  const f=fuentesProducto('PRD-001',500,uht(),hoy);
  assert.deepEqual(f.map(x=>x.tipo),['STOCK','CUARENTENA','OP','OP','OP_AMPLIADA']);
  assert.equal(f[1].entrega,entrega(f[1].disponible));
});

test('Tamaño de OP nueva: estándar, faltante si cabe en la máxima, y máxima si es mayor',()=>{
  assert.equal(tamanoOP('PRD-001',10),80);assert.equal(tamanoOP('PRD-001',95),95);assert.equal(tamanoOP('PRD-001',300),100);
  assert.equal(LINEAS_OP['PRD-002'].max,130);
});

test('OP nueva: el día siguiente a la última OP del producto; al priorizar se adelanta 2 días',()=>{
  const d={disponibles:250,planes:[uht().planes[1]]}; // última OP en hoy+2
  const f=fuentesProducto('PRD-001',400,d,hoy).filter(x=>x.tipo==='OP_NUEVA');
  assert.equal(f[0].op_nueva.fecha_produccion,sumarDias(hoy,3));
  assert.equal(f[0].op_nueva.cajas,70<=80?80:70);
  assert.equal(f[0].adelanto.fecha_produccion,sumarDias(hoy,1),'3 − 2 = 1 (no antes de mañana)');
});

test('Si la última OP es del día 10, esa misma OP aumenta su cantidad y al priorizar pasa al día 8',()=>{
  const f=fuentesProducto('PRD-001',500,uht(),hoy).find(x=>x.tipo==='OP_AMPLIADA');
  assert.equal(f.id_plan,'PPPI-UHT-D10');assert.equal(f.cajas,500-250-40-80-80);
  assert.equal(f.ampliacion.cajas_totales,80+f.cajas);
  assert.equal(f.adelanto.fecha_produccion,sumarDias(hoy,8));
});

test('Escalera: fecha pedida + resto junto; luego con OP adelantada; luego tres fechas',()=>{
  const F=siguienteLaborable(sumarDias(hoy,1));
  const items=[{id_producto:'PRD-001',cantidad:300,fuentes:fuentesProducto('PRD-001',300,uht(),hoy)}];
  const n1=escalera(items,F,1);
  assert.equal(n1.listas,250);
  // Con Calidad UHT de 72 h, adelantar la OP cae en sábado: misma fecha laborable, así que el nivel 2 se omite y pasa al 3.
  const n2=escalera(items,F,2);assert.ok(n2.nivel>=2);assert.ok(n2.T<=n1.T,'adelantar nunca aleja la fecha');
  const n3=escalera(items,F,3);assert.equal(n3.nivel,3);assert.deepEqual(n3.partes.map(p=>p.cajas),[250,40,10]);
});

test('Una OP reservada para otro pedido no se adelanta',()=>{
  const f=fuentesProducto('PRD-001',300,uht({primeraReservada:true}),hoy);
  assert.ok(!f.some(x=>x.id_plan==='PPPI-UHT-D02'));
  assert.ok(f.find(x=>x.id_plan==='PPPI-UHT-D10').adelanto,'la última, libre, sí');
});

test('No se entrega antes de que la fuente esté lista',()=>{
  const fuentes=fuentesProducto('PRD-001',300,uht(),hoy).map(x=>({...x}));
  assert.equal(asignarParte(fuentes,'PRD-001',300,siguienteLaborable(sumarDias(hoy,1))).faltan,50);
});
