// Agente de Finanzas · FIN-01 (crédito por pedido), FIN-02 (línea de crédito) y FIN-03 (cronograma de cobros).
import test from 'node:test';
import assert from 'node:assert/strict';
import {creditoDisponible,validarSolicitudLinea,armarExpediente,decidirLinea,validarDecisionLinea,ofertaVencida,cronogramaPagos,recalcularCronograma,compuertaFinanciera,validarQuienDecide,rechazarDecisionIA} from '../lib/finanzas-reglas.js';
import {PARAMETROS_FINANZAS,parametrosEfectivos,validarParametro} from '../lib/finanzas-parametros.js';
import {consultarCredito,solicitarLinea,decidirLineaEscalada,responderOfertaLinea,alConfirmarPedido,fijarParametro,panelJefatura} from '../lib/finanzas.js';
import {repoMemoria} from './repo_memoria.mjs';

const P=parametrosEfectivos();
const HOY='2026-12-11';
const cliente=(x={})=>({id_cliente:'CLI-1',razon_social:'Bodega Demo SAC',ruc:'20123456789',linea_credito:0,plazo_credito_dias:0,deuda_vigente:0,...x});
const repoCon=(c,historial=[])=>repoMemoria({pedido:{id_pedido:'p',lineas:[]},clientes:[c],historial:{[c.id_cliente]:historial}});

test('Parámetros: una sola tabla con los topes del documento por defecto y validación de ajustes',()=>{
  assert.equal(P.linea_nueva_max_monto,50000);assert.equal(P.linea_nueva_max_plazo_dias,45);assert.equal(P.ampliacion_max_pct,30);
  assert.equal(P.prorroga_max_dias,15);assert.equal(P.nc_max_monto,2000);assert.equal(P.ajuste_bancario_max,10);assert.equal(P.abono_sin_identificar_dias,10);
  assert.equal(P.lote_pago_max,20000);assert.equal(P.gasto_max,1000);
  assert.equal(P.modo_facturacion,'POR_ENTREGA');assert.equal(P.compuerta_financiera,false);assert.equal(P.vigencia_oferta_horas,48);
  for(const p of Object.values(PARAMETROS_FINANZAS))assert.ok(p.descripcion.length>10);
  assert.equal(parametrosEfectivos({nc_max_monto:3000}).nc_max_monto,3000);
  assert.throws(()=>validarParametro('nc_max_monto',-1),/no negativo/);
  assert.throws(()=>validarParametro('modo_facturacion','OTRO'),/POR_ENTREGA/);
  assert.throws(()=>validarParametro('inventado',1),/no existe/);
});

test('FIN-01: SUFICIENTE, INSUFICIENTE con saldo y alternativas, y SUSPENDIDO representable',()=>{
  assert.equal(creditoDisponible({linea:30000,deuda:5000,total:25000}).resultado,'SUFICIENTE');
  const i=creditoDisponible({linea:30000,deuda:10000,total:25629.6});
  assert.equal(i.resultado,'INSUFICIENTE');assert.equal(i.disponible,20000);assert.equal(i.faltante,5629.6);
  assert.deepEqual(i.alternativas,['CONTADO','ANTICIPO','AMPLIACION']);
  assert.match(i.regla,/nadie rechaza/);
  const s=creditoDisponible({linea:30000,deuda:0,total:10,suspendido:true});
  assert.equal(s.resultado,'SUSPENDIDO');assert.deepEqual(s.alternativas,['CONTADO','ANTICIPO']);
});

test('FIN-01: la consulta deja el evento CONSULTA_CREDITO en bitácora con la regla',async()=>{
  const repo=repoCon(cliente({linea_credito:30000,deuda_vigente:10000}));
  const r=await consultarCredito(repo,{id_cliente:'CLI-1',total:25629.6,id_cotizacion:'COT-1',momento:'ELEGIR_PAGO',hoy:HOY});
  assert.equal(r.resultado,'INSUFICIENTE');
  const e=repo.tablas.bitacora_eventos.at(-1);
  assert.equal(e.evento,'CONSULTA_CREDITO');assert.equal(e.id_documento,'COT-1');assert.match(e.detalle.regla,/FIN-01/);assert.equal(e.fecha_sim,HOY);
});

