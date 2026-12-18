// Evaluación de solo lectura. La factura de anticipo (sin líneas físicas) tiene su propia regla.
const mapa=ls=>{const m=new Map();for(const l of ls||[])m.set(l.id_producto,(m.get(l.id_producto)||0)+Number(l.cajas));return m;};
const total=m=>[...m.values()].reduce((a,b)=>a+b,0);
const igual=(a,b)=>[...new Set([...a.keys(),...b.keys()])].every(k=>(a.get(k)||0)===(b.get(k)||0));
const excede=(a,b)=>[...a].some(([k,v])=>v>(b.get(k)||0));
// Reglas de S13 que aplica esta evaluación (código visible en la tarjeta y en la bitácora).
export const VERSION_REGLAS_FACTURA='Facturación v2.0 · S13 (R1–R4)';
export const REGLAS_FACTURA={R1:'R1 · Entrega completa y aceptada → se puede facturar',R2:'R2 · Entrega parcial → solo el tramo pactado',R3:'R3 · TMS entregó pero el ERP no lo confirma → falla de integración',R4:'R4 · Factura sin entrega aceptada (POD) → inconsistencia'};
export function evaluarFacturacion({pedido,recepciones=[],guias=[],facturas=[],cubiertas=[],promesa=[],hoy}){
 const ped=mapa(pedido.lineas),aceptadas=recepciones.filter(r=>String(r.constancia?.recibido_por||'').trim()&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.constancia?.hora||'')&&guias.some(g=>g.id===r.id_guia&&['DESPACHADA','ENTREGADA'].includes(g.estado)));
 const a=mapa(aceptadas.flatMap(r=>r.lineas||[])),fac=mapa([...facturas.flatMap(f=>f.lineas||[]),...cubiertas]);
 const pendientes=total(a)-total(fac),completo=igual(a,ped);
 const base={id_pedido:pedido.id_pedido,estado_erp:pedido.estado,pedido:total(ped),aceptadas:total(a),pendientes_facturar:Math.max(0,pendientes),pendientes_entregar:Math.max(0,total(ped)-total(a)),fuentes:['ERP: pedidos y promesa vigente','TMS: guías y constancias de recepción','Finanzas: facturas y aplicaciones de anticipo'],fecha_consulta:hoy,ids_recepcion:aceptadas.map(r=>r.id),ids_factura:facturas.map(f=>f.id),responsable:'Finanzas (responsable humano)'};
 const r=(estado,motivo,regla)=>({...base,estado,motivo,regla,regla_texto:REGLAS_FACTURA[regla],version_reglas:VERSION_REGLAS_FACTURA,recomendacion:estado==='PUEDE_FACTURARSE'?'Verificar evidencia y autorizar únicamente las cajas aceptadas pendientes.':estado==='INCONSISTENCIA'?'Detener emisión y revisar integración/documentos; conservar los existentes.':'Esperar evidencia o revisar alternativa autorizada.'});
 if(excede(fac,a))return r('INCONSISTENCIA','Factura física o aplicación de anticipo supera la entrega aceptada.','R4');
 if(excede(a,ped)||recepciones.length!==aceptadas.length)return r('INCONSISTENCIA','Recepción sin constancia válida o cantidad incompatible con el pedido.','R4');
 for(const g of guias){
   const ag=mapa(aceptadas.filter(x=>x.id_guia===g.id).flatMap(x=>x.lineas||[])),gg=mapa(g.lineas);
   if(excede(ag,gg)||(g.estado==='ENTREGADA'&&!igual(ag,gg)))return r('INCONSISTENCIA','Guía y cantidades aceptadas no coinciden.','R4');
 }
 if(total(a)>0&&!(completo?['ENTREGADO','FACTURADO','COBRADO','CONCILIADO'].includes(pedido.estado):pedido.estado==='ENTREGADO_PARCIAL'||pendientes<=0&&['DESPACHO_PARCIAL','DESPACHADO','EN_PREPARACION'].includes(pedido.estado)))return {...r('INCONSISTENCIA','TMS registra aceptación pero el estado ERP no confirma la entrega correspondiente.','R3'),recomendacion:'Falla de integración TMS–ERP: no facturar. Escalar a Sistemas y a la Jefatura de Finanzas para confirmar la entrega en el ERP.'};
 if(!total(a))return r('NO_PUEDE_FACTURARSE','Falta entrega aceptada por el cliente.','R1');
 if(pendientes<=0)return {...r('NO_PUEDE_FACTURARSE','No quedan cajas aceptadas por facturar.','R1'),recomendacion:total(fac)>0?'Nada que autorizar: todo lo aceptado ya está facturado. Seguir la cobranza.':'Esperar la constancia de entrega (POD) antes de facturar.'};
 if(!completo){
   const ultima=aceptadas.map(x=>String(x.fecha||'').slice(0,10)).sort().at(-1);
   const pactadas=mapa(promesa.filter(x=>String(x.fecha).slice(0,10)<=ultima));
   if(!igual(pactadas,a)||total(pactadas)>=total(ped))return r('NO_PUEDE_FACTURARSE','Entrega parcial no coincide con un tramo autorizado. No emitir factura completa; revisar con Finanzas y Comercial.','R2');
 }
 return r('PUEDE_FACTURARSE',completo?'Pedido completo, aceptación y ERP coinciden.':'Tramo parcial pactado y aceptado; solo puede facturarse ese tramo.',completo?'R1':'R2');
}
