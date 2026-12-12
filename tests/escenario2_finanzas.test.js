import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import {chatAlmacen,finalizarAlmacen,salirConGuia,recibirYFacturar,facturar,liberarProduccion,validarAbonoConEvidencia,conciliarPedido,seguimiento} from '../lib/recorrido.js';
import {repartoDosFechas} from '../lib/entregas-conversacion.js';
const h={id_pedido:'p',hoy:'2026-12-12'},id='PRD-001',f1='2026-12-15',f2='2026-12-18';
function caso(){
 const lineas=[{id_producto:id,cajas:300,precio_unitario:60,descuento_pct:8}];
 const r=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CREDITO',plazo_credito_dias:30,total:19540.8,cliente:{razon_social:'La Alameda',direccion:'Av. Nicolás Ayllón 4770',distrito:'Ate',ventana_desde:'09:00',ventana_hasta:'12:00'},lineas,entregas:[{id_producto:id,cajas:250,fecha:f1},{id_producto:id,cajas:50,fecha:f2}]},reservado:[{id_producto:id,id_lote:'LOT-UHT-01',cajas:250,vence:'2027-06-09'}],produccion:[{id_producto:id,cajas:50,fecha_disponibilidad:f2}]});
 r.inventario.deuda=19540.8;return r;
}
const estado=r=>seguimiento(r,'p',h);
async function prepararPrimero(r){
 await chatAlmacen(r,{...h,mensaje:'Encontré 250 cajas de UHT'});
 await finalizarAlmacen(r,h);
 const s=await estado(r);assert.equal(s.solicitud,null);assert.equal(s.cifras.preparado,250);
 assert.equal(s.guia_pendiente.fecha,f1);assert.equal(s.guia_pendiente.lineas[0].cajas,250);return s.guia_pendiente;
}
const salida=(r,g)=>salirConGuia(r,{...h,id_guia:g.id});
const recibir=(r,g)=>recibirYFacturar(r,{...h,id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:30'});
test('EF2: reparto pactado 250/50 conserva 300 y no requiere renegociación de almacén',async()=>{
 const q={estado:'BORRADOR',items:[{id_producto:id,cantidad:300}],entregas:[{id_producto:id,cajas:250,fecha:'2026-12-13'},{id_producto:id,cajas:50,fecha:f2}]};
 assert.deepEqual(repartoDosFechas('Quiero 250 cajas el 15 de diciembre y 50 el 18 de diciembre',q,h.hoy).partes,[{id_producto:id,cajas:250,fecha:f1},{id_producto:id,cajas:50,fecha:f2}]);
 const r=caso(),g=await prepararPrimero(r);assert.equal(g.transporte.ventana,'09:00–12:00');
 assert.equal((await estado(r)).orquestacion.codigo,'GUIA_EMITIDA');
 await assert.rejects(()=>facturar(r,h),/No hay cajas entregadas/);
 await assert.rejects(()=>recibir(r,g),/salida/i);
 assert.equal((await estado(r)).facturas.length,0);
 await salida(r,g);await assert.rejects(()=>facturar(r,h),/No hay cajas entregadas/);
 const f=await recibir(r,g);await recibir(r,g);
 assert.equal(f.factura.subtotal,13800);assert.equal(f.factura.igv,2484);assert.equal(f.factura.total,16284);
 assert.equal(f.cuenta_por_cobrar.vencimiento,'2027-01-14');
 let s=await estado(r);assert.equal(s.facturas.length,1);assert.equal(s.cifras.entregado,250);assert.equal(s.finanzas.por_facturar,3256.8);
 assert.equal((await conciliarPedido(r,h)).estado,'PARCIAL_AUTORIZADO');
});
test('EF2: abono sin referencia se bloquea y deja bitácora; con referencia reduce saldo una sola vez',async()=>{
 const r=caso(),g=await prepararPrimero(r);await salida(r,g);const f=await recibir(r,g);
 const a={...h,id_cxc:f.cuenta_por_cobrar.id,monto:16284,fecha:'2027-01-14'};
 const bloqueado=await validarAbonoConEvidencia(r,a);
 assert.equal(bloqueado.bloqueado,true);assert.ok(bloqueado.id_evento);
 let s=await estado(r);assert.equal(s.cifras.saldo_por_cobrar,16284);assert.equal(s.cobros.length,0);assert.equal(r.inventario.deuda,19540.8);assert.equal(s.finanzas.abonos_bloqueados[0].resuelto,false);assert.equal(s.orquestacion.codigo,'ABONO_SIN_REFERENCIA');
 const valido=await validarAbonoConEvidencia(r,{...a,referencia:'OP-EF2-001'});assert.equal(valido.cuenta_por_cobrar.saldo,0);
 assert.equal((await validarAbonoConEvidencia(r,{...a,referencia:'OP-EF2-001'})).duplicado,true);
 s=await estado(r);assert.equal(s.cobros.length,1);assert.equal(s.finanzas.abonos_bloqueados[0].resuelto,true);assert.equal(r.inventario.deuda,3256.8);
});
test('EF2: Calidad libera segundo tramo y el caso termina con 2 facturas, 2 cobros y conciliación',async()=>{
 const r=caso(),g=await prepararPrimero(r);await salida(r,g);const f=await recibir(r,g);
 await conciliarPedido(r,h);
 await assert.rejects(()=>liberarProduccion(r,{...h,fecha:f1}),/no puede liberarla antes/);
 const previo=await chatAlmacen(r,{...h,mensaje:'Encontré las 50 cajas restantes de UHT'});
 assert.match(previo.mensaje,/No registré ningún cambio/);
 await liberarProduccion(r,{...h,fecha:f2});
 const listo=await chatAlmacen(r,{...h,mensaje:'Encontré las 50 cajas restantes de UHT'});
 assert.match(listo.mensaje,/tramo acordado/);
 await finalizarAlmacen(r,h);let s=await estado(r);const g2=s.guia_pendiente;
 assert.equal(g2.fecha,f2);assert.equal(g2.lineas[0].cajas,50);assert.equal(s.solicitud,null);
 await salida(r,g2);const f2r=await recibir(r,g2);
 assert.equal(f2r.factura.total,3256.8);assert.equal(f2r.cuenta_por_cobrar.vencimiento,'2027-01-17');
 s=await estado(r);assert.equal(s.facturas.length,2);assert.equal(s.cifras.entregado,300);assert.equal(s.finanzas.facturado,19540.8);assert.equal(s.cifras.saldo_por_cobrar,19540.8);
 await validarAbonoConEvidencia(r,{...h,id_cxc:f.cuenta_por_cobrar.id,monto:16284,referencia:'OP-EF2-001',fecha:'2027-01-14'});
 await validarAbonoConEvidencia(r,{...h,id_cxc:f2r.cuenta_por_cobrar.id,monto:3256.8,referencia:'OP-EF2-002',fecha:'2027-01-17'});
 assert.equal((await conciliarPedido(r,h)).estado,'CONCILIADO');s=await estado(r);
 assert.equal(s.cifras.saldo_por_cobrar,0);assert.equal(s.finanzas.cobrado,19540.8);assert.equal(r.inventario.deuda,0);assert.equal(s.orquestacion.codigo,'CASO_COMPLETO');
});

test('EF2: frases reales de segundo picking, reintentos y total explícito',async()=>{
 const r=caso(),g=await prepararPrimero(r);await salida(r,g);await recibir(r,g);
 const m=mensaje=>chatAlmacen(r,{...h,mensaje});
 await m('ya tengo las 50 cajas');assert.equal((await estado(r)).picking_borrador[0].cajas,250);
 await liberarProduccion(r,{...h,fecha:f2});
 await m('total 50 cajas de UHT');assert.equal((await estado(r)).picking_borrador[0].cajas,250);
 for(const mensaje of ['ya tengo las 50 cajas','Encontré las 50 cajas de leche UHT','Encontré las 50 cajas de UHT de este tramo']){
  await m(mensaje);assert.equal((await estado(r)).picking_borrador[0].cajas,300);
 }
 await finalizarAlmacen(r,h);const s=await estado(r);assert.equal(s.guia_pendiente.lineas[0].cajas,50);
 await salida(r,s.guia_pendiente);const f=await recibir(r,s.guia_pendiente);
 assert.equal(f.factura.total,3256.8);assert.equal((await estado(r)).facturas.length,2);
});
