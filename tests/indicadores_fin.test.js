// Indicadores del curso en la vista general de Finanzas: tiempo hasta la factura, entregas sin factura, antigüedad y cotejo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {repoMemoria} from './repo_memoria.mjs';
import * as R from '../lib/recorrido.js';
import {indicadoresFin} from '../lib/finanzas.js';

const fecha='2026-12-22',l=c=>[{id_producto:'PRD-001',cajas:c}];
const nuevo=()=>repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',total:21240,forma_pago:'CREDITO',lineas:[{...l(200)[0],precio_unitario:90,descuento_pct:0}],entregas:[{...l(200)[0],fecha}]},reservado:l(200)});
const A={id_pedido:'p',hoy:fecha,requiere_autorizacion:true,tms:true};
const ped=rec=>[{p:{id_pedido:'p',razon_social:'Cliente SAC'},rec}];

test('Entrega aceptada sin factura aparece en el indicador y deja de aparecer al autorizar',async()=>{
  const r=nuevo();await R.prepararPedido(r,A);const g=await R.despachar(r,A);
  await R.entregaTMS(r,{...A,id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:30'});
  let rec=await R.seguimiento(r,'p',A);
  let i=indicadoresFin({pedidos:ped(rec),cxc:[],cxp_prov:{},hoy:fecha,ahora:fecha+'T14:30:00'});
  assert.equal(i.sin_factura.length,1);assert.equal(i.sin_factura[0].cajas,200);assert.equal(i.sin_factura[0].horas,4);
  assert.equal(i.tiempo_factura.n,0);
  await R.autorizarFactura(r,{...A,autoriza:true});
  rec=await R.seguimiento(r,'p',A);
  i=indicadoresFin({pedidos:ped(rec),cxc:[],cxp_prov:{},hoy:fecha,ahora:fecha+'T15:00:00'});
  assert.equal(i.sin_factura.length,0);assert.equal(i.tiempo_factura.n,1);assert.ok(i.tiempo_factura.promedio_h>=0);
});

test('Antigüedad de saldos por tramos y cotejo de compras',()=>{
  const cxc=[{saldo:100,vencimiento:'2026-12-30'},{saldo:200,vencimiento:'2026-12-10'},{saldo:300,vencimiento:'2026-11-10'},{saldo:400,vencimiento:'2026-09-01'},{saldo:0,vencimiento:'2026-01-01'}];
  const cxp_prov={facturas:[{numero:'F1',estado:'APROBADA'},{numero:'F2',id_oc:'OC-1',id_proveedor:'TRU-HUA',estado:'INCIDENCIA',cotejo:{importe_diferencia:115,diferencias:[{detalle:'Factura 100 y recibido 90'}]}}],casos:[{id:1,tipo:'DIFERENCIA',ref:'F2',monto_cent:11500,estado:'ABIERTO'},{id:2,estado:'RESUELTO'}]};
  const i=indicadoresFin({pedidos:[],cxc,cxp_prov,hoy:'2026-12-22',ahora:'2026-12-22T10:00:00'});
  assert.deepEqual(i.antiguedad,{por_vencer:100,d0_30:200,d31_60:300,d60:400,total:1000});
  assert.equal(i.cotejo.facturas,2);assert.equal(i.cotejo.incidencias[0].diferencia,115);assert.match(i.cotejo.incidencias[0].detalle,/recibido 90/);
  assert.deepEqual(i.cotejo.casos_abiertos,[{id:1,tipo:'DIFERENCIA',ref:'F2',monto:115}]);
});
