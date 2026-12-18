// Estado de cuenta del cliente para Comercial (solo lectura): sale de las mismas facturas, cuentas por cobrar y
// cobros que registra Finanzas, a la hora simulada consultada. Comercial no registra cobros: solo los ve.
import {consulta} from './db.js';
const r2=n=>Math.round((Number(n)||0)*100)/100;
const dias=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/864e5);
export async function estadoCuenta(id_cliente,ahora){
  const hoy=String(ahora).slice(0,10),vis=t=>`(to_jsonb(${t})->>'ahora_sim' IS NULL OR to_jsonb(${t})->>'ahora_sim'<=$2)`;
  const [c]=await consulta('SELECT id_cliente,razon_social,linea_credito,deuda_vigente,plazo_credito_dias FROM clientes WHERE id_cliente=$1',[id_cliente]);
  if(!c)return null;
  let fx=[],cxc=[],cob=[];
  try{
    fx=await consulta(`SELECT f.id,f.id_pedido,f.numero,f.fecha::text AS fecha,f.total FROM facturas f JOIN pedidos p ON p.id_pedido=f.id_pedido WHERE p.id_cliente=$1 AND ${vis('f')} ORDER BY f.fecha`,[id_cliente,ahora]);
    cxc=await consulta(`SELECT x.id,x.id_pedido,x.id_factura,x.monto,x.vencimiento::text AS vencimiento FROM cuentas_por_cobrar x JOIN pedidos p ON p.id_pedido=x.id_pedido WHERE p.id_cliente=$1 AND ${vis('x')}`,[id_cliente,ahora]);
    cob=await consulta(`SELECT y.id_cxc,y.monto,y.fecha::text AS fecha FROM cobros y JOIN pedidos p ON p.id_pedido=y.id_pedido WHERE p.id_cliente=$1 AND ${vis('y')}`,[id_cliente,ahora]);
  }catch{ /* sin tablas del recorrido todavía: cuenta vacía */ }
  const facturas=cxc.map(x=>{const pagos=cob.filter(y=>y.id_cxc===x.id),cobrado=r2(pagos.reduce((s,y)=>s+Number(y.monto),0)),saldo=r2(Math.max(0,Number(x.monto)-cobrado));
    const f=fx.find(z=>z.id===x.id_factura),venc=x.vencimiento,atraso=saldo>0?Math.max(0,dias(venc,hoy)):0,porVencer=saldo>0?dias(hoy,venc):null;
    const ultimo=pagos.map(y=>y.fecha).sort().at(-1)||null;
    return {id:x.id,id_pedido:x.id_pedido,pedido:String(x.id_pedido).slice(0,8).toUpperCase(),factura:f?.numero||'—',emision:f?.fecha||null,monto:Number(x.monto),cobrado,saldo,vencimiento:venc,
      dias_atraso:atraso,dias_para_vencer:porVencer,semaforo:saldo<=0?'pagada':atraso>0?'vencida':porVencer<=3?'por_vencer':'al_dia',
      puntual:saldo<=0?(ultimo?ultimo<=venc:true):null};});
  const abiertas=facturas.filter(f=>f.saldo>0),pagadas=facturas.filter(f=>f.saldo<=0);
  const tramo=(a,b)=>r2(abiertas.filter(f=>f.dias_atraso>=a&&f.dias_atraso<=b).reduce((s,f)=>s+f.saldo,0));
  const atrasadas=facturas.filter(f=>f.puntual===false||f.dias_atraso>0);
  return {id_cliente:c.id_cliente,razon_social:c.razon_social,plazo_credito_dias:Number(c.plazo_credito_dias||0),linea:Number(c.linea_credito),deuda:Number(c.deuda_vigente),disponible:r2(Math.max(0,Number(c.linea_credito)-Number(c.deuda_vigente))),
    saldo:r2(abiertas.reduce((s,f)=>s+f.saldo,0)),vencido:r2(abiertas.filter(f=>f.dias_atraso>0).reduce((s,f)=>s+f.saldo,0)),
    antiguedad:{al_dia:r2(abiertas.filter(f=>f.dias_atraso===0).reduce((s,f)=>s+f.saldo,0)),d1_30:tramo(1,30),d31_60:tramo(31,60),d60:tramo(61,99999)},
    puntualidad:{pagadas:pagadas.length,a_tiempo:pagadas.filter(f=>f.puntual).length,atraso_promedio:atrasadas.length?Math.round(atrasadas.reduce((s,f)=>s+f.dias_atraso,0)/atrasadas.length):0},
    facturas,alerta:abiertas.some(f=>f.dias_atraso>0)?'VENCIDA':abiertas.some(f=>f.semaforo==='por_vencer')?'POR_VENCER':null};
}
