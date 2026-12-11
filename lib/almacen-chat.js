// Intérprete acotado de lenguaje natural. No usa LLM ni inventa operaciones.
export const nombresAlmacen={'PRD-001':'leche UHT','PRD-002':'leche evaporada','PRD-003':'leche fresca'};
const aliases={'PRD-001':/\b(uht|entera|prd-001)\b/,'PRD-002':/\b(evaporad[ao]|evap|prd-002)\b/,'PRD-003':/\b(fresca|prd-003)\b/};
export const ubicacionDemo=id=>({'LOT-UHT-01':'A-01-01','LOT-UHT-02':'A-02-01','LOT-EVA-01':'B-01-01','LOT-FRE-01':'C-01-01'})[id]||null;
const normal=m=>String(m||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
export function interpretarAlmacen(texto,ids,contexto){
  const m=normal(texto);
  const encontrados=Object.keys(aliases).filter(id=>aliases[id].test(m));
  const producto=encontrados.length===1?encontrados[0]:encontrados.length===0&&ids.includes(contexto)?contexto:null;
  if(encontrados.length>1)return {tipo:'ayuda',mensaje:'Indica un producto por mensaje para evitar errores de cantidades.'};
  if(encontrados.length&& !ids.includes(producto))return {tipo:'ayuda',mensaje:'Ese producto no pertenece al pedido.'};
  if(/\b(no|aun no|todavia no|sin)\s+(?:confirm|cerr|termin|finaliz)/.test(m)||/\b(no confirme|no registrar)\b/.test(m))return {tipo:'ayuda',mensaje:'No he confirmado el picking. Puedes seguir registrando cantidades.'};
  if(/^(?:confirmar|confirmo|confirma)\s+(?:el\s+)?picking[.!]?$/.test(m))return {tipo:'cerrar'};
  if(/\b(termine|finalice|listo|acabe|completado|cerrar)\b/.test(m)&&!/\d/.test(m)&&!/\b(lote|alternativ|ubicacion)\b/.test(m))return {tipo:'resumen',cierre:true};
  if(/\b(otra[s]?|otro[s]?|adicional(?:es)?|mas|suma|sumar)\b/.test(m)&&/\d+\s*(?:cajas?)\b/.test(m))return {tipo:'ayuda',producto,mensaje:'Para evitar duplicados, escribe el total acumulado del producto, por ejemplo: tengo 60 cajas de evaporada en total.'};
  if(/\b(alternativ[oa]s?|otro lote|otros lotes|otro stock)\b/.test(m))return producto?{tipo:'alternativas',producto}:{tipo:'ayuda',mensaje:'¿De qué producto necesitas un lote alternativo?'};
  if(/\b(donde|ubicacion|ubicaciones|pasillo|estanteria|buscar|lotes?)\b/.test(m)&&!/\b(encontre|recogi|prepare|tengo|registre|faltan)\b/.test(m))return {tipo:'ubicacion',producto};
  if(/\b(avance|resumen|pendiente[s]?|cuanto falta|que falta|pedido|picking)\b/.test(m)&&!/\d/.test(m))return {tipo:'resumen'};
  if(/\b(encontre|recogi|prepare|tengo|registre|registrar|confirmo|hay|total)\b/.test(m)){
    if(/[?¿]/.test(m)||/\b(?:no|quizas|tal vez|creo|podria|si encuentro)\b/.test(m))return {tipo:'ayuda',producto,mensaje:'Para registrar, confirma una cantidad física con certeza. Si no encontraste ninguna, indica 0 cajas.'};
    const limpio=m.replace(/prd-\d{3}/g,'');
    const cantidades=[...limpio.matchAll(/(\d+)\s*cajas?\b/g)];
    if(cantidades.length!==1||/[-+.,]\d+\s*cajas?\b/.test(limpio))return {tipo:'ayuda',producto,mensaje:'Indica una cantidad entera de cajas y un producto, por ejemplo: encontré 50 cajas de evaporada.'};
    if(!producto)return {tipo:'ayuda',mensaje:'¿De qué producto son esas cajas? Indica UHT, evaporada o fresca.'};
    const cajas=Number(cantidades[0][1]);
    if(!Number.isSafeInteger(cajas))return {tipo:'ayuda',producto,mensaje:'Cantidad inválida.'};
    return {tipo:'cantidad',producto,cajas};
  }
  return {tipo:'ayuda',producto,mensaje:'Puedo indicar ubicaciones y lotes, buscar alternativas, registrar cantidades físicas y mostrar el avance. Ejemplo: ¿Dónde está la evaporada?'};
}
// Borradores persistidos en bitácora; la preparación definitiva sigue en preparaciones.
export function borradorPicking(rec){
  const anterior=[...(rec.bitacora||[])].reverse().find(e=>e.detalle?.tipo==='PICKING_BORRADOR'||e.detalle?.tipo==='PICKING_CERRADO'||Array.isArray(e.detalle?.preparado));
  const lineas=rec.lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.preparado||0),reportado:Number(l.preparado||0)>=Number(l.pedido)}));
  if(anterior?.detalle?.tipo==='PICKING_BORRADOR'){
    const prev=anterior.detalle.lineas||[];
    return lineas.map(l=>prev.find(p=>p.id_producto===l.id_producto)||l);
  }
  return lineas;
}
export function capacidadPicking(rec,id){
  const linea=rec.lineas.find(l=>l.id_producto===id);
  const lotes=(rec.lotes||[]).filter(l=>l.id_producto===id&&l.calidad==='LIBERADO'&&l.fecha_vencimiento>rec.hoy);
  const prod=(rec.produccion||[]).filter(p=>p.id_producto===id&&p.estado==='LIBERADA'&&p.fecha_disponibilidad<=rec.hoy);
  return Math.min(Number(linea?.pedido||0),Number(linea?.despachado||0)+[...lotes,...prod].reduce((t,l)=>t+Number(l.cajas),0));
}
