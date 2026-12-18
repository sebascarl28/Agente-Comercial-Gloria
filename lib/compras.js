import {consulta,db} from './db.js';
import {fechaLimaHoy,sumarDias} from './rules.js';
import {falla} from './http.js';
import {validarFacturaCompra} from './compras-reglas.js';
const filas=cn=>cn.query('SELECT * FROM compras_insumos ORDER BY id_oc');
export async function prepararCompras(id){
 try{await consulta('SELECT public.demo_compras_configurar($1::uuid,$2::date)',[id,fechaLimaHoy()]);}
 catch(e){if(e.code==='42883')falla('Instala sql/10_compras_insumos.sql en la base de prueba.',503);throw e;}
}
export async function listarCompras(){return consulta('SELECT * FROM compras_insumos ORDER BY id_oc');}
export async function operarCompra(x){
 const cn=await db().connect(),hoy=fechaLimaHoy();
 try{
  await cn.query('BEGIN');
  const oc=(await cn.query('SELECT * FROM compras_insumos WHERE id_oc=$1 FOR UPDATE',[x.id_oc])).rows[0];if(!oc)falla('Orden no encontrada.',404);
  let evento,sql,args;
  if(x.accion==='recibir'){
   if(oc.estado!=='EMITIDA')falla('Esta recepción ya fue registrada.');
   if(Number(x.cantidad)!==oc.cantidad||x.conforme!==true)falla('La cantidad debe coincidir y el operario debe verificar la recepción. Si hay una diferencia, no se registra conformidad.');
   evento={accion:'Recepción conforme',actor:'Operario de almacén',fecha:hoy,cantidad:oc.cantidad};
   sql="UPDATE compras_insumos SET cantidad_recibida=cantidad,fecha_recepcion=$2,estado='RECIBIDA',eventos=eventos||$3::jsonb WHERE id_oc=$1";args=[oc.id_oc,hoy,JSON.stringify([evento])];
  }else if(x.accion==='facturar'){
   let total;try{total=validarFacturaCompra(oc,{cantidad:Number(x.cantidad),monto:Number(x.monto),referencia:x.referencia});}catch(e){falla(e.message);}
   evento={accion:'Validación automática orden / recepción / factura y creación de CxP',actor:'Agente de Finanzas',fecha:hoy,total_cent:total};
   sql="UPDATE compras_insumos SET factura=$2,fecha_factura=$3,total_cent=$4,vencimiento=$5,estado='PENDIENTE_PAGO',eventos=eventos||$6::jsonb WHERE id_oc=$1";args=[oc.id_oc,x.referencia.trim(),hoy,total,sumarDias(hoy,oc.plazo),JSON.stringify([evento])];
  }else if(x.accion==='pagar'){
   if(oc.estado!=='PENDIENTE_PAGO')falla('No existe una cuenta pendiente de pago para esta orden.');
   if(x.conforme!==true||typeof x.referencia!=='string'||!x.referencia.trim()||x.referencia.trim().length>80)falla('Finanzas debe confirmar el pago simulado e indicar su referencia.');
   evento={accion:'Pago simulado confirmado',actor:'Operario de Finanzas',fecha:hoy,total_cent:oc.total_cent,referencia:x.referencia.trim()};
   sql="UPDATE compras_insumos SET referencia_pago=$2,fecha_pago=$3,estado='PAGADA',eventos=eventos||$4::jsonb WHERE id_oc=$1";args=[oc.id_oc,x.referencia.trim(),hoy,JSON.stringify([evento])];
  }else falla('Acción de compra no reconocida.');
  await cn.query(sql,args);const r=(await filas(cn)).rows;await cn.query('COMMIT');return r;
 }catch(e){try{await cn.query('ROLLBACK');}catch{}if(e.code==='23505')falla('La referencia ya fue registrada en otra orden.');throw e;}finally{cn.release();}
}