test('FIN-02: validación de la solicitud (RUC, monto, plazo, ampliación = línea mayor)',()=>{
  assert.throws(()=>validarSolicitudLinea({ruc:'123',monto:1000,plazo:30},P),/11 dígitos/);
  assert.throws(()=>validarSolicitudLinea({ruc:'20123456789',monto:1000001,plazo:30},P),/no superar/);
  assert.throws(()=>validarSolicitudLinea({ruc:'20123456789',monto:1000,plazo:121},P),/entre 1 y 120/);
  assert.throws(()=>validarSolicitudLinea({ruc:'20123456789',monto:20000,plazo:30,linea_actual:30000},P),/línea TOTAL mayor/);
  assert.equal(validarSolicitudLinea({ruc:'20123456789',monto:40000,plazo:30,linea_actual:30000},P).tipo,'AMPLIACION');
});

test('FIN-02: el agente aprueba dentro de su facultad y escala sobre el tope o con facturas vencidas',()=>{
  const exp=(x={})=>({linea_actual:0,plazo_actual:0,facturas_vencidas:0,monto_vencido:0,historial:{facturas_pagadas:0,pagos_tardios:0},...x});
  assert.equal(decidirLinea({solicitud:{monto:50000,plazo:45,tipo:'NUEVA'},expediente:exp()},P).decision,'APROBAR');
  assert.equal(decidirLinea({solicitud:{monto:50001,plazo:30,tipo:'NUEVA'},expediente:exp()},P).decision,'ESCALAR');
  assert.equal(decidirLinea({solicitud:{monto:10000,plazo:60,tipo:'NUEVA'},expediente:exp()},P).decision,'ESCALAR');
  const mora=decidirLinea({solicitud:{monto:1000,plazo:30,tipo:'NUEVA'},expediente:exp({facturas_vencidas:1,monto_vencido:900})},P);
  assert.equal(mora.decision,'ESCALAR');assert.match(mora.motivo,/vencida/);
  const bueno={linea_actual:30000,plazo_actual:30,historial:{facturas_pagadas:3,pagos_tardios:0}};
  assert.equal(decidirLinea({solicitud:{monto:39000,plazo:30,tipo:'AMPLIACION'},expediente:exp(bueno)},P).decision,'APROBAR');
  assert.equal(decidirLinea({solicitud:{monto:39001,plazo:30,tipo:'AMPLIACION'},expediente:exp(bueno)},P).decision,'ESCALAR');
  assert.equal(decidirLinea({solicitud:{monto:35000,plazo:30,tipo:'AMPLIACION'},expediente:exp({...bueno,historial:{facturas_pagadas:3,pagos_tardios:1}})},P).decision,'ESCALAR');
});

test('FIN-02: expediente con historial, deuda vigente, facturas vencidas y volumen',()=>{
  const e=armarExpediente({cliente:cliente({linea_credito:30000,plazo_credito_dias:30,deuda_vigente:900}),hoy:HOY,facturas:[
    {numero:'FAC-001',fecha:'2026-10-01',vencimiento:'2026-10-31',saldo:0,total:5000,fecha_pago:'2026-10-20'},
    {numero:'FAC-002',fecha:'2026-11-01',vencimiento:'2026-12-01',saldo:900,total:900}]});
  assert.equal(e.facturas_vencidas,1);assert.equal(e.monto_vencido,900);assert.equal(e.historial.facturas_pagadas,1);
  assert.equal(e.historial.dias_cobro_promedio,19);assert.equal(e.volumen_compra,5900);assert.equal(e.deuda_vigente,900);
});

