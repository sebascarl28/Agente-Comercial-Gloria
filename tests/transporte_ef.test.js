import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,confirmarEmbalaje,planificarTransporte,salirConGuia,seguimiento,confirmarRecepcion,reportarRetraso,chatTransporte,facturar,finalizarAlmacen,recibirYFacturar,chatAlmacen} from '../lib/recorrido.js';
const a={id_pedido:'p',hoy:'2026-12-11'};
function caso(){const lineas=[{id_producto:'PRD-002',cajas:20,precio_unitario:58,descuento_pct:0},{id_producto:'PRD-003',cajas:50,precio_unitario:62,descuento_pct:0}];return repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',cliente:{razon_social:'La Alameda',direccion:'Av. Ejemplo 120',distrito:'Ate'},estado:'REGISTRADO',forma_pago:'CONTADO',total:5026.8,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,vence:'2027-06-09'}))});}
test('picking → embalaje → guía emitida sin salida → traslado → POD → factura',async()=>{
 const r=caso();await prepararPedido(r,a);
 await assert.rejects(()=>planificarTransporte(r,a),/embalaje/i);
 await confirmarEmbalaje(r,{...a,conforme:true});
 const g=await planificarTransporte(r,{...a,hora_salida:'09:00'});
 assert.equal(g.estado,'EMITIDA');assert.equal(g.transporte.eta_prevista,'09:55');
 let s=await seguimiento(r,'p',a);assert.equal(s.cifras.despachado,0);assert.equal(s.orquestacion.codigo,'GUIA_EMITIDA');
 assert.equal(r.tablas.guias_remision.length,1);
 assert.equal((await planificarTransporte(r,a)).id,g.id);
 await assert.rejects(()=>confirmarRecepcion(r,{...a,id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:00'}),/salida/i);
 await salirConGuia(r,{...a,id_guia:g.id});await salirConGuia(r,{...a,id_guia:g.id});
 s=await seguimiento(r,'p',a);assert.equal(s.cifras.despachado,70);assert.equal(r.tablas.guias_remision.length,1);
 await reportarRetraso(r,{...a,id_guia:g.id,minutos:150});s=await seguimiento(r,'p',a);assert.equal(s.guias[0].transporte.eta_actual,'12:25');assert.equal(s.guias[0].transporte.riesgo_ventana,true);
 await confirmarRecepcion(r,{...a,id_guia:g.id,recibido_por:'Juan Pérez',hora:'12:30'});await facturar(r,a);
 assert.equal((await seguimiento(r,'p',a)).cifras.facturado,70);
});
test('rechaza plan con ventana inviable o fecha previa a promesa',async()=>{
 const r=caso();await prepararPedido(r,a);await confirmarEmbalaje(r,{...a,conforme:true});
 await assert.rejects(()=>planificarTransporte(r,{...a,hora_salida:'11:45'}),/ventana/i);
 await assert.rejects(()=>planificarTransporte(r,{...a,fecha:'2026-12-11'}),/programación/i);
 assert.equal(r.tablas.guias_remision.length,0);
});

test('una confirmacion genera embalaje y guia; entrega genera factura y CxC una vez',async()=>{
 const r=caso();await chatAlmacen(r,{...a,mensaje:'20 cajas de evaporada y 50 de fresca'});
 const res=await finalizarAlmacen(r,a);
 assert.equal(res.siguiente,'ag_transporte');
 let s=await seguimiento(r,'p',a);assert.equal(s.cifras.preparado,70);assert.equal(s.cifras.despachado,0);assert.equal(s.guias.length,1);
 const g=s.guias[0];await salirConGuia(r,{...a,id_guia:g.id});
 const pod={...a,id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:30'};
 const f=await recibirYFacturar(r,pod);assert.ok(f.factura);
 await recibirYFacturar(r,pod);
 s=await seguimiento(r,'p',a);assert.equal(s.cifras.facturado,70);assert.equal(s.facturas.length,1);assert.equal(s.cuentas_por_cobrar.length,1);assert.equal(s.recepciones.length,1);
});
test('no finaliza un picking incompleto',async()=>{
 const r=caso();await chatAlmacen(r,{...a,mensaje:'10 cajas de evaporada'});
 await finalizarAlmacen(r,a);const s=await seguimiento(r,'p',a);assert.equal(s.cifras.preparado,0);assert.equal(s.guias.length,0);
});
test('POD conversacional genera factura sin formulario',async()=>{
 const r=caso();await prepararPedido(r,a);await finalizarAlmacen(r,a);
 const g=(await seguimiento(r,'p',a)).guia_pendiente;await salirConGuia(r,{...a,id_guia:g.id});
 await chatTransporte(r,{...a,mensaje:'Entregado a Juan Pérez a las 10:30'});
 const s=await seguimiento(r,'p',a);assert.equal(s.cifras.facturado,70);assert.equal(s.recepciones[0].constancia.recibido_por,'Juan Pérez');
});

test('el chofer confirma la salida con «sí» y no se repite',async()=>{
 const r=caso();await prepararPedido(r,a);await finalizarAlmacen(r,a);
 let s=await seguimiento(r,'p',a);const g=s.guia_pendiente;
 const antes=await chatTransporte(r,{...a,id_guia:g.id,mensaje:'hola'});assert.match(antes.mensaje,/Confirmo salida/);
 const c1=await chatTransporte(r,{...a,id_guia:g.id,mensaje:'sí'});assert.match(c1.mensaje,/Salida registrada/);
 s=await seguimiento(r,'p',a);assert.equal(s.cifras.despachado,70);
 const c2=await chatTransporte(r,{...a,id_guia:g.id,mensaje:'ok'});assert.match(c2.mensaje,/ya está registrada/);
 s=await seguimiento(r,'p',a);assert.equal(s.cifras.despachado,70);
 const despues=await chatTransporte(r,{...a,id_guia:g.id,mensaje:'hola'});assert.match(despues.mensaje,/Entregado a/);
});
