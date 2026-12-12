import test from 'node:test';
import assert from 'node:assert/strict';
import {porcentajeAnticipo,montoAnticipo,interpretarAnticipo} from '../lib/pago-anticipado.js';
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,confirmarEmbalaje,planificarTransporte,salirConGuia,registrarAnticipo,recibirYFacturar,seguimiento,registrarCobro,conciliarPedido,despachar} from '../lib/recorrido.js';
const a={id_pedido:'p',hoy:'2026-12-11'},f1='2026-12-14',f2='2026-12-15',pod={recibido_por:'Juan Pérez',hora:'10:30'};
function caso(forma='ANTICIPO',pct=25,partes=false){
 const lineas=[{id_producto:'PRD-001',cajas:100,precio_unitario:60,descuento_pct:0}];
 return repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',cliente:{razon_social:'La Alameda',direccion:'Av. Demo 100',distrito:'Ate'},estado:'REGISTRADO',forma_pago:forma,porcentaje_anticipo:pct,total:7080,plazo_credito_dias:30,lineas,entregas:partes?[{id_producto:'PRD-001',cajas:80,fecha:f1},{id_producto:'PRD-001',cajas:20,fecha:f2}]:[{id_producto:'PRD-001',cajas:100,fecha:f1}]},reservado:[{id_producto:'PRD-001',cajas:100,vence:'2027-06-09'}]});
}
const estado=r=>seguimiento(r,'p',a);
async function guia(r,cajas=100,fecha=f1){
 await prepararPedido(r,{...a,lineas:[{id_producto:'PRD-001',cajas}]});
 await confirmarEmbalaje(r,{...a,conforme:true});return planificarTransporte(r,{...a,fecha});
}
const salir=(r,g)=>salirConGuia(r,{...a,id_guia:g.id});
const entregar=(r,g)=>recibirYFacturar(r,{...a,id_guia:g.id,...pod});
const abonar=(r,monto,referencia='OP-001')=>registrarAnticipo(r,{...a,monto,referencia});
test('porcentaje explícito, sin confundir descuento ni consultas con una aceptación',()=>{
 for(const [m,p] of [['Adelanto del 20 %',20],['Quiero pagar con anticipo de 75%',75],['Contado anticipado',100],['50 %',50],['30',30]])assert.equal(interpretarAnticipo(m,'PEDIR_ANTICIPO').pct,p);
 assert.equal(interpretarAnticipo('Quiero pagar con anticipo').pct,null);
 assert.equal(interpretarAnticipo('30 %','PEDIR_DESCUENTO'),null);
 assert.equal(interpretarAnticipo('¿Puedo adelantar 20 %?').tipo,'consulta');
 assert.equal(interpretarAnticipo('No quiero adelantar 20 %').tipo,'consulta');
 assert.equal(interpretarAnticipo('Adelanto 20% y descuento 5%').tipo,'consulta');
 for(const p of [null,0,101,-1,12.5,'abc'])assert.throws(()=>porcentajeAnticipo(p));
 assert.equal(montoAnticipo(7080,25),1770);assert.equal(montoAnticipo(7080,100),7080);
});
for(const pct of [20,25,40,50,75,100]){
 test('anticipo '+pct+' %: bloqueo, factura previa, aplicación y saldo sin duplicados',async()=>{
  const r=caso('ANTICIPO',pct),g=await guia(r),req=montoAnticipo(7080,pct);
  let s=await estado(r);assert.equal(s.finanzas.pendiente,req);assert.equal(s.orquestacion.codigo,'ANTICIPO_PENDIENTE');
  await assert.rejects(()=>salir(r,g),/adelanto/);
  await assert.rejects(()=>despachar(r,a),/adelanto/);
  assert.equal((await estado(r)).cifras.despachado,0);
  await assert.rejects(()=>abonar(r,req+1),/supera/);
  const previo=await abonar(r,req);assert.equal(previo.factura.total,req);assert.equal(previo.cuenta_por_cobrar.saldo,0);
  assert.equal((await abonar(r,req)).duplicado,true);
  await assert.rejects(()=>abonar(r,req-1),/otro importe/);
  s=await estado(r);assert.equal(s.finanzas.liberado,true);assert.equal(s.finanzas.cobrado,req);assert.equal(s.cifras.facturado,0);assert.equal(s.cifras.entregado,0);
  assert.equal((await conciliarPedido(r,a)).estado,'ANTICIPO_PENDIENTE_APLICAR');
  await salir(r,g);const f=await entregar(r,g);await entregar(r,g);
  s=await estado(r);assert.equal(s.cifras.entregado,100);assert.equal(s.cifras.facturado,100);assert.equal(s.finanzas.facturado,7080);assert.equal(s.cifras.saldo_por_cobrar,7080-req);assert.equal(s.facturas.length,pct===100?1:2);assert.equal(s.recepciones.length,1);
  assert.equal(f.anticipo_aplicado,req);
  if(pct<100){assert.equal(f.factura.total,7080-req);const cob={...a,id_cxc:f.cuenta_por_cobrar.id,monto:7080-req,referencia:'OP-SALDO'};await registrarCobro(r,cob);assert.equal((await registrarCobro(r,cob)).duplicado,true);}
  else assert.equal(f.factura,null);
  assert.equal((await estado(r)).cifras.saldo_por_cobrar,0);
  assert.equal((await conciliarPedido(r,a)).estado,'CONCILIADO');
 });
}
test('dos abonos parciales de un anticipo: solo libera al completar el importe',async()=>{
 const r=caso('ANTICIPO',50),g=await guia(r);await abonar(r,1000,'OP-A01');
 assert.equal((await estado(r)).finanzas.pendiente,2540);
 await assert.rejects(()=>salir(r,g),/adelanto/);await abonar(r,2540,'OP-A02');await salir(r,g);await entregar(r,g);
 const s=await estado(r);assert.equal(s.facturas.length,3);assert.equal(s.finanzas.facturado,7080);assert.equal(s.cifras.saldo_por_cobrar,3540);
});
for(const forma of ['CONTADO','CREDITO']){
 test(forma+' sin pago previo: POD genera factura y CxC con su vencimiento',async()=>{
  const r=caso(forma),g=await guia(r);assert.equal((await estado(r)).finanzas.liberado,true);
  await salir(r,g);const f=await entregar(r,g);assert.equal(f.factura.total,7080);assert.equal(f.cuenta_por_cobrar.vencimiento,forma==='CREDITO'?'2027-01-13':f1);
  const s=await estado(r);assert.equal(s.cifras.saldo_por_cobrar,7080);assert.equal(s.finanzas.cobrado,0);
  await registrarCobro(r,{...a,id_cxc:f.cuenta_por_cobrar.id,monto:3000,referencia:'OP-COBRO'});
  assert.equal((await estado(r)).cifras.saldo_por_cobrar,4080);
 });
}
for(const pct of [25,90,100]){
 test('anticipo '+pct+' % y entrega 80/20: aplicación acumulada por valor',async()=>{
  const r=caso('ANTICIPO',pct,true),req=montoAnticipo(7080,pct);await abonar(r,req);
  const g1=await guia(r,80,f1);await salir(r,g1);const p1=await entregar(r,g1);
  assert.equal(p1.factura?.total??0,Math.max(0,5664-req));
  assert.equal((await estado(r)).cifras.facturado,80);
  assert.equal((await conciliarPedido(r,a)).estado,'PARCIAL_AUTORIZADO');
  const g2=await guia(r,100,f2);await salir(r,g2);await entregar(r,g2);
  const s=await estado(r);assert.equal(s.cifras.facturado,100);assert.equal(s.finanzas.facturado,7080);assert.equal(s.cifras.saldo_por_cobrar,7080-req);
  assert.equal(s.finanzas.aplicaciones.reduce((n,x)=>n+x.aplicado,0),req);
  assert.equal((await conciliarPedido(r,a)).estado,'CONCILIADO');
 });
}
test('crédito en dos tramos: facturación y vencimiento independientes',async()=>{
 const r=caso('CREDITO',0,true),g1=await guia(r,80,f1);await salir(r,g1);const x=await entregar(r,g1);
 const g2=await guia(r,100,f2);await salir(r,g2);const y=await entregar(r,g2);
 assert.equal(x.factura.total,5664);assert.equal(y.factura.total,1416);
 assert.equal(x.cuenta_por_cobrar.vencimiento,'2027-01-13');assert.equal(y.cuenta_por_cobrar.vencimiento,'2027-01-14');
 assert.equal((await estado(r)).cifras.saldo_por_cobrar,7080);
});
