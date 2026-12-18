import test from 'node:test';
import assert from 'node:assert/strict';
import {responderCEO} from '../public/ceo-consultas.js';
const r={pedido:{id_pedido:'ped-1',estado:'REGISTRADO',total:7080,forma_pago:'CREDITO'},cliente:{razon_social:'La Alameda'},cifras:{pedido:100,preparado:50,despachado:0,entregado:0,saldo_por_cobrar:0},lineas:[{id_producto:'PRD-001',pedido:100,preparado:50}],finanzas:{facturado:0,cobrado:0,por_facturar:7080},orquestacion:{accion:'Preparar pedido',agente:'Almacén',requiere_persona:true}};
test('CEO consulta preparación sin alterar registros',()=>{const antes=JSON.stringify(r);assert.match(responderCEO('¿Cómo va el picking?',r),/50 de 100/);assert.equal(JSON.stringify(r),antes);});
test('CEO no afirma ubicación GPS sin datos',()=>assert.match(responderCEO('¿Dónde está el conductor?',r),/No hay GPS en vivo/));
test('CEO consulta pago y no inventa facturas',()=>assert.match(responderCEO('¿Cuánto falta cobrar?',r),/Sin facturas registradas/));
test('CEO distingue pedidos y responsable',()=>assert.match(responderCEO('¿Qué sigue?',{...r,pedido:{...r.pedido,id_pedido:'ped-2'}}),/ped-2/));
