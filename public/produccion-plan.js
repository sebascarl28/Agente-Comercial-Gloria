// Parámetros de producción, mantenimiento y Calidad del SIE Gloria (escenario académico, no datos oficiales de Gloria).
// Módulo puro, compartido por el servidor (planificación comercial) y la interfaz (vista en vivo).
// Horas locales de Lima en texto 'YYYY-MM-DDTHH:MM:SS' (sin zona), para no depender del huso del servidor.

// Ruta de cada línea: [código, máquina, desfase de ingreso D (min), tránsito P (min)].
// Hora de ingreso = T0 + D; última salida = T0 + D + P + Q/R. Duración de OP = tránsito acumulado + Q/R.
export const LINEAS_OP={
  'PRD-003':{cod:'FRE',linea:'LP-01',nombre:'Leche fresca',min:40,std:50,max:60,R:10,transito:25,recepcion:12,calidad_h:24,almacen:'Refrigerado',
    maquinas:[['FRE-01','Estandarizadora',0,2],['FRE-02','Precalentador',2,1],['FRE-03','Homogeneizador',3,2],['FRE-04','Pasteurizador HTST',5,3],['FRE-05','Enfriador',8,3],
      ['FRE-06','Tanque pulmón frío',11,5],['FRE-07','Llenadora higiénica',16,3],['FRE-08','Selladora y codificadora',19,2],['FRE-09','Encajonadora',21,2],['FRE-10','Paletizadora',23,2]]},
  'PRD-001':{cod:'UHT',linea:'LP-02',nombre:'Leche entera UHT',min:60,std:80,max:100,R:10,transito:32,recepcion:12,calidad_h:72,almacen:'Ambiente',
    maquinas:[['UHT-01','Estandarizadora',0,3],['UHT-02','Precalentador tubular',3,3],['UHT-03','Homogeneizador',6,2],['UHT-04','Esterilizador tubular UHT',8,4],['UHT-05','Enfriador',12,4],
      ['UHT-06','Tanque pulmón aséptico',16,6],['UHT-07','Llenadora aséptica',22,4],['UHT-08','Aplicadora de tapas y código',26,2],['UHT-09','Encajonadora',28,2],['UHT-10','Paletizadora',30,2]]},
  'PRD-002':{cod:'EVA',linea:'LP-03',nombre:'Leche evaporada',min:70,std:100,max:130,R:6,transito:130,recepcion:18,calidad_h:168,almacen:'Ambiente',
    maquinas:[['EVA-01','Estandarizadora',0,8],['EVA-02','Precalentador',8,12],['EVA-03','Evaporador al vacío',20,22],['EVA-04','Homogeneizador',42,5],['EVA-05','Enfriador',47,5],
      ['EVA-06','Tanque de estabilización',52,13],['EVA-07','Llenadora de latas',65,5],['EVA-08','Cerradora de latas',70,5],['EVA-09','Autoclave continuo',75,40],
      ['EVA-10','Enfriador y secador',115,8],['EVA-11','Etiquetadora y codificadora',123,3],['EVA-12','Encajonadora',126,2],['EVA-13','Paletizadora',128,2]]}
};
// Horizonte de programación y días (desde hoy) en que se fabrica cada producto. No son consecutivos ni llenan la planta.
export const HORIZONTE_DIAS=10;
export const DIAS_OP={'PRD-003':[1,3,5,7,9],'PRD-001':[2,5,8,10],'PRD-002':[4,7,10]};
// Horas de inicio candidatas: se usa la primera compatible con mantenimiento, liberación y otras OP de la línea.
export const HORAS_CANDIDATAS=['10:00','13:00','12:30','11:00','14:00','15:00','16:00','17:00','09:00','08:00','18:00','19:00','20:00'];

