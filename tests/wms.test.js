import test from 'node:test';
import assert from 'node:assert/strict';
import {generarCodigoDoc,estadoLote,loteDesdeOP,otrosProductos,ocupacion,ruta,posiciones,coordPosicion,NAVES,TIEMPOS_INGRESO,VIDA_UTIL_DIAS,tareaOtros,montacargasEnRecarga,alertaCamara,esOtros} from '../public/wms-modelo.js';
import {LINEAS_OP,tiemposOP,MTTO_SEMANAL,MTTO_MENSUAL,EVENTOS_WMS} from '../public/produccion-plan.js';

const op={id_plan:'PPPI-FRE-D01',id_producto:'PRD-003',cajas:50,referencia_pp_pi:'OP-FRE-002',lote:'L-FRE-20261215-001',fin:'2026-12-15T13:30:00'};

test('Calidad: fresca 24 h, UHT 72 h, evaporada 168 h; ingreso 5+7, 6+6, 9+9 min (= recepción de la OP)',()=>{
  assert.deepEqual(['PRD-003','PRD-001','PRD-002'].map(p=>LINEAS_OP[p].calidad_h),[24,72,168]);
  for(const p of ['PRD-003','PRD-001','PRD-002'])assert.equal(TIEMPOS_INGRESO[p].recepcion+TIEMPOS_INGRESO[p].putaway,LINEAS_OP[p].recepcion);
  assert.deepEqual(VIDA_UTIL_DIAS,{'PRD-003':20,'PRD-001':180,'PRD-002':270});
});

test('Documentos con un solo generador: VI/TO/COA/NC por lote y PC/GRE por pedido',()=>{
  assert.equal(generarCodigoDoc('VI','L-FRE-20261215-001'),'VI-L-FRE-20261215-001');
  assert.equal(generarCodigoDoc('gre','4b278d98-2504-4ca7-a253-8c6aa7d7b74d'),'GRE-4B278D98');
  assert.throws(()=>generarCodigoDoc('X','L-1'));assert.throws(()=>generarCodigoDoc('PC',''));
});

test('TRP → lote: no existe antes del fin de la OP; al llegar entra a recepción con VI y vence fin + vida útil',()=>{
  assert.equal(loteDesdeOP(op,'2026-12-15T13:29:59'),null);
  const l=loteDesdeOP(op,'2026-12-15T13:30:00');
  assert.deepEqual([l.id_lote,l.almacen,l.cajas,l.calidad,l.estado_wms,l.fecha_vencimiento,l.referencia_op],['L-FRE-20261215-001','ALM-FRIO',50,'EN_INSPECCION','EN_RECEPCION','2027-01-04','OP-FRE-002']);
  assert.deepEqual(l.documentos.map(d=>d.codigo),['VI-L-FRE-20261215-001']);
  assert.deepEqual(loteDesdeOP(op,'2026-12-15T13:36:00').documentos.map(d=>d.tipo),['VI','TO']);
  assert.equal(loteDesdeOP({...op,id_plan:'INSP-X'},'2026-12-16T00:00:00'),null);
});

test('Estado WMS por tiempo: recepción 5 min, putaway 7 min, cuarentena hasta el 100 % y decisión humana',()=>{
  const t=tiemposOP('PRD-003',50,'2026-12-15T13:00:00');
  const l={id_producto:'PRD-003',cajas:50,calidad:'EN_INSPECCION',reservadas:0,fin:t.fin,recepcion_fin:t.recepcion_fin,disponible:t.disponible};
  assert.equal(estadoLote(l,'2026-12-15T13:32:00').subfase,'RECEPCION');
  assert.equal(estadoLote(l,'2026-12-15T13:36:00').subfase,'PUTAWAY');
  const q=estadoLote(l,'2026-12-15T13:42:00');assert.equal(q.estado,'EN_INSPECCION');assert.equal(q.pct_calidad,0);
  assert.equal(estadoLote(l,'2026-12-16T01:42:00').pct_calidad,50);
  assert.equal(estadoLote(l,'2026-12-16T13:42:00').pct_calidad,100,'sigue EN_INSPECCION: nadie lo libera solo');
  assert.equal(estadoLote(l,'2026-12-20T00:00:00').estado,'EN_INSPECCION');
  assert.equal(estadoLote({...l,calidad:'LIBERADO'},'2026-12-17T00:00:00').estado,'LIBERADO');
  assert.equal(estadoLote({...l,calidad:'LIBERADO',reservadas:30},'2026-12-17T00:00:00').estado,'RESERVADO');
  assert.equal(estadoLote({...l,calidad:'BLOQUEADO'},'2026-12-17T00:00:00').estado,'BLOQUEADO');
  assert.equal(estadoLote({...l,calidad:'LIBERADO',cajas:0},'2026-12-17T00:00:00').estado,'DESPACHADO');
});

