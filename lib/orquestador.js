// Coordinación de solo lectura. Deriva la tarea prioritaria del estado persistido.
// Nunca registra picking, salida, entrega, cobro ni aprobaciones por sí solo.
// ctx (opcional, Torre de Control): {ahora, lotes WMS, ops del plan, insumos bajo mínimo, guías con telemetría}.
// Sin ctx el árbol es el de siempre; con ctx se anteponen las condiciones previas de reposición, producción,
// calidad del lote y POD listo para registrar.
export function decidirSiguiente(r,ctx=null){
  const c=r.cifras, sol=r.solicitud, carga=r.carga_pendiente;
  const tarea=(agente,codigo,accion,regla,requierePersona=true)=>({agente,codigo,accion,regla,requiere_persona:requierePersona});
  if(ctx){const previa=condicionPrevia(r,ctx,tarea);if(previa)return previa;}
  if(r.conciliacion?.estado==='DISCREPANCIA')return tarea('Finanzas','DISCREPANCIA','Revisar diferencias documentales','No cerrar el caso si los documentos no concilian.');
  if(r.decision_factura?.estado==='INCONSISTENCIA')return tarea('Finanzas','DISCREPANCIA','Revisar inconsistencia de facturación',r.decision_factura.motivo);
  if(c.entregado>c.facturado&&r.pedido?.forma_pago==='CONTADO')return tarea('Finanzas','PAGO_CONTADO_PENDIENTE','Registrar el pago al contado y emitir la factura','El conductor entregó: Finanzas registra el monto exacto pagado y emite la factura electrónica.');
  if(c.entregado>c.facturado)return tarea('Finanzas','ENTREGA_REGISTRADA','Revisar y autorizar facturación',r.decision_factura?.motivo||'Solo se factura la cantidad recibida y aún no facturada.',true);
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
    if(r.guia_pendiente?.transporte?.paradas&&!r.guia_pendiente.transporte.carga_confirmada_sim)return tarea('Almacén','CARGA_EN_CURSO','Confirmar que todo el pedido subió al camión','Pedro Salazar carga el camión según el plan de carga; al terminar, Almacén confirma y el conductor puede salir.');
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

// Condiciones previas: el pedido depende de reposición, fabricación o liberación del lote, o el camión ya descargó.
function condicionPrevia(r,ctx,tarea){
  const c=r.cifras;
  if(c.despachado>c.entregado&&(ctx.guias_descargadas||[]).length)return {...tarea('Transporte','POD_LISTO','Registrar POD: nombre de quien recibe y hora (HH:MM)','El camión llegó al 100 % de la ruta y terminó la descarga. El conductor Marcos Huamán registra la constancia; sin POD no hay factura.'),guia:ctx.guias_descargadas[0]};
  const pend=(r.produccion||[]).filter(p=>p.estado!=='LIBERADA');
  if(c.despachado>=c.pedido||!pend.length)return null;
  for(const p of pend){
    const lote=(ctx.lotes||[]).find(l=>l.id_plan===p.id_plan);
    if(lote?.puede_decidir)return {...tarea('Calidad','LOTE_EN_CUARENTENA_100','Liberar o rechazar el lote '+lote.id_lote,'El lote completó la cuarentena y los análisis (100 %). La Dra. Elena Ríos (OP-QM-01) dicta la conformidad; sin COA no hay picking.'),lote:lote.id_lote};
    if(lote&&lote.calidad==='EN_INSPECCION')return {...tarea('Calidad','CUARENTENA_EN_CURSO',`Análisis de Calidad del lote ${lote.id_lote} (${Math.round(lote.pct_calidad||0)} %)`,'El lote está en cuarentena; la Dra. Elena Ríos decide al completar los análisis. Hasta entonces no hay picking de este lote.',false),lote:lote.id_lote};
    const op=(ctx.ops||[]).find(o=>o.id_plan===p.id_plan);
    if(op&&ctx.ahora>=op.inicio&&ctx.ahora<op.fin)return {...tarea('Producción','OP_EN_CURSO',`Fabricación en curso en ${op.linea||'la línea'}`,`La OP ${op.referencia_pp_pi||op.id_plan} termina ~${String(op.fin).slice(11,16)}; luego pasa a cuarentena en Almacén.`,false),op:op.id_plan};
    if(op&&ctx.ahora<op.inicio&&(ctx.insumos_bajos||[]).length){const bajos=ctx.insumos_bajos.filter(i=>!i.productos||i.productos.includes(p.id_producto));
      if(bajos.length)return {...tarea('Abastecimiento','REPOSICION_PENDIENTE','Aprobar OC o cisterna para la OP '+(op.referencia_pp_pi||op.id_plan),`Insumos bajo mínimo para la OP: ${bajos.map(b=>b.nombre).join(', ')}. Valeria Soto (Compras) aprueba la OC; el Ing. Raúl Medina dictamina la leche.`),op:op.id_plan};}
  }
  return null;
}
