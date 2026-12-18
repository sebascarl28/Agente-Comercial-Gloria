import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {generarExtracto,conciliarBanco,ESTADOS_BANCO} from '../public/banco-modelo.js';

const movs=Array.from({length:60},(_,i)=>({id:'M'+i,tipo:i%4===0?'CARGO':'ABONO',ref:'R-'+i,fecha:'2026-12-0'+(1+i%8),importe:100+i*7.5}));
const cxc=[{id:'C1',fecha_factura:'2026-12-02',saldo:2000},{id:'C2',fecha_factura:'2026-12-03',saldo:500}];
const AHORA='2026-12-20T10:00:00',INI='2026-12-01';

test('El extracto es determinista y no inventa líneas futuras',()=>{
  const a=generarExtracto({movs,cxc,ahora:AHORA,inicio:INI}),b=generarExtracto({movs,cxc,ahora:AHORA,inicio:INI});
  assert.deepEqual(a,b);
  assert.ok(a.every(l=>l.fecha<=AHORA.slice(0,10)));
  assert.ok(a.some(l=>l.referencia==='TRF-8841'&&l.sin_identificar));
  assert.equal(new Set(a.map(l=>l.id)).size,a.length);
});
test('La conciliación detecta cada estado y el puente cuadra (control = 0)',()=>{
  const banco=generarExtracto({movs,cxc,ahora:AHORA,inicio:INI});
  const r=conciliarBanco({erp:movs,banco});
  const vistos=new Set(r.filas.map(f=>f.estado));
  for(const e of Object.keys(ESTADOS_BANCO))assert.ok(vistos.has(e),'falta '+e);
  assert.equal(r.ingresos.control,0);assert.equal(r.egresos.control,0);assert.ok(r.cuadra);
  assert.ok(r.sin_identificar.length>=1);
  assert.equal(r.por_revisar,r.filas.filter(f=>f.estado!=='CONCILIADO').length);
});
test('Tolerancia de fecha y ajuste de importe son parámetros',()=>{
  const erp=[{id:'a',tipo:'ABONO',ref:'X-1',fecha:'2026-12-01',importe:100}];
  const mk=(f,i)=>[{id:'BAN-000001',tipo:'ABONO',referencia:'X-1',fecha:f,importe:i}];
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-04',100)}).filas[0].estado,'CONCILIADO');
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-06',100)}).filas[0].estado,'FECHA_FUERA');
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-06',100),tolerancia_dias:7}).filas[0].estado,'CONCILIADO');
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-01',99.5)}).filas[0].estado,'CONCILIADO');
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-01',98)}).filas[0].estado,'IMPORTE_DISTINTO');
  assert.equal(conciliarBanco({erp,banco:mk('2026-12-01',98),ajuste_max:5}).filas[0].estado,'CONCILIADO');
});
test('Un cobro con la referencia del banco concilia el abono sin identificar',()=>{
  const banco=[{id:'BAN-0000AA',tipo:'ABONO',referencia:'TRF-8841',fecha:'2026-12-03',importe:1330,sin_identificar:true}];
  assert.equal(conciliarBanco({erp:[],banco}).filas[0].estado,'SOLO_BANCO');
  const r=conciliarBanco({erp:[{id:'c',tipo:'ABONO',ref:'TRF-8841',fecha:'2026-12-03',importe:1330}],banco});
  assert.equal(r.filas[0].estado,'CONCILIADO');assert.equal(r.sin_identificar.length,0);
});
test('Partidas del banco: escalar es idempotente (PG)',{skip:!process.env.PG_TEST_URL},async()=>{
  const {prepararBanco,guardarPartida,partidasBanco}=await import('../lib/banco.js');
  const cn=new pg.Client({connectionString:process.env.PG_TEST_URL});await cn.connect();
  const esq='t_banco_'+Date.now();await cn.query(`CREATE SCHEMA ${esq}`);await cn.query(`SET search_path=${esq}`);
  const q=async(s,v=[])=>(await cn.query(s,v)).rows;
  try{
    await prepararBanco(q);
    assert.equal(await guardarPartida(q,{id_linea:'BAN-0000AA',estado:'ESCALADO',nota:'n',actor:'t'},AHORA),true);
    assert.equal(await guardarPartida(q,{id_linea:'BAN-0000AA',estado:'ESCALADO',nota:'n',actor:'t'},AHORA),false);
    assert.equal((await partidasBanco(q,AHORA))['BAN-0000AA'].estado,'ESCALADO');
  }finally{await cn.query(`DROP SCHEMA ${esq} CASCADE`);await cn.end();}
});
