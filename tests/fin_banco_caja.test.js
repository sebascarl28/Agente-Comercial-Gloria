// Agente de Finanzas · FIN-07 (conciliación bancaria) y FIN-12 (flujo de caja proyectado).
import test from 'node:test';
import assert from 'node:assert/strict';
import {facturar,recibirAbono} from '../lib/recorrido.js';
import {conciliarExtracto,registrarPromesaPago,proyectarFlujoCaja} from '../lib/finanzas-fase2.js';
import {alConfirmarPedido} from '../lib/finanzas.js';
import {cruzarBanco,accionPartida,validarExtracto,proyectarCaja,explicarVariacion} from '../lib/finanzas-cartera.js';
import {parametrosEfectivos} from '../lib/finanzas-parametros.js';
import {casoPC4,entregar340,ID} from './fin_caso_pc4.mjs';

const P=parametrosEfectivos();

test('Reglas FIN-07: las seis clases y el puente deja el control en cero',()=>{
  const erp=[{id:'E1',referencia:'FAC-001',monto:600,fecha:'2026-12-07'},{id:'E2',referencia:'FAC-002',monto:500,fecha:'2026-12-07'},
    {id:'E3',referencia:'FAC-003',monto:300,fecha:'2026-12-01'},{id:'E4',referencia:'FAC-004',monto:200,fecha:'2026-12-07'},{id:'E5',referencia:'FAC-005',monto:100,fecha:'2026-12-07'}];
  const banco=[{id:'B1',referencia:'FAC-001',monto:600,fecha:'2026-12-07'},{id:'B2',referencia:'FAC-002',monto:505,fecha:'2026-12-07'},
    {id:'B3',referencia:'FAC-003',monto:300,fecha:'2026-12-10'},{id:'B4',referencia:'DEP-77',monto:360,fecha:'2026-12-07'},
    {id:'B5',referencia:'FAC-004',monto:200,fecha:'2026-12-07'},{id:'B6',referencia:'FAC-004',monto:200,fecha:'2026-12-07'}];
  const r=cruzarBanco({erp,banco},P);
  assert.deepEqual(r.conteo,{CONCILIADO:2,SOLO_ERP:1,SOLO_BANCO:1,DUPLICADO_BANCO:1,IMPORTE_DISTINTO:1,FECHA_FUERA:1});
  assert.equal(r.diferencia,465);assert.equal(r.control,0);
  assert.equal(r.puente.SOLO_BANCO,360);assert.equal(r.puente.SOLO_ERP,-100);assert.equal(r.puente.IMPORTE_DISTINTO,5);
  const acc=c=>accionPartida(r.partidas.find(p=>p.clase===c),P).accion;
  assert.equal(acc('SOLO_BANCO'),'ABONO_POR_IDENTIFICAR');assert.equal(acc('DUPLICADO_BANCO'),'ESCALAR');assert.equal(acc('IMPORTE_DISTINTO'),'AJUSTE');
  assert.equal(acc('SOLO_ERP'),'VERIFICAR');assert.equal(acc('FECHA_FUERA'),'VERIFICAR');
  assert.equal(accionPartida({clase:'IMPORTE_DISTINTO',diferencia:10.01},P).accion,'ESCALAR');
  assert.throws(()=>validarExtracto([]),/no tiene movimientos/);
  assert.throws(()=>validarExtracto([{monto:0,fecha:'2026-12-01'}]),/distinto de cero/);
});

test('FIN-07 ejemplo S13: ERP S/ 62 360 vs banco S/ 62 000; la diferencia de S/ 360 queda explicada por el puente',()=>{
  const erp=[{id:'E1',referencia:'R1',monto:62000,fecha:'2026-12-01'},{id:'E2',referencia:'R2',monto:360,fecha:'2026-12-05'}];
  const r=cruzarBanco({erp,banco:[{id:'B1',referencia:'R1',monto:62000,fecha:'2026-12-01'}]},P);
  assert.equal(r.diferencia,-360);assert.equal(r.puente.SOLO_ERP,-360);assert.equal(r.control,0);
});

