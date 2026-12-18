import { randomUUID } from 'node:crypto';
import {evaluarDescuento,motivoTope} from './descuento-evaluacion.js';
import { calcularLineas, validarEntregasMulti } from './multiproducto.js';
import { consulta, uno, db } from './db.js';
import { falla, obligatorio } from './http.js';
import {esEscenarioPC3,primeraEntregaPC3,segundaEntregaPC3} from './escenario.js';
import {fechaLarga} from './formato.js';
import {porcentajeAnticipo,montoAnticipo} from './pago-anticipado.js';
import {validarVentana} from './ventana-recepcion.js';
import {fuentesProducto,asignarParte,asignarPorPrioridad,escalera,esCuarentena,entregaDesde,disponibleDe} from './planificacion.js';
import {LINEAS_OP,tiemposOP,conflictos,horaDe,ahoraLima} from '../public/produccion-plan.js';
import {loteDeProduccion} from './lotes-produccion.js';
import { cotizar, descuentoPermitido, MAX_DESCUENTO_AGENTE, MAX_DESCUENTO_JEFATURA, fechaLimaHoy, sumarDias, fechaPrimeraEntrega, fechaValida, repartoSugerido, fechaCobertura, esDiaLaborable, siguienteLaborable } from './rules.js';

const idCliente = () => 'CLI-' + randomUUID().slice(0,8).toUpperCase();
const ID_VALIDO = /^[a-zA-Z0-9-_]{1,48}$/;
function entero(v, nombre, max=100000) { const n=Number(v);if(!Number.isInteger(n)||n<1||n>max)falla(`${nombre} debe ser entero positivo (máximo ${max}).`);return n; }
function porcentaje(v) { const n=Number(v);if (!Number.isFinite(n)||n<0||n>100) falla('Porcentaje inválido.');return n; }
const efectivo = n => Number(n||0);
const json = x => JSON.stringify(x);
function idSeguro(id,nombre) { if(typeof id!=='string'||!ID_VALIDO.test(id)) falla(`${nombre} inválido.`);return id; }

export async function clientesYCatalogo() {
  const [clientes,productos,lotes,planes] = await Promise.all([
    consulta('SELECT * FROM clientes WHERE estado=$1 ORDER BY razon_social',['ACTIVO']),
    consulta('SELECT id_producto,sku,nombre,tipo,presentacion,unidades_caja,precio,imagen,activo FROM productos WHERE activo=true ORDER BY id_producto'),
    consulta(`SELECT s.*,p.nombre as producto FROM stock_lotes s JOIN productos p ON p.id_producto=s.id_producto ORDER BY s.id_producto,s.id_lote`),
    consulta(`SELECT t.*,p.nombre as producto,p.sku,p.presentacion,p.unidades_caja,p.costo AS costo_caja,COALESCE((SELECT SUM(a.cajas) FROM asignaciones_produccion a WHERE a.id_plan=t.id_plan),0)::int AS asignadas,
      COALESCE((SELECT json_agg(json_build_object('id_pedido',a.id_pedido,'cajas',a.cajas)) FROM asignaciones_produccion a WHERE a.id_plan=t.id_plan),'[]'::json) AS pedidos FROM plan_produccion t JOIN productos p ON p.id_producto=t.id_producto ORDER BY COALESCE(to_jsonb(t)->>'inicio',t.fecha_produccion::text)`)
  ]);
  // Comercial negocia con el disponible estimado de cada OP; la entrega se ofrece desde el día hábil siguiente.
  const conEntrega=planes.map(p=>({...p,fecha_produccion:String(p.fecha_produccion instanceof Date?p.fecha_produccion.toISOString():p.fecha_produccion).slice(0,10),fecha_disponibilidad:String(p.fecha_disponibilidad instanceof Date?p.fecha_disponibilidad.toISOString():p.fecha_disponibilidad).slice(0,10)})).map(p=>({...p,entrega_desde:entregaDesde(disponibleDe(p)),...(LINEAS_OP[p.id_producto]?(()=>{const l=loteDeProduccion({id_producto:p.id_producto,id_asignacion:0});return {vida_util_dias:l.vida_dias,almacen_destino:l.almacen};})():{})}));
  return {clientes,productos,lotes,planes:conEntrega,fecha_servidor:fechaLimaHoy(),con_groq:!!process.env.GROQ_API_KEY};
}
export async function contextoCliente(id) {
  idSeguro(id,'Cliente');
  const cliente = await uno('SELECT * FROM clientes WHERE id_cliente=$1',[id]);
  if (!cliente) falla('Cliente no encontrado.',404);
  const [contactos,direcciones,cotizaciones,pedidos,creditos,ultima] = await Promise.all([
    consulta('SELECT * FROM contactos_cliente WHERE id_cliente=$1 ORDER BY principal DESC',[id]),
    consulta('SELECT * FROM direcciones_entrega WHERE id_cliente=$1 ORDER BY principal DESC',[id]),
    consulta(`SELECT q.*, COALESCE((SELECT string_agg(d.cantidad::text||' cajas '||pr.nombre,' + ') FROM cotizacion_detalle d JOIN productos pr USING(id_producto) WHERE d.id_cotizacion=q.id_cotizacion),p.nombre) AS producto_nombre,p.imagen as producto_imagen FROM cotizaciones q JOIN productos p ON p.id_producto=q.id_producto WHERE id_cliente=$1 ORDER BY actualizado_en DESC LIMIT 12`,[id]),
    consulta("SELECT * FROM pedidos WHERE id_cliente=$1 AND estado<>'ANULADO' ORDER BY creado_en DESC LIMIT 12",[id]),
    consulta('SELECT * FROM solicitudes_credito WHERE id_cliente=$1 ORDER BY creado_en DESC LIMIT 5',[id]),
    consulta('SELECT * FROM conversaciones WHERE id_cliente=$1 ORDER BY actualizado_en DESC LIMIT 1',[id])
  ]);
  return {cliente,contactos,direcciones,cotizaciones,pedidos,creditos,ultima_conversacion:ultima[0]||null};
}
export async function disponibilidad(idProducto) {
  idSeguro(idProducto,'Producto');
  const lote = await consulta(`SELECT l.id_lote,l.cajas,l.calidad,l.fecha_vencimiento,
  GREATEST(0, l.cajas - COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=l.id_lote),0))::int AS libres
  FROM stock_lotes l WHERE l.id_producto=$1 AND l.calidad='LIBERADO' AND l.fecha_vencimiento > $2::date ORDER BY l.fecha_vencimiento`,[idProducto,fechaLimaHoy()]);
  const planes = await consulta(`SELECT p.id_plan,p.id_producto,p.cajas,p.fecha_produccion,p.fecha_disponibilidad,p.estado,p.referencia_pp_pi,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'fin' AS fin,to_jsonb(p)->>'disponible_estimado' AS disponible_estimado,to_jsonb(p)->>'lote' AS lote,
  GREATEST(0,p.cajas-COALESCE((SELECT SUM(a.cajas) FROM asignaciones_produccion a WHERE a.id_plan=p.id_plan),0))::int AS libres
  FROM plan_produccion p WHERE p.id_producto=$1 AND p.estado='PROGRAMADO' AND p.fecha_disponibilidad>=$2::date ORDER BY p.fecha_disponibilidad`,[idProducto,fechaLimaHoy()]);
  return {disponibles:lote.reduce((a,x)=>a+Number(x.libres),0),planificadas:planes.reduce((a,x)=>a+Number(x.libres),0),lotes:lote,planes};
}
async function producto(id) {
  const p = await uno('SELECT * FROM productos WHERE id_producto=$1 AND activo=true',[idSeguro(id,'Producto')]);
  if (!p) falla('Producto no encontrado.',404);
  return p;
}