test('FIN-02: aprobada por el agente → oferta; la línea se activa solo cuando el cliente acepta',async()=>{
  const c=cliente();const repo=repoCon(c);
  const r=await solicitarLinea(repo,{id_cliente:'CLI-1',monto:20000,plazo:30,hoy:HOY,ahora:'2026-12-11T10:00:00Z'});
  assert.equal(r.decision,'APROBAR');assert.equal(r.solicitud.estado,'OFERTADO');assert.equal(r.solicitud.responsable,'Agente de Finanzas');
  assert.equal(c.linea_credito,0); // aún no activa
  await responderOfertaLinea(repo,{id_solicitud:r.solicitud.id_solicitud,aceptar:true,hoy:HOY,ahora:'2026-12-11T12:00:00Z'});
  assert.equal(c.linea_credito,20000);assert.equal(c.plazo_credito_dias,30);
  const eventos=repo.tablas.bitacora_eventos.map(e=>e.evento);
  assert.deepEqual(eventos,['SOLICITUD_CREDITO','DECISION_FINANZAS','DECISION_FINANZAS']);
});

test('FIN-02: la oferta vence según el parámetro de vigencia',async()=>{
  const repo=repoCon(cliente());
  const r=await solicitarLinea(repo,{id_cliente:'CLI-1',monto:20000,plazo:30,hoy:HOY,ahora:'2026-12-11T10:00:00Z'});
  await assert.rejects(()=>responderOfertaLinea(repo,{id_solicitud:r.solicitud.id_solicitud,aceptar:true,ahora:'2026-12-14T10:00:01Z'}),/venció/);
  assert.equal(ofertaVencida({ofrecido_en:'2026-12-11T10:00:00Z',ahora:'2026-12-13T09:00:00Z'},P),false);
});

test('FIN-02: sobre el tope escala con expediente; decide la Jefatura (no el agente, no quien escaló) con motivo obligatorio',async()=>{
  const c=cliente({linea_credito:30000,plazo_credito_dias:30});const repo=repoCon(c);
  const r=await solicitarLinea(repo,{id_cliente:'CLI-1',monto:80000,plazo:30,hoy:HOY});
  assert.equal(r.decision,'ESCALAR');assert.equal(r.solicitud.estado,'ESCALADA_JEFATURA_FINANZAS');assert.ok(r.solicitud.expediente.historial);
  assert.equal(repo.tablas.bitacora_eventos.at(-1).evento,'ESCALAMIENTO_FINANZAS');
  const id=r.solicitud.id_solicitud;
  await assert.rejects(()=>decidirLineaEscalada(repo,{id_solicitud:id,decision:'APROBAR',monto:80000,plazo:30,actor:'Agente de Finanzas'}),/no lo puede decidir un agente/);
  await assert.rejects(()=>decidirLineaEscalada(repo,{id_solicitud:id,decision:'CONTRAOFERTA',monto:40000,plazo:30,actor:'Ana Jefa'}),/motivo es obligatorio/);
  await assert.rejects(()=>decidirLineaEscalada(repo,{id_solicitud:id,decision:'CONTRAOFERTA',monto:20000,plazo:30,motivo:'x',actor:'Ana Jefa'}),/Nunca se reduce/);
  await assert.rejects(()=>decidirLineaEscalada(repo,{id_solicitud:id,decision:'APROBAR',monto:80000,plazo:30,actor:'Ana Jefa',origen:'IA'}),/La IA solo interpreta/);
  const d=await decidirLineaEscalada(repo,{id_solicitud:id,decision:'CONTRAOFERTA',monto:40000,plazo:30,motivo:'Volumen aún bajo',actor:'Ana Jefa'});
  assert.equal(d.solicitud.estado,'OFERTADO');assert.equal(d.solicitud.monto_ofrecido,40000);
  await responderOfertaLinea(repo,{id_solicitud:id,aceptar:true});
  assert.equal(c.linea_credito,40000);
});