// Paradas técnicas internas de cada línea (nunca entre líneas): setup por cambio de formato de envase y CIP por fin de ciclo sanitario.
// Rangos en minutos [mín, máx]. Referencia de datos; aún no se insertan como bloques en el calendario de OP.
export const PARADAS_LINEA={
  'PRD-003':{setup_min:[30,150],cip_min:[60,240]},
  'PRD-001':{setup_min:[30,150],cip_min:[60,240]},
  'PRD-002':{setup_min:[30,150],cip_min:[60,240]}
};
// Único equipo compartido antes de las tres líneas: zona de silos de leche cruda (MP-*).
export const SILOS_COMPARTIDOS=[['MP-01','Bomba sanitaria de descarga'],['MP-03','Clarificadora centrífuga'],['MP-05','Silos de leche cruda'],['MP-05-R','Refrigeración de silos'],['MP-07','Estación CIP de silos']];
// Eventos de mantenimiento reservados para el WMS (no son OT de planta PM).
export const EVENTOS_WMS={
  MONTACARGAS:{tipo:'MANTENIMIENTO_RECARGA_MONTACARGAS',efecto:'Reduce temporalmente los montacargas disponibles',campos:['id_montacargas','inicio','fin','motivo']},
  CAMARA_FRIA:{tipo:'ALERTA_CAMARA_FRIA',umbral_c:6,efecto:'Si temperatura > 6 °C: bloqueo preventivo de lotes PRD-003 (leche fresca)',campos:['id_camara','temperatura_c','fecha_hora','estado']}
};

// Mantenimiento de planta (PM): solo máquinas de las tres líneas y zona de silos. Transporte (Raciemsa/terceros) y almacén no entran aquí. [día (1=lunes … 5=viernes), hora, código, equipo, tipo, MTTO o inspección (min), liberación (min)]
export const MTTO_SEMANAL=[
  [1,'06:00','FRE-07','Llenadora higiénica','Preventivo',60,75],
  [2,'06:00','MP-03','Clarificadora','Por condición',20,0],
  [2,'06:30','EVA-07','Llenadora de latas','Preventivo',60,90],
  [3,'06:00','UHT-07','Llenadora aséptica','Preventivo',90,180],
  [4,'06:00','EVA-08','Cerradora de latas','Preventivo',60,45],
  [4,'08:00','FRE-06','Refrigeración del tanque frío','Por condición',15,0],
  [5,'06:00','UHT-06','Tanque pulmón aséptico','Por condición',20,0],
  [5,'07:00','EVA-04','Homogeneizador de evaporada','Por condición',20,0]
];
// [semana del mes (n-ésima ocurrencia del día), día, código, equipo, hora, MTTO (min), liberación (min), tipo]
export const MTTO_MENSUAL=[
  [1,2,'MP-01','Bomba sanitaria','10:00',60,30,'Preventivo'],
  [1,4,'UHT-03','Homogeneizador UHT','07:00',120,120,'Preventivo'],
  [1,5,'FRE-09','Encajonadora de fresca','07:00',45,15,'Preventivo'],
  [2,2,'FRE-04','Pasteurizador HTST','07:00',90,120,'Preventivo'],
  [2,4,'EVA-03','Evaporador al vacío','06:00',150,210,'Preventivo'],
  [3,2,'FRE-03','Homogeneizador de fresca','07:00',120,120,'Preventivo'],
  [3,4,'UHT-04','Esterilizador tubular UHT','06:00',150,180,'Preventivo'],
  [3,5,'EVA-11','Etiquetadora','07:00',45,15,'Preventivo'],
  [4,2,'EVA-09','Autoclave continuo','06:00',180,90,'Preventivo'],
  [4,3,'UHT-08','Aplicadora de tapas','11:00',45,30,'Preventivo'],
  [4,4,'MP-07','Estación CIP','10:00',90,45,'Preventivo'],
  [4,5,'MP-05-R','Refrigeración de silos','07:00',120,30,'Preventivo']
];

// ---------- fechas y horas (minutos desde época, sin zona) ----------
export const aMin=iso=>Date.parse(String(iso).slice(0,19)+'Z')/60000;
export const deMin=m=>new Date(Math.round(m*60)*1000).toISOString().slice(0,19);
export const sumarDiasISO=(iso,d)=>{const x=new Date(String(iso).slice(0,10)+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+d);return x.toISOString().slice(0,10);};
const diaSemana=iso=>new Date(String(iso).slice(0,10)+'T12:00:00Z').getUTCDay();
const ocurrencia=iso=>Math.ceil(Number(String(iso).slice(8,10))/7);
export const horaDe=iso=>String(iso).slice(11,16);

