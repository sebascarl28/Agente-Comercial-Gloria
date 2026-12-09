// Caso de prueba compartido por las pruebas del Agente de Finanzas: pedido de 360 cajas de La Alameda (PC4).
import {repoMemoria} from './repo_memoria.mjs';
import {prepararPedido,proponerCambioEntrega,responderClienteCambio,decidirCambioEntrega,despachar,confirmarRecepcion} from '../lib/recorrido.js';
export const POD={recibido_por:'Jorge Quispe',hora:'10:30'};
export const VIE='2026-12-11',LUN='2026-12-14',MAR='2026-12-15';
export const ID='ped-1';
export function casoPC4(forma_pago='CREDITO'){
  const lineas=[{id_producto:'PRD-001',cajas:180,precio_unitario:60,descuento_pct:0},{id_producto:'PRD-002',cajas:60,precio_unitario:58,descuento_pct:0},{id_producto:'PRD-003',cajas:120,precio_unitario:62,descuento_pct:0}];
  return repoMemoria({
    pedido:{id_pedido:ID,id_cliente:'CLI-LA-001',estado:'PROGRAMADO_CONDICIONAL',total:25629.6,forma_pago,plazo_credito_dias:30,lineas,
      entregas:lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:LUN,origen:'STOCK'}))},
    reservado:[{id_producto:'PRD-001',cajas:180},{id_producto:'PRD-002',cajas:40},{id_producto:'PRD-003',cajas:120}],
    produccion:[{id_producto:'PRD-002',cajas:20,fecha_disponibilidad:MAR}]
  });
}
// 340 cajas entregadas con POD; con renegociación aprobada (las 20 restantes quedan autorizadas) o sin ella.
export async function entregar340(repo,{renegociar=true,pod=POD}={}){
  const h={id_pedido:ID,hoy:VIE};
  await prepararPedido(repo,h);
  if(renegociar){
    const sol=await proponerCambioEntrega(repo,h);
    await decidirCambioEntrega(repo,{...h,id_solicitud:sol.id,decision:'APROBAR'});
    await responderClienteCambio(repo,{...h,id_solicitud:sol.id,aceptar:true});
  }
  const g=await despachar(repo,h);
  await confirmarRecepcion(repo,{...h,id_guia:g.id,...pod});
  return h;
}
