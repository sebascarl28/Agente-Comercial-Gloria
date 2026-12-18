// Planificación de transporte (TMS simulado): carga estimada, vehículo, ruta y ventana horaria. Funciones puras, sin base de datos ni IA.
// ATENCIÓN: los valores de este archivo son SUPUESTOS SINTÉTICOS de demostración, no datos reales de Gloria (peso y volumen por caja,
// flota, distancia y tiempos). Se declaran en CASO_EXAMEN_ALAMEDA.md (sección 7). No hay GPS, transportistas ni rutas reales.
export const PESO_CAJA_KG=12;        // peso aproximado de una caja de leche (supuesto)
export const VOLUMEN_CAJA_M3=0.04;   // volumen aproximado de una caja (supuesto)
export const FLOTA=[
  {id:'VEH-01',tipo:'Camión pequeño (3 t)',capacidad_kg:3000,capacidad_m3:14,conductor:'Conductor A'},
  {id:'VEH-02',tipo:'Camión mediano (8 t)',capacidad_kg:8000,capacidad_m3:32,conductor:'Conductor B'},
  {id:'VEH-03',tipo:'Camión grande (15 t)',capacidad_kg:15000,capacidad_m3:55,conductor:'Conductor C'}
];
export const VENTANAS=['08:00–12:00','12:00–16:00'];
const redondear=n=>Math.round((n+Number.EPSILON)*100)/100;

// Peso y volumen estimados de una lista de líneas [{cajas}].
export function cargaDe(lineas){
  const cajas=(lineas||[]).reduce((t,l)=>t+Number(l.cajas),0);
  return {cajas,peso_kg:redondear(cajas*PESO_CAJA_KG),volumen_m3:redondear(cajas*VOLUMEN_CAJA_M3)};
}
// El vehículo más pequeño de la flota en el que cabe la carga; null si no cabe en ninguno.
export function vehiculoSugerido(carga){
  return FLOTA.find(v=>carga.peso_kg<=v.capacidad_kg&&carga.volumen_m3<=v.capacidad_m3)||null;
}
// Control del TMS: la carga no puede exceder la capacidad del vehículo elegido (peso ni volumen).
export function validarCarga(carga,vehiculo){
  if(!vehiculo)throw new Error('Vehículo no encontrado en la flota.');
  if(carga.peso_kg>vehiculo.capacidad_kg)throw new Error(`La carga (${carga.peso_kg} kg) excede la capacidad del ${vehiculo.tipo} (${vehiculo.capacidad_kg} kg). Elige un vehículo mayor.`);
  if(carga.volumen_m3>vehiculo.capacidad_m3)throw new Error(`El volumen de la carga (${carga.volumen_m3} m³) excede la capacidad del ${vehiculo.tipo} (${vehiculo.capacidad_m3} m³). Elige un vehículo mayor.`);
  return true;
}
// Ruta simulada del almacén al cliente (distancia y tiempo fijos de demostración).
export function rutaPara(destino){
  return {origen:'Almacén Gloria',destino:destino||'Dirección de entrega del pedido',distancia_km:18,tiempo_min:55};
}


// Ventana de entrega: la fija el CLIENTE (la dice al Agente Comercial al aceptar la fecha). Si no la dijo, Transporte usa una de VENTANAS.
export const SALIDA_MINIMA='06:00';   // supuesto: el almacén no despacha antes de esta hora
const HORA=/^([01]\d|2[0-3]):[0-5]\d$/;
const aMin=h=>{const [a,b]=h.split(':').map(Number);return 60*a+b;};
const aHora=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
/** «09:00–13:00» (o con guion) → {desde,hasta}; null si no es una ventana bien formada. */
export function leerVentana(v){
  const m=String(v||'').match(/^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/);
  return m&&HORA.test(m[1])&&HORA.test(m[2])&&aMin(m[2])>aMin(m[1])?{desde:m[1],hasta:m[2]}:null;
}
export const ventanaValida=v=>VENTANAS.includes(v)||!!leerVentana(v);
/** La ventana que el cliente confirmó para este pedido, en el formato de Transporte; null si no la dijo. */
export function ventanaDePedido(pedido){
  const c=pedido?.cliente||{};
  return c.ventana_desde&&c.ventana_hasta?`${c.ventana_desde}–${c.ventana_hasta}`:null;
}
// Horario de planificación, no posición ni hora GPS. La duración es un supuesto del caso.
// Con ventana del cliente, la salida se programa para llegar al abrir su ventana (sin salir antes de SALIDA_MINIMA).
export function planHorario(ventana,salida,duracion,{delCliente=false}={}){
  if(!ventanaValida(ventana))throw Error('Ventana horaria inválida.');
  const {desde,hasta}=leerVentana(ventana);
  const llegadaMinima=delCliente?Math.max(aMin(desde),8*60):aMin(desde);
  const hora=salida||(delCliente?aHora(Math.max(aMin(SALIDA_MINIMA),llegadaMinima-duracion)):desde);
  if(!HORA.test(hora))throw Error('Hora de salida inválida.');
  if(aMin(hora)<aMin(SALIDA_MINIMA))throw Error('La salida no puede ser antes de las 06:00.');
  const eta=aMin(hora)+duracion;
  if(eta<llegadaMinima||eta>aMin(hasta))throw Error(`La ETA prevista (${aHora(eta)}) no cumple la ventana de recepción ${desde}–${hasta}${delCliente?' que indicó el cliente: hay que coordinar otro horario con él':''}.`);
  const texto=aHora(eta);
  return {hora_salida:hora,eta_prevista:texto,eta_actual:texto,riesgo_ventana:false};
}
// Esquema orientativo por producto, no optimizador de estiba ni comprobación de ejes.
export function estibaDemo(lineas){
  const orden={'PRD-001':0,'PRD-002':1,'PRD-003':2};
  return [...lineas].sort((a,b)=>(orden[a.id_producto]??9)-(orden[b.id_producto]??9)).map((l,i)=>({id_producto:l.id_producto,cajas:l.cajas,zona:i+1}));
}

// Alternativas didácticas (no rutas viales verificadas). Evalúa la ventana antes de elegir la menor ETA.
export function elegirRutaDemo(destino,ventana,salida,delCliente=false){
 const base=rutaPara(destino);
 const candidatas=[{id:'R1',nombre:'Corredor principal',distancia_km:18,tiempo_min:55},{id:'R2',nombre:'Corredor alterno',distancia_km:16,tiempo_min:65},{id:'R3',nombre:'Vía periférica',distancia_km:23,tiempo_min:75}];
 const factibles=[];
 for(const c of candidatas){try{factibles.push({c,horario:planHorario(ventana,salida,c.tiempo_min,{delCliente})});}catch{}}
 factibles.sort((a,b)=>a.c.tiempo_min-b.c.tiempo_min||a.c.distancia_km-b.c.distancia_km);
 if(!factibles.length)planHorario(ventana,salida,base.tiempo_min,{delCliente}); // conserva mensaje de validación
 const {c,horario}=factibles[0];
 return {ruta:{...base,...c,simulada:true,alternativas:candidatas.map(a=>({...a,factible:factibles.some(b=>b.c.id===a.id)}))},horario};
}
