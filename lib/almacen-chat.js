// Intérprete acotado de lenguaje natural. No usa LLM ni inventa operaciones.
export const nombresAlmacen={'PRD-001':'leche UHT','PRD-002':'leche evaporada','PRD-003':'leche fresca'};
const aliases={'PRD-001':/\b(uht|entera|prd-001)\b/,'PRD-002':/\b(evaporad[ao]|evap|prd-002)\b/,'PRD-003':/\b(fresca|frecsa|prd-003)\b/};
export const ubicacionDemo=id=>({'LOT-UHT-01':'A-01-01','LOT-UHT-02':'A-02-01','LOT-EVA-01':'B-01-01','LOT-FRE-01':'C-01-01'})[id]||({'UHT':'A-03-01','EVA':'B-02-01','FRE':'C-02-01'})[String(id).match(/^LOT-PP-(UHT|EVA|FRE)-/)?.[1]]||null;
const normal=m=>String(m||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
export function interpretarAlmacen(texto,ids,contexto){
  const m=normal(texto).replace(/\b(?:ecnontre|enconrte|encontre|encotre|enocntre)\b/g,'encontre').replace(/\b(?:cajs|cjas|cjs)\b/g,'cajas').replace(/\b(?:410\s*g|1\s*l)\b/g,'');
  if(/\b\d+[oO](?=\s+cajas?\b)/.test(m))return {tipo:'ayuda',producto:contexto||null,mensaje:'La cantidad incluye una letra. Confirma el número exacto de cajas antes de registrarlo.'};
  const encontrados=Object.keys(aliases).filter(id=>aliases[id].test(m));
  const loc=m.match(/\b(?:zona\s+([abc])|([abc])-\d{2}-\d{2})\b/);
  const porZona=loc?({'a':'PRD-001','b':'PRD-002','c':'PRD-003'})[loc[1]||loc[2]]:null;
  const producto=encontrados.length===1?encontrados[0]:encontrados.length===0?(ids.includes(porZona)?porZona:ids.includes(contexto)?contexto:null):null;
  const ayuda=mensaje=>({tipo:'ayuda',producto,mensaje});
  if(encontrados.some(id=>!ids.includes(id)))return ayuda('Ese producto no pertenece al pedido.');
  // Preguntas, negaciones e hipótesis nunca crean una incidencia.
  if(/\b(?:incidencias?|incidentes?)\b/.test(m)){
    if(/\b(?:no|sin)\s+(?:\w+\s+){0,3}(?:registr\w*|report\w*|anot\w*|cre\w*|incidencias?|incidentes?)\b/.test(m)||/\b(?:no hay|no hubo|ninguna|ningun|cancela|elimina|borra)\b/.test(m))
      return ayuda('Entendido. No registraré ni eliminaré ninguna incidencia.');
    if(/[?¿]/.test(m)||/^(?:hay|existe|existen|que|cual|cuales|como|puedo|consulta|consultar|ver|muestra|mostrar|dime|cuantas)\b/.test(m))
      return {tipo:'consulta_incidencias',producto:encontrados.length===1?producto:null};
    if(/\b(?:quizas|tal vez|creo|podria|si hubiera|si hay|hipotetic\w*)\b/.test(m))return ayuda('Confirma primero qué ocurrió; no registraré una incidencia hipotética.');
    if(/^(?:reporto|reportar|reporta|registro|registrar|registra|anota|anotar|notifico|notificar)\s+(?:(?:una|la|un|el)\s+)?(?:incidencia|incidente)\b/.test(m)){
      const descripcion=m.replace(/^(?:reporto|reportar|reporta|registro|registrar|registra|anota|anotar|notifico|notificar)\s+(?:(?:una|la|un|el)\s+)?(?:incidencia|incidente)\b[:\s-]*/,'');
      if(producto&&encontrados.length<=1&&/\b(?:falt\w*|incomplet\w*|dan\w*|rot\w*|venc\w*|diferenc\w*|no encontre|no coincide|temperatura|derr\w*|error|golpe\w*)\b/.test(descripcion))return {tipo:'incidencia',producto,descripcion:String(texto||'').trim().slice(0,500)};
      return ayuda('Indica un producto y qué ocurrió. Ejemplo: Reporto una incidencia: faltan 20 cajas de evaporada.');
    }
    return ayuda('Para registrar un hecho, escribe «Reporto una incidencia: ...» con producto y descripción. Para consultar, escribe «Ver incidencias».');
  }
  if(producto&&(/\bno encontre mas\b/.test(m)||/\b0\s*(?:cajas?\s*)?(?:adicional(?:es)?|mas)\b/.test(m)))return {tipo:'sin_adicional',producto};
  if(/\bpuedo\b/.test(m)&&/\b(?:cerrar|confirmar)\b/.test(m)&&/\b(?:faltan|faltante[s]?|incompleto|parcial)\b/.test(m))return {tipo:'consulta_cierre_parcial',producto};
  if(/\b(?:no|aun no|todavia no|sin)\s+(?:confirm|cerr|termin|finaliz)/.test(m))return ayuda('De acuerdo, no cerraré el picking. Sigamos con la preparación.');
  if(/^(?:confirmar|confirmo|confirma)\s+(?:el\s+)?picking\s+parcial[.!]?$/.test(m))return {tipo:'cerrar',parcial:true};
  if(/^(?:confirmar|confirmo|confirma)\s+(?:el\s+)?picking[.!]?$/.test(m))return {tipo:'cerrar'};
  if(/\b(alternativ[oa]s?|otro lote|otros lotes|otro stock)\b/.test(m))return producto?{tipo:'alternativas',producto}:{tipo:'ayuda',mensaje:'¿De qué producto necesitas otro lote?'};
  const pregunta=/[?¿]/.test(m)||/^(?:hay|cuantas|cuantos|puedo|tienen|que|cual|cuales|como|donde)\b/.test(m);
  if(/\b(?:empaquetar|empacar|preparar|recoger|tarea|tareas|pedidos?)\b/.test(m)&&pregunta)return {tipo:'resumen'};
  if(/\b(donde|ubicacion|ubicaciones|pasillo|estanteria|buscar|lotes?)\b/.test(m)&&(!/\b(encontre|recogi|prepare|tengo|registre|faltan)\b/.test(m)||pregunta))return {tipo:'ubicacion',producto};
  if(loc&&!/\b(encontre|recogi|prepare|tengo|registre|confirmo)\b/.test(m))return {tipo:'ubicacion',producto};
  if(/\b(termine|finalice|listo|acabe|completado|cerrar)\b/.test(m)&&!/\d/.test(m)&&!/\b(lote|alternativ|ubicacion)\b/.test(m))return {tipo:'resumen',cierre:true};
  if(/\b(avance|resumen|pendiente[s]?|cuanto falta|que falta|pedido|picking)\b/.test(m)&&!/\d/.test(m))return {tipo:'resumen'};
  if(pregunta)return ayuda('Puedo indicarte la tarea actual y los lotes que debes recoger. '+(producto?'¿Quieres consultar la ubicación o el avance de '+nombresAlmacen[producto]+'?':'¿Qué producto quieres consultar?'));
  const limpio=m.replace(/prd-\d{3}/g,'').replace(/\b[a-c]-\d{2}-\d{2}\b/g,'');
  const verbo=/\b(encontre|recogi|prepare|tengo|registre|registrar|confirmo|total|recolecte|junte|saque)\b/.test(m);
  if(/\b(?:quizas|tal vez|creo|podria|si encuentro|no encontre|no recogi|no tengo|no prepare|no registre)\b/.test(m))return ayuda('Para registrar necesito una cantidad física confirmada. Si encontraste cero en total, indica «total 0 cajas»; si no encontraste más, escribe «0 adicionales».');
  if(/[-+.,]\d+\b/.test(limpio)&&!/\d+,\s/.test(limpio))return ayuda('Indica cantidades enteras de cajas.');
  if(encontrados.length>1){
    if(!verbo&&!/\bcajas?\b/.test(m))return ayuda('¿Cuántas cajas encontraste de cada producto?');
    if(/\b(?:restantes|adicionales|otras|otros|mas)\b/.test(m))return ayuda('Para varios productos, indica el total físico de cada uno.');
    const partes=limpio.split(/\s+(?:y|e)\s+|[,;]\s*/);
    const items=[];
    for(const parte of partes){
      const productos=Object.keys(aliases).filter(id=>aliases[id].test(parte));
      const nums=[...parte.matchAll(/\b\d+\b/g)].map(x=>Number(x[0]));
      if(productos.length!==1||nums.length!==1||!Number.isSafeInteger(nums[0])||items.some(x=>x.producto===productos[0]))return ayuda('No pude asociar todas las cantidades. Indica, por ejemplo, 50 cajas de evaporada y 20 de fresca.');
      items.push({producto:productos[0],cajas:nums[0],...(nums[0]===0&&/\btotal\b/.test(parte)?{cero_explicito:true}:{})});
    }
    return items.length===encontrados.length?{tipo:'cantidades',items}:ayuda('Necesito la cantidad de cada producto.');
  }
  if(verbo||/^(?:y\s+)?\d+\s*(?:cajas?\b|$)/.test(m)){
    const restantes=/\b(?:restante[s]?|faltante[s]?)\b/.test(m)&&!/\b(?:solo|faltan)\b/.test(m);
    if(/\b(otra[s]?|otro[s]?|adicional(?:es)?|mas|suma|sumar)\b/.test(m)&&!restantes&&/\d/.test(m))return ayuda('Para no contar cajas dos veces, dime el total acumulado o confirma cuántas cajas restantes encontraste.');
    const cajasExp=[...limpio.matchAll(/(\d+)\s*cajas?\b/g)];
    const nums=[...limpio.matchAll(/\b\d+\b/g)].map(x=>Number(x[0]));
    let cajas=cajasExp.length===1?Number(cajasExp[0][1]):cajasExp.length===0&&nums.length===1?nums[0]:null;
    if(cajas===null||!Number.isSafeInteger(cajas)||cajas<0)return ayuda(producto?'¿Cuántas cajas de '+nombresAlmacen[producto]+' encontraste?':'¿Cuántas cajas encontraste y de qué producto?');
    if(nums.length>1&&!/\bde las \d+ (?:solicitadas|pedidas|asignadas)\b/.test(m))return ayuda('Confirma una sola cantidad física por producto.');
    if(!producto)return ayuda('¿De qué producto son las '+cajas+' cajas?');
    return restantes?{tipo:'restantes',producto,cajas}:{tipo:'cantidad',producto,cajas};
  }
  return ayuda('Sigamos con el picking. Dime cuántas cajas encontraste o consulta la ubicación de un producto.');
}
// Borradores persistidos en bitácora; la preparación definitiva sigue en preparaciones.
export function borradorPicking(rec){
  const anterior=[...(rec.bitacora||[])].reverse().find(e=>e.detalle?.tipo==='PICKING_BORRADOR'||e.detalle?.tipo==='PICKING_CERRADO'||Array.isArray(e.detalle?.preparado));
  const lineas=rec.lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.preparado||0),reportado:Number(l.preparado||0)>=Number(l.pedido)||(rec.tramo_picking?.lineas.some(x=>x.id_producto===l.id_producto&&x.cajas===Number(l.despachado||0))&&Number(l.preparado||0)===Number(l.despachado||0))}));
  if(anterior?.detalle?.tipo==='PICKING_BORRADOR'){
    const prev=anterior.detalle.lineas||[];
    return lineas.map(l=>prev.find(p=>p.id_producto===l.id_producto)||l);
  }
  return lineas;
}
export function capacidadPicking(rec,id){
  const linea=rec.lineas.find(l=>l.id_producto===id);
  const lotes=(rec.lotes||[]).filter(l=>l.id_producto===id&&l.calidad==='LIBERADO'&&l.fecha_vencimiento>rec.hoy);
  const fecha=rec.reloj_simulado||Array.isArray(rec.inventario)?rec.hoy:(rec.tramo_picking?.fecha||rec.hoy);
  const prod=(Array.isArray(rec.inventario)?[]:rec.produccion||[]).filter(p=>p.id_producto===id&&p.estado==='LIBERADA'&&(p.fecha_liberacion||p.fecha_disponibilidad)<=fecha);
  return Math.min(Number(linea?.pedido||0),Number(linea?.despachado||0)+[...lotes,...prod].reduce((t,l)=>t+Number(l.cajas),0));
}

