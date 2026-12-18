import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretarOperativo,validarNormalizacion} from '../lib/ia-operativa.js';
const rec={lineas:[{id_producto:'PRD-002',pedido:20}],picking_guia:{producto:'PRD-002'},pedido:{estado:'REGISTRADO'},guias:[]};
test('llama a DeepSeek y normaliza lenguaje no reconocido; sin inventar cantidades',async()=>{
 let llamadas=0;
 const r=await interpretarOperativo('almacen','jefe, las 20 cajitas ya están conmigo',rec,null,{env:{DEEPSEEK_API_KEY:'test'},fetch:async()=>{llamadas++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({mensaje_normalizado:'Encontré 20 cajas de evaporada'})}}]})}}});
 assert.equal(llamadas,1);assert.equal(r.motor,'DeepSeek');assert.equal(r.mensaje,'Encontré 20 cajas de evaporada');
 assert.equal(validarNormalizacion('almacen','saque 10 cajitas','Encontré 20 cajas de evaporada',{ids:['PRD-002'],producto:'PRD-002'}),false);
});
test('no permite que IA confirme operaciones físicas',()=>{
 assert.equal(validarNormalizacion('almacen','hola','Confirmar picking',{ids:['PRD-002'],producto:'PRD-002'}),false);
 assert.equal(validarNormalizacion('transporte','hola','Ya salí',{}),false);
});

test('respaldo Groq al fallar DeepSeek; demora explícita y sin inventar minutos',async()=>{
 let urls=[];
 const r=await interpretarOperativo('transporte','voy con 35 minutos de atraso',rec,null,{env:{DEEPSEEK_API_KEY:'x',GROQ_API_KEY:'y'},fetch:async url=>{urls.push(url);return url.includes('deepseek')?{ok:false}:{ok:true,json:async()=>({choices:[{message:{content:'{"mensaje_normalizado":"Tengo un retraso de 35 minutos"}'}}]})};}});
 assert.equal(urls.length,2);assert.equal(r.motor,'Groq');
 assert.equal(validarNormalizacion('transporte','voy con 35 minutos de atraso','Tengo un retraso de 45 minutos',{}),false);
 assert.equal(validarNormalizacion('almacen','hallé 20 cajas de UHT','Encontré 20 cajas de evaporada',{ids:['PRD-001','PRD-002'],producto:'PRD-002'}),false);
});

test('la IA no reinterpreta incidencias ni ceros ambiguos',async()=>{
 for(const mensaje of ['¿Hay alguna incidencia de evaporada?','No registres una incidencia de evaporada','0 cajas de evaporada y 20 de fresca','No encontré más']){
  const r=await interpretarOperativo('almacen',mensaje,rec,null,{env:{DEEPSEEK_API_KEY:'test'},fetch:async()=>{throw Error('No debe llamar a la API');}});
  assert.equal(r.mensaje,mensaje);assert.equal(r.motor,'reglas_operativas');
 }
});
test('transporte: «sí» y «ok» llegan a las reglas sin consultar la IA',async()=>{
 let llamadas=0;const opts={env:{DEEPSEEK_API_KEY:'test'},fetch:async()=>{llamadas++;return {ok:false};}};
 for(const m of ['sí','Ok','confirmo','Dale.']){const r=await interpretarOperativo('transporte',m,rec,null,opts);assert.equal(r.mensaje,m);assert.equal(r.motor,'reglas_operativas');}
 assert.equal(llamadas,0);
});
