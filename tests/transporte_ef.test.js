import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,confirmarEmbalaje,planificarTransporte,salirConGuia,seguimiento,confirmarRecepcion,reportarRetraso,chatTransporte,facturar} from '../lib/recorrido.js';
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
