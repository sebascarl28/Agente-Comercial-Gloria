// Coordinación de solo lectura. Deriva la tarea prioritaria del estado persistido.
// Nunca registra picking, salida, entrega, cobro ni aprobaciones por sí solo.
export function decidirSiguiente(r){
  const c=r.cifras, sol=r.solicitud, carga=r.carga_pendiente;
  const tarea=(agente,codigo,accion,regla,requierePersona=true)=>({agente,codigo,accion,regla,requiere_persona:requierePersona});
  if(r.conciliacion?.estado==='DISCREPANCIA')return tarea('Finanzas','DISCREPANCIA','Revisar diferencias documentales','No cerrar el caso si los documentos no concilian.');
  if(c.entregado>c.facturado)return tarea('Finanzas','ENTREGA_REGISTRADA','Validar y facturar lo recibido','Solo se factura la cantidad recibida y aún no facturada.',false);
  if(c.despachado>c.entregado&&r.incidencias_pod?.some(i=>!i.resuelto))return tarea('Transporte','POD_BLOQUEADO','Obtener aceptación del cliente','El responsable de Transporte debe registrar quién recibió y hora. Finanzas no emite factura sin POD.');
  if(c.despachado>c.entregado)return tarea('Transporte','POD_PENDIENTE','Registrar recepción y constancia','La salida no equivale a una entrega aceptada.');
  if(r.finanzas?.abonos_bloqueados?.some(x=>!x.resuelto))return tarea('Finanzas','ABONO_SIN_REFERENCIA','Verificar referencia del abono','La persona de Finanzas debe comprobar evidencia válida. No se reduce el saldo por un abono rechazado.');
  if(r.incidencias_picking?.some(i=>i.estado==='PENDIENTE'))return tarea('Almacén','INCIDENCIA_PICKING_PENDIENTE','Supervisor: revisar incidencia de picking','No confirmar preparación ni planificar una nueva salida hasta documentar la revisión. La revisión no autoriza cambios de entrega.');
  if(sol&&['PENDIENTE_JEFATURA','APROBADA_JEFATURA'].includes(sol.estado))return tarea('Comercial','CAMBIO_PENDIENTE','Obtener aceptación y aprobación del cambio','Una nueva promesa exige aceptación del cliente y aprobación de Jefatura.');
  if(carga){
    if(carga.cajas+c.despachado<c.pedido&&r.promesa_vigente?.tipo!=='RENEGOCIADA'){
      const partes=r.promesa_vigente?.partes||[];
      const parcialAcordada=r.parcial_pactada??(partes.length>1&&partes.some(p=>Number(p.cajas)===Number(carga.cajas)));
      if(!parcialAcordada)return tarea('Comercial','PARCIAL_NO_AUTORIZADA','Validar alternativa de entrega','No considerar autorizado un cambio de cantidad o fecha sin evidencia.');
    }
    if(Object.hasOwn(r,'embalaje')&&!r.embalaje)return tarea('Almacén','EMBALAJE_PENDIENTE','Confirmar embalaje y revisión física','El picking no sustituye la verificación del embalaje.');
    if(r.finanzas?.liberado===false)return tarea('Finanzas','ANTICIPO_PENDIENTE','Validar el adelanto acordado','La carga puede prepararse, pero no debe salir hasta validar el importe previo.');
    if(r.guia_pendiente)return tarea('Transporte','GUIA_EMITIDA','Confirmar carga y salida','La guía ya fue emitida por Almacén; el inventario no sale hasta la confirmación del conductor.');
    if(!carga.vehiculo_sugerido)return tarea('Transporte','CAPACIDAD_INSUFICIENTE','Evaluar división de carga','Validar peso y volumen de la flota.');
    return {...tarea('Transporte','CARGA_LISTA','Validar planificación del traslado','La carga preparada requiere transporte validado y confirmación de salida.'),vehiculo_sugerido:carga.vehiculo_sugerido,cajas:carga.cajas};
  }
  if(c.despachado<c.pedido){
    if(c.preparado>0&&r.produccion?.some(p=>p.estado!=='LIBERADA'))return tarea('Calidad','LIBERACION_PENDIENTE','Revisar producción asignada y liberación','La producción condicionada no es stock disponible.');
    return tarea('Almacén','PICKING_PENDIENTE','Preparar y confirmar cantidades físicas','Solo se prepara stock reservado, vigente y liberado por Calidad.');
  }
  if(c.facturado>=c.pedido){
    if(r.conciliacion?.estado!=='CONCILIADO')return tarea('Finanzas','CONCILIACION_PENDIENTE','Contrastar pedido, guía y factura','Verificar cantidades e importes antes de cerrar.',false);
    if(c.saldo_por_cobrar>0)return tarea('Finanzas','COBRO_PENDIENTE','Registrar cobro respaldado','No asumir un pago sin registro de abono.');
    return tarea('Comercial','CASO_COMPLETO','Consultar resultado final','Pedido entregado, facturado, conciliado y cobrado.',false);
  }
  return tarea('Comercial','REVISION','Revisar estado del pedido','No ejecutar operaciones sin evidencia.');
}
