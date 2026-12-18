// Exclusivamente para una base PostgreSQL efímera de CI, nunca Supabase ni producción.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {enSimulacion,consulta} from '../lib/db.js';
import {crearCotizacion,proponerEntrega,aceptarEntrega,confirmarDireccion,confirmarVentana,definirPago,confirmarPedido} from '../lib/service.js';
import {conRepo} from '../lib/recorrido-db.js';
import {seguimiento,chatAlmacen,liberarProduccion,finalizarAlmacen,salirConGuia,recibirYFacturar,intentarFacturar,proyectarCobro} from '../lib/recorrido.js';
import {prepararCompras,listarCompras,operarCompra} from '../lib/compras.js';
import {siguienteLaborable,sumarDias} from '../lib/rules.js';
import {capacidadPicking} from '../lib/almacen-chat.js';
import {conWMS,sincronizarWMS,leerWMS,liberarLoteTx,rechazarLoteTx} from '../lib/wms.js';
const url=new URL(process.env.DATABASE_URL||'postgres://invalid');
if(url.hostname!=='127.0.0.1'||url.pathname!=='/gloria_test')throw Error('Prueba restringida a PostgreSQL local efímero /gloria_test.');
const db=new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try{
 await db.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;');
 for(const name of ['01_esquema','02_datos_demo','03_simulaciones_aisladas','04_cotizaciones_multiproducto','05_escenario_pc3_360','06_recorrido_postpedido','08_ventana_recepcion','09_calendario_operativo','10_compras_insumos','11_ubicacion_mapa','12_abono_excedente','13_programacion_op','14_emision_op','15_wms_almacen']){
   await db.query(await readFile(new URL('../sql/'+name+'.sql',import.meta.url),'utf8'));
 }
}finally{await db.end();}
const session=randomUUID(),normal={'x-demo-session':session,'x-demo-scenario':'normal'},at=(fecha,fn)=>enSimulacion({headers:{...normal,...(fecha?{'x-demo-date':fecha}:{})}},fn);
const id='PRD-001';
let pid,liberacion,entrega;
const leer=()=>conRepo(repo=>seguimiento(repo,pid),{lectura:true});
const op=(f,x={})=>conRepo(repo=>f(repo,{id_pedido:pid,...x}));
try{
 await at(null,async()=>{
  await consulta('SELECT public.demo_pc4_configurar($1::uuid)',[session]);
  liberacion=(await consulta("SELECT fecha_disponibilidad::text AS f FROM plan_produccion WHERE id_plan='PPPI-UHT-01'"))[0].f;
  entrega=siguienteLaborable(sumarDias(liberacion,2));
  const q=await crearCotizacion('CLI-LA-001',id,300),qid=q.id_cotizacion;
  const propuesta=await proponerEntrega(qid,{modo:'TODO_DESPUES',fecha:entrega});
  assert.match(propuesta.mensaje,/300 cajas/);assert.doesNotMatch(propuesta.mensaje,/restantes/);
  await aceptarEntrega(qid,true);await confirmarDireccion(qid,'DIR-LA-01');await confirmarVentana(qid,'09:00','12:00');await definirPago(qid,'CREDITO');
  pid=(await confirmarPedido(qid)).pedido.id_pedido;
  assert.equal(capacidadPicking(await leer(),id),250);
  await op(chatAlmacen,{mensaje:'Encontré 250 cajas de UHT'});
  await assert.rejects(()=>op(liberarProduccion,{fecha:liberacion}));
 });
 await at(liberacion,async()=>{
  const antes=await leer();assert.equal(antes.picking_borrador[0].cajas,250);
  // Regla de prioridad: 40 cajas de cuarentena (INSP-LOT-UHT-02) y solo 10 de la OP. Calidad libera ambas.
  const r=await op(liberarProduccion,{fecha:liberacion});assert.equal(r.movimientos.reduce((n,m)=>n+m.cajas,0),50);assert.deepEqual(r.movimientos.map(m=>m.cajas).sort((a,b)=>a-b),[10,40]);
  const s=await leer();assert.equal(capacidadPicking(s,id),300);assert.equal(s.produccion.length,0);assert.equal(s.liberaciones.length,2);
  assert.equal(s.lotes.reduce((n,l)=>n+l.cajas,0),300);
  // Físico UHT: 250 liberadas + 40 que salieron de cuarentena + 10 producidas (no se duplican las 40).
  assert.equal(s.inventario.filter(l=>l.id_producto===id).reduce((n,l)=>n+l.cajas,0),300);
  assert.match(s.picking_guia.texto,/A-03-01/);
  // Las 10 cajas salen de la OP UHT más próxima (estándar de 80 cajas), que queda con 70.
  const m10=r.movimientos.find(m=>m.cajas===10);assert.ok(!String(m10.id_plan).startsWith('INSP-'));
  const plan=(await consulta('SELECT cajas FROM plan_produccion WHERE id_plan=$1',[m10.id_plan]))[0];assert.equal(plan.cajas,70);
  assert.equal((await consulta("SELECT cajas FROM stock_lotes WHERE id_lote='LOT-UHT-02'"))[0].cajas,0);
  await assert.rejects(()=>op(liberarProduccion,{fecha:liberacion}));
  const p=await op(chatAlmacen,{mensaje:'Encontré las 50 cajas restantes de UHT'});assert.match(p.mensaje,/300 de 300/);
  await op(finalizarAlmacen);assert.equal((await leer()).cifras.preparado,300);
  assert.equal((await leer()).inventario.filter(l=>l.id_producto===id).reduce((n,l)=>n+l.cajas,0),300);
  console.log('OK: Calidad incorpora 50, picking 300, stock físico sin doble descuento.');
 });
 await at(entrega,async()=>{
  let s=await leer();const g=s.guia_pendiente;
  assert.ok(g);await op(salirConGuia,{id_guia:g.id});s=await leer();
  assert.equal(s.cifras.despachado,300);assert.equal(s.inventario.filter(l=>l.id_producto===id).reduce((n,l)=>n+l.cajas,0),0);
  await op(recibirYFacturar,{id_guia:g.id,recibido_por:'Juan Pérez',hora:'10:30',requiere_autorizacion:true});s=await leer();
  assert.equal(s.facturas.length,0);assert.equal(s.decision_factura.estado,'PUEDE_FACTURARSE');
  const f=await op(intentarFacturar,{requiere_autorizacion:true,autoriza:true});assert.equal(f.factura.total,21240);assert.equal(f.cuenta_por_cobrar.saldo,21240);
  const c=f.cuenta_por_cobrar;await op(proyectarCobro,{id_cxc:c.id,fecha:sumarDias(entrega,35)});
  s=await leer();assert.equal(s.cobros.length,0);assert.equal(s.cifras.saldo_por_cobrar,21240);
  assert.equal((await op(intentarFacturar,{requiere_autorizacion:true,autoriza:true})).bloqueado,true);
  console.log('OK: despacho 300, POD, autorización humana, factura S/ 21,240, proyección sin cobro.');
  await prepararCompras(session);let compras=await listarCompras();assert.equal(compras.length,3);
  const oc=compras[0];await operarCompra({accion:'recibir',id_oc:oc.id_oc,cantidad:10000,conforme:true});
  await assert.rejects(()=>operarCompra({accion:'facturar',id_oc:oc.id_oc,cantidad:10000,monto:4000,referencia:'F-001'}));
  compras=await operarCompra({accion:'facturar',id_oc:oc.id_oc,cantidad:10000,monto:4720,referencia:'F-001'});
  assert.equal(compras[0].estado,'PENDIENTE_PAGO');assert.equal(compras[0].total_cent,472000);
  compras=await operarCompra({accion:'pagar',id_oc:oc.id_oc,conforme:true,referencia:'OP-001'});assert.equal(compras[0].estado,'PAGADA');
  await assert.rejects(()=>operarCompra({accion:'pagar',id_oc:oc.id_oc,conforme:true,referencia:'OP-001'}));
  console.log('OK: compra, recepción, rechazo de factura discrepante, CxP y pago único.');
 });
 // ---------- WMS: puente Producción → Almacén, Calidad y otros productos ----------
 const s2=randomUUID(),at2=(fecha,fn)=>enSimulacion({headers:{'x-demo-session':s2,'x-demo-scenario':'normal',...(fecha?{'x-demo-date':fecha}:{})}},fn);
 let hoy2,pid2,planFre;
 await at2(null,async()=>{
  await consulta('SELECT public.demo_pc4_configurar($1::uuid)',[s2]);
  hoy2=(await consulta('SELECT current_date::text AS d'))[0].d;
  const otros=await consulta("SELECT id_producto,tipo,activo,almacen FROM productos WHERE tipo='OTROS' ORDER BY id_producto");
  assert.deepEqual(otros.map(o=>[o.id_producto,o.activo,o.almacen]),[['PRD-OTR-ATE',false,'ALM-ATE'],['PRD-OTR-FRIO',false,'ALM-FRIO']]);
  // Pedido de 120 cajas de fresca: 90 de stock y 30 de una OP (asignación condicional).
  const entrega2=siguienteLaborable(sumarDias(hoy2,6));
  const q=await crearCotizacion('CLI-LA-001','PRD-003',120);
  await proponerEntrega(q.id_cotizacion,{modo:'TODO_DESPUES',fecha:entrega2});
  await aceptarEntrega(q.id_cotizacion,true);await confirmarDireccion(q.id_cotizacion,'DIR-LA-01');await confirmarVentana(q.id_cotizacion,'09:00','12:00');await definirPago(q.id_cotizacion,'CREDITO');
  pid2=(await confirmarPedido(q.id_cotizacion)).pedido.id_pedido;
  const a=await consulta("SELECT a.id_plan,a.cajas,to_jsonb(p)->>'lote' AS lote,to_jsonb(p)->>'fin' AS fin,to_jsonb(p)->>'disponible_estimado' AS disp FROM asignaciones_produccion a JOIN plan_produccion p USING(id_plan) WHERE a.id_pedido=$1",[pid2]);
  assert.equal(a.length,1);assert.equal(a[0].cajas,30);planFre=a[0];
  // Antes del TRP no hay lote; justo al fin de la OP entra a recepción con su VI.
  const antes=planFre.fin.slice(0,10)===hoy2?null:`${hoy2}T00:00:01`;
  if(antes){await conWMS(q=>sincronizarWMS(q,antes));assert.equal((await consulta('SELECT 1 FROM stock_lotes WHERE id_lote=$1',[planFre.lote])).length,0);}
 });
 const diaFin=planFre.fin.slice(0,10),diaDisp=planFre.disp.slice(0,10);
 await at2(diaFin,async()=>{
  const w=await conWMS(async q=>{await sincronizarWMS(q,planFre.fin);return leerWMS(q,planFre.fin);});
  const l=w.lotes.find(x=>x.id_lote===planFre.lote);
  assert.equal(l.estado_wms,'EN_RECEPCION');assert.equal(l.almacen,'ALM-FRIO');assert.equal(l.cajas,50);assert.deepEqual(l.documentos.map(d=>d.codigo),['VI-'+planFre.lote]);
  assert.equal(l.fecha_vencimiento,sumarDias(diaFin,20));
  const t=new Date(Date.parse(planFre.fin+'Z')+12*60000).toISOString().slice(0,19);
  const w2=await conWMS(async q=>{await sincronizarWMS(q,t);return leerWMS(q,t);});
  const l2=w2.lotes.find(x=>x.id_lote===planFre.lote);
  assert.equal(l2.estado_wms,'EN_INSPECCION');assert.match(l2.posicion,/^F-\d{2}-\d{2}$/);assert.deepEqual(l2.documentos.map(d=>d.tipo),['VI','TO']);
  await assert.rejects(()=>conWMS(q=>liberarLoteTx(q,planFre.lote,t)),/aún no completa/);
  assert.ok(w2.otros.totales['ALM-ATE'].lotes>0);assert.ok(Object.values(w2.ocupacion).every(o=>o.libre_pct>=30&&o.montacargas.libres_pedidos>=1));
 });
 await at2(diaDisp,async()=>{
  const t=planFre.disp;
  const r=await conWMS(async q=>{await sincronizarWMS(q,t);return liberarLoteTx(q,planFre.lote,t);});
  assert.equal(r.documento.codigo,'COA-'+planFre.lote);assert.deepEqual(r.movimientos.map(m=>[m.id_pedido,m.cajas]),[[pid2,30]]);
  assert.equal((await consulta('SELECT COUNT(*)::int AS n FROM asignaciones_produccion WHERE id_pedido=$1',[pid2]))[0].n,0);
  assert.equal((await consulta('SELECT estado FROM plan_produccion WHERE id_plan=$1',[planFre.id_plan]))[0].estado,'LIBERADO_QM');
  const [lote]=await consulta('SELECT calidad,estado_wms FROM stock_lotes WHERE id_lote=$1',[planFre.lote]);assert.deepEqual([lote.calidad,lote.estado_wms],['LIBERADO','RESERVADO']);
  const rec=await conRepo(repo=>seguimiento(repo,pid2),{lectura:true});assert.equal(capacidadPicking(rec,'PRD-003'),120);
  assert.ok(rec.bitacora.some(b=>b.detalle?.tipo==='LOTE_LIBERADO_WMS'));
  // Rechazo de otro lote completo (UHT en cuarentena): pasa a jaula segregada con su NC.
  const t2=`${sumarDias(hoy2,3)}T23:59:59`,otro=(await conWMS(async q=>leerWMS(q,t2))).lotes.find(x=>x.puede_decidir&&x.id_lote!==planFre.lote); // antes de la liberación de rutina (sincronizarWMS libera sola los lotes ajenos a un pedido)
  assert.ok(otro,'hay un lote al 100 % de Calidad para decidir');
  await assert.rejects(()=>conWMS(q=>rechazarLoteTx(q,otro.id_lote,'x',t2)),/motivo/);
  {const nc=await conWMS(q=>rechazarLoteTx(q,otro.id_lote,'Acidez fuera de especificación',t2));assert.equal(nc.documento.tipo,'NC');
    const [b]=await consulta('SELECT calidad,posicion FROM stock_lotes WHERE id_lote=$1',[otro.id_lote]);assert.equal(b.calidad,'BLOQUEADO');assert.match(b.posicion,/^JS-/);}
  // Salida: descuenta los lotes reservados (FEFO), deja la GRE en su trazabilidad y el lote agotado pasa a DESPACHADO.
  await conWMS(q=>sincronizarWMS(q,t));
  await conRepo(repo=>repo.descontarStock(pid2,[{id_producto:'PRD-003',cajas:120}],diaDisp));
  const sal=await consulta("SELECT id_lote,cajas,estado_wms,documentos FROM stock_lotes WHERE id_lote IN ('LOT-FRE-01',$1) ORDER BY id_lote",[planFre.lote]);
  assert.deepEqual(sal.map(x=>[x.id_lote,x.cajas,x.estado_wms]),[[planFre.lote,20,'RESERVADO'],['LOT-FRE-01',0,'DESPACHADO']].sort((a,b)=>a[0].localeCompare(b[0])));
  assert.ok(sal.every(x=>x.documentos.some(d=>d.tipo==='GRE'&&d.codigo==='GRE-'+pid2.slice(0,8).toUpperCase())));
 });
 console.log('OK: WMS — TRP crea lote (VI/TO), cuarentena, Calidad libera (COA) y reserva al pedido, rechazo con NC, 30 % libre.');
 console.log('VALIDACIÓN PostgreSQL COMPLETA en base efímera.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1);}