test('Otros productos: ciclo diario determinista, 30 % libre en racks y staging, nunca SKU de leche',()=>{
  const propias=new Set(['A-01-01','A-01-02','F-01-01']);
  for(const h of ['05:59','06:10','06:30','10:05','14:10','14:40','18:05','22:10','23:59']){
    const a=`2026-12-15T${h}:00`,o=otrosProductos(a,propias);
    assert.deepEqual(o,otrosProductos(a,propias),'mismo resultado al recalcular');
    assert.ok(o.lotes.every(l=>esOtros(l.id_producto)));
    assert.ok(o.lotes.every(l=>!propias.has(l.posicion)),'no ocupa posiciones de lotes propios');
    const oc=ocupacion([...propias].map(p=>({posicion:p,almacen:p[0]==='F'?'ALM-FRIO':'ALM-ATE',estado_wms:'LIBERADO'})),o,a);
    for(const x of Object.values(oc)){assert.ok(x.libre_pct>=30,h+' racks');assert.ok(x.staging.libre_pct>=30,h+' staging');assert.ok(x.montacargas.libres_pedidos>=1,h+' montacargas');}
  }
  const ingreso=otrosProductos('2026-12-15T06:10:00',propias).lotes.filter(l=>l.estado==='EN_RECEPCION');
  assert.equal(ingreso.length,12);assert.equal(ingreso.filter(l=>l.almacen==='ALM-ATE').length,8);
  assert.equal(otrosProductos('2026-12-15T06:25:00',propias).lotes.filter(l=>l.estado==='EN_RECEPCION').length,0);
  assert.ok(otrosProductos('2026-12-15T14:10:00',propias).lotes.some(l=>l.estado==='EN_PICKING'));
  assert.equal(otrosProductos('2026-12-15T18:05:00',propias).lotes.filter(l=>String(l.posicion).startsWith('ST-')).length,0,'los camiones de las 18:00 se llevan el staging');
  assert.equal(tareaOtros('2026-12-15T12:00:00'),null);assert.equal(tareaOtros('2026-12-15T22:10:00').tipo,'REABASTECIMIENTO');
});

test('Rutas en ángulo recto que no atraviesan racks; posiciones de rack válidas',()=>{
  for(const alm of Object.keys(NAVES)){
    const n=NAVES[alm],lista=posiciones(alm);assert.equal(lista.length,n.racks*n.bahias*4);
    const a=coordPosicion(lista[0]),b=coordPosicion(lista.at(-1)),r=ruta({x:n.x0+16,z:n.z1-4},{...b},alm);
    for(let i=1;i<r.length;i++){const p=r[i-1],q=r[i];assert.ok(p.x===q.x||p.z===q.z,'segmento en 90°');
      // Un tramo en Z dentro de la zona de racks solo va por el pasillo lateral o entra al hueco destino.
      if(p.x===q.x&&p.x!==b.x&&p.x!==n.x0+16)assert.equal(p.x,n.x0+2.5);}
    assert.ok(a.y<b.y||a.y===b.y);
  }
});

test('Mantenimiento: PM solo líneas y silos; eventos WMS (montacargas y cámara fría) reservados',()=>{
  assert.ok([...MTTO_SEMANAL.map(m=>m[2]),...MTTO_MENSUAL.map(m=>m[2])].every(c=>/^(FRE|UHT|EVA|MP)-/.test(c)));
  assert.equal(EVENTOS_WMS.CAMARA_FRIA.umbral_c,6);
  assert.deepEqual(montacargasEnRecarga('2026-12-15T13:10:00').map(r=>r.id),['MC-A3']);
  assert.equal(alertaCamara('2026-12-15T10:00:00',6.4).bloquea,'PRD-003');assert.equal(alertaCamara('2026-12-15T10:00:00',4).alerta,false);
});

test('Vista causal: al retroceder el reloj se ocultan lote, COA, NC y salida posteriores (sin tocar la base)',async()=>{
  const {loteCausal,coordPosicion,asignarPosicion,stockBaseOtros,capacidad}=await import('../public/wms-modelo.js');
  const l={id_lote:'L-1',id_plan:'PPPI-FRE-D01',fin:'2026-12-15T13:30:00',calidad:'LIBERADO',cajas:20,reservadas:30,pedidos:[{id_pedido:'P1',cajas:30}],posicion:'F-01-01',
    documentos:[{tipo:'VI',fecha:'2026-12-15T13:30:00'},{tipo:'TO',fecha:'2026-12-15T13:35:00'},{tipo:'COA',fecha:'2026-12-16T14:00:00',reservas:[{id_pedido:'P1',cajas:30}]},{tipo:'GRE',fecha:'2026-12-17T10:00:00',cajas:30}]};
  assert.equal(loteCausal(l,'2026-12-15T13:00:00'),null,'antes del TRP no existe');
  const a=loteCausal(l,'2026-12-16T10:00:00');assert.deepEqual([a.calidad,a.cajas,a.reservadas,a.pedidos.length,a.documentos.length],['EN_INSPECCION',50,0,0,2]);
  const b=loteCausal(l,'2026-12-16T15:00:00');assert.deepEqual([b.calidad,b.cajas,b.reservadas],['LIBERADO',50,30]);
  assert.equal(loteCausal(l,'2026-12-18T00:00:00'),l);
  const nc=loteCausal({...l,calidad:'BLOQUEADO',posicion:'JS-F-01',documentos:[{tipo:'NC',fecha:'2026-12-16T14:00:00',posicion_anterior:'F-02-01'}]},'2026-12-16T09:00:00');
  assert.deepEqual([nc.calidad,nc.posicion],['EN_INSPECCION','F-02-01']);
  // 4 niveles: la leche va primero a N1; los Otros, solo a N2–N4 y ~60 % de esos niveles.
  assert.equal(coordPosicion('F-01-04').nivel,3);assert.equal(asignarPosicion('ALM-FRIO',new Set(['F-01-01'])),'F-01-05');
  const base=stockBaseOtros('ALM-FRIO');assert.ok(base.every(x=>coordPosicion(x.posicion).nivel>0));
  const pct=base.length/(capacidad('ALM-FRIO')*3/4);assert.ok(pct>0.55&&pct<0.65,String(pct));
});
