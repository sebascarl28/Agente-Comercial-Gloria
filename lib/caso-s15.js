// S15: dos ambientes independientes por sesión. Precarga académica explícita hasta el despacho, nunca el POD.
import {db} from './db.js';
import {repoPg} from './recorrido-db.js';
import {falla} from './http.js';
import {fechaLimaHoy,sumarDias} from './rules.js';
import {montoDocumento} from './postpedido.js';
import {prepararPedido,confirmarEmbalaje,planificarTransporte,salirConGuia} from './recorrido.js';
export const idsS15=modo=>modo==='s15-normal'?{id_pedido:'51500000-0000-4000-8000-000000000001',id_cotizacion:'51500000-0000-4000-8000-000000000011'}:modo==='s15-excepcion'?{id_pedido:'51500000-0000-4000-8000-000000000002',id_cotizacion:'51500000-0000-4000-8000-000000000012'}:null;
export async function iniciarCasoS15(modo,{cn=null,hoy=fechaLimaHoy(),crearRepo=repoPg}={}){
 const ids=idsS15(modo);if(!ids)falla('Modo S15 inválido.');
 const {id_pedido:p,id_cotizacion:q}=ids,cliente='CLI-LA-001',producto='PRD-001';
 const propia=!cn,c=cn||await db().connect();
 try{
  await c.query('BEGIN');
  const cl=(await c.query('SELECT * FROM clientes WHERE id_cliente=$1 FOR UPDATE',[cliente])).rows[0];if(!cl)falla('Cliente del caso no encontrado.');
  const existente=(await c.query('SELECT id_pedido FROM pedidos WHERE id_pedido=$1',[p])).rows[0];
  if(existente){await c.query('COMMIT');return {...ids,ya_iniciado:true};}
  if((await c.query('SELECT id_pedido FROM pedidos LIMIT 1')).rows.length)falla('Inicia una nueva simulación S15 limpia; no se alterarán pedidos existentes.');
  const dir=(await c.query('SELECT id_direccion FROM direcciones_entrega WHERE id_cliente=$1 ORDER BY principal DESC LIMIT 1',[cliente])).rows[0];if(!dir)falla('Falta dirección del cliente.');
  const prod=(await c.query('SELECT precio FROM productos WHERE id_producto=$1',[producto])).rows[0];if(Number(prod?.precio)!==60)falla('El precio UHT del catálogo cambió; el caso S15 requiere S/ 60 sin IGV.');
  const monto=montoDocumento([{id_producto:producto,cajas:100,precio_unitario:60,descuento_pct:0}]);
  if(Number(cl.plazo_credito_dias)!==30||Number(cl.linea_credito)-Number(cl.deuda_vigente)<monto.total)falla('El caso requiere crédito disponible a 30 días.');
  const fecha=hoy<='2026-12-15'?'2026-12-15':sumarDias(hoy,1);
  const lotes=(await c.query("SELECT l.id_lote,l.cajas-COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=l.id_lote),0) AS libres FROM stock_lotes l WHERE l.id_producto=$1 AND l.calidad='LIBERADO' AND l.fecha_vencimiento>$2::date ORDER BY l.fecha_vencimiento FOR UPDATE",[producto,fecha])).rows;
  if(lotes.reduce((n,l)=>n+Math.max(0,Number(l.libres)),0)<100)falla('No hay 100 cajas de UHT liberadas y vigentes. Usa una nueva sesión.');
  const entregas=[{id_producto:producto,cajas:100,fecha,origen:'STOCK'}],j=JSON.stringify(entregas);
  await c.query("INSERT INTO cotizaciones(id_cotizacion,id_cliente,id_direccion,direccion_confirmada,id_producto,cantidad,version,descuento_pct,subtotal,igv,total,forma_pago,entregas,entrega_aceptada,estado,fecha_emision) VALUES($1,$2,$3,true,$4,100,1,0,$5,$6,$7,'CREDITO',$8::jsonb,true,'CONFIRMADA',$9)",[q,cliente,dir.id_direccion,producto,monto.subtotal,monto.igv,monto.total,j,hoy]);
  await c.query("INSERT INTO cotizacion_detalle(id_cotizacion,id_producto,cantidad,precio_unitario,descuento_pct,subtotal) VALUES($1,$2,100,60,0,$3)",[q,producto,monto.subtotal]);
  await c.query("INSERT INTO historial_cotizaciones(id_cotizacion,version,motivo,instantanea) VALUES($1,1,$2,$3::jsonb)",[q,'Caso S15 sintético: pedido confirmado',JSON.stringify({total:monto.total,lineas:monto.lineas,entregas})]);
  await c.query("INSERT INTO pedidos(id_pedido,id_cotizacion,id_cliente,estado,total,entregas,forma_pago) VALUES($1,$2,$3,'REGISTRADO',$4,$5::jsonb,'CREDITO')",[p,q,cliente,monto.total,j]);
  await c.query("INSERT INTO entregas(id_pedido,id_producto,numero_parte,cajas,fecha_propuesta,origen,estado) VALUES($1,$2,1,100,$3,'STOCK','PROPUESTA_DESPACHO')",[p,producto,fecha]);
  await c.query("INSERT INTO pagos(id_pedido,tipo,monto,fecha_vencimiento) VALUES($1,'CREDITO',$2,$3)",[p,monto.total,sumarDias(fecha,30)]);
  await c.query('UPDATE clientes SET deuda_vigente=deuda_vigente+$2 WHERE id_cliente=$1',[cliente,monto.total]);
  let resto=100;for(const l of lotes){const n=Math.min(resto,Math.max(0,Number(l.libres)));if(n>0){await c.query('INSERT INTO reservas_stock(id_pedido,id_lote,cajas) VALUES($1,$2,$3)',[p,l.id_lote,n]);resto-=n;}if(!resto)break;}
  if(resto)falla('Reserva insuficiente.');
  const repo=crearRepo(c),a={id_pedido:p,hoy};
  await repo.insertar('bitacora_eventos',{id_pedido:p,agente:'Agente Comercial',rol:'Preparación demo',actor:'Presentador S15 (demo)',accion:'Precargó pedido de 100 cajas confirmado para la prueba S15; no acredita recepción.',detalle:{tipo:'CASO_S15',modo,fecha,total:monto.total},fecha_sim:hoy});
  await prepararPedido(repo,{...a,lineas:[{id_producto:producto,cajas:100}]});
  await confirmarEmbalaje(repo,{...a,conforme:true});
  const g=await planificarTransporte(repo,{...a,fecha});
  await salirConGuia(repo,{...a,id_guia:g.id});
  await c.query('COMMIT');return {...ids,fecha,ya_iniciado:false};
 }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{if(propia)c.release();}
}