// Prioridad de recorrido: zona seca A, B, luego zona fría C.
export function guiaPicking(rec,borrador=borradorPicking(rec)){
  if(rec.carga_pendiente)return {producto:null,texto:'La preparación ya está confirmada. Si revisaste el embalaje, pulsa la acción principal para continuar.'};
  if(rec.cifras.despachado>=rec.cifras.pedido)return {producto:null,texto:'Este pedido ya salió del almacén. Consulta el seguimiento de transporte.'};
  const meta=id=>rec.tramo_picking?.lineas.find(x=>x.id_producto===id)?.cajas??rec.lineas.find(x=>x.id_producto===id).pedido;
  const pendientes=borrador.filter(l=>!l.reportado||l.cajas<meta(l.id_producto)).sort((a,b)=>a.id_producto.localeCompare(b.id_producto));
  const l=pendientes.find(x=>!x.reportado)||pendientes[0];
  if(!l)return {producto:null,texto:'Todas las cantidades del tramo acordado están reportadas. Revisa el embalaje y pulsa «Confirmar preparación y embalaje». La guía y el transporte se coordinarán automáticamente.'};
  const p=rec.lineas.find(x=>x.id_producto===l.id_producto);
  const faltan=Math.max(0,meta(l.id_producto)-l.cajas);
  const lotes=rec.lotes.filter(x=>x.id_producto===l.id_producto&&x.calidad==='LIBERADO'&&x.fecha_vencimiento>rec.hoy);
  // La guía descuenta lo ya reportado de las fuentes reservadas en el mismo orden FEFO.
  let recogido=Math.max(0,l.cajas-Number(p.despachado||0));
  const pendientesLote=lotes.map(x=>{const usado=Math.min(recogido,Number(x.cajas));recogido-=usado;return {...x,cajas:Number(x.cajas)-usado};}).filter(x=>x.cajas>0);
  const lugares=pendientesLote.map(x=>(x.ubicacion_demo?'zona '+x.ubicacion_demo[0]+', ubicación '+x.ubicacion_demo:x.almacen+' (posición pendiente)')+' · lote '+x.id_lote+' · '+x.cajas+' cajas reservadas · vence '+x.fecha_vencimiento);
  for(const a of (rec.produccion||[]).filter(a=>a.id_producto===l.id_producto&&a.estado==='LIBERADA')){
    if((a.fecha_liberacion||a.fecha_disponibilidad)<=rec.hoy)lugares.push(a.id_plan+' · '+a.cajas+' cajas liberadas; incorporar al inventario si aún no tienen ubicación');
    else lugares.push(a.id_plan+' · '+a.cajas+' cajas disponibles desde '+(a.fecha_liberacion||a.fecha_disponibilidad));
  }
  return {producto:l.id_producto,texto:'Siguiente tarea: '+(l.reportado?'completar ':'recoger ')+faltan+' cajas de '+nombresAlmacen[l.id_producto]+'. '+(lugares.length?'Dirígete a '+lugares.join('; ')+'.':'No hay un lote reservado vigente con ubicación confirmada. Revisa la disponibilidad con Calidad o el supervisor.')+' Dime cuántas cajas encontraste.'};
}


// La bitácora es append-only: una revisión referencia la incidencia original.
export function incidenciasPicking(bitacora=[]){
 const revisadas=new Set(bitacora.filter(b=>b.detalle?.tipo==='PICKING_INCIDENCIA_REVISADA').map(b=>b.detalle.id_incidencia));
 return bitacora.filter(b=>b.detalle?.tipo==='PICKING_INCIDENCIA').map(b=>({id:b.id,producto:b.detalle.producto,descripcion:b.detalle.descripcion,fecha:b.fecha_sim,estado:revisadas.has(b.id)?'REVISADA':'PENDIENTE'}));
}
