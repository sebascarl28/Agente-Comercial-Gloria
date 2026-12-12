import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,confirmarEmbalaje,planificarTransporte,salirConGuia,recibirYFacturar,intentarFacturar,confirmarRecepcion,chatTransporte,validarAbonoConEvidencia,conciliarPedido,seguimiento,errorConstancia} from '../lib/recorrido.js';
import {iniciarCasoS15,idsS15} from '../lib/caso-s15.js';
const hoy='2026-12-12',fecha='2026-12-15',id='PRD-001';
function caso(modo='s15-normal'){
 const ids=idsS15(modo),p=ids.id_pedido;
 const r=repoMemoria({pedido:{id_pedido:p,id_cliente:'CLI-LA-001',estado:'REGISTRADO',forma_pago:'CREDITO',plazo_credito_dias:30,total:7080,cliente:{razon_social:'La Alameda',direccion:'Av. Ejemplo 2450',distrito:'Ate'},lineas:[{id_producto:id,cajas:100,precio_unitario:60,descuento_pct:0}],entregas:[{id_producto:id,cajas:100,fecha}]},reservado:[{id_producto:id,id_lote:'LOT-UHT-01',cajas:100,vence:'2027-06-30'}]});r.inventario.deuda=7080;return {r,a:{id_pedido:p,hoy},ids};
}
async function despachado(modo){
 const x=caso(modo),{r,a}=x;
 await prepararPedido(r,a);await confirmarEmbalaje(r,{...a,conforme:true});const g=await planificarTransporte(r,{...a,fecha});await salirConGuia(r,{...a,id_guia:g.id});return {...x,g};
}
const estado=x=>seguimiento(x.r,x.a.id_pedido,x.a);
const pod=x=>({...x.a,id_guia:x.g.id,recibido_por:'J. Pérez, almacén',hora:'10:30'});
test('S15 normal: 100 cajas, factura 6000 + 1080, CxC 30 días, trazabilidad y cobro',async()=>{
 const x=await despachado('s15-normal'),{r,a}=x;
 let s=await estado(x);assert.equal(s.cifras.despachado,100);assert.equal(s.facturas.length,0);
 const f=await recibirYFacturar(r,pod(x));assert.equal(f.factura.subtotal,6000);assert.equal(f.factura.igv,1080);assert.equal(f.factura.total,7080);assert.equal(f.cuenta_por_cobrar.vencimiento,'2027-01-14');
 await recibirYFacturar(r,pod(x));s=await estado(x);assert.equal(s.facturas.length,1);assert.equal(s.recepciones.length,1);
 const e=s.bitacora.find(b=>b.detalle.tipo==='FACTURA_EMITIDA');assert.equal(e.detalle.id_factura,f.factura.id);assert.equal(e.detalle.id_pedido,a.id_pedido);assert.equal(e.detalle.recepciones[0].id_guia,x.g.id);assert.equal(e.detalle.recepciones[0].id_recepcion,f.recepcion.id);
 assert.equal((await conciliarPedido(r,a)).estado,'CONCILIADO');
 await validarAbonoConEvidencia(r,{...a,id_cxc:f.cuenta_por_cobrar.id,monto:7080,referencia:'OP-S15-001',fecha:'2027-01-14'});
 s=await estado(x);assert.equal(s.cifras.saldo_por_cobrar,0);assert.equal(s.orquestacion.codigo,'CASO_COMPLETO');
});
test('S15 excepción: nombre ausente bloquea POD y factura, conserva guía y registra responsable; recuperación sin duplicar',async()=>{
 const x=await despachado('s15-excepcion'),{r,a,g}=x;
 const bloqueo=await recibirYFacturar(r,{...pod(x),recibido_por:''});assert.equal(bloqueo.bloqueado,true);assert.match(bloqueo.mensaje,/Falta la aceptación del cliente/);
 let s=await estado(x);assert.equal(s.guias[0].estado,'DESPACHADA');assert.equal(s.recepciones.length,0);assert.equal(s.facturas.length,0);assert.equal(s.cuentas_por_cobrar.length,0);assert.equal(s.orquestacion.codigo,'POD_BLOQUEADO');assert.equal(s.incidencias_pod[0].actor,'Conductor (demo)');assert.equal(s.incidencias_pod[0].fecha,hoy);
 assert.equal((await intentarFacturar(r,a)).bloqueado,true);s=await estado(x);assert.equal(s.incidencias_pod.length,2);assert.equal(s.facturas.length,0);assert.equal(s.cuentas_por_cobrar.length,0);
 assert.equal((await conciliarPedido(r,a)).estado,'SIN_FACTURAS');
 const f=await recibirYFacturar(r,pod(x));await recibirYFacturar(r,pod(x));s=await estado(x);
 assert.equal(f.factura.total,7080);assert.equal(s.incidencias_pod.length,2);assert.ok(s.incidencias_pod.every(i=>i.resuelto));assert.equal(s.facturas.length,1);assert.equal(s.cuentas_por_cobrar.length,1);assert.equal(s.recepciones.length,1);
 assert.equal((await conciliarPedido(r,a)).estado,'CONCILIADO');
});
test('S15: hora ausente, receptor ficticio y confirmación incompleta en chat no crean POD',async()=>{
 const x=await despachado('s15-excepcion'),{r,a,g}=x;
 for(const name of ['nadie','N/A','pendiente','sin nombre','cliente','a las','1234','no se sabe',{}])assert.ok(errorConstancia({recibido_por:name,hora:'10:30'}),name);
 assert.ok(errorConstancia({recibido_por:'J. Pérez, almacén',hora:''}));
 assert.equal((await recibirYFacturar(r,{...pod(x),hora:''})).bloqueado,true);
 const c=await chatTransporte(r,{...a,mensaje:'Entregado a las 10:30'});assert.match(c.mensaje,/Falta la aceptación/);
 const d=await chatTransporte(r,{...a,mensaje:'Confirmar entrega'});assert.match(d.mensaje,/Falta la aceptación/);
 const s=await estado(x);assert.equal(s.recepciones.length,0);assert.equal(s.facturas.length,0);assert.equal(s.incidencias_pod.length,3);
 await assert.rejects(()=>confirmarRecepcion(r,{...a,id_guia:g.id,recibido_por:'nadie',hora:'10:30'}),/aceptación/);
});
test('S15: abono sin referencia no modifica deuda, se aplica después de comprobación',async()=>{
 const x=await despachado(),{r,a}=x,f=await recibirYFacturar(r,pod(x));
 const cob={...a,id_cxc:f.cuenta_por_cobrar.id,monto:7080,fecha:'2027-01-14'};
 assert.equal((await validarAbonoConEvidencia(r,cob)).bloqueado,true);assert.equal((await estado(x)).cifras.saldo_por_cobrar,7080);
 await validarAbonoConEvidencia(r,{...cob,referencia:'OP-S15-002'});assert.equal((await validarAbonoConEvidencia(r,{...cob,referencia:'OP-S15-002'})).duplicado,true);
 assert.equal((await estado(x)).cifras.saldo_por_cobrar,0);assert.equal((await estado(x)).cobros.length,1);
});
test('S15: precarga simulada transaccional, dos IDs, stock disponible, sin factura ni POD y reintento idempotente',async()=>{
 assert.ok(idsS15('s15-normal').id_pedido!==idsS15('s15-excepcion').id_pedido);
 for(const modo of ['s15-normal','s15-excepcion']){
  const x=caso(modo),queries=[];let existe=false;
  const cn={async query(sql,vals=[]){queries.push({sql,vals});if(sql.includes('FROM clientes WHERE'))return {rows:[{plazo_credito_dias:30,linea_credito:30000,deuda_vigente:0}]};if(sql.includes('FROM pedidos WHERE'))return {rows:existe?[{id_pedido:x.a.id_pedido}]:[]};if(sql.includes('FROM direcciones_entrega'))return {rows:[{id_direccion:'DIR-LA-01'}]};if(sql.includes('FROM productos WHERE'))return {rows:[{precio:60}]};if(sql.includes('FROM stock_lotes'))return {rows:[{id_lote:'LOT-UHT-01',libres:250}]};if(sql.startsWith('INSERT INTO pedidos'))existe=true;return {rows:[]};}};
  const result=await iniciarCasoS15(modo,{cn,hoy,crearRepo:()=>x.r});assert.equal(result.fecha,fecha);assert.equal(result.ya_iniciado,false);
  const s=await estado(x);assert.equal(s.cifras.despachado,100);assert.equal(s.recepciones.length,0);assert.equal(s.facturas.length,0);assert.equal(s.cuentas_por_cobrar.length,0);
  assert.ok(queries.some(q=>q.sql.startsWith('INSERT INTO reservas_stock')&&q.vals[2]===100));assert.equal(queries.at(-1).sql,'COMMIT');
  assert.equal((await iniciarCasoS15(modo,{cn,hoy,crearRepo:()=>x.r})).ya_iniciado,true);assert.equal((await estado(x)).guias.length,1);
 }
});
