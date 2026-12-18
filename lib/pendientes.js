// Acciones pendientes de todo el sistema (barra superior): qué espera una persona para que un proceso arranque,
// continúe o termine, y a qué pantalla ir. Lectura pura a la hora consultada (respeta el modo histórico).
import {consulta} from './db.js';
import {leerTorre} from './torre-control.js';

const VISTA={Abastecimiento:'compras',Producción:'produccion',Almacén:'ag_almacen',Transporte:'ag_transporte',Finanzas:'ag_finanzas',Comercial:'ag_comercial',Calidad:'ag_almacen',Mantenimiento:'ag_mantenimiento'};
const ICONO={Producción:'🏭',Almacén:'📦',Transporte:'🚚',Finanzas:'🏦',Comercial:'📋',Abastecimiento:'🥛',Mantenimiento:'🔧',Jefatura:'♙',Calidad:'🧪'};
export async function leerPendientes({ahora,historico=false,sesion,id_pedido=null}){
  const torre=await leerTorre({ahora,historico,sesion}),fin=torre._fin,abas=torre._abas;
  const it=[],add=(area,prioridad,titulo,detalle,vista,extra={})=>it.push({area,icono:ICONO[area]||'•',prioridad,titulo,detalle,vista,...extra});
  // Pedidos: la siguiente tarea que exige a una persona (según el orquestador).
  for(const t of torre.tareas||[])if((!id_pedido||t.id_pedido===id_pedido)&&t.requiere_persona&&t.codigo&&!['CASO_COMPLETO','REVISION'].includes(t.codigo))
    add(t.agente,/BLOQUEADO|DISCREPANCIA|ANTICIPO|POD_LISTO|LOTE_EN_CUARENTENA|REPOSICION/.test(t.codigo)?1:2,`${t.accion} · pedido #${t.pedido}`,`${t.cliente} · ${t.regla}`,t.codigo==='CAMBIO_PENDIENTE'?'jefatura':VISTA[t.agente]||'ag_orquestador',{id_pedido:t.id_pedido});
  // Abastecimiento.
  // Cisternas, OC automáticas y cuentas por pagar avanzan solas (operación de fondo): solo se listan las OC que creó el usuario.
  if(false)for(const c of abas.cisternas||[])if(c.estado==='EN_CALIDAD'&&c.puede_dictaminar)add('Abastecimiento',1,`Dictamen de calidad de ${c.id}`,`${c.cal?.nombre||''} · ${c.litros} L esperan en plataforma (Ing. Raúl Medina)`,'compras');
  for(const o of (abas.ocs||[]).filter(o=>o.origen==='MANUAL')){
    if(o.estado==='PENDIENTE_APROBACION'&&!o.programada)add('Abastecimiento',2,`Aprobar ${o.id_oc}`,`Propuesta ${o.origen} · ${o.cantidad} ${o.insumo} (Valeria Soto)`,'compras');
    else if(o.estado==='EN_MUELLE')add('Abastecimiento',1,`Registrar recepción de ${o.id_oc}`,`Camión en muelle ALM-MP (Héctor Ramírez)`,'compras');
    else if(['RECIBIDA','RECIBIDA_PARCIAL'].includes(o.estado))add('Abastecimiento',3,`Validar factura de ${o.id_oc}`,'Cruce de 3 vías pendiente','compras');
    else if(o.estado==='ESPERANDO_ADELANTO')add('Finanzas',1,`Pagar adelanto 50 % de ${o.id_oc}`,'El proveedor no despacha sin el adelanto','ag_finanzas');
  }
  for(const c of abas.red_cal||[])if(c.ot_activa&&c.ot_activa.tipo==='CORRECTIVO')add('Mantenimiento',c.huachipa?1:3,`Cerrar ${c.ot_activa.id}`,`${c.nombre}: ${c.ot_activa.equipo}${c.huachipa?' · despachos de cisternas bloqueados':''}`,'ag_mantenimiento');
  // Finanzas: cobranzas y pagos vencidos.
  for(const c of fin.cxc)if(c.vencida&&(!id_pedido||c.id_pedido===id_pedido))add('Finanzas',2,`Cobranza vencida ${c.factura}`,`${c.cliente} · saldo S/ ${c.saldo.toFixed(2)}`,'ag_finanzas',{id_pedido:c.id_pedido});
  // Comercial: avisar al cliente antes de que venza su factura (3 días o menos).
  const hoy=String(ahora).slice(0,10),dd=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/864e5);
  for(const c of fin.cxc)if(c.saldo>0&&!c.vencida&&dd(hoy,c.vencimiento)<=3)add('Comercial',3,`Cobranza por vencer ${c.factura}`,`${c.cliente} · S/ ${c.saldo.toFixed(2)} vence ${c.vencimiento}: recordar al cliente`,'pedidos',{id_pedido:c.id_pedido});
  const cxpV=[];if(cxpV.length)add('Finanzas',2,`${cxpV.length} cuenta(s) por pagar vencida(s)`,`Saldo S/ ${cxpV.reduce((s,c)=>s+c.saldo,0).toFixed(2)}`,'ag_finanzas');
  if(fin.pendiente_chat)add('Finanzas',1,'Confirmar acción en el chat de Finanzas',fin.pendiente_chat.desc,'ag_finanzas');
  if(abas.pendiente_chat)add('Abastecimiento',1,'Confirmar acción en el chat de Abastecimiento',`${abas.pendiente_chat.length} acción(es) propuesta(s)`,'compras');
  // Solicitudes humanas: crédito (Finanzas) y descuentos (Jefatura Comercial).
  try{const [c]=await consulta(`SELECT count(*)::int n FROM solicitudes_credito WHERE estado='PENDIENTE_FINANZAS'`);if(c.n)add('Finanzas',2,`${c.n} solicitud(es) de línea de crédito`,'Evaluación humana de Finanzas','finanzas');}catch{}
  try{const [d]=await consulta(`SELECT count(*)::int n FROM solicitudes_descuento WHERE estado='PENDIENTE_JEFATURA'`);if(d.n)add('Jefatura',2,`${d.n} descuento(s) por aprobar`,'Descuentos especiales de 5 % a 12 %','jefatura');}catch{}
  it.sort((a,b)=>a.prioridad-b.prioridad);
  return {ahora,historico,total:it.length,items:it};
}