// ---------- mantenimiento ----------
function evento(fecha,hora,codigo,equipo,tipo,mtto,lib,frecuencia){
  const ini=aMin(`${fecha}T${hora}:00`);
  return {id:`OT-${codigo}-${fecha}-${hora.replace(':','')}`,codigo,equipo,tipo,frecuencia,fecha,inicio:deMin(ini),fin_tecnico:deMin(ini+mtto),disponible:deMin(ini+mtto+lib),mtto_min:mtto,liberacion_min:lib};
}
// Las inspecciones por condición no tienen un día fijo: rotan entre martes, miércoles y viernes según la semana del año
// (variables técnicas: horas acumuladas, vibración, temperatura). El preventivo sí mantiene su día fijo.
// Semanas de lunes a domingo, contadas desde un lunes fijo (5/1/1970): todos los días de una semana tienen el mismo número.
export const semanaDelAnio=iso=>{const d=new Date(String(iso).slice(0,10)+'T12:00:00Z');const dias=Math.floor((d-Date.UTC(1970,0,5,12))/864e5);return Math.floor(dias/7);};
export function diaSemanal(s,fecha){
  if(s[4]!=='Por condición')return s[0];
  const rot=[2,3,5],k=(rot.indexOf(s[0])>=0?rot.indexOf(s[0]):0)+semanaDelAnio(fecha);
  return rot[((k%3)+3)%3];
}
// OT de mantenimiento entre dos fechas (inclusive). Deterministas: abrir la app no crea OT nuevas ni duplicadas.
export function mantenimientos(desde,hasta){
  const ev=[];
  for(let f=desde;f<=hasta;f=sumarDiasISO(f,1)){
    const dia=diaSemana(f),n=ocurrencia(f);
    const mensual=MTTO_MENSUAL.filter(m=>m[0]===n&&m[1]===dia);
    for(const m of mensual)ev.push(evento(f,m[4],m[2],m[3],m[7],m[5],m[6],'Mensual'));
    // Si el mismo equipo tiene su mensual ese día, el mensual incorpora el semanal (alcance compatible).
    for(const s of MTTO_SEMANAL.filter(s=>diaSemanal(s,f)===dia&&!mensual.some(m=>m[2]===s[2])))ev.push(evento(f,s[1],s[2],s[3],s[4],s[5],s[6],s[4]==='Por condición'?'Semanal (por condición)':'Semanal'));
  }
  return ev.sort((a,b)=>a.inicio.localeCompare(b.inicio));
}

