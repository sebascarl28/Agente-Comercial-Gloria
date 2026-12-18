import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretarAlmacen,borradorPicking,capacidadPicking,guiaPicking} from '../lib/almacen-chat.js';
import {chatAlmacen,seguimiento,revisarIncidenciaPicking,finalizarAlmacen,prepararPedido} from '../lib/recorrido.js';
import {repoMemoria} from './repo_memoria.mjs';
const ids=['PRD-001','PRD-002'];
test('entiende consulta y contexto de producto',()=>{
  assert.deepEqual(interpretarAlmacen('¿Dónde están las cajas de leche evaporada?',ids),{tipo:'ubicacion',producto:'PRD-002'});
  assert.deepEqual(interpretarAlmacen('Solo encontré 50 cajas de las 60 solicitadas',ids,'PRD-002'),{tipo:'cantidad',producto:'PRD-002',cajas:50});
});
test('no suma ambiguamente ni confirma sin orden explícita',()=>{
  assert.equal(interpretarAlmacen('Recogí otras 10 cajas',ids,'PRD-002').tipo,'ayuda');
  assert.equal(interpretarAlmacen('Ya terminé',ids).tipo,'resumen');
  assert.equal(interpretarAlmacen('No confirmar picking',ids).tipo,'ayuda');
  assert.equal(interpretarAlmacen('Confirmar picking',ids).tipo,'cerrar');
});
test('consulta alternativa usa contexto y exige producto del pedido',()=>{
  assert.equal(interpretarAlmacen('¿Existe otro lote disponible?',ids,'PRD-002').tipo,'alternativas');
  assert.equal(interpretarAlmacen('Encontré 10 cajas de fresca',ids).tipo,'ayuda');
});
test('no acepta consulta, decimales ni más de una cantidad',()=>{
  for(const m of ['¿Tengo 10 cajas de UHT?','Encontré 1.5 cajas de UHT','Encontré 20 cajas y 10 cajas de UHT'])assert.equal(interpretarAlmacen(m,ids).tipo,'ayuda');
});
test('avance no equivale a preparación y el cierre no duplica',async()=>{
  const lineas=[{id_producto:'PRD-001',cajas:10,precio_unitario:60,descuento_pct:0},{id_producto:'PRD-002',cajas:60,precio_unitario:58,descuento_pct:0}];
  const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:4814.4,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,vence:'2027-01-01'}))});
  const a={id_pedido:'p',hoy:'2026-12-11'};
  const m=mensaje=>chatAlmacen(repo,{...a,mensaje});
 await m('Encontré 50 cajas de evaporada');
  let s=await seguimiento(repo,'p',a);
  assert.equal(s.cifras.preparado,0);assert.equal(s.picking_borrador.find(x=>x.id_producto==='PRD-002').cajas,50);
  await m('Confirmar picking');assert.equal(repo.tablas.preparaciones.length,0);
  await m('Encontré 61 cajas de evaporada');
  assert.equal((await seguimiento(repo,'p',a)).picking_borrador.find(x=>x.id_producto==='PRD-002').cajas,50);
  await m('Tengo 60 cajas de evaporada en total');await m('Recogí 10 cajas de UHT');
  await m('Ya terminé');assert.equal(repo.tablas.preparaciones.length,0);
  await m('Confirmar picking');await m('Confirmar picking');
  s=await seguimiento(repo,'p',a);
  assert.equal(s.cifras.preparado,70);assert.equal(s.orquestacion.codigo,'EMBALAJE_PENDIENTE');assert.equal(repo.tablas.preparaciones.length,1);
});

