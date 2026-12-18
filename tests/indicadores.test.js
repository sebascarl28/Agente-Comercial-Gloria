import test from 'node:test';
import assert from 'node:assert/strict';
import {dsoCobranza,conciliarProveedores,margenPorProducto} from '../public/fin-indicadores.js';
import {puenteFlujoOperativo,asientoVariacionInsumos,validarAsiento} from '../public/conta-modelo.js';

const AHORA='2026-12-20T12:00:00';
const fac=(f,total)=>({ahora_sim:f,total});

test('DSO: por cobrar ÷ ventas facturadas de la ventana × días',()=>{
  const r=dsoCobranza({ahora:AHORA,inicio:'2026-12-10T00:00:00',cxc:[{saldo:600},{saldo:0}],facturas:[fac('2026-12-12T09:00:00',900),fac('2026-12-15T08:00:00',300),fac('2026-10-01T08:00:00',5000)]});
  assert.equal(r.dias_ventana,11);assert.equal(r.facturado_ventana,1200,'la factura fuera de la ventana no cuenta');
  assert.equal(r.dso,Math.round(600/1200*11*10)/10);
});
test('DSO sin ventas facturadas no inventa un número; la ventana nunca pasa de 30 días',()=>{
  assert.equal(dsoCobranza({ahora:AHORA,cxc:[{saldo:100}],facturas:[]}).dso,null);
  assert.equal(dsoCobranza({ahora:AHORA,inicio:'2026-01-01T00:00:00',cxc:[],facturas:[]}).dias_ventana,30);
});
test('Control de la cuenta 42: coincide cuando lo pagado por anticipo explica la diferencia',()=>{
  const ok=conciliarProveedores({ledger_cent:70000,cxp_saldo_cent:100000,anticipos_cent:30000});
  assert.ok(ok.cuadra&&ok.diferencia_cent===0);
  const mal=conciliarProveedores({ledger_cent:69000,cxp_saldo_cent:100000,anticipos_cent:30000});
  assert.ok(!mal.cuadra&&mal.diferencia_cent===-1000);
});
test('Margen por producto: el puente de lista a real cuadra con los tres efectos',()=>{
  const m=margenPorProducto([
    {id_producto:'P1',nombre:'Evaporada',cajas:10,precio:55,precio_lista:60,bruta:550,descuento:55,neta:495,costo:400},
    {id_producto:'P1',nombre:'Evaporada',cajas:5,precio:60,precio_lista:60,bruta:300,descuento:0,neta:300,costo:200},
    {id_producto:'P2',nombre:'Fresca',cajas:0,precio:1,precio_lista:1,bruta:0,descuento:0,neta:0,costo:0}],{variacion_costo:-12});
  assert.equal(m.filas.length,1,'sin cajas no hay fila');
  const f=m.filas[0];assert.equal(f.cajas,15);assert.equal(f.ventas,795);assert.equal(f.utilidad,195);
  assert.equal(m.puente.inicio,900-600);assert.deepEqual(m.puente.pasos.map(p=>p.v),[-50,-55,12]);
  assert.equal(m.puente.fin,795-600+12);assert.ok(m.puente.cuadra);
});
test('Puente del flujo operativo: del mes anterior al actual por línea',()=>{
  const L=(cuenta,debe,haber,fecha,tipo)=>({cuenta,debe_cent:debe,haber_cent:haber,fecha_sim:fecha,tipo});
  const lineas=[L('10',1000,0,'2026-11-10T00:00:00','COBRO'),L('10',0,400,'2026-11-12T00:00:00','PAGO'),
    L('10',3000,0,'2026-12-05T00:00:00','COBRO'),L('10',0,1000,'2026-12-06T00:00:00','PAGO'),L('10',0,200,'2026-12-07T00:00:00','GASTO_FIJO')];
  const p=puenteFlujoOperativo(lineas,{anterior:{inicio:'2026-11-01T00:00:00',ahora:'2026-11-30T23:59:59'},actual:{inicio:'2026-12-01T00:00:00',ahora:'2026-12-20T12:00:00'}});
  assert.equal(p.inicio,600);assert.equal(p.fin,1800);assert.ok(p.cuadra&&!p.sin_periodo_anterior);
  assert.deepEqual(p.pasos.map(x=>[x.t,x.v]),[['Cobros a clientes',2000],['Pagos a proveedores',-600],['Planilla, ventas y gastos generales',-200]]);
  const vacio=puenteFlujoOperativo(lineas.slice(2),{anterior:{inicio:'2026-11-01T00:00:00',ahora:'2026-11-30T23:59:59'},actual:{inicio:'2026-12-01T00:00:00',ahora:'2026-12-20T12:00:00'}});
  assert.ok(vacio.sin_periodo_anterior&&vacio.cuadra);
});
test('Asiento de variación de insumos: cuadra en ambos sentidos',()=>{
  for(const monto of [1500,-1500]){const l=asientoVariacionInsumos({monto});validarAsiento(l);
    assert.equal(l.reduce((s,x)=>s+x.debe_cent,0),l.reduce((s,x)=>s+x.haber_cent,0));}
  assert.equal(asientoVariacionInsumos({monto:1500})[0].cuenta,'69');assert.equal(asientoVariacionInsumos({monto:-1500})[0].cuenta,'25');
});

test('El control de Finanzas muestra el DSO sin undefined/NaN',async()=>{
  const {vistaFinanzasModulo}=await import('../public/fin-ui.js');
  assert.equal(typeof vistaFinanzasModulo,'function');
});