async function lineasCotizacion(id,cn=null) {
  const sql=`SELECT d.*,p.nombre AS producto_nombre,p.imagen AS producto_imagen,p.unidades_caja,p.costo,p.margen_minimo
    FROM cotizacion_detalle d JOIN productos p USING(id_producto)
    WHERE d.id_cotizacion=$1 ORDER BY CASE WHEN d.id_producto=(SELECT id_producto FROM cotizaciones WHERE id_cotizacion=$1) THEN 0 ELSE 1 END,d.id_detalle`;
  return cn?(await cn.query(sql,[id])).rows:consulta(sql,[id]);
}
async function guardarTotalesLineas(cn,id,descuento=0,{invalida=true}={}){
  const lineas=await lineasCotizacion(id,cn);
  const t=calcularLineas(lineas,descuento);
  for(const l of t.lineas) await cn.query('UPDATE cotizacion_detalle SET subtotal=$2,descuento_pct=$3 WHERE id_detalle=$1',[l.id_detalle,l.subtotal,descuento]);
  // Columnas de cabecera para compatibilidad con los demás módulos; las líneas son la fuente de verdad.
  const primero=t.lineas[0];
  const r=await cn.query(`UPDATE cotizaciones SET id_producto=$2,cantidad=$3,descuento_pct=$4,
     subtotal=$5,igv=$6,total=$7,entregas='[]'::jsonb,entrega_aceptada=false,
     version=version+1,estado='BORRADOR',actualizado_en=now()
     WHERE id_cotizacion=$1 RETURNING *`,[id,primero.id_producto,t.cantidad,descuento,t.subtotal,t.igv,t.total]);
  if(invalida)await cn.query(`UPDATE solicitudes_descuento SET estado='INVALIDADA',comentario='Se modificaron productos o cantidades; se requiere nueva evaluación' WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO','ACEPTADA_CLIENTE')`,[id]);
  return r.rows[0];
}
// Varias líneas se actualizan juntas bajo bloqueo y versión, o no se cambia ninguna.
export async function cambiarLineas(id,items,{modo,version}={}) {
  if(!Array.isArray(items)||items.length<1||!['FIJAR','AGREGAR','REEMPLAZAR'].includes(modo))falla('Cambios de productos inválidos.');
  const ids=new Set();
  for(const x of items){idSeguro(x.id,'Producto');entero(x.cantidad,'Cajas',10000);if(ids.has(x.id))falla('Producto repetido.');ids.add(x.id);}
  const cn=await db().connect();
  try{
    await cn.query('BEGIN');
    const q=(await cn.query('SELECT * FROM cotizaciones WHERE id_cotizacion=$1 FOR UPDATE',[id])).rows[0];
    if(!q||q.estado==='CONFIRMADA')falla('La cotización ya no se puede modificar.');
    if(Number(q.version)!==Number(version))falla('La cotización cambió. Indica nuevamente las cantidades.');
    for(const x of items){
      const p=(await cn.query('SELECT * FROM productos WHERE id_producto=$1 AND activo=true',[x.id])).rows[0];
      if(!p)falla('Producto inexistente.');
      const previo=(await cn.query('SELECT * FROM cotizacion_detalle WHERE id_cotizacion=$1 AND id_producto=$2',[id,x.id])).rows[0];
      const cantidad=Number(x.cantidad)+(modo==='AGREGAR'?Number(previo?.cantidad||0):0);
      if(cantidad>10000)falla('Cantidad máxima por producto: 10000 cajas.');
      if(previo)await cn.query('UPDATE cotizacion_detalle SET cantidad=$3 WHERE id_cotizacion=$1 AND id_producto=$2',[id,x.id,cantidad]);
      else await cn.query('INSERT INTO cotizacion_detalle(id_cotizacion,id_producto,cantidad,precio_unitario,descuento_pct,subtotal) VALUES($1,$2,$3,$4,0,$5)',[id,x.id,cantidad,p.precio,Number(p.precio)*cantidad]);
    }
    if(modo==='REEMPLAZAR')await cn.query('DELETE FROM cotizacion_detalle WHERE id_cotizacion=$1 AND NOT (id_producto=ANY($2::text[]))',[id,items.map(x=>x.id)]);
    const updated=await guardarTotalesLineas(cn,id,0);
    await cn.query('INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,$2,$3,$4::jsonb)',[id,updated.version,'Modificación de varias líneas comerciales',json(updated)]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  return detalleCotizacion(id);
}
export async function cambiarLinea(id,id_producto,cantidad,{modo='AGREGAR'}={}) {
  idSeguro(id_producto,'Producto');
  const cn=await db().connect();let updated;
  try{
    await cn.query('BEGIN');
    const q=(await cn.query('SELECT * FROM cotizaciones WHERE id_cotizacion=$1 FOR UPDATE',[id])).rows[0];
    if(!q||q.estado==='CONFIRMADA')falla('La cotización no existe o ya fue confirmada.');
    const p=(await cn.query('SELECT * FROM productos WHERE id_producto=$1 AND activo=true',[id_producto])).rows[0];
    if(!p)falla('Producto inexistente.');
    const previo=(await cn.query('SELECT * FROM cotizacion_detalle WHERE id_cotizacion=$1 AND id_producto=$2',[id,id_producto])).rows[0];
    if(modo==='QUITAR'){
      if(!previo)falla('Ese producto no está en la cotización.');
      const n=(await cn.query('SELECT COUNT(*)::int AS n FROM cotizacion_detalle WHERE id_cotizacion=$1',[id])).rows[0].n;
      if(n<=1)falla('Debe quedar al menos un producto. Si deseas empezar de nuevo, usa Nueva simulación.');
      await cn.query('DELETE FROM cotizacion_detalle WHERE id_cotizacion=$1 AND id_producto=$2',[id,id_producto]);
    }else{
      const qty=entero(cantidad,'Cajas',10000);
      const nuevo=modo==='AGREGAR'?(Number(previo?.cantidad||0)+qty):qty;
      if(nuevo>10000)falla('Cantidad máxima por producto: 10000 cajas.');
      if(previo)await cn.query('UPDATE cotizacion_detalle SET cantidad=$3 WHERE id_cotizacion=$1 AND id_producto=$2',[id,id_producto,nuevo]);
      else await cn.query('INSERT INTO cotizacion_detalle(id_cotizacion,id_producto,cantidad,precio_unitario,descuento_pct,subtotal) VALUES($1,$2,$3,$4,0,$5)',[id,id_producto,nuevo,p.precio,Number(p.precio)*nuevo]);
    }
    updated=await guardarTotalesLineas(cn,id,0);
    await cn.query('INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,$2,$3,$4::jsonb)',[id,updated.version,'Modificación de líneas comerciales',json(updated)]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  return detalleCotizacion(id);
}
async function cotizacionConDescuento(id,d){
  const l=await lineasCotizacion(id);
  return calcularLineas(l,d);
}
async function grabarDescuento(id,d,estado='EN_NEGOCIACION'){
  const cn=await db().connect();let nuevo,t;
  try{
    await cn.query('BEGIN');
    const locked=(await cn.query('SELECT * FROM cotizaciones WHERE id_cotizacion=$1 FOR UPDATE',[id])).rows[0];
    if(!locked||locked.estado==='CONFIRMADA')falla('La cotización ya no está disponible para descuento.');
    t=calcularLineas(await lineasCotizacion(id,cn),d);
    nuevo=(await cn.query(`UPDATE cotizaciones SET descuento_pct=$2,subtotal=$3,igv=$4,total=$5,estado=$6,
      version=version+1,actualizado_en=now() WHERE id_cotizacion=$1 RETURNING *`,[id,d,t.subtotal,t.igv,t.total,estado])).rows[0];
    for(const l of t.lineas)await cn.query('UPDATE cotizacion_detalle SET descuento_pct=$2,subtotal=$3 WHERE id_detalle=$1',[l.id_detalle,d,l.subtotal]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  return {nuevo,...t};
}

async function cotizacion(id) {
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) falla('Cotización inválida.');
  const q = await uno(`SELECT q.*,p.nombre AS producto_nombre,p.imagen AS producto_imagen,p.precio,p.costo,p.margen_minimo,
    c.razon_social,c.linea_credito,c.plazo_credito_dias,c.deuda_vigente,dir.direccion,dir.distrito,to_jsonb(dir)->>'lat' AS lat,to_jsonb(dir)->>'lng' AS lng,
    to_jsonb(dir)->>'ventana_habitual_desde' AS ventana_habitual_desde,to_jsonb(dir)->>'ventana_habitual_hasta' AS ventana_habitual_hasta
    FROM cotizaciones q JOIN productos p ON p.id_producto=q.id_producto JOIN clientes c ON c.id_cliente=q.id_cliente
    LEFT JOIN direcciones_entrega dir ON dir.id_direccion=q.id_direccion
    WHERE q.id_cotizacion=$1`,[id]);
  if (!q) falla('Cotización no encontrada.',404);
  return q;
}
async function snapshot(q, motivo) {
  await consulta('INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,$2,$3,$4::jsonb)',[q.id_cotizacion,q.version,motivo,json(q)]);
}
export async function detalleCotizacion(id) {
  const q=await cotizacion(id);
  const [aprobaciones,lineas] = await Promise.all([
    consulta('SELECT * FROM solicitudes_descuento WHERE id_cotizacion=$1 ORDER BY creado_en DESC LIMIT 4',[id]),
    lineasCotizacion(id)
  ]);
  const disponibles=await Promise.all(lineas.map(l=>disponibilidad(l.id_producto)));
  const items=lineas.map((l,i)=>({id_producto:l.id_producto,producto_nombre:l.producto_nombre,producto_imagen:l.producto_imagen,
    unidades_caja:Number(l.unidades_caja)||null,cantidad:Number(l.cantidad),precio_unitario:Number(l.precio_unitario),descuento_pct:Number(l.descuento_pct),
    subtotal:Number(l.subtotal),disponibilidad:disponibles[i]}));
  if(Array.isArray(q.entregas)&&q.entregas.some(p=>p.id_direccion)){
    const ids=[...new Set(q.entregas.map(p=>p.id_direccion).filter(Boolean))];
    const dirs=await consulta('SELECT id_direccion,direccion,distrito FROM direcciones_entrega WHERE id_direccion=ANY($1::text[])',[ids]);
    q.entregas=q.entregas.map(p=>{const x=dirs.find(d=>d.id_direccion===p.id_direccion);return x?{...p,direccion_texto:x.direccion}:p;});
  }
  const {costo,margen_minimo,...datosComerciales}=q;
  return {...datosComerciales,items,aprobaciones,disponibilidad:disponibles[0]||{disponibles:0,planificadas:0,lotes:[],planes:[]},
    producto_nombre:items.length>1?items.map(x=>x.producto_nombre).join(' + '):q.producto_nombre,
    calculo:{subtotal:Number(q.subtotal),igv:Number(q.igv),total:Number(q.total)}};
}

// Una cotización multiproducto se crea completa o se revierte íntegramente.
export async function crearCotizacionLineas(id_cliente,items){
  idSeguro(id_cliente,'Cliente');
  if(!Array.isArray(items)||items.length<2||items.length>3)falla('Indica de dos a tres leches.');
  const ids=new Set();
  for(const x of items){idSeguro(x.id,'Producto');entero(x.cantidad,'Cajas',10000);if(ids.has(x.id))falla('Producto repetido.');ids.add(x.id);}
  const cn=await db().connect();let id;
  try{
    await cn.query('BEGIN');
    const cliente=(await cn.query('SELECT id_cliente FROM clientes WHERE id_cliente=$1',[id_cliente])).rows[0];
    if(!cliente)falla('Cliente no encontrado.',404);
    const direccion=(await cn.query('SELECT id_direccion FROM direcciones_entrega WHERE id_cliente=$1 ORDER BY principal DESC LIMIT 1',[id_cliente])).rows[0];
    if(!direccion)falla('Registra primero la dirección de entrega del cliente.');
    const productos=[];
    for(const item of items){
      const p=(await cn.query('SELECT * FROM productos WHERE id_producto=$1 AND activo=true',[item.id])).rows[0];
      if(!p)falla('Producto inexistente.');productos.push(p);
    }
    const primero=items[0],p=productos[0],x=cotizar(p.precio,p.costo,primero.cantidad,0);
    const q=(await cn.query(`INSERT INTO cotizaciones(id_cliente,id_direccion,id_producto,cantidad,subtotal,igv,total,estado) VALUES($1,$2,$3,$4,$5,$6,$7,'BORRADOR') RETURNING *`,[id_cliente,direccion.id_direccion,primero.id,primero.cantidad,x.subtotal,x.igv,x.total])).rows[0];id=q.id_cotizacion;
    for(let i=0;i<items.length;i++){
      const item=items[i],producto=productos[i];
      await cn.query('INSERT INTO cotizacion_detalle(id_cotizacion,id_producto,cantidad,precio_unitario,descuento_pct,subtotal) VALUES($1,$2,$3,$4,0,$5)',[id,item.id,item.cantidad,producto.precio,Number(producto.precio)*item.cantidad]);
    }
    const updated=await guardarTotalesLineas(cn,id,0,{invalida:false});
    await cn.query('INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,$2,$3,$4::jsonb)',[id,updated.version,'Cotización inicial multiproducto',json(updated)]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  return detalleCotizacion(id);
}
export async function crearCotizacion(id_cliente, id_producto, cantidad) {
  idSeguro(id_cliente,'Cliente'); const c=await uno('SELECT id_cliente FROM clientes WHERE id_cliente=$1',[id_cliente]);if(!c)falla('Cliente no encontrado.');
  const p=await producto(id_producto); const cantidadOk=entero(cantidad,'Cantidad de cajas',10000);
  const x=cotizar(p.precio,p.costo,cantidadOk,0);
  const direccion=await uno('SELECT id_direccion FROM direcciones_entrega WHERE id_cliente=$1 ORDER BY principal DESC LIMIT 1',[id_cliente]);
  if(!direccion)falla('Registra primero la dirección de entrega del cliente.');
  const q=await uno(`INSERT INTO cotizaciones(id_cliente,id_direccion,id_producto,cantidad,subtotal,igv,total,estado) VALUES($1,$2,$3,$4,$5,$6,$7,'BORRADOR') RETURNING *`,[id_cliente,direccion.id_direccion,id_producto,cantidadOk,x.subtotal,x.igv,x.total]);
  await consulta('INSERT INTO cotizacion_detalle(id_cotizacion,id_producto,cantidad,precio_unitario,descuento_pct,subtotal) VALUES($1,$2,$3,$4,$5,$6)',[q.id_cotizacion,id_producto,cantidadOk,p.precio,0,x.subtotal]);
  await snapshot(q,'Cotización inicial');return detalleCotizacion(q.id_cotizacion);
}
export async function modificarCotizacion(id, cambios={}) {
  const q=await cotizacion(id);if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado; no se puede modificar esta cotización.');
  if((await lineasCotizacion(id)).length>1)falla('Esta cotización tiene varios productos. Indica cuál deseas cambiar o quitar por chat.');
  const p=await producto(cambios.id_producto || q.id_producto),cantidadOk=cambios.cantidad!=null?entero(cambios.cantidad,'Cantidad',10000):q.cantidad;
  const relevante=p.id_producto!==q.id_producto||cantidadOk!==q.cantidad;
  const d=relevante ? 0 : Number(q.descuento_pct);
  const x=cotizar(p.precio,p.costo,cantidadOk,d);
  const nuevo=await uno(`UPDATE cotizaciones SET id_producto=$2,cantidad=$3,descuento_pct=$4,subtotal=$5,igv=$6,total=$7,
  version=version+1,estado='BORRADOR',entregas=$8::jsonb,entrega_aceptada=$9,actualizado_en=now()
  WHERE id_cotizacion=$1 RETURNING *`,[id,p.id_producto,cantidadOk,d,x.subtotal,x.igv,x.total,relevante?'[]':json(q.entregas),relevante?false:q.entrega_aceptada]);
  await consulta('UPDATE cotizacion_detalle SET id_producto=$2,cantidad=$3,precio_unitario=$4,descuento_pct=$5,subtotal=$6 WHERE id_cotizacion=$1',[id,p.id_producto,cantidadOk,p.precio,d,x.subtotal]);
  if(relevante) await consulta(`UPDATE solicitudes_descuento SET estado='INVALIDADA',comentario='La cotización cambió; requiere reevaluación' WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO','ACEPTADA_CLIENTE')`,[id]);
  await snapshot(nuevo,'Cliente modifica producto o cantidad');return detalleCotizacion(id);
}
export async function solicitarDescuento(id, pct) {
  const q=await cotizacion(id);if(q.estado==='CONFIRMADA')falla('Cotización confirmada.');
  const d=porcentaje(pct);
  // Tope según margen mínimo y perfil del cliente: por encima, se explica el porqué en vez de enviar la solicitud.
  const ev=await evaluarDescuento(id).catch(()=>null);
  if(ev&&d>ev.tope)return {mensaje:motivoTope(ev,d),fuera_de_limite:true,evaluacion:ev,cotizacion:await detalleCotizacion(id)};
  if(d>MAX_DESCUENTO_JEFATURA) falla(`La Jefatura Comercial solo puede evaluar hasta ${MAX_DESCUENTO_JEFATURA} %.`,400);
  // Si ya hay una oferta mejor o igual vigente, no tiene sentido pedir menos: se recuerda la oferta.
  const vigente=await uno(`SELECT ofrecido_pct FROM solicitudes_descuento WHERE id_cotizacion=$1 AND estado='OFERTADO' LIMIT 1`,[id]);
  if(vigente&&d<=Number(vigente.ofrecido_pct))return {mensaje:`Ya tienes una oferta mejor: Jefatura Comercial te ofrece ${Number(vigente.ofrecido_pct)} %. ¿Aceptas ese descuento?`,esperando:'ACEPTAR_DESCUENTO',fuera_de_limite:true,cotizacion:await detalleCotizacion(id)};
  if(d<=MAX_DESCUENTO_AGENTE) {
    const x=await grabarDescuento(id,d);
    const nuevo=x.nuevo;
    await consulta(`UPDATE solicitudes_descuento SET estado='INVALIDADA' WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO')`,[id]);
    await snapshot(nuevo,`Descuento automático ${d}% dentro de las reglas`);
    return {mensaje:`Se aplicó el ${d} % de descuento. Subtotal S/ ${x.subtotal.toFixed(2)} y total con IGV S/ ${x.total.toFixed(2)}.`,cotizacion:await detalleCotizacion(id)};
  }
  const pendiente=await uno(`SELECT id_solicitud,estado,solicitado_pct FROM solicitudes_descuento WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO') LIMIT 1`,[id]);
  // Contraoferta del cliente: la oferta vigente queda rechazada y se envía la nueva propuesta.
  if(pendiente?.estado==='OFERTADO')await consulta(`UPDATE solicitudes_descuento SET estado='RECHAZADA_CLIENTE',respondido_cliente_en=now(),comentario=COALESCE(comentario,'')||' · Cliente contraofertó '||$2||' %' WHERE id_solicitud=$1`,[pendiente.id_solicitud,d]);
  else if(pendiente) falla(`Jefatura Comercial todavía está evaluando tu solicitud de ${Number(pendiente.solicitado_pct)} %. Te escribo aquí apenas responda.`);
  const s=await uno(`INSERT INTO solicitudes_descuento(id_cotizacion,id_cliente,solicitado_pct) VALUES($1,$2,$3) RETURNING *`,[id,q.id_cliente,d]);
  await consulta(`UPDATE cotizaciones SET estado='PENDIENTE_JEFATURA',actualizado_en=now() WHERE id_cotizacion=$1`,[id]);
  return {mensaje:`Envié tu solicitud de ${d} % a Jefatura Comercial. Su límite es 12 %, sujeto al margen mínimo. El pedido aún no está confirmado.${ev?` Según tu volumen, margen e historial, el tope evaluado para este pedido es ${ev.tope} %.`:''} Te escribo aquí apenas Jefatura responda; no necesitas preguntar.`,solicitud:s,cotizacion:await detalleCotizacion(id)};
}
// «¿Cuánto descuento me puedes dar como máximo?»: hasta 5 % lo ofrece el Ejecutivo Comercial al instante;
// por encima, se pide a Jefatura el máximo que sustente el perfil, y su respuesta se publica en el chat.
export async function solicitarMaximo(id){
  const q=await cotizacion(id);if(q.estado==='CONFIRMADA')falla('Cotización confirmada.');
  const ev=await evaluarDescuento(id);
  if(!ev||ev.tope<=0)return {mensaje:'Con los precios y el margen mínimo de este pedido no hay espacio para un descuento.',evaluacion:ev,cotizacion:await detalleCotizacion(id)};
  const pendiente=await uno(`SELECT id_solicitud,estado,solicitado_pct,ofrecido_pct FROM solicitudes_descuento WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO') LIMIT 1`,[id]);
  if(pendiente?.estado==='PENDIENTE_JEFATURA')return {mensaje:`Jefatura Comercial ya está evaluando tu solicitud de ${Number(pendiente.solicitado_pct)} %. Te escribo aquí apenas responda.`,cotizacion:await detalleCotizacion(id),esperando:'ESPERAR_JEFATURA'};
  if(pendiente?.estado==='OFERTADO')await consulta(`UPDATE solicitudes_descuento SET estado='RECHAZADA_CLIENTE',respondido_cliente_en=now() WHERE id_solicitud=$1`,[pendiente.id_solicitud]);
  const razones=ev.factores.filter(x=>x.factor!=='Margen mínimo').map(x=>`${x.factor.toLowerCase()}: ${x.texto}`).join('; ');
  if(ev.tope<=MAX_DESCUENTO_AGENTE){
    const s=await uno(`INSERT INTO solicitudes_descuento(id_cotizacion,id_cliente,solicitado_pct,ofrecido_pct,estado,comentario,responsable,decidido_en) VALUES($1,$2,$3,$3,'OFERTADO',$4,'Ejecutivo Comercial',now()) RETURNING *`,[id,q.id_cliente,ev.tope,'Máximo del ejecutivo según '+razones]);
    return {mensaje:`Consulté con el Ejecutivo Comercial: lo máximo que te puede ofrecer para este pedido es ${ev.tope} % (${razones}). ¿Aceptas ese descuento? También puedes proponer otro porcentaje.`,solicitud:s,cotizacion:await detalleCotizacion(id),esperando:'ACEPTAR_DESCUENTO'};
  }
  const s=await uno(`INSERT INTO solicitudes_descuento(id_cotizacion,id_cliente,solicitado_pct,comentario) VALUES($1,$2,$3,$4) RETURNING *`,[id,q.id_cliente,ev.tope,'El cliente pidió el máximo posible. Sugerido: '+ev.tope+' % ('+razones+')']);
  await consulta(`UPDATE cotizaciones SET estado='PENDIENTE_JEFATURA',actualizado_en=now() WHERE id_cotizacion=$1`,[id]);
  return {mensaje:`Le pedí a Jefatura Comercial el máximo descuento posible para tu pedido. Según tu volumen, margen e historial, puede llegar hasta ${ev.tope} %. Te escribo aquí apenas responda; no necesitas preguntar.`,solicitud:s,cotizacion:await detalleCotizacion(id),esperando:'ESPERAR_JEFATURA'};
}
// Publica en el chat del cliente la respuesta de Jefatura (sin que el cliente tenga que preguntar).
export async function publicarEnChat(idCotizacion,texto,esperando){
  const convs=await consulta('SELECT id_conversacion,mensajes FROM conversaciones WHERE id_cotizacion=$1',[idCotizacion]);
  for(const c of convs){const ms=Array.isArray(c.mensajes)?c.mensajes:[];const ult=[...ms].reverse().find(x=>x.rol==='agente'&&x.estado_chat)?.estado_chat||{};
    ms.push({rol:'agente',texto,fecha:new Date().toISOString(),motor:'Jefatura Comercial',observacion:'Respuesta publicada automáticamente al decidir',estado_chat:{...ult,esperando}});
    await consulta('UPDATE conversaciones SET mensajes=$2::jsonb,actualizado_en=now() WHERE id_conversacion=$1',[c.id_conversacion,JSON.stringify(ms.slice(-60))]);}
}
export async function clienteRespondeDescuento(idSolicitud, aceptar) {
  const s=await uno('SELECT * FROM solicitudes_descuento WHERE id_solicitud=$1',[idSolicitud]);
  if(!s)falla('Solicitud de descuento no encontrada.',404);
  if(s.estado!=='OFERTADO')falla('Esta solicitud no tiene una oferta pendiente de aceptación.');
  if(!aceptar) {
    await consulta(`UPDATE solicitudes_descuento SET estado='RECHAZADA_CLIENTE',respondido_cliente_en=now() WHERE id_solicitud=$1`,[idSolicitud]);
    await consulta(`UPDATE cotizaciones SET estado='EN_NEGOCIACION',actualizado_en=now() WHERE id_cotizacion=$1`,[s.id_cotizacion]);
    return {mensaje:'El cliente rechazó el descuento ofrecido. Se puede renegociar.'};
  }
  const q=await cotizacion(s.id_cotizacion);
  const x=await grabarDescuento(q.id_cotizacion,Number(s.ofrecido_pct));
  const nuevo=x.nuevo;
  await consulta(`UPDATE solicitudes_descuento SET estado='ACEPTADA_CLIENTE',respondido_cliente_en=now() WHERE id_solicitud=$1`,[idSolicitud]);
  await snapshot(nuevo,`Cliente acepta descuento ${s.ofrecido_pct}% autorizado por Jefatura`);
  return {mensaje:`Aceptaste el descuento de ${s.ofrecido_pct} % autorizado por Jefatura. El total actualizado es S/ ${x.total.toFixed(2)}.`,cotizacion:await detalleCotizacion(q.id_cotizacion)};
}
export async function crearCliente(datos) {
  const razon=obligatorio(datos.razon_social,'Razón social',120);
  const ruc=obligatorio(datos.ruc,'RUC',11);
  if(!/^\d{11}$/.test(ruc))falla('El RUC de prueba debe tener 11 dígitos.');
  if(!['MAYORISTA','DISTRIBUIDOR'].includes(datos.segmento))falla('Solo se aceptan mayoristas o distribuidores.');
  const cel=obligatorio(datos.celular,'Celular',30);const correo=obligatorio(datos.correo,'Correo',120);
  const direccion=obligatorio(datos.direccion,'Dirección',180),distrito=obligatorio(datos.distrito,'Distrito',80);
  const nombreContacto=obligatorio(datos.contacto,'Contacto',120);
  const id=idCliente();const cn=await db().connect();
  try {await cn.query('BEGIN');
    await cn.query(`INSERT INTO clientes(id_cliente,razon_social,ruc,segmento,celular,correo) VALUES($1,$2,$3,$4,$5,$6)`,[id,razon,ruc,datos.segmento,cel,correo]);
    await cn.query('INSERT INTO contactos_cliente(id_contacto,id_cliente,nombre,cargo,celular,correo) VALUES($1,$2,$3,$4,$5,$6)',[`CON-${id}`,id,nombreContacto,'Compras',cel,correo]);
    await cn.query('INSERT INTO direcciones_entrega(id_direccion,id_cliente,direccion,distrito) VALUES($1,$2,$3,$4)',[`DIR-${id}`,id,direccion,distrito]);
    await cn.query('COMMIT');
  } catch(err){await cn.query('ROLLBACK');if(err.code==='23505')falla('Ese RUC ya está registrado.');throw err;} finally {cn.release();}
  return {cliente:await uno('SELECT * FROM clientes WHERE id_cliente=$1',[id]),mensaje:'Cliente registrado. Aún no tiene crédito aprobado: puede comprar al contado o solicitar evaluación a Finanzas.'};
}
export async function solicitarCredito(clienteId,monto,plazo) {
  const c=await uno('SELECT * FROM clientes WHERE id_cliente=$1',[idSeguro(clienteId,'Cliente')]);if(!c)falla('Cliente inexistente.');
  const m=Number(monto), p=entero(plazo,'Plazo',120);
  if(!Number.isFinite(m)||m<=0||m>1000000)falla('Monto solicitado inválido.');
  if(Number(c.linea_credito)>0 && m<=Number(c.linea_credito))falla(`Para ampliar crédito solicita una línea TOTAL mayor que los S/ ${Number(c.linea_credito).toFixed(2)} actuales.`);
  const s=await uno(`INSERT INTO solicitudes_credito(id_cliente,monto_solicitado,plazo_solicitado) VALUES($1,$2,$3) RETURNING *`,[clienteId,m,p]);
  return {mensaje:`Envié a Finanzas la solicitud de S/ ${m.toFixed(2)} a ${p} días. Hasta que Finanzas decida y el cliente acepte, la línea aprobada no cambia.`,solicitud:s};
}
export async function clienteRespondeCredito(solicitudId,aceptar) {
  const s=await uno('SELECT * FROM solicitudes_credito WHERE id_solicitud=$1',[solicitudId]);if(!s)falla('Solicitud inexistente.',404);
  if(s.estado!=='OFERTADO')falla('Esta solicitud no tiene una oferta pendiente de aceptación.');
  const cn=await db().connect();
  try {await cn.query('BEGIN');
    const locked=await cn.query('SELECT * FROM solicitudes_credito WHERE id_solicitud=$1 FOR UPDATE',[solicitudId]);
    if(locked.rows[0].estado!=='OFERTADO')falla('La oferta ya fue procesada.');
    if(aceptar) {
      await cn.query(`UPDATE clientes SET linea_credito=$2,plazo_credito_dias=$3 WHERE id_cliente=$1`,[s.id_cliente,s.monto_ofrecido,s.plazo_ofrecido]);
      await cn.query(`UPDATE solicitudes_credito SET estado='ACEPTADA_CLIENTE',respondido_cliente_en=now() WHERE id_solicitud=$1`,[solicitudId]);
    } else await cn.query(`UPDATE solicitudes_credito SET estado='RECHAZADA_CLIENTE',respondido_cliente_en=now() WHERE id_solicitud=$1`,[solicitudId]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  return {mensaje:aceptar?`Crédito activado: S/ ${Number(s.monto_ofrecido).toFixed(2)} a ${s.plazo_ofrecido} días.`:'Cliente rechazó la oferta de crédito; puede comprar al contado.'};
}
function sDate(p) {return typeof p==='string'?p:new Date(p).toISOString().slice(0,10);}
// Venta normal: cada parte se cubre con stock liberado, cuarentena, OP programadas (adelantables si están libres) o una OP nueva.
function validarPartesPlan(partes,available,hoy,producto,cantidad){
  const total=partes.reduce((a,p)=>a+Number(p.cajas||0),0);
  const fuentes=fuentesProducto(producto,Math.max(Number(cantidad)||0,total),available,hoy).map(f=>({...f}));
  const salida=[];
  for(const parte of [...partes].sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)))){
    const qty=entero(parte.cajas,'Cajas por entrega',10000),fecha=parte.fecha;
    if(!fechaValida(fecha)||fecha<hoy)falla('La fecha de entrega debe ser válida y no anterior a hoy.');
    if(!esDiaLaborable(fecha))falla(`No realizamos entregas el ${fechaLarga(fecha,hoy)}. Podemos revisar el ${fechaLarga(siguienteLaborable(fecha),hoy)} u otro día laborable que prefieras.`);
    const r=asignarParte(fuentes,producto,qty,fecha);
    if(r.faltan){
      const prox=fuentes.filter(f=>f.cajas>0).map(f=>f.adelanto?.entrega&&f.adelanto.entrega<f.entrega?f.adelanto.entrega:f.entrega).sort()[0];
      falla(`Para el ${fechaLarga(fecha)||fecha} faltan ${r.faltan} cajas${prox?`; lo más pronto que podemos tenerlas es el ${fechaLarga(prox)}`:''}. Podemos revisar otra fecha o reducir la cantidad.`);
    }
    salida.push(...r.piezas);
  }
  return salida;
}
// Las fechas son propuestas comerciales, no promesas de transporte ni de liberación de QM.
function validarPartes(partes, available, hoy, producto=null, cantidad=0) {
  if(!Array.isArray(partes)||!partes.length||partes.length>4)falla('Indica de una a cuatro entregas.');
  if(producto&&!esEscenarioPC3())return validarPartesPlan(partes,available,hoy,producto,cantidad);
  const orden=[...partes].sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
  let stockRestante=Number(available.disponibles);let planes=available.planes.map(x=>({...x,libres:Number(x.libres),fecha:sDate(x.fecha_disponibilidad)}));
  const salida=[];
  for(const parte of orden){
    const qty=entero(parte.cajas,'Cajas por entrega',10000),fecha=parte.fecha;
    if(!fechaValida(fecha)||fecha<hoy)falla('La fecha de entrega debe ser válida y no anterior a hoy.');
    if(!esDiaLaborable(fecha))falla(`No realizamos entregas el ${fechaLarga(fecha,hoy)}. Podemos revisar el ${fechaLarga(siguienteLaborable(fecha),hoy)} u otro día laborable que prefieras.`);
    let restante=qty;
    if(stockRestante>0){const usado=Math.min(restante,stockRestante);if(usado){salida.push({cajas:usado,fecha,origen:'STOCK'});stockRestante-=usado;restante-=usado;}}
    for(const plan of planes){if(!restante)break;if(fecha>=plan.fecha&&plan.libres>0){const usado=Math.min(restante,plan.libres);salida.push({cajas:usado,fecha,origen:'PRODUCCION',id_plan:plan.id_plan,condicional:true});plan.libres-=usado;restante-=usado;}}
    if(restante)falla(`Para el ${fechaLarga(fecha)||fecha} faltan ${restante} cajas; podemos revisar otra fecha o reducir la cantidad.`);
  }
  return salida;
}
export async function proponerEntrega(id,datos={}) {
  const q=await detalleCotizacion(id);if(q.estado==='CONFIRMADA')falla('El pedido ya está confirmado.');
  const hoy=fechaLimaHoy(),items=q.items;
  let propuesta=[];
  const casoOficial=esEscenarioPC3() && items.length===3 &&
    items.some(x=>x.id_producto==='PRD-001'&&Number(x.cantidad)===180) &&
    items.some(x=>x.id_producto==='PRD-002'&&Number(x.cantidad)===60) &&
    items.some(x=>x.id_producto==='PRD-003'&&Number(x.cantidad)===120);
  if(casoOficial && datos.modo==='DOS_PARTES'){
    propuesta=[
      {id_producto:'PRD-001',cajas:180,fecha:primeraEntregaPC3()},
      {id_producto:'PRD-002',cajas:40,fecha:primeraEntregaPC3()},
      {id_producto:'PRD-003',cajas:120,fecha:primeraEntregaPC3()},
      {id_producto:'PRD-002',cajas:20,fecha:segundaEntregaPC3()}
    ];
  }else if(datos.modo==='PERSONALIZADA'){
    if(!Array.isArray(datos.partes))falla('Indica las cantidades y fechas de entrega.');
    if(items.length>1&&datos.partes.some(x=>!x.id_producto))falla('Para varios productos, especifica a qué leche pertenece cada entrega.');
    propuesta=datos.partes.map(x=>({...x,id_producto:x.id_producto||items[0].id_producto}));
  }else if(['DOS_PARTES','TODO_DESPUES'].includes(datos.modo)){
    const fechas=[];
    for(const item of items){
      const d=item.disponibilidad, faltante=Math.max(0,item.cantidad-d.disponibles);
      if(!esEscenarioPC3()){const a=asignarPorPrioridad(fuentesProducto(item.id_producto,item.cantidad,d,hoy),item.cantidad);fechas.push(a.piezas.map(p=>p.entrega).sort().at(-1)||fechaPrimeraEntrega(hoy));continue;}
      if(faltante>d.planificadas)falla(`No hay stock ni producción suficientes para ${item.cantidad} cajas de ${item.producto_nombre}. Puedes reducir la cantidad de ese producto o consultarlo con nuestro equipo de planificación.`);
      fechas.push(faltante?fechaCobertura(d.planes,faltante):fechaPrimeraEntrega(hoy));
    }
    const fechaJunta=datos.fecha||fechas.sort().at(-1)||fechaPrimeraEntrega(hoy);
    for(const item of items){
      const d=item.disponibilidad, faltante=Math.max(0,item.cantidad-d.disponibles);
      if(datos.modo==='TODO_DESPUES')propuesta.push({id_producto:item.id_producto,cajas:item.cantidad,fecha:fechaJunta});
      else if(!esEscenarioPC3()){
        const piezas=asignarPorPrioridad(fuentesProducto(item.id_producto,item.cantidad,d,hoy),item.cantidad).piezas;
        const f1=fechaPrimeraEntrega(hoy),listas=piezas.filter(p=>p.entrega<=f1).reduce((a,p)=>a+p.cajas,0),ultima=piezas.map(p=>p.entrega).sort().at(-1)||f1;
        if(listas&&listas<item.cantidad){propuesta.push({id_producto:item.id_producto,cajas:listas,fecha:f1});propuesta.push({id_producto:item.id_producto,cajas:item.cantidad-listas,fecha:ultima});}
        else propuesta.push({id_producto:item.id_producto,cajas:item.cantidad,fecha:ultima});
      }
      else if(faltante>0&&d.disponibles>0){
        propuesta.push({id_producto:item.id_producto,cajas:item.cantidad-faltante,fecha:fechaPrimeraEntrega(hoy)});
        propuesta.push({id_producto:item.id_producto,cajas:faltante,fecha:fechaCobertura(d.planes,faltante)});
      } else if(item.cantidad>=2&&faltante===0){
        const primera=Math.ceil(item.cantidad/2);
        propuesta.push({id_producto:item.id_producto,cajas:primera,fecha:fechaPrimeraEntrega(hoy)});
        propuesta.push({id_producto:item.id_producto,cajas:item.cantidad-primera,fecha:siguienteLaborable(sumarDias(hoy,4))});
      } else propuesta.push({id_producto:item.id_producto,cajas:item.cantidad,fecha:faltante?fechaCobertura(d.planes,faltante):fechaPrimeraEntrega(hoy)});
    }
  } else falla('Modo de entrega inválido.');
  try{validarEntregasMulti(items,propuesta);}catch(err){falla(err.message);}
  const reparto=[];
  for(const item of items){
    const piezas=propuesta.filter(x=>x.id_producto===item.id_producto);
    const validas=validarPartes(piezas,item.disponibilidad,hoy,item.id_producto,item.cantidad);
    reparto.push(...validas.map(x=>({...x,id_producto:item.id_producto})));
  }
  await consulta(`UPDATE cotizaciones SET entregas=$2::jsonb,entrega_aceptada=false,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1`,[id,json(reparto)]);
  const detalle=propuesta.map(x=>`${x.cajas} cajas de ${items.find(i=>i.id_producto===x.id_producto)?.producto_nombre} el ${fechaLarga(x.fecha)}`).join('; ');
  const pendiente=reparto.some(x=>x.origen==='PRODUCCION');
  const condicion=pendiente&&new Set(propuesta.map(x=>x.fecha)).size>1?' La segunda fecha es una previsión; te avisaremos si cambia.':'';
  return {mensaje:`Te propongo: ${detalle}.${condicion} ¿Aceptas esta propuesta?`,cotizacion:await detalleCotizacion(id)};
}

// ---------- Escalera de ofertas (venta normal) ----------
const NOMBRE_CORTO={'PRD-001':'leche UHT entera','PRD-002':'leche evaporada','PRD-003':'leche fresca'};
const listaPartes=ps=>{const g=new Map();for(const p of ps){if(!g.has(p.fecha))g.set(p.fecha,[]);g.get(p.fecha).push(p);}
  return [...g.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([f,xs])=>`${xs.map(x=>`${x.cajas} cajas de ${NOMBRE_CORTO[x.id_producto]||'leche'}`).join(' y ')} el ${fechaLarga(f)}`);};
function motivos(piezas,hoy){
  // Lenguaje para el cliente (sin jerga interna): por qué cada parte llega en esa fecha.
  const t=[];const varios=new Set(piezas.map(p=>p.id_producto)).size>1;
  const de=prod=>varios?` de ${NOMBRE_CORTO[prod]}`:'';
  for(const prod of [...new Set(piezas.map(p=>p.id_producto))]){
    const st=piezas.filter(p=>p.tipo==='STOCK'&&p.id_producto===prod).reduce((a,p)=>a+p.cajas,0);
    if(st)t.push(`${st} cajas${de(prod)} ya están listas en almacén`);
    for(const p of piezas.filter(x=>x.id_producto===prod&&x.tipo==='CUARENTENA'))t.push(`${p.cajas} cajas${de(prod)} están en control de calidad hasta el ${fechaLarga(p.disponible)}, así que podemos entregarlas desde el ${fechaLarga(p.entrega)}`);
    const cuando=iso=>`el ${fechaLarga(String(iso).slice(0,10))}${String(iso).length>10?` (${horaDe(iso)})`:''}`;
    for(const p of piezas.filter(x=>x.id_producto===prod&&x.tipo==='OP')){
      const a=p.usa_adelanto&&p.adelanto;
      t.push(a?`${p.cajas} cajas${de(prod)} se fabricarán antes de lo previsto, ${cuando(a.inicio)}; con su control de calidad quedan listas ${cuando(a.disponible)}`
              :`${p.cajas} cajas${de(prod)} se fabrican ${cuando(p.produccion)}; con su control de calidad quedan listas ${cuando(p.disponible)}`);
    }
    for(const p of piezas.filter(x=>x.id_producto===prod&&x.tipo==='OP_NUEVA')){const a=p.usa_adelanto&&p.adelanto;t.push(`para ${p.cajas} cajas${de(prod)} programaremos una nueva fabricación ${cuando(a?a.inicio:p.produccion)}; con su control de calidad quedan listas ${cuando(a?a.disponible:p.disponible)}`);}
    for(const p of piezas.filter(x=>x.id_producto===prod&&x.tipo==='OP_AMPLIADA')){const a=p.usa_adelanto&&p.adelanto;t.push(`${p.cajas} cajas${de(prod)} se suman a la última fabricación programada${a?', que adelantamos':''} ${cuando(a?a.inicio:p.produccion)}; con su control de calidad quedan listas ${cuando(a?a.disponible:p.disponible)}`);}
  }
  return t.map(x=>'• '+x.charAt(0).toUpperCase()+x.slice(1)+'.').join('\n');
}
// Calcula y registra la oferta del nivel pedido. El cliente decide; nada se reserva hasta confirmar el pedido.
export async function ofertaEntrega(id,F,nivel=1){
  const q=await detalleCotizacion(id);if(q.estado==='CONFIRMADA')falla('El pedido ya está confirmado.');
  const hoy=fechaLimaHoy();
  if(!fechaValida(F)||F<hoy)falla('La fecha de entrega debe ser válida y no anterior a hoy.');
  if(!esDiaLaborable(F))falla(`No realizamos entregas el ${fechaLarga(F,hoy)}. ¿Te sirve el ${fechaLarga(siguienteLaborable(F),hoy)} u otro día laborable?`);
  const minimo=fechaPrimeraEntrega(hoy);
  const fecha=F<minimo?minimo:F;
  const items=q.items.map(x=>({id_producto:x.id_producto,cantidad:Number(x.cantidad),fuentes:fuentesProducto(x.id_producto,Number(x.cantidad),x.disponibilidad,hoy)}));
  const e=escalera(items,fecha,nivel);
  if(e.sin_cobertura)falla(`No logramos cubrir ${e.sin_cobertura} cajas ni con una nueva producción en los próximos meses. ¿Reducimos la cantidad?`);
  const r=await proponerEntrega(id,{modo:'PERSONALIZADA',partes:e.partes});
  const aviso=F<minimo?`Lo más pronto que podemos entregar es el ${fechaLarga(minimo)}.\n`:'';
  const plan=listaPartes(e.partes);
  const porQue=m=>m?`\n\nPor qué:\n${m}`:'';
  const op=(l,t)=>`${l}) ${t}`;
  let mensaje,opciones=null;
  if(e.completo)mensaje=`${aviso}Podemos entregarte las ${e.total} cajas el ${fechaLarga(fecha)}. ¿Aceptas esa entrega?`;
  else if(e.nivel<=2){
    const intro=e.nivel===2?'Revisé con nuestro equipo de producción y podemos adelantar una fabricación que no está comprometida con otros clientes.\n':'';
    const ops=e.listas?[
      op('A',`En dos entregas: ${plan.join(' y ')} (el resto llega en un solo viaje).`),
      op('B',`Solo lo disponible: ${e.listas} cajas el ${fechaLarga(fecha)} (la cotización baja a ${e.listas} cajas).`),
      op('C',`Todo junto: las ${e.total} cajas el ${fechaLarga(e.T)}.`)]
      :[op('A',`Todo junto: las ${e.total} cajas el ${fechaLarga(e.T)}.`)];
    opciones=e.listas?{A:'ACEPTAR',B:'SOLO',C:'TODO'}:{A:'ACEPTAR'};
    mensaje=`${aviso}${intro}Para el ${fechaLarga(fecha)} tenemos listas ${e.listas} de las ${e.total} cajas.${porQue(motivos(e.piezas,hoy))}\n\nTe propongo:\n${ops.join('\n')}\n\n${e.nivel===1?'Si necesitas el resto antes, dímelo y reviso otras opciones.\n':''}¿Cuál eliges? Responde ${Object.keys(opciones).join(', ').replace(/, ([^,]*)$/,' o $1')}.`;
  }else if(e.nivel===3&&!e.sin_intermedia){
    opciones={A:'ACEPTAR',B:'SOLO',C:'FECHA_RESTO'};
    mensaje=`${aviso}Si lo necesitas antes, podemos dividirlo en más entregas.${porQue(motivos(e.piezas,hoy))}\n\nTe propongo:\n${[
      op('A',`En tres entregas: ${plan.join('; ')}.`),
      op('B',`Solo las dos primeras: ${listaPartes(e.alternativas.solo_dos.cantidades).join(' y ')} (la cotización baja a esas cajas).`),
      op('C',`Las dos primeras igual, y tú eliges la fecha de la última parte (desde el ${fechaLarga(e.T)}).`)].join('\n')}\n\n¿Cuál eliges? Responde A, B o C.`;
  }else if(e.nivel===3){
    opciones={A:'ACEPTAR',B:'SOLO'};
    mensaje=`${aviso}No hay una fecha intermedia posible: lo más pronto para el resto es el ${fechaLarga(e.T)}.${porQue(motivos(e.piezas,hoy))}\n\nTe propongo:\n${[
      op('A',`${plan.join(' y ')}.`),op('B',`Solo lo disponible el ${fechaLarga(fecha)}.`)].join('\n')}\n\n¿Cuál eliges? Responde A o B.`;
  }else{
    opciones={A:'ACEPTAR'};
    mensaje=`${aviso}La única forma de recibir cada parte lo antes posible es en ${e.fechas.length} entregas.${porQue(motivos(e.piezas,hoy))}\n\nTe propongo:\n${op('A',plan.join('; ')+'.')}\n\n¿Lo aceptas?`;
  }
  return {mensaje,cotizacion:r.cotizacion,escalera:{F:fecha,nivel:e.nivel,opciones,completo:!!e.completo,T:e.T||null,Tmid:e.Tmid||null,listas:e.alternativas?.solo_F?.cantidades||null,solo_dos:e.alternativas?.solo_dos?.cantidades||null}};
}

function hoyFecha(x){return typeof x==='string'?x:new Date(x).toISOString().slice(0,10);}
export async function aceptarEntrega(id,acepta) {
  const q=await cotizacion(id);if(!q.entregas?.length)falla('Primero prepara una propuesta de entrega.');
  await consulta('UPDATE cotizaciones SET entrega_aceptada=$2,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1',[id,!!acepta]);
  return {mensaje:acepta?'¡Perfecto! Quedamos con esas fechas de entrega.':'Entendido, no hay problema. Veamos otra fecha que te convenga.',cotizacion:await detalleCotizacion(id)};
}
export async function confirmarDireccion(id,id_direccion) {
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  const dir=await uno('SELECT * FROM direcciones_entrega WHERE id_direccion=$1 AND id_cliente=$2',[id_direccion,q.id_cliente]);
  if(!dir)falla('La dirección no corresponde al cliente.');
  const reset=q.ventana_confirmada!==undefined&&q.id_direccion!==id_direccion?',ventana_desde=NULL,ventana_hasta=NULL,ventana_confirmada=false':'';
  const cambios=await consulta(`UPDATE cotizaciones SET id_direccion=$2,direccion_confirmada=true,version=version+1,actualizado_en=now()${reset} WHERE id_cotizacion=$1 AND estado<>'CONFIRMADA' RETURNING id_cotizacion`,[id,id_direccion]);
  if(!cambios.length)falla('El pedido ya fue confirmado.');
  return {mensaje:`Perfecto, te lo enviamos a ${dir.direccion}, ${dir.distrito}.`,cotizacion:await detalleCotizacion(id)};
}
/** Reabrir un pedido confirmado para seguir negociando, solo si aún no entró a preparación (picking) ni tiene guía.
 *  El pedido queda ANULADO (con su historial); se liberan reservas, asignaciones, OP nuevas sin uso y el crédito usado.
 *  Nace una cotización nueva con las mismas condiciones para modificar lo que el cliente quiera y volver a confirmar. */
export async function reabrirPedido(idCotizacion){
  const cn=await db().connect();
  try{
    await cn.query('BEGIN');
    const p=(await cn.query('SELECT * FROM pedidos WHERE id_cotizacion=$1 FOR UPDATE',[idCotizacion])).rows[0];
    if(!p)falla('No encontré el pedido de esta cotización.');
    if(p.estado==='ANULADO')falla('Este pedido ya fue reabierto.');
    if(!['REGISTRADO','PROGRAMADO_CONDICIONAL'].includes(p.estado))falla('Tu pedido ya avanzó en almacén o despacho; ya no se puede modificar desde aquí.');
    const existe=async t=>(await cn.query('SELECT to_regclass($1) AS t',[t])).rows[0].t;
    for(const t of ['preparaciones','guias_remision'])
      if(await existe(t)&&(await cn.query(`SELECT 1 FROM ${t} WHERE id_pedido=$1 LIMIT 1`,[p.id_pedido])).rowCount)
        falla('Tu pedido ya entró a preparación en almacén; ya no se puede modificar. Si necesitas un cambio de entrega, lo evaluamos con Jefatura Comercial.');
    // El picking empieza con el primer avance que reporta Almacén (borrador en bitácora), aunque aún no lo haya cerrado.
    if(await existe('bitacora_eventos')&&(await cn.query(`SELECT 1 FROM bitacora_eventos WHERE id_pedido=$1 AND detalle->>'tipo' IN ('PICKING_BORRADOR','PICKING_CERRADO','PICKING_INCIDENCIA','GUIA_EMITIDA','TRANSPORTE_PLANIFICADO') LIMIT 1`,[p.id_pedido])).rowCount)
      falla('Tu pedido ya entró a preparación en almacén; ya no se puede modificar. Si necesitas un cambio de entrega, lo evaluamos con Jefatura Comercial.');
    // Liberar lo comprometido por el pedido.
    const planes=(await cn.query('SELECT DISTINCT id_plan FROM asignaciones_produccion WHERE id_pedido=$1',[p.id_pedido])).rows.map(r=>r.id_plan);
    await cn.query('DELETE FROM reservas_stock WHERE id_pedido=$1',[p.id_pedido]);
    await cn.query('DELETE FROM asignaciones_produccion WHERE id_pedido=$1',[p.id_pedido]);
    for(const idPlan of planes)
      await cn.query(`DELETE FROM plan_produccion pl WHERE pl.id_plan=$1 AND pl.referencia_pp_pi LIKE 'OP nueva%' AND NOT EXISTS(SELECT 1 FROM asignaciones_produccion a WHERE a.id_plan=pl.id_plan)`,[idPlan]);
    const credito=(await cn.query(`SELECT COALESCE(SUM(monto),0)::numeric AS m FROM pagos WHERE id_pedido=$1 AND tipo='CREDITO'`,[p.id_pedido])).rows[0].m;
    if(Number(credito)>0)await cn.query('UPDATE clientes SET deuda_vigente=GREATEST(0,deuda_vigente-$2) WHERE id_cliente=$1',[p.id_cliente,credito]);
    await cn.query(`UPDATE pagos SET estado='ANULADO' WHERE id_pedido=$1 AND tipo<>'ABONO_EXCEDENTE'`,[p.id_pedido]);
    await cn.query(`UPDATE entregas SET estado='ANULADA' WHERE id_pedido=$1`,[p.id_pedido]);
    await cn.query(`UPDATE pedidos SET estado='ANULADO' WHERE id_pedido=$1`,[p.id_pedido]);
    // Nueva cotización con las mismas condiciones (incluido un abono ya pagado), lista para modificar.
    const nueva=randomUUID();
    await cn.query(`INSERT INTO cotizaciones SELECT (jsonb_populate_record(NULL::cotizaciones,to_jsonb(q)||jsonb_build_object('id_cotizacion',$2::text,'estado','EN_NEGOCIACION','version',1,'actualizado_en',now()))).* FROM cotizaciones q WHERE q.id_cotizacion=$1`,[idCotizacion,nueva]);
    await cn.query(`INSERT INTO cotizacion_detalle SELECT (jsonb_populate_record(NULL::cotizacion_detalle,to_jsonb(d)||jsonb_build_object('id_detalle',gen_random_uuid(),'id_cotizacion',$2::text))).* FROM cotizacion_detalle d WHERE d.id_cotizacion=$1`,[idCotizacion,nueva]);
    await cn.query('INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,1,$2,$3::jsonb)',[nueva,'Pedido reabierto para modificar (anula el pedido '+p.id_pedido+')',json({pedido_anulado:p.id_pedido,cotizacion_origen:idCotizacion})]);
    await cn.query('COMMIT');
    return {mensaje:'Reabrí tu pedido para que puedas modificarlo: aún no entra a preparación en almacén. Mantengo todas tus condiciones; dime qué quieres cambiar (cantidades, leches, fechas, pago, dirección u horario).',cotizacion:await detalleCotizacion(nueva),pedido_anulado:p.id_pedido};
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
}
/** Dirección u horario propios de una entrega (fecha) cuando el pedido se recibe en varias fechas. */
async function cambiarParteEntrega(id,fecha,cambios){
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  const partes=Array.isArray(q.entregas)?q.entregas:[];
  if(!partes.some(p=>String(p.fecha).slice(0,10)===fecha))falla('Esa fecha no está entre las entregas acordadas.');
  const nuevas=partes.map(p=>String(p.fecha).slice(0,10)===fecha?{...p,...cambios}:p);
  await consulta(`UPDATE cotizaciones SET entregas=$2::jsonb,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1 AND estado<>'CONFIRMADA'`,[id,json(nuevas)]);
  return detalleCotizacion(id);
}
export async function direccionDeEntrega(id,fecha,id_direccion){
  const q=await cotizacion(id);
  const dir=await uno('SELECT * FROM direcciones_entrega WHERE id_direccion=$1 AND id_cliente=$2',[id_direccion,q.id_cliente]);
  if(!dir)falla('La dirección no corresponde al cliente.');
  const cot=await cambiarParteEntrega(id,fecha,{id_direccion});
  return {mensaje:`La entrega del ${fechaLarga(fecha)} irá a ${dir.direccion}${dir.distrito&&!dir.direccion.includes(dir.distrito)?', '+dir.distrito:''}.`,cotizacion:cot};
}
export async function ventanaDeEntrega(id,fecha,desde,hasta){
  let v;try{v=validarVentana(desde,hasta);}catch(e){falla(e.message);}
  const cot=await cambiarParteEntrega(id,fecha,{ventana_desde:v.desde,ventana_hasta:v.hasta});
  return {mensaje:`La entrega del ${fechaLarga(fecha)} se recibirá entre las ${v.desde} y las ${v.hasta}.`,cotizacion:cot};
}
/** Abono del excedente de crédito: el cliente informa el número de operación (pago simulado). */
export async function registrarAbono(id,referencia){
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  if(!(Number(q.abono_requerido)>0))falla('Este pedido no requiere abono.');
  const ref=String(referencia||'').trim().toUpperCase();
  if(!/^[A-Z0-9-]{4,30}$/.test(ref))falla('Indica un número de operación válido (4 a 30 letras o dígitos).');
  await consulta('UPDATE cotizaciones SET abono_referencia=$2,abono_fecha=$3,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1',[id,ref,fechaLimaHoy()]);
  return {mensaje:`Registré tu abono de S/ ${Number(q.abono_requerido).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2})} con la operación ${ref}.`,cotizacion:await detalleCotizacion(id)};
}
/** Ubicación exacta elegida en el mapa. alcance TODOS: queda como dirección principal del cliente; PEDIDO: solo esta cotización. */
export async function registrarUbicacion(id,u={}){
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  const lat=Number(u.lat),lng=Number(u.lng);
  // Perú: latitud −18.5 a 0, longitud −81.5 a −68.5.
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-18.5||lat>0||lng<-81.5||lng>-68.5)falla('La ubicación elegida no está en Perú. Vuelve a marcarla en el mapa.');
  const direccion=obligatorio(u.direccion,'Dirección',200),distrito=String(u.distrito||'').trim().slice(0,80)||'Lima';
  const referencia=String(u.referencia||'').trim().slice(0,200)||null,placeId=String(u.place_id||'').trim().slice(0,300)||null;
  if(u.fecha_entrega)u.alcance='PEDIDO';
  if(!['PEDIDO','TODOS'].includes(u.alcance))falla('Indica si la ubicación es solo para este pedido o para todos.');
  const idDir='DIR-'+randomUUID();
  const cn=await db().connect();
  try{
    await cn.query('BEGIN');
    if(u.alcance==='TODOS')await cn.query('UPDATE direcciones_entrega SET principal=false WHERE id_cliente=$1',[q.id_cliente]);
    await cn.query('INSERT INTO direcciones_entrega(id_direccion,id_cliente,direccion,distrito,referencia,principal,lat,lng,place_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[idDir,q.id_cliente,direccion,distrito,referencia,u.alcance==='TODOS',lat,lng,placeId]);
    await cn.query('COMMIT');
  }catch(err){await cn.query('ROLLBACK');throw err;}finally{cn.release();}
  if(u.fecha_entrega){const r=await direccionDeEntrega(id,String(u.fecha_entrega).slice(0,10),idDir);return {...r,mensaje:r.mensaje+' (punto exacto marcado en el mapa)'};}
  const r=await confirmarDireccion(id,idDir);
  return {...r,mensaje:`Perfecto, entregaremos en ${direccion}${distrito&&!direccion.includes(distrito)?', '+distrito:''} (punto exacto marcado en el mapa), ${u.alcance==='TODOS'?'y quedará como tu dirección para los próximos pedidos':'solo para este pedido'}.`};
}
/** Horario en que el cliente puede recibir el día de la entrega (lo dice una vez y luego solo lo confirma). */
export async function confirmarVentana(id,desde,hasta,{habitual=true}={}) {
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  if(q.ventana_confirmada===undefined)falla('El horario de recepción aún no está habilitado: falta ejecutar sql/08_ventana_recepcion.sql.',409);
  let v;try{v=validarVentana(desde,hasta);}catch(e){falla(e.message);}
  if(!q.direccion_confirmada||!q.id_direccion)falla('Confirma primero la dirección de entrega.');
  // habitual=false: el horario vale solo para este pedido; no cambia el habitual de la dirección.
  const filas=habitual?await consulta(`WITH cambio AS (UPDATE cotizaciones SET ventana_desde=$2,ventana_hasta=$3,ventana_confirmada=true,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1 AND estado<>'CONFIRMADA' AND direccion_confirmada=true AND id_direccion=$4 RETURNING id_direccion) UPDATE direcciones_entrega d SET ventana_habitual_desde=$2,ventana_habitual_hasta=$3 FROM cambio WHERE d.id_direccion=cambio.id_direccion RETURNING d.id_direccion`,[id,v.desde,v.hasta,q.id_direccion])
    :await consulta(`UPDATE cotizaciones SET ventana_desde=$2,ventana_hasta=$3,ventana_confirmada=true,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1 AND estado<>'CONFIRMADA' AND direccion_confirmada=true AND id_direccion=$4 RETURNING id_direccion`,[id,v.desde,v.hasta,q.id_direccion]);
  if(!filas.length)falla('La dirección o el pedido cambiaron. Vuelve a confirmar las condiciones.');
  return {mensaje:`Anotado: recibirán el pedido entre las ${v.desde} y las ${v.hasta}.`,cotizacion:await detalleCotizacion(id)};
}
export async function definirPago(id,modalidad,porcentaje) {
  const q=await cotizacion(id);
  if(q.estado==='CONFIRMADA')falla('El pedido ya fue confirmado.');
  if(!['CONTADO','CREDITO','ANTICIPO'].includes(modalidad))falla('Forma de pago inválida.');
  let pct=null;if(modalidad==='ANTICIPO'){try{pct=porcentajeAnticipo(porcentaje);}catch(e){falla(e.message);}}
  // Venta normal: si el total supera el crédito disponible, el cliente abona la diferencia antes de confirmar.
  let abono=null;
  if(modalidad==='CREDITO'&&!esEscenarioPC3()&&'abono_requerido' in q){
    const disponible=Math.max(0,Number(q.linea_credito)-Number(q.deuda_vigente));
    if(disponible<=0)falla('No tienes crédito disponible en este momento. Puedes pagar al contado o con un adelanto.');
    if(disponible<Number(q.total))abono=Math.round((Number(q.total)-disponible)*100)/100;
  }
  else if(modalidad==='CREDITO'){
    const disponible=Number(q.linea_credito)-Number(q.deuda_vigente);
    if(disponible<Number(q.total))falla(`El crédito disponible es S/ ${disponible.toFixed(2)}, menor al total S/ ${Number(q.total).toFixed(2)}. Solicita evaluación de Finanzas o cambia la forma de pago.`);
  }
  const filas=await consulta(`UPDATE cotizaciones SET forma_pago=$2,porcentaje_anticipo=$3,version=version+1,actualizado_en=now() WHERE id_cotizacion=$1 AND estado<>'CONFIRMADA' RETURNING id_cotizacion`,[id,modalidad,pct]);
  if(!filas.length)falla('El pedido ya fue confirmado.');
  if('abono_requerido' in q)await consulta('UPDATE cotizaciones SET abono_requerido=$2,abono_referencia=NULL,abono_fecha=NULL WHERE id_cotizacion=$1',[id,abono]);
  if(abono){
    const disponible=Number(q.total)-abono,sol=x=>'S/ '+Number(x).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
    return {mensaje:`Tu pedido suma ${sol(q.total)} y tu crédito disponible es ${sol(disponible)}. Para usar tu línea, primero debes abonar la diferencia de ${sol(abono)}; los otros ${sol(disponible)} van a tu crédito a ${Number(q.plazo_credito_dias||30)} días. Hasta registrar ese abono, el pedido no se puede confirmar.`,cotizacion:await detalleCotizacion(id)};
  }
  const mensaje=modalidad==='ANTICIPO'?`Acordamos ${pct} % de pago previo (S/ ${montoAnticipo(q.total,pct).toFixed(2)})${pct===100?' antes del despacho.':` y ${100-pct} % contra entrega.`} Finanzas validará el abono.`:modalidad==='CREDITO'?'Listo, lo cargamos a tu línea de crédito.':'Perfecto, pagas al contado contra entrega.';
  return {mensaje,cotizacion:await detalleCotizacion(id)};
}
export async function confirmarPedido(id) {
  const cn=await db().connect();
  try{
    await cn.query('BEGIN');
    const rq=await cn.query(`SELECT q.*,c.linea_credito,c.deuda_vigente,c.plazo_credito_dias FROM cotizaciones q JOIN clientes c ON c.id_cliente=q.id_cliente WHERE q.id_cotizacion=$1 FOR UPDATE OF q,c`,[id]);
    const q=rq.rows[0];if(!q)falla('Cotización no encontrada.');
    if(q.estado==='CONFIRMADA')falla('Este pedido ya fue confirmado.');
    if(!q.direccion_confirmada)falla('Falta confirmar la dirección de entrega.');
    if(q.ventana_confirmada===false)falla('Falta confirmar el horario de recepción.');
    if(!q.entrega_aceptada||!q.entregas?.length)falla('El cliente debe aceptar las entregas.');
    if(q.forma_pago==='SIN_DEFINIR')falla('El cliente debe definir el pago.');
    const pendientes=await cn.query(`SELECT 1 FROM solicitudes_descuento WHERE id_cotizacion=$1 AND estado IN ('PENDIENTE_JEFATURA','OFERTADO') LIMIT 1`,[id]);
    if(pendientes.rowCount)falla('Falta Jefatura Comercial o la aceptación del cliente.');
    const lineas=await lineasCotizacion(id,cn);
    const x=calcularLineas(lineas,Number(q.descuento_pct));
    if(Math.abs(x.total-Number(q.total))>0.01||x.cantidad!==Number(q.cantidad))falla('La cotización cambió; debe recalcularse.');
    const abono=Number(q.abono_requerido)>0?Number(q.abono_requerido):0;
    if(abono&&!q.abono_referencia)falla(`Falta registrar el abono de S/ ${abono.toFixed(2)} que excede tu crédito disponible.`);
    if(q.forma_pago==='CREDITO'&&Number(q.linea_credito)-Number(q.deuda_vigente)<x.total-abono-0.005)falla('Crédito insuficiente; consultar Finanzas.');
    const partes=q.entregas.map(p=>({...p,id_producto:p.id_producto||q.id_producto}));
    try{validarEntregasMulti(x.lineas,partes);}catch(err){falla(err.message);}
    const ids=x.lineas.map(l=>l.id_producto);
    const st=await cn.query(`SELECT * FROM stock_lotes WHERE id_producto=ANY($1::text[]) AND calidad='LIBERADO' AND fecha_vencimiento>$2::date ORDER BY id_producto,fecha_vencimiento FOR UPDATE`,[ids,fechaLimaHoy()]);
    const pp=await cn.query(`SELECT * FROM plan_produccion WHERE id_producto=ANY($1::text[]) AND estado='PROGRAMADO' AND fecha_disponibilidad>=$2::date ORDER BY id_producto,fecha_disponibilidad FOR UPDATE`,[ids,fechaLimaHoy()]);
    const lotes=[];for(const r of st.rows){const used=await cn.query('SELECT COALESCE(SUM(cajas),0)::int usados FROM reservas_stock WHERE id_lote=$1',[r.id_lote]);lotes.push({...r,libres:r.cajas-Number(used.rows[0].usados)});}
    const planes=[];for(const r of pp.rows){const used=await cn.query('SELECT COALESCE(SUM(cajas),0)::int usados FROM asignaciones_produccion WHERE id_plan=$1',[r.id_plan]);planes.push({...r,libres:r.cajas-Number(used.rows[0].usados)});}
    const reserva=[],planAsignado=[];let condicional=false;
    // Venta normal: antes de asignar, se graban las OP nuevas, las ampliaciones de la última OP y los adelantos acordados,
    // con sus horarios exactos. Se vuelve a comprobar que no choquen con mantenimientos ni con otras OP de la línea.
    const hoyConf=fechaLimaHoy();
    const prod=partes.filter(p=>p.origen==='PRODUCCION');
    const todas=prod.some(p=>p.op_nueva||p.ampliacion||p.adelanto)?(await cn.query(`SELECT id_plan,id_producto,cajas,to_jsonb(p)->>'inicio' AS inicio,to_jsonb(p)->>'fin' AS fin FROM plan_produccion p`)).rows:[];
    const grabarTiempos=async(idPlan,producto,cajas,inicio)=>{
      const t=tiemposOP(producto,cajas,inicio);
      await cn.query(`UPDATE plan_produccion SET cajas=$2,fecha_produccion=$3,fecha_disponibilidad=$4,inicio=$5,fin=$6,recepcion_fin=$7,disponible_estimado=$8 WHERE id_plan=$1`,[idPlan,cajas,t.inicio.slice(0,10),t.disponible.slice(0,10),t.inicio,t.fin,t.recepcion_fin,t.disponible]);
      const v=planes.find(x=>x.id_plan===idPlan);if(v){const extra=Number(cajas)-Number(v.cajas);Object.assign(v,{cajas:Number(cajas),libres:Number(v.libres)+extra,fecha_disponibilidad:t.disponible.slice(0,10)});}
      const o=todas.find(x=>x.id_plan===idPlan);if(o)Object.assign(o,{cajas,inicio:t.inicio,fin:t.fin});
    };
    // 1) OP nuevas (agrupadas por la misma OP propuesta).
    for(const clave of [...new Set(prod.filter(p=>p.op_nueva&&!p.id_plan).map(p=>p.op_nueva.clave||p.op_nueva.inicio))]){
      const grupo=prod.filter(p=>p.op_nueva&&!p.id_plan&&(p.op_nueva.clave||p.op_nueva.inicio)===clave),o=grupo[0].op_nueva,ad=grupo.find(p=>p.adelanto)?.adelanto;
      const producto=grupo[0].id_producto,tam=entero(o.cajas,'Cajas de la OP',100000),inicio=(ad||o).inicio;
      if(!inicio||inicio.slice(0,10)<=hoyConf)falla('La nueva orden de producción quedó con una fecha pasada; vuelve a proponer la entrega.');
      if(conflictos(producto,tam,inicio,todas).length)falla('El horario de la nueva orden ya no está libre en la línea; vuelve a proponer la entrega.');
      const c=LINEAS_OP[producto],seq=todas.filter(x=>x.id_producto===producto&&!String(x.id_plan).startsWith('INSP-')).length+1;
      const idPlan=`OP-${c.cod}-N${randomUUID().slice(0,4).toUpperCase()}`,t=tiemposOP(producto,tam,inicio);
      await cn.query(`INSERT INTO plan_produccion(id_plan,id_producto,cajas,fecha_produccion,fecha_disponibilidad,estado,referencia_pp_pi,requiere_liberacion_qm,inicio,fin,recepcion_fin,disponible_estimado,linea,lote,emitida) VALUES($1,$2,$3,$4,$5,'PROGRAMADO',$6,true,$7,$8,$9,$10,$11,$12,$13)`,
        [idPlan,producto,tam,t.inicio.slice(0,10),t.disponible.slice(0,10),`OP nueva OP-${c.cod}-${String(seq).padStart(3,'0')}`,t.inicio,t.fin,t.recepcion_fin,t.disponible,c.linea,`L-${c.cod}-${t.inicio.slice(0,10).replaceAll('-','')}-N`,`${hoyConf}T${ahoraLima().slice(11)}`]);
      planes.push({id_plan:idPlan,id_producto:producto,cajas:tam,fecha_disponibilidad:t.disponible.slice(0,10),libres:tam});todas.push({id_plan:idPlan,id_producto:producto,cajas:tam,inicio:t.inicio,fin:t.fin});
      for(const p of grupo)p.id_plan=idPlan;
    }
    // 2) Ampliación de la última OP del producto (y su adelanto, si se priorizó).
    for(const idPlan of [...new Set(prod.filter(p=>p.ampliacion).map(p=>p.ampliacion.id_plan))]){
      const grupo=prod.filter(p=>p.ampliacion?.id_plan===idPlan),o=todas.find(x=>x.id_plan===idPlan);
      if(!o)falla('La orden de producción a ampliar ya no existe; vuelve a proponer la entrega.');
      const extra=grupo.reduce((t,p)=>t+Number(p.ampliacion.cajas),0),ad=grupo.find(p=>p.adelanto)?.adelanto;
      await grabarTiempos(idPlan,o.id_producto,Number(o.cajas)+extra,ad?.inicio||o.inicio);
      for(const p of grupo)p.id_plan=idPlan;
    }
    // 3) Adelanto de una OP programada que no está reservada para otros pedidos.
    for(const parte of prod.filter(p=>p.adelanto&&p.id_plan&&!p.ampliacion&&!p.op_nueva)){
      const v=planes.find(x=>x.id_plan===parte.id_plan),o=todas.find(x=>x.id_plan===parte.id_plan);
      if(!v||!o||o.inicio===parte.adelanto.inicio)continue;
      if(Number(v.libres)!==Number(v.cajas))falla('Esa orden de producción ya fue reservada para otro pedido; no se puede adelantar. Vuelve a proponer la entrega.');
      if(conflictos(o.id_producto,o.cajas,parte.adelanto.inicio,todas,o.id_plan).length)falla('El nuevo horario de esa orden ya no está libre; vuelve a proponer la entrega.');
      await grabarTiempos(o.id_plan,o.id_producto,o.cajas,parte.adelanto.inicio);
    }
    for(const parte of partes){
      const qty=entero(parte.cajas,'Cajas'),fecha=parte.fecha;
      if(!fechaValida(fecha)||fecha<fechaLimaHoy())falla('Una fecha de entrega ya pasó; negocia otra.');
       if(!esDiaLaborable(fecha))falla(`No realizamos entregas el ${fechaLarga(fecha,fechaLimaHoy())}. Podemos revisar el ${fechaLarga(siguienteLaborable(fecha),fechaLimaHoy())}.`);
      let restante=qty;
      if(parte.origen==='STOCK'){
        for(const l of lotes.filter(v=>v.id_producto===parte.id_producto)){
          const n=Math.min(restante,l.libres);if(n>0){reserva.push({id:l.id_lote,cajas:n});l.libres-=n;restante-=n;}if(!restante)break;
        }
      } else if(parte.origen==='PRODUCCION'){
        condicional=true;
        for(const v of planes.filter(v=>v.id_producto===parte.id_producto&&(!parte.id_plan||v.id_plan===parte.id_plan)&&fecha>=hoyFecha(v.fecha_disponibilidad))){
          const n=Math.min(restante,v.libres);if(n>0){planAsignado.push({id:v.id_plan,cajas:n});v.libres-=n;restante-=n;}if(!restante)break;
        }
      }else falla('Origen de entrega desconocido.');
      if(restante)falla(`Para ${parte.id_producto} faltan ${restante} cajas en el tramo del ${fecha}. Revalidar entrega.`);
    }
    const pedido=(await cn.query(`INSERT INTO pedidos(id_cotizacion,id_cliente,estado,total,entregas,forma_pago) VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING *`,[id,q.id_cliente,condicional?'PROGRAMADO_CONDICIONAL':'REGISTRADO',x.total,json(partes),q.forma_pago])).rows[0];
    for(const [i,p] of partes.entries())await cn.query(`INSERT INTO entregas(id_pedido,id_producto,numero_parte,cajas,fecha_propuesta,origen,estado) VALUES($1,$2,$3,$4,$5,$6,$7)`,[pedido.id_pedido,p.id_producto,i+1,p.cajas,p.fecha,p.origen,p.origen==='PRODUCCION'?'PROGRAMADA_CONDICIONAL':'PROPUESTA_DESPACHO']);
    const hoy=fechaLimaHoy();
    if(q.forma_pago==='CREDITO'&&abono)await cn.query(`INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento,estado) VALUES($1,'ABONO_EXCEDENTE',$2,$3,'PAGADO')`,[pedido.id_pedido,abono,hoy]);
    if(q.forma_pago==='CREDITO')await cn.query('INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento) VALUES($1,$2,$3,$4)',[pedido.id_pedido,'CREDITO',Math.round((x.total-abono)*100)/100,sumarDias(hoy,Number(q.plazo_credito_dias||30))]);
    else if(q.forma_pago==='ANTICIPO'){
      let pct;try{pct=porcentajeAnticipo(q.porcentaje_anticipo);}catch(e){falla(e.message);}
      const a=montoAnticipo(x.total,pct);
      if(a<=0||pct<100&&a>=x.total)falla('El importe del anticipo no permite representar el porcentaje acordado en céntimos.');
      await cn.query('INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento) VALUES($1,$2,$3,$4)',[pedido.id_pedido,'ANTICIPO_'+pct,a,hoy]);
      if(pct<100)await cn.query('INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento) VALUES($1,$2,$3,$4)',[pedido.id_pedido,'SALDO_'+(100-pct),Math.round((x.total-a)*100)/100,partes.map(p=>p.fecha).sort().at(-1)]);
    }else await cn.query('INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento) VALUES($1,$2,$3,$4)',[pedido.id_pedido,'CONTADO',x.total,hoy]);
    for(const r of reserva)await cn.query('INSERT INTO reservas_stock(id_pedido,id_lote,cajas) VALUES($1,$2,$3)',[pedido.id_pedido,r.id,r.cajas]);
    for(const r of planAsignado)await cn.query('INSERT INTO asignaciones_produccion(id_pedido,id_plan,cajas) VALUES($1,$2,$3)',[pedido.id_pedido,r.id,r.cajas]);
    if(q.forma_pago==='CREDITO')await cn.query('UPDATE clientes SET deuda_vigente=deuda_vigente+$2 WHERE id_cliente=$1',[q.id_cliente,Math.round((x.total-abono)*100)/100]);
    await cn.query(`UPDATE cotizaciones SET estado='CONFIRMADA',actualizado_en=now() WHERE id_cotizacion=$1`,[id]);
    await cn.query('COMMIT');
    return {mensaje:condicional?(esEscenarioPC3()?'Pedido registrado. Una parte viene de producción y queda sujeta a la liberación de Calidad y a la confirmación del despacho.':'Pedido registrado para las fechas acordadas. Te avisaremos si cambia la programación de entrega.'):'Pedido registrado. El despacho está por confirmar.',pedido};
  }catch(err){await cn.query('ROLLBACK');if(err.code==='23505')falla('Esta cotización ya tiene un pedido.');throw err;}finally{cn.release();}
}

// Jefatura ve en cada solicitud pendiente el tope sugerido y los factores (volumen, historial, pagos, fidelidad, margen).
async function conEvaluacion(filas){for(const f of filas)if(f.estado==='PENDIENTE_JEFATURA')f.evaluacion=await evaluarDescuento(f.id_cotizacion).catch(()=>null);return filas;}
export async function listarAprobaciones(rol) {
  if(rol==='finanzas')return consulta(`SELECT s.*,c.razon_social,c.linea_credito,c.plazo_credito_dias FROM solicitudes_credito s JOIN clientes c USING(id_cliente) ORDER BY s.creado_en DESC LIMIT 50`);
  if(rol==='jefatura')return conEvaluacion(await consulta(`SELECT s.*,c.razon_social,q.cantidad,q.total,p.precio,p.costo,p.margen_minimo, COALESCE((SELECT string_agg(d.cantidad::text||' cajas de '||px.nombre,' + ') FROM cotizacion_detalle d JOIN productos px USING(id_producto) WHERE d.id_cotizacion=q.id_cotizacion),p.nombre) AS producto_nombre FROM solicitudes_descuento s JOIN clientes c USING(id_cliente) JOIN cotizaciones q ON q.id_cotizacion=s.id_cotizacion JOIN productos p ON p.id_producto=q.id_producto ORDER BY s.creado_en DESC LIMIT 50`));
  falla('Rol inválido.');
}
export async function decidirCredito(id,decision,monto,plazo,comentario) {
  if(!['APROBAR','CONTRAOFERTAR','RECHAZAR'].includes(decision))falla('Decisión inválida.');
  if(decision!=='APROBAR'&&!String(comentario||'').trim())falla('Indica el motivo de la contraoferta o del rechazo para informar al cliente.');
  const s=await uno('SELECT s.*,c.linea_credito FROM solicitudes_credito s JOIN clientes c USING(id_cliente) WHERE s.id_solicitud=$1',[id]);if(!s)falla('Solicitud inexistente.',404);
  if(s.estado!=='PENDIENTE_FINANZAS')falla('Esta solicitud ya fue procesada.');
  let m=null,p=null;
  if(decision!=='RECHAZAR'){m=Number(monto);p=entero(plazo,'Plazo',120);if(!Number.isFinite(m)||m<=0||m>1000000)falla('Monto autorizado inválido.');if(m<Number(s.linea_credito))falla('Una ampliación no debe disminuir la línea ya aprobada.');}
  const estado=decision==='RECHAZAR'?'RECHAZADA_FINANZAS':'OFERTADO';
  const r=await uno(`UPDATE solicitudes_credito SET estado=$2,monto_ofrecido=$3,plazo_ofrecido=$4,comentario=$5,responsable='Finanzas (demo)',decidido_en=now() WHERE id_solicitud=$1 AND estado='PENDIENTE_FINANZAS' RETURNING *`,[id,estado,m,p,(comentario||'').slice(0,500)]);
  if(!r)falla('La solicitud ya fue evaluada.');
  return {mensaje:decision==='RECHAZAR'?'Crédito rechazado. El agente debe comunicárselo al cliente.':`Finanzas ofreció S/ ${m.toFixed(2)} a ${p} días. Falta la aceptación del cliente.`,solicitud:r};
}
export async function decidirDescuento(id,decision,pct,comentario) {
  if(!['APROBAR','CONTRAOFERTAR','RECHAZAR'].includes(decision))falla('Decisión inválida.');
  if(decision!=='APROBAR'&&!String(comentario||'').trim())falla('Indica el motivo de la contraoferta o del rechazo para informar al cliente.');
  const s=await uno('SELECT * FROM solicitudes_descuento WHERE id_solicitud=$1',[id]);if(!s)falla('Solicitud inexistente.',404);
  if(s.estado!=='PENDIENTE_JEFATURA')falla('Esta solicitud ya fue procesada.');
  let offered=null;
  if(decision!=='RECHAZAR'){
    offered=porcentaje(pct);
    if(offered>MAX_DESCUENTO_JEFATURA)falla('La Jefatura no puede autorizar más de 12 %.');
    if(offered>Number(s.solicitado_pct))falla('La oferta no puede superar lo solicitado por el cliente.');
    const q=await cotizacion(s.id_cotizacion);
    try{await cotizacionConDescuento(s.id_cotizacion,offered);}catch(err){falla('El descuento infringe el margen mínimo de uno o más productos. Ofrece un porcentaje menor.');}
  }
  const estado=decision==='RECHAZAR'?'RECHAZADA_JEFATURA':'OFERTADO';
  const r=await uno(`UPDATE solicitudes_descuento SET estado=$2,ofrecido_pct=$3,comentario=$4,responsable='Jefatura Comercial (demo)',decidido_en=now() WHERE id_solicitud=$1 AND estado='PENDIENTE_JEFATURA' RETURNING *`,[id,estado,offered,(comentario||'').slice(0,500)]);
  if(!r)falla('La solicitud ya fue evaluada.');
  if(decision==='RECHAZAR')await consulta(`UPDATE cotizaciones SET estado='EN_NEGOCIACION' WHERE id_cotizacion=$1`,[s.id_cotizacion]);
  const ev=await evaluarDescuento(s.id_cotizacion).catch(()=>null);
  const motivo=String(comentario||'').trim();
  if(decision==='RECHAZAR')await publicarEnChat(s.id_cotizacion,`Jefatura Comercial respondió a tu solicitud de ${Number(s.solicitado_pct)} %: por ahora no puede aprobar un descuento especial.${motivo?` Motivo: ${motivo}.`:''}${ev?` Lo que evaluamos: ${ev.factores.filter(x=>x.factor!=='Margen mínimo').map(x=>x.texto).join('; ')}.`:''} ¿Prefieres continuar sin descuento o proponer otro porcentaje${ev&&ev.tope_ejecutivo>0?` (hasta ${ev.tope_ejecutivo} % lo aplico yo de inmediato)`:''}?`,'PEDIR_DESCUENTO');
  else await publicarEnChat(s.id_cotizacion,`✅ Jefatura Comercial respondió: te ofrece ${offered} % de descuento${offered<Number(s.solicitado_pct)?` (pediste ${Number(s.solicitado_pct)} %)`:''}.${motivo?` ${motivo}.`:''} ¿Aceptas ese descuento? Si no, puedes proponer otro porcentaje y lo vuelvo a gestionar.`,'ACEPTAR_DESCUENTO');
  return {mensaje:decision==='RECHAZAR'?'Jefatura rechazó el descuento; el agente debe ofrecer alternativas.':`Jefatura autorizó ofrecer ${offered} %. Falta la aceptación del cliente para aplicar la cotización.`,solicitud:r};
}