test('frases reales del operario: consulta de trabajo, varios productos, typos y restantes',()=>{
 const p=['PRD-002','PRD-003'];
 assert.equal(interpretarAlmacen('Hay productos para empaquetar?',p).tipo,'resumen');
 assert.deepEqual(interpretarAlmacen('Encontre las cajas de 50 evaporada y las 20 de fresca',p),{tipo:'cantidades',items:[{producto:'PRD-002',cajas:50},{producto:'PRD-003',cajas:20}]});
 assert.equal(interpretarAlmacen('50 cajas de evaporada',p).cajas,50);
 assert.equal(interpretarAlmacen('ECNONTRE 50 CAJAS DE LECHE EVAPORADA',p).cajas,50);
 assert.equal(interpretarAlmacen('Solo encontré 30',p,'PRD-002').cajas,30);
 assert.equal(interpretarAlmacen('Encontre las 20 cajas restantes de leche evaporada gloria',p).tipo,'restantes');
 assert.equal(interpretarAlmacen('ZONA B',p).producto,'PRD-002');
 assert.equal(interpretarAlmacen('B-01-01 50 reservadas',p).tipo,'ubicacion');
});
test('guía proactiva y restantes no duplican; parcial requiere orden explícita',async()=>{
 const lineas=[{id_producto:'PRD-003',cajas:20,precio_unitario:62,descuento_pct:0},{id_producto:'PRD-002',cajas:50,precio_unitario:58,descuento_pct:0}];
 const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:4885.2,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,id_lote:l.id_producto==='PRD-002'?'LOT-EVA-01':'LOT-FRE-01',vence:'2027-06-09'}))});
 const a={id_pedido:'p',hoy:'2026-12-11'};
 const m=(mensaje,producto_contexto)=>chatAlmacen(repo,{...a,mensaje,producto_contexto});
 let s=await seguimiento(repo,'p',a);
 assert.equal(s.picking_guia.producto,'PRD-002');
 await m('Solo encontré 30');
 await m('Encontré 20 cajas de fresca');
 await m('Confirmar picking');
 assert.equal(repo.tablas.preparaciones.length,0);
 await m('Encontré las 20 restantes','PRD-002');
 await m('Encontré las 20 restantes','PRD-002');
 s=await seguimiento(repo,'p',a);
 assert.equal(s.picking_borrador.find(x=>x.id_producto==='PRD-002').cajas,50);
 await m('Confirmar picking');
 assert.equal((await seguimiento(repo,'p',a)).cifras.preparado,70);
});
test('registro multiproducto valida todo antes de persistir',async()=>{
 const lineas=[{id_producto:'PRD-002',cajas:50,precio_unitario:58,descuento_pct:0},{id_producto:'PRD-003',cajas:20,precio_unitario:62,descuento_pct:0}];
 const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:4885.2,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,vence:'2027-06-09'}))});
 const a={id_pedido:'p',hoy:'2026-12-11'};
 await chatAlmacen(repo,{...a,mensaje:'Encontré 50 cajas de evaporada y 21 de fresca'});
 assert.equal(repo.tablas.bitacora_eventos.length,0);
 await chatAlmacen(repo,{...a,mensaje:'Encontré 50 cajas de evaporada y 20 de fresca'});
 assert.equal((await seguimiento(repo,'p',a)).picking_borrador.reduce((s,l)=>s+l.cajas,0),70);
});

test('acepta continuidad y presentación de 410 g',()=>{
 const p=['PRD-002','PRD-003'];
 for(const m of ['y 20 cajas de leche evaporada','20 cajas de Leche Evaporada Gloria 410 g'])assert.equal(interpretarAlmacen(m,p).cajas,20);
});

test('cero adicional no borra el total físico reportado',()=>{
 const p=['PRD-002'];
 assert.deepEqual(interpretarAlmacen('No encontré más, 0 adicionales',p,'PRD-002'),{tipo:'sin_adicional',producto:'PRD-002'});
 assert.deepEqual(interpretarAlmacen('0 cajas adicionales de evaporada',p),{tipo:'sin_adicional',producto:'PRD-002'});
});

test('un cero ambiguo pide aclaración y no modifica el picking; una incidencia sí queda en bitácora',async()=>{
 const lineas=[{id_producto:'PRD-002',cajas:60,precio_unitario:58,descuento_pct:0}];
 const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:4065.6,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:[{...lineas[0],cajas:40,vence:'2027-06-09'}]});
 const a={id_pedido:'p',hoy:'2026-12-11'};
 await chatAlmacen(repo,{...a,mensaje:'Encontré 40 cajas de evaporada'});
 let r=await chatAlmacen(repo,{...a,mensaje:'0 cajas'});
 assert.match(r.mensaje,/No cambié el registro/);
 assert.equal((await seguimiento(repo,'p',a)).picking_borrador[0].cajas,40);
 r=await chatAlmacen(repo,{...a,mensaje:'No encontré más, 0 adicionales'});
 assert.match(r.mensaje,/Mantengo el total ya reportado \(40 de 60\)/);
 assert.equal((await seguimiento(repo,'p',a)).picking_borrador[0].cajas,40);
 r=await chatAlmacen(repo,{...a,mensaje:'¿Puedo cerrar el picking con 20 cajas faltantes?'});
 assert.match(r.mensaje,/No puedo cerrar el picking como completo: faltan 20 cajas/);
 assert.match(r.mensaje,/Confirmar picking parcial/);
 assert.equal((await seguimiento(repo,'p',a)).orquestacion.codigo,'PICKING_PENDIENTE');
 r=await chatAlmacen(repo,{...a,mensaje:'Reporto una incidencia: faltan 20 cajas de evaporada porque el lote reservado está incompleto'});
 assert.match(r.mensaje,/Incidencia registrada en la bitácora/);
 assert.equal((await seguimiento(repo,'p',a)).picking_borrador[0].cajas,40);
 assert.equal(repo.tablas.bitacora_eventos.at(-1).detalle.tipo,'PICKING_INCIDENCIA');
});