test('Regla de oro 5 y 10: nadie aprueba su propia excepción; la IA no decide',()=>{
  assert.throws(()=>validarQuienDecide({escalado_por:'Luis',decide:'luis'}),/propia excepción/);
  assert.throws(()=>validarQuienDecide({escalado_por:'Agente de Finanzas',decide:'Agente de Finanzas'}),/agente/);
  assert.ok(validarQuienDecide({escalado_por:'Agente de Finanzas',decide:'Ana Jefa'}));
  assert.throws(()=>rechazarDecisionIA('IA'),/IA solo interpreta/);
});

test('FIN-03: cronograma por forma de pago y deuda a comprometer',()=>{
  assert.deepEqual(cronogramaPagos({forma_pago:'CONTADO',total:7080,hoy:HOY},P).pagos,[{tipo:'CONTADO',monto:7080,fecha_vencimiento:HOY}]);
  const a=cronogramaPagos({forma_pago:'ANTICIPO',total:1000,hoy:HOY,entregas:[{fecha:'2026-12-14'},{fecha:'2026-12-15'}]},P);
  assert.deepEqual(a.pagos,[{tipo:'ANTICIPO_40',monto:400,fecha_vencimiento:HOY},{tipo:'SALDO_60',monto:600,fecha_vencimiento:'2026-12-15'}]);
  const c=cronogramaPagos({forma_pago:'CREDITO',total:25629.6,hoy:HOY,plazo_dias:0},P);
  assert.equal(c.pagos[0].fecha_vencimiento,'2027-01-10');assert.equal(c.deuda_a_comprometer,25629.6);
  const v2=recalcularCronograma({pagos:c.pagos,entregas_v1:[{fecha:'2026-12-14'}],entregas_v2:[{fecha:'2026-12-14'},{fecha:'2026-12-15'}]});
  assert.equal(v2.desplazamiento_dias,1);assert.equal(v2.pagos[0].fecha_vencimiento,'2027-01-11');
});

test('FIN-03: compuerta financiera existe y está APAGADA por defecto',()=>{
  const pagos=[{tipo:'CONTADO',monto:100,estado:'PENDIENTE'}];
  assert.equal(compuertaFinanciera({forma_pago:'CONTADO',pagos},P).retenido,false);
  const r=compuertaFinanciera({forma_pago:'CONTADO',pagos},{...P,compuerta_financiera:true});
  assert.equal(r.retenido,true);assert.match(r.motivo,/retenido/);
});

test('FIN-03: PEDIDO_CONFIRMADO genera los cobros esperados y deja el evento',async()=>{
  const repo=repoCon(cliente());
  await alConfirmarPedido(repo,{id_pedido:'ped-9',forma_pago:'ANTICIPO',total:1000,hoy:HOY,entregas:[{fecha:'2026-12-14'}]});
  assert.equal(repo.tablas.pagos.length,2);
  const e=repo.tablas.bitacora_eventos.at(-1);assert.equal(e.evento,'PEDIDO_CONFIRMADO');assert.equal(e.id_pedido,'ped-9');
});

test('Jefatura de Finanzas: fija topes (persona, no agente) y queda en bitácora; el panel muestra reporte',async()=>{
  const repo=repoCon(cliente());
  await assert.rejects(()=>fijarParametro(repo,{clave:'nc_max_monto',valor:3000,actor:'Agente de Finanzas'}),/una persona/);
  await fijarParametro(repo,{clave:'linea_nueva_max_monto',valor:10000,actor:'Ana Jefa'});
  const r=await solicitarLinea(repo,{id_cliente:'CLI-1',monto:20000,plazo:30,hoy:HOY});
  assert.equal(r.decision,'ESCALAR'); // con el nuevo tope, 20 000 ya excede la facultad
  const panel=await panelJefatura(repo);
  assert.equal(panel.parametros.find(p=>p.clave==='linea_nueva_max_monto').valor,10000);
  assert.equal(panel.solicitudes_credito.length,1);assert.ok(panel.reporte.conteo.PARAMETRO_AJUSTADO);
});
