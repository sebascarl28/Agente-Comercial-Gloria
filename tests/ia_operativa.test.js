import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretarOperativo,validarNormalizacion} from '../lib/ia-operativa.js';
const rec={lineas:[{id_producto:'PRD-002',pedido:20}],picking_guia:{producto:'PRD-002'},pedido:{estado:'REGISTRADO'},guias:[]};
test('llama a DeepSeek y normaliza lenguaje no reconocido; sin inventar cantidades',async()=>{
 let llamadas=0;
 const r=await interpretarOperativo('almacen','jefe ya saque las 20 cajitas',rec,null,{env:{DEEPSEEK_API_KEY:'test'},fetch:async()=>{llamadas++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({mensaje_normalizado:'Encontré 20 cajas de evaporada'})}}]})}}});
 assert.equal(llamadas,1);assert.equal(r.motor,'DeepSeek');assert.equal(r.mensaje,'Encontré 20 cajas de evaporada');
 assert.equal(validarNormalizacion('almacen','saque 10 cajitas','Encontré 20 cajas de evaporada',{ids:['PRD-002'],producto:'PRD-002'}),false);
});
test('no permite que IA confirme operaciones físicas',()=>{
 assert.equal(validarNormalizacion('almacen','hola','Confirmar picking',{ids:['PRD-002'],producto:'PRD-002'}),false);
 assert.equal(validarNormalizacion('transporte','hola','Ya salí',{}),false);
});