function casoIncidencias(){
 const lineas=[{id_producto:'PRD-002',cajas:60,precio_unitario:58,descuento_pct:0},{id_producto:'PRD-003',cajas:20,precio_unitario:62,descuento_pct:0}];
 const repo=repoMemoria({pedido:{id_pedido:'p',id_cliente:'c',estado:'REGISTRADO',forma_pago:'CONTADO',total:5569.6,lineas,entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:'2026-12-15'}))},reservado:lineas.map(l=>({...l,vence:'2027-06-09'}))});
 const a={id_pedido:'p',hoy:'2026-12-11',producto_contexto:'PRD-002'};
 return {repo,a,m:mensaje=>chatAlmacen(repo,{...a,mensaje}),s:()=>seguimiento(repo,'p',a)};
}
test('consultar o negar una incidencia no escribe en bitácora',async()=>{
 const {repo,m,s}=casoIncidencias();
 await m('Encontré 40 cajas de evaporada');
 for(const mensaje of ['¿Hay alguna incidencia de evaporada?','No registres una incidencia de evaporada','No hay ninguna incidencia','Podría haber una incidencia de evaporada','Ver incidencias']){
  await m(mensaje);assert.equal((await s()).incidencias_picking.length,0);
 }
 assert.equal(repo.tablas.bitacora_eventos.length,1);
});
test('cero ambiguo multiproducto conserva todo; cero explícito individual permite corregir',async()=>{
 const {m,s}=casoIncidencias();
 await m('Encontré 40 cajas de evaporada');
 const r=await m('0 cajas de evaporada y 20 de fresca');assert.match(r.mensaje,/No cambié el registro/);
 let x=await s();assert.equal(x.picking_borrador.find(l=>l.id_producto==='PRD-002').cajas,40);assert.equal(x.picking_borrador.find(l=>l.id_producto==='PRD-003').reportado,false);
 await m('total 0 cajas de evaporada');x=await s();assert.equal(x.picking_borrador.find(l=>l.id_producto==='PRD-002').cajas,0);
 await m('Encontré 40 cajas de evaporada');await m('40 cajas de evaporada y 20 de fresca');assert.equal((await s()).picking_borrador.reduce((n,l)=>n+l.cajas,0),60);
});
test('incidencia crea tarea, bloquea cierre, revisión trazable habilita parcial sin autorizar despacho',async()=>{
 const {repo,a,m,s}=casoIncidencias();
 await m('Encontré 40 cajas de evaporada y 20 de fresca');
 const mensaje='Reporto una incidencia: faltan 20 cajas de evaporada porque el lote está incompleto';
 await m(mensaje);await m(mensaje);
 let x=await s();assert.equal(x.incidencias_picking.length,1);assert.equal(x.orquestacion.codigo,'INCIDENCIA_PICKING_PENDIENTE');
 await m('Confirmar picking parcial');await finalizarAlmacen(repo,a);
 await assert.rejects(()=>prepararPedido(repo,a),/incidencias/i);assert.equal(repo.tablas.preparaciones.length,0);
 assert.equal(x.cifras.despachado,0);
 const id=x.incidencias_picking[0].id;
 await revisarIncidenciaPicking(repo,{...a,id_incidencia:id,comentario:'Faltante verificado físicamente; escalar a Comercial.'});
 await revisarIncidenciaPicking(repo,{...a,id_incidencia:id,comentario:'Reintento'});
 x=await s();assert.equal(x.incidencias_picking[0].estado,'REVISADA');assert.equal(x.orquestacion.codigo,'PICKING_PENDIENTE');
 assert.equal(repo.tablas.bitacora_eventos.filter(b=>b.detalle.tipo==='PICKING_INCIDENCIA_REVISADA').length,1);
 await m('Confirmar picking parcial');x=await s();assert.equal(x.cifras.preparado,60);assert.equal(x.cifras.despachado,0);assert.equal(x.guias.length,0);assert.equal(x.orquestacion.codigo,'CAMBIO_PENDIENTE');
});

test('cantidad con letra exige aclaración',()=>assert.equal(interpretarAlmacen('2o cajas de leche evaporada',['PRD-002'],'PRD-002').tipo,'ayuda'));