test('FIN-07 con el caso La Alameda: cobro conciliado, abono solo banco pasa a «por identificar», duplicado escala, ajuste menor lo registra el agente',async()=>{
  const repo=casoPC4(),h=await entregar340(repo);
  await facturar(repo,h);
  await recibirAbono(repo,{...h,monto:10000,referencia:'OP-123',fecha:'2026-12-15',hoy:'2026-12-15'});
  await recibirAbono(repo,{...h,monto:5000,referencia:'OP-124',fecha:'2026-12-16',hoy:'2026-12-16'});
  const r=await conciliarExtracto(repo,{hoy:'2026-12-20',referencia:'EXT-DIC',saldo_final:80000,lineas:[
    {id:'BAN-001',referencia:'OP-123',monto:10000,fecha:'2026-12-15'},
    {id:'BAN-002',referencia:'OP-124',monto:5004,fecha:'2026-12-16'},
    {id:'BAN-003',referencia:'DEP SIN REF',monto:750,fecha:'2026-12-17'},
    {id:'BAN-004',referencia:'OP-123',monto:10000,fecha:'2026-12-15'}]});
  assert.equal(r.conteo.CONCILIADO,1);assert.equal(r.conteo.IMPORTE_DISTINTO,1);assert.equal(r.conteo.SOLO_BANCO,1);assert.equal(r.conteo.DUPLICADO_BANCO,1);
  assert.equal(r.control,0);
  assert.ok(repo.tablas.abonos.some(a=>a.estado==='POR_IDENTIFICAR'&&a.monto===750));
  assert.ok(repo.tablas.casos_finanzas.some(c=>c.tipo==='RECLAMO_BANCO'&&c.responsable==='Jefatura de Finanzas'));
  assert.ok(repo.tablas.bitacora_eventos.some(e=>e.evento==='DECISION_FINANZAS'&&/Ajuste bancario de S\/ 4.00/.test(e.accion)));
  assert.ok(repo.tablas.bitacora_eventos.some(e=>e.evento==='EXTRACTO_BANCARIO'));
});

test('Reglas FIN-12: proyección diaria, lo vencido entra hoy, alerta bajo la caja mínima y explicación de variaciones',()=>{
  const movs=[{fecha:'2027-01-05',monto:100,evento:'X',id_documento:'a'},{fecha:'2026-12-01',monto:50,evento:'X',id_documento:'b'},{fecha:'2027-01-10',monto:-500,evento:'Y',id_documento:'c'},{fecha:'2027-03-01',monto:999,evento:'X',id_documento:'d'}];
  const r=proyectarCaja({saldo_inicial:200,movimientos:movs,hoy:'2027-01-01'},P);
  assert.equal(r.dias[0].saldo,250);assert.equal(r.saldo_final,-150);assert.equal(r.alerta.fecha,'2027-01-10');
  assert.equal(proyectarCaja({saldo_inicial:1000,movimientos:movs,hoy:'2027-01-01'},P).alerta,null);
  const v=explicarVariacion([{evento:'X',id_documento:'a',fecha:'2027-01-05',monto:100}],[{evento:'X',id_documento:'a',fecha:'2027-01-20',monto:100},{evento:'Z',id_documento:'n',fecha:'2027-01-02',monto:5}]);
  assert.deepEqual(v.map(x=>x.tipo).sort(),['CAMBIO','NUEVO']);
});

test('FIN-12 con el caso: cobros esperados sin facturar, luego la CxC; una promesa de pago mueve la fecha (S14: pago el día 45)',async()=>{
  const repo=casoPC4();
  await alConfirmarPedido(repo,{id_pedido:ID,forma_pago:'CREDITO',total:25629.6,hoy:'2026-12-11',plazo_dias:30});
  let r=await proyectarFlujoCaja(repo,{hoy:'2026-12-11',saldo_inicial:1000});
  assert.equal(r.saldo_final,26629.6); // cobro esperado del crédito el 10/01/2027
  const h=await entregar340(repo);
  const {cuenta_por_cobrar:cxc}=await facturar(repo,h);
  r=await proyectarFlujoCaja(repo,{hoy:'2026-12-14',saldo_inicial:1000});
  assert.ok(r.dias.some(d=>d.fecha==='2027-01-13'&&d.entradas===24260.8));
  assert.ok(r.dias.some(d=>d.fecha==='2027-01-11'&&d.entradas===1368.8)); // 20 cajas por facturar; la promesa v2 movió el cobro un día
  await repo.guardarParametro('caja_horizonte_dias',60); // la promesa del 28/01 cae fuera de los 30 días por defecto
  await registrarPromesaPago(repo,{id_cxc:cxc.id,fecha:'2027-01-28',hoy:'2026-12-20'});
  r=await proyectarFlujoCaja(repo,{hoy:'2026-12-20',saldo_inicial:1000});
  assert.ok(r.dias.some(d=>d.fecha==='2027-01-28'&&d.entradas===24260.8));
  assert.ok(r.variacion.some(v=>v.evento==='PROMESA_PAGO'));
  assert.equal(repo.tablas.cuentas_por_cobrar[0].vencimiento,'2027-01-13'); // la contabilidad no cambia
});

test('FIN-12: bajo la caja mínima emite ALERTA_CAJA una sola vez por fecha',async()=>{
  const repo=casoPC4();
  await repo.guardarParametro('caja_minima',5000);
  await alConfirmarPedido(repo,{id_pedido:ID,forma_pago:'CREDITO',total:25629.6,hoy:'2026-12-11',plazo_dias:30});
  const r=await proyectarFlujoCaja(repo,{hoy:'2026-12-11',saldo_inicial:1000});
  assert.equal(r.alerta.fecha,'2026-12-11');
  await proyectarFlujoCaja(repo,{hoy:'2026-12-11',saldo_inicial:1000});
  assert.equal(repo.tablas.bitacora_eventos.filter(e=>e.evento==='ALERTA_CAJA').length,1);
});