// ---------- OP: tiempos por máquina ----------
export const duracionOP=(producto,cajas)=>{const c=LINEAS_OP[producto];return c.transito+Number(cajas)/c.R;};
export function detalleMaquinas(producto,cajas,inicio){
  const c=LINEAS_OP[producto],t0=aMin(inicio),flujo=Number(cajas)/c.R;
  return c.maquinas.map(([codigo,nombre,D,P])=>({codigo,nombre,ingreso:deMin(t0+D),primera_salida:deMin(t0+D+P),ultima_salida:deMin(t0+D+P+flujo),ventana_min:P+flujo}));
}
// Fin de fabricación, recepción WMS (cuarentena) y disponible estimado tras Calidad.
export function tiemposOP(producto,cajas,inicio){
  const c=LINEAS_OP[producto],t0=aMin(inicio),fin=t0+duracionOP(producto,cajas);
  // 1 OP completada = 1 lote único.
  return {inicio:deMin(t0),fin:deMin(fin),recepcion_fin:deMin(fin+c.recepcion),disponible:deMin(fin+c.recepcion+c.calidad_h*60)};
}
const solapa=(a1,a2,b1,b2)=>a1<b2&&b1<a2;
// ¿La OP choca con un mantenimiento (hasta su liberación) de alguna máquina de su ruta, o con otra OP de la misma línea?
export function conflictos(producto,cajas,inicio,ops=[],excluir=null){
  const maq=detalleMaquinas(producto,cajas,inicio),dia=String(inicio).slice(0,10);
  const ev=mantenimientos(sumarDiasISO(dia,-1),sumarDiasISO(dia,1));
  const choques=[];
  for(const m of maq)for(const e of ev)if(e.codigo===m.codigo&&solapa(aMin(m.ingreso),aMin(m.ultima_salida),aMin(e.inicio),aMin(e.disponible)))choques.push({tipo:'MANTENIMIENTO',maquina:m.codigo,ot:e.id});
  const t=tiemposOP(producto,cajas,inicio);
  for(const o of ops)if(o.id_plan!==excluir&&o.id_producto===producto&&o.inicio&&!String(o.id_plan).startsWith('INSP-')&&solapa(aMin(t.inicio),aMin(t.fin),aMin(o.inicio),aMin(o.fin||tiemposOP(producto,o.cajas,o.inicio).fin)))choques.push({tipo:'OP',id_plan:o.id_plan});
  return choques;
}
// Primer horario compatible del día para la OP. Devuelve null si el día no tiene hueco.
export function horarioEnDia(producto,cajas,fecha,ops=[],{excluir=null,desde=null}={}){
  for(const h of HORAS_CANDIDATAS){
    const inicio=`${fecha}T${h}:00`;
    if(desde&&inicio<desde)continue;
    if(!conflictos(producto,cajas,inicio,ops,excluir).length)return {...tiemposOP(producto,cajas,inicio),fecha};
  }
  return null;
}
// Horario compatible más cercano a una hora objetivo (busca a ±5 min hasta 3 h), sin salir de ese día.
export function horarioCerca(producto,cajas,objetivo,ops=[]){
  const dia=String(objetivo).slice(0,10),base=Math.round(aMin(objetivo)/5)*5;
  for(let k=0;k<=36;k++)for(const sig of k?[1,-1]:[1]){
    const inicio=deMin(base+sig*k*5);
    if(inicio.slice(0,10)!==dia||tiemposOP(producto,cajas,inicio).fin.slice(0,10)!==dia)continue;
    if(!conflictos(producto,cajas,inicio,ops).length)return {...tiemposOP(producto,cajas,inicio),fecha:dia};
  }
  return null;
}
// Estado de una OP según el reloj operativo (fecha y hora actuales).
export function estadoOP(op,ahora){
  const t=aMin(ahora),ini=aMin(op.inicio),fin=aMin(op.fin),rec=aMin(op.recepcion_fin||op.fin),disp=aMin(op.disponible||op.disponible_estimado);
  if(t<ini)return {fase:'PROGRAMADA',texto:'Programada',pct:0,fabricadas:0};
  if(t<fin){const pct=(t-ini)/(fin-ini);const c=LINEAS_OP[op.id_producto];
    // Cajas que ya salieron de la paletizadora: desde T0 + tránsito, a R cajas/min.
    const fab=Math.max(0,Math.min(Number(op.cajas),Math.floor((t-ini-c.transito)*c.R)));
    return {fase:'EN_PROCESO',texto:'En proceso',pct,fabricadas:fab};}
  if(t<rec)return {fase:'RECEPCION',texto:'Recepción WMS',pct:1,fabricadas:Number(op.cajas)};
  if(t<disp)return {fase:'CUARENTENA',texto:'Cuarentena · Calidad',pct:1,fabricadas:Number(op.cajas),pct_calidad:(t-rec)/(disp-rec)};
  return {fase:'DISPONIBLE',texto:'Liberable por Calidad',pct:1,fabricadas:Number(op.cajas),pct_calidad:1};
}
export function estadoOT(ot,ahora){
  const t=aMin(ahora);
  if(t<aMin(ot.inicio))return {fase:'PROGRAMADA',texto:'Programada'};
  if(t<aMin(ot.fin_tecnico))return {fase:'EJECUCION',texto:ot.tipo==='Por condición'?'Inspección en curso':'Mantenimiento en curso'};
  if(t<aMin(ot.disponible))return {fase:'LIBERACION',texto:'Liberación posterior'};
  return {fase:'DISPONIBLE',texto:ot.tipo==='Por condición'?'Inspección conforme · disponible':'Ejecutada · disponible'};
}

// Hora actual de Lima 'YYYY-MM-DDTHH:MM:SS' (para registrar la emisión de una OP).
export function ahoraLima(){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour==='24'?'00':p.hour}:${p.minute}:${p.second}`;
}
