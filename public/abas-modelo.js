// Abastecimiento (MRP + acopio de leche cruda + compras) del SIE Gloria. Escenario académico: proveedores, coordenadas
// y precios referenciales. Módulo puro compartido por servidor y navegador. Todo se calcula con el reloj de la
// simulación: el inventario es un «libro» de movimientos con hora (inicial + recepciones + cisternas − consumo de OP),
// por eso al retroceder el reloj se ve exactamente como estaba, sin borrar nada.
import {aMin,deMin} from './produccion-plan.js?v=6';

export const INSUMOS={
  'INS-LECHE':{nombre:'Leche cruda en silos',corto:'Leche cruda',unidad:'L',proveedor:'Centros de Acopio Gloria (CAL)',precio:1.35,igv:false,inicial:56000,reorden:35000,capacidad:120000,condicion:'Liquidación quincenal (exonerado de IGV)',dias:15},
  'INS-LATA':{nombre:'Latas de hojalata y tapas 410 g',corto:'Latas 410 g',unidad:'unid',proveedor:'Planta de Envases Gloria (Huachipa)',origen:'ENV-GLO',precio:0.31,plazo_h:4,condicion:'Transferencia interna / crédito 30 días',dias:30,inicial:18000,reorden:8000,lote:15000},
  'INS-TETRA':{nombre:'Envases cartón aséptico UHT 1 L + tapa',corto:'Cartón Tetra Pak 1 L',unidad:'unid',proveedor:'Tetra Pak Perú S.A. (Ate, Lima)',origen:'TPK-ATE',precio:0.42,plazo_h:12,condicion:'Crédito 45 días',dias:45,inicial:12000,reorden:5000,lote:10000},
  'INS-HDPE':{nombre:'Botellas HDPE leche fresca 1 L',corto:'Botellas HDPE 1 L',unidad:'unid',proveedor:'San Miguel Industrias (Lima)',origen:'SMI-LIM',precio:0.28,plazo_h:8,condicion:'Crédito 30 días',dias:30,inicial:8000,reorden:3500,lote:8000},
  'INS-CAJA':{nombre:'Cajas corrugadas y etiquetas',corto:'Cajas corrugadas',unidad:'unid',proveedor:'Trupal S.A. (Huachipa, Grupo Gloria)',origen:'TRU-HUA',precio:1.15,plazo_h:6,condicion:'Crédito 30 días',dias:30,inicial:4500,reorden:1500,lote:5000},
  'INS-ADIT':{nombre:'Kit vitaminas A/D, estabilizantes y químicos CIP',corto:'Vitaminas y químicos',unidad:'kits',proveedor:'Brenntag Perú S.A.C. (Callao)',origen:'BRE-CAL',precio:0.18,plazo_h:10,condicion:'Contado / adelanto 50 %',dias:0,adelanto:0.5,inicial:4000,reorden:1200,lote:4000}
};
export const ENVASES=['INS-LATA','INS-TETRA','INS-HDPE','INS-CAJA','INS-ADIT'];
// Receta por caja fabricada (incluye merma técnica).
export const BOM_ABAS={
  'PRD-003':{'INS-LECHE':12.2,'INS-HDPE':12,'INS-CAJA':1,'INS-ADIT':1},
  'PRD-001':{'INS-LECHE':12.3,'INS-TETRA':12,'INS-CAJA':1,'INS-ADIT':1},
  'PRD-002':{'INS-LECHE':41.0,'INS-LATA':48,'INS-CAJA':1,'INS-ADIT':1}
};
// Las demás líneas de Planta Huachipa también procesan leche cruda (supuesto académico, continuo 24 h).
export const CONSUMO_PLANTA_L_H=4000;
// Ritmo efectivo de las otras líneas sobre los silos (la planta lo ajusta al acopio del día: el nivel sube y baja, no se vacía ni se llena).
export const CONSUMO_INV_L_H=4450;
export const SILOS=[['MP-01',30000],['MP-03',30000],['MP-05',30000],['MP-07',30000]];
export const PLANTA_HUACHIPA={nombre:'Planta Huachipa',dir:'Av. La Capitana 190, Lurigancho-Chosica, Lima',lat:-12.0053247,lng:-76.9062706};
export const CENTRO_MAPA={lat:-12.0125,lng:-76.9122,zoom:10};
// Red nacional de centros de acopio (CAL). Solo los que abastecen a Huachipa envían cisternas a esta planta.
export const EQUIPOS_CAL=['Tanque isotérmico de enfriamiento (4 °C)','Enfriador de placas','Grupo electrógeno','Sistema de lavado CIP de recepción'];
export const CALS=[
  {id:'CAL-LUR',nombre:'CAL Lurín',dir:'Antigua Panamericana Sur Km 35.5, Lurín, Lima',lat:-12.2736,lng:-76.8689,km:48,min:70,litros:20000,planta:'Planta Huachipa (Lima)',huachipa:true},
  {id:'CAL-HUA',nombre:'CAL Huaura / Huacho',dir:'Carretera Panamericana Norte Km 148, Huaura, Lima',lat:-11.0715,lng:-77.5985,km:165,min:160,litros:28000,planta:'Planta Huachipa (Lima)',huachipa:true},
  {id:'CAL-CAN',nombre:'CAL Cañete',dir:'Carretera Panamericana Sur Km 144, San Vicente de Cañete, Lima',lat:-13.0751,lng:-76.3835,km:155,min:145,litros:28000,planta:'Planta Huachipa (Lima)',huachipa:true},
  {id:'CAL-SUPE',nombre:'CAL Supe / Barranca',dir:'Carretera Panamericana Norte Km 188, Supe, Barranca, Lima',lat:-10.7975,lng:-77.7422,km:195,min:190,litros:28000,planta:'Planta Huachipa (Lima)',huachipa:true},
  {id:'CAL-TRU',nombre:'Planta Concentradora Trujillo',dir:'Carretera Panamericana Norte Km 558, Moche, Trujillo, La Libertad',lat:-8.1585,lng:-79.0152,km:565,min:510,litros:32000,planta:'Planta Trujillo (envía leche concentrada a Huachipa)',huachipa:true},
  {id:'CAL-MAJ',nombre:'CAL Majes (El Pedregal)',dir:'Carretera Panamericana Sur Km 921, Irrigación Majes, Caylloma, Arequipa',lat:-16.3578,lng:-72.1895,planta:'Planta Arequipa',huachipa:false},
  {id:'CAL-CAJ',nombre:'CAL Cajamarca (Baños del Inca)',dir:'Carretera a Baños del Inca Km 4.5, Cajamarca',lat:-7.1638,lng:-78.4725,planta:'Planta Cajamarca / Trujillo',huachipa:false}
];
export const CALS_HUACHIPA=CALS.filter(c=>c.huachipa);
// Origen de los camiones de proveedores (coordenadas referenciales) y tiempo de viaje a Huachipa.
export const PROVEEDORES={
  'TPK-ATE':{nombre:'Tetra Pak Perú S.A.',lugar:'Ate, Lima',lat:-12.0469,lng:-76.9336,min:30,insumo:'INS-TETRA'},
  'TRU-HUA':{nombre:'Trupal S.A.',lugar:'Huachipa, Lurigancho',lat:-12.0157,lng:-76.9381,min:15,insumo:'INS-CAJA'},
  'SMI-LIM':{nombre:'San Miguel Industrias',lugar:'Cercado de Lima',lat:-12.0496,lng:-77.0711,min:55,insumo:'INS-HDPE'},
  'BRE-CAL':{nombre:'Brenntag Perú S.A.C.',lugar:'Callao',lat:-12.0563,lng:-77.1180,min:75,insumo:'INS-ADIT'},
  'ENV-GLO':{nombre:'Planta de Envases Gloria',lugar:'Huachipa (interna)',lat:-12.0034,lng:-76.9010,min:10,insumo:'INS-LATA'}
};
// Programa diario. Cisternas 24/7; proveedores externos L-V 07:00–18:00, sábado 07:00–13:00, domingo cerrado.
export const PROGRAMA_CISTERNAS=[['06:30','CAL-LUR'],['09:30','CAL-HUA'],['13:30','CAL-CAN'],['18:30','CAL-TRU']];
export const PROGRAMA_PROVEEDORES={lv:[['08:00','TPK-ATE',6000],['10:30','TRU-HUA',2500],['13:30','SMI-LIM',4000],['16:00','BRE-CAL',1500]],sab:[['08:00','TPK-ATE',6000],['10:30','TRU-HUA',2500]]};
export const diaSemana=iso=>new Date(String(iso).slice(0,10)+'T12:00:00Z').getUTCDay();// 0 domingo
export function horarioRecepcion(ahora,origen){
  if(origen==='ENV-GLO')return {abierto:true,texto:'Transferencia interna (todo horario)'};
  const d=diaSemana(ahora),h=String(ahora).slice(11,16);
  if(d===0)return {abierto:false,texto:'Domingo: sin recepción de proveedores externos'};
  const fin=d===6?'13:00':'18:00';
  return {abierto:h>='07:00'&&h<fin,texto:d===6?'Sábado 07:00–13:00':'Lunes a viernes 07:00–18:00'};
}
export const OPERARIOS_ABAS=[
  {id:'OP-ABA-01',nombre:'Valeria Soto',rol:'Jefa de Planeamiento MRP y Compras',funciones:['Aprueba las OC propuestas por el MRP','Consolida requerimientos','Crea OC manuales']},
  {id:'OP-ABA-02',nombre:'Héctor Ramírez',rol:'Almacenero de Materias Primas (ALM-MP)',funciones:['Recibe OC totales o parciales','Reporta incidencias y reclamos (NC-PROV)','Registra facturas de proveedor']},
  {id:'OP-QM-02',nombre:'Ing. Raúl Medina',rol:'Analista de Calidad de Materia Prima',funciones:['Aprueba o rechaza cisternas en plataforma','Inspecciona insumos en la recepción']}
];
export const FASES_CIS=[['LLENADO','Llenado en CAL (30 min)'],['TRANSITO','En ruta (Google Maps)'],['CALIDAD','Calidad plataforma (15 min)'],['DESCARGA','Descarga a silos (35 min)']];
export const FASES_OC=[['APROBACION','Aprobación de Compras'],['TRANSITO','Camión en ruta'],['RECEPCION','Recepción y verificación (45 min) + descarga (30 min)'],['FACTURA','Factura 3 vías y CxP']];
export const MIN_LLENADO=30,MIN_CALIDAD=15,MIN_DESCARGA=35,MIN_RECEPCION=45,MIN_DESCARGA_ALM=30;
const cent=x=>Math.round(x*100);
export const IGV=0.18;
export const totalCent=(ins,cant)=>{const i=INSUMOS[ins],base=cent(i.precio*cant);return i.igv===false?base:base+Math.round(base*IGV);};
// Total de una OC con SU precio (el del proveedor elegido, congelado al emitirla); sin precio propio usa el de referencia del insumo.
export const totalOC=(oc,cant)=>{const i=INSUMOS[oc.insumo],p=oc.precio_cent!=null?Number(oc.precio_cent):cent(i.precio),base=Math.round(p*cant);return i.igv===false?base:base+Math.round(base*IGV);};
const sumarDias=(iso,d)=>deMin(aMin(iso)+d*1440).slice(0,10);
const antes=(x,ahora)=>!!x&&String(x)<=String(ahora);
const placa=id=>{const h=[...String(id)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);return `${'ABCDFGHKMTX'[h%11]}${h%10}${'KMPTX'[h%5]}-${String(100+h%900)}`;};

// ---------- mantenimiento de los CAL (PM): preventivo semanal y correctivos abiertos por Mantenimiento ----------
// Preventivo: un día fijo por CAL, 01:00–03:00 (no cruza los despachos del programa). Correctivo: hasta que se cierra la OT.
export function otsCAL(ots=[],ahora){
  const d=String(ahora).slice(0,10),r=[];
  CALS.forEach((c,i)=>{const dia=(i+1)%7;let f=d;for(let k=0;k<7&&diaSemana(f)!==dia;k++)f=sumarDias(f,1);
    for(const ff of [sumarDias(f,-7),f])r.push({id:`OT-PM-${c.id}-${ff.replaceAll('-','')}`,cal:c.id,tipo:'PREVENTIVO',equipo:EQUIPOS_CAL[(i+aMin(ff+'T00:00:00')/1440)%4|0],inicio:`${ff}T01:00:00`,fin:`${ff}T03:00:00`,descripcion:'Mantenimiento preventivo semanal'});});
  for(const o of ots)if(antes(o.inicio_sim,ahora))r.push({id:o.id,cal:o.cal,tipo:'CORRECTIVO',equipo:o.equipo,inicio:o.inicio_sim,fin:antes(o.cierre_sim,ahora)?o.cierre_sim:null,descripcion:o.descripcion});
  return r;
}
export const otActiva=(ots,cal,iso)=>ots.find(o=>o.cal===cal&&o.inicio<=iso&&(!o.fin||o.fin>iso))||null;

// ---------- cisterna: fases según el reloj ----------
export function estadoCisterna(c,ahora,ots=[]){
  const cal=CALS.find(x=>x.id===c.cal)||CALS[0],t=aMin(ahora),t0=aMin(c.despacho_sim);
  const lleno=t0+MIN_LLENADO,llega=lleno+cal.min;
  const base={fase:0,pct:0,salida:deMin(lleno),llegada:deMin(llega),cal,placa:placa(c.id),documentos:[],tiempos:{salida_cal:deMin(lleno),ruta_min:cal.min,llegada_muelle:deMin(llega),calidad_min:MIN_CALIDAD,descarga_min:MIN_DESCARGA}};
  // Un mantenimiento del CAL en la hora de despacho suspende la cisterna programada.
  const ot=c.origen==='PROGRAMA'?otActiva(ots,c.cal,c.despacho_sim):null;
  if(ot&&antes(c.despacho_sim,ahora))return {...base,fase:-1,estado:'SUSPENDIDA',texto:`Suspendida por ${ot.id} (${ot.equipo})`,pct_fase:0,litros_cisterna:0,ot:ot.id};
  if(t<t0)return c.origen==='PROGRAMA'?{...base,fase:-1,estado:'PROGRAMADA',texto:`Programada · despacho ${deMin(t0).slice(11,16)}`,pct_fase:0,litros_cisterna:0,ot:ot?.id||null}:null;
  base.documentos.push({codigo:'GRA-'+c.id,nombre:'Guía de Remisión de Acopio',fecha:deMin(Math.min(t,lleno))});
  if(t<lleno)return {...base,estado:'LLENADO',texto:'Llenado y enfriamiento en CAL',pct_fase:Math.round(100*(t-t0)/MIN_LLENADO),litros_cisterna:Math.round(c.litros*(t-t0)/MIN_LLENADO),temp:3.8};
  if(t<llega)return {...base,fase:1,estado:'TRANSITO',texto:'En ruta a Planta Huachipa',pct_fase:Math.round(100*(t-lleno)/cal.min),litros_cisterna:c.litros,temp:3.8+0.1*Math.min(1,(t-lleno)/cal.min),eta:deMin(llega)};
  const dict=antes(c.dictamen_sim,ahora)?c.dictamen:null;
  if(!dict)return {...base,fase:2,estado:'EN_CALIDAD',texto:t-llega<MIN_CALIDAD?'Toma de muestra y análisis':'Análisis listo · esperando dictamen de Calidad',pct_fase:Math.min(100,Math.round(100*(t-llega)/MIN_CALIDAD)),litros_cisterna:c.litros,temp:3.9,analisis:c.analisis,puede_dictaminar:t-llega>=MIN_CALIDAD};
  if(dict==='RECHAZADA')return {...base,fase:2,estado:'RECHAZADA',texto:'Rechazada por Calidad · devuelta al CAL',pct_fase:100,litros_cisterna:c.litros,temp:3.9,motivo:c.motivo};
  const td=aMin(c.dictamen_sim),fin=td+MIN_DESCARGA;
  base.tiempos.dictamen=c.dictamen_sim;base.tiempos.fin_descarga=deMin(fin);
  if(t<fin){const f=(t-td)/MIN_DESCARGA;return {...base,fase:3,estado:'DESCARGANDO',texto:'Trasvase a silos MP-*',pct_fase:Math.round(100*f),litros_cisterna:Math.round(c.litros*(1-f)),litros_descargados:Math.round(c.litros*f),temp:3.9};}
  return {...base,fase:4,estado:'RECIBIDA',texto:'Recibida en silos',pct_fase:100,litros_cisterna:0,litros_descargados:c.litros,fin:deMin(fin),
    documentos:[...base.documentos,{codigo:'TRL-'+c.id,nombre:'Ticket de Recepción de Leche',fecha:deMin(fin)},{codigo:'CXP-TRL-'+c.id,nombre:'Liquidación a Finanzas (CxP)',fecha:deMin(fin)}]};
}
// Litros que una cisterna había descargado a una hora (para el libro de inventario).
const descargadosA=(c,iso)=>{if(c.dictamen!=='APROBADA'||!antes(c.dictamen_sim,iso))return 0;const f=Math.min(1,Math.max(0,(aMin(iso)-aMin(c.dictamen_sim))/MIN_DESCARGA));return Math.round(c.litros*f);};

// ---------- orden de compra: estado según el reloj ----------
const transitoOC=oc=>Number(oc.transito_min)||INSUMOS[oc.insumo].plazo_h*60;
export function estadoOC(oc,ahora){
  if(!antes(oc.creada_sim,ahora))return null;
  const i=INSUMOS[oc.insumo],total=totalOC(oc,oc.cantidad),origen=PROVEEDORES[oc.origen_id]||PROVEEDORES[i.origen];
  const abonos=(oc.abonos||[]).filter(a=>antes(a.fecha,ahora)),pagado=abonos.reduce((s,a)=>s+a.monto_cent,0);
  const r={...oc,abonos,pagado_cent:pagado,total_cent:total,origen_prov:origen,placa:placa(oc.id_oc),documentos:[{codigo:oc.id_oc,nombre:'Orden de compra',fecha:oc.creada_sim}],fase:0};
  if(antes(oc.rechazada_sim,ahora))return {...r,estado:'RECHAZADA',texto:'Propuesta rechazada'};
  if(!antes(oc.aprobada_sim,ahora))return {...r,estado:'PENDIENTE_APROBACION',texto:oc.aprobada_sim&&oc.origen==='PROGRAMA'?`Programada · el camión sale ${String(oc.aprobada_sim).slice(11,16)}`:'Propuesta · espera aprobación de Compras',programada:oc.origen==='PROGRAMA'};
  // Contado / adelanto 50 %: el proveedor despacha recién cuando Finanzas paga el adelanto.
  // Las OC emitidas por Compras esperan la aceptación del proveedor antes del adelanto y del despacho (las del programa semanal y las sembradas no).
  if(oc.acepta_prov&&!antes(oc.aceptada_sim,ahora))return {...r,fase:1,estado:'ESPERANDO_ACEPTACION',texto:'Espera que el proveedor acepte la orden'};
  let inicio=oc.acepta_prov&&oc.aceptada_sim>oc.aprobada_sim?oc.aceptada_sim:oc.aprobada_sim;
  if(i.adelanto){const req=Math.round(total*i.adelanto);let acum=0,cuando=null;for(const a of [...abonos].sort((x,y)=>x.fecha.localeCompare(y.fecha))){acum+=a.monto_cent;if(acum>=req){cuando=a.fecha;break;}}
    r.adelanto_cent=req;if(!cuando)return {...r,fase:1,estado:'ESPERANDO_ADELANTO',texto:`Espera el adelanto de 50 % en Finanzas (S/ ${(req/100).toFixed(2)})`};inicio=cuando>inicio?cuando:inicio;}
  const tr=transitoOC(oc),llegada=aMin(inicio)+tr,t=aMin(ahora);r.salida=deMin(aMin(inicio));r.llegada=deMin(llegada);r.tiempos={salida_origen:r.salida,ruta_min:tr,llegada_muelle:r.llegada,inspeccion_min:MIN_RECEPCION,descarga_min:MIN_DESCARGA_ALM};
  if(t<llegada)return {...r,fase:1,estado:'EN_TRANSITO',texto:`Camión en ruta desde ${origen?origen.lugar:i.proveedor}`,pct:Math.round(100*(t-aMin(inicio))/tr)};
  if(!antes(oc.recibida_sim,ahora))return {...r,fase:2,estado:'EN_MUELLE',texto:'En muelle ALM-MP · lista para recepción',pct:0};
  const ini=aMin(oc.recibida_sim),finIns=ini+MIN_RECEPCION,finDesc=finIns+MIN_DESCARGA_ALM;
  r.tiempos.recepcion=oc.recibida_sim;r.tiempos.fin_almacenaje=deMin(finDesc);
  r.documentos.push({codigo:'REC-'+oc.id_oc,nombre:'Acta de recepción y verificación',fecha:oc.recibida_sim});
  if(oc.danadas>0)r.documentos.push({codigo:'NC-PROV-'+oc.id_oc,nombre:'Nota de reclamo al proveedor',fecha:oc.recibida_sim});
  r.descuento_cent=oc.danadas>0?totalOC(oc,oc.danadas):0;r.neto_cent=totalOC(oc,oc.conformes);
  if(t<finIns)return {...r,fase:2,estado:'EN_RECEPCION',texto:'Verificación física y calidad (45 min)',pct:Math.round(50*(t-ini)/MIN_RECEPCION)};
  if(t<finDesc)return {...r,fase:2,estado:'DESCARGA_ALM',texto:'Descarga y almacenaje en ALM-MP (30 min)',pct:50+Math.round(50*(t-finIns)/MIN_DESCARGA_ALM)};
  if(!antes(oc.factura_sim,ahora))return {...r,fase:3,estado:oc.danadas>0?'RECIBIDA_PARCIAL':'RECIBIDA',texto:oc.danadas>0?`Recibida parcial: ${oc.conformes} conformes, ${oc.danadas} dañadas/faltantes · falta la factura`:'Recibida conforme · falta la factura'};
  r.documentos.push({codigo:'CXP-'+oc.id_oc,nombre:'Cuenta por pagar',fecha:oc.factura_sim});
  r.vencimiento=i.dias?sumarDias(oc.factura_sim,i.dias):String(oc.factura_sim).slice(0,10);
  r.saldo_cent=Math.max(0,r.neto_cent-pagado);
  return {...r,fase:4,estado:r.saldo_cent>0?'PENDIENTE_PAGO':'PAGADA',texto:r.saldo_cent>0?'Factura validada · cuenta por pagar en Finanzas':'Pagada'};
}
// ---------- inventario (libro de movimientos) ----------
const consumoOP=op=>{const b=BOM_ABAS[op.id_producto]||{};return Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v*Number(op.cajas)]));};
export function inventario({inicio,ops=[],ocs=[],cisternas=[],ajustes=[]},ahora){
  const st=Object.fromEntries(Object.keys(INSUMOS).map(k=>[k,INSUMOS[k].inicial]));
  for(const a of ajustes||[])if(a.sim<=ahora&&st[a.insumo]!==undefined)st[a.insumo]+=Number(a.cantidad)||0;
  const t=aMin(ahora),t0=aMin(inicio);
  // Consumo de las OP iniciadas desde el arranque de la simulación (se descuentan al iniciar la OP).
  for(const o of ops.filter(o=>o.inicio&&o.inicio>=inicio&&o.inicio<=ahora&&!String(o.id_plan).startsWith('INSP-')))for(const [k,v] of Object.entries(consumoOP(o)))st[k]-=v;
  st['INS-LECHE']-=CONSUMO_INV_L_H*Math.max(0,t-t0)/60;
  const demo=x=>x.origen==='SIMULACION'||x.origen==='MANUAL';
  for(const oc of ocs){if(oc.recibida_sim&&(oc.recibida_sim>=inicio||demo(oc))&&t>=aMin(oc.recibida_sim)+MIN_RECEPCION+MIN_DESCARGA_ALM&&antes(oc.creada_sim,ahora))st[oc.insumo]+=Number(oc.conformes||0);}
  for(const c of cisternas)st['INS-LECHE']+=Math.max(0,descargadosA(c,ahora)-(c.origen==='SIMULACION'?0:descargadosA(c,inicio)));
  const staging=ops.filter(o=>o.inicio&&o.inicio>ahora&&aMin(o.inicio)-120<=t);
  const asignado=Object.fromEntries(Object.keys(INSUMOS).map(k=>[k,staging.reduce((s,o)=>s+(consumoOP(o)[k]||0),0)]));
  const r={};
  for(const k of Object.keys(INSUMOS)){const v=Math.round(st[k]),cap=INSUMOS[k].capacidad;const val=cap?Math.min(cap,v):v;
    r[k]={stock:Math.max(0,val),quiebre:v<0,faltante:v<0?-v:0,rebalse:cap&&v>cap?v-cap:0,asignado:Math.round(asignado[k]),disponible:Math.max(0,val-Math.round(asignado[k])),reorden:INSUMOS[k].reorden,bajo:val<INSUMOS[k].reorden};}
  const leche=r['INS-LECHE'].stock;
  r.silos=SILOS.map(([id,cap],i)=>{const v=Math.max(0,Math.min(cap,leche/4+(i-1.5)*600));return {id,capacidad:cap,litros:Math.round(v),pct:Math.round(100*v/cap)};});
  r.horas_leche=Math.round(leche/CONSUMO_PLANTA_L_H*10)/10;
  r.staging=staging.map(o=>({id_plan:o.id_plan,ref:o.referencia_pp_pi,id_producto:o.id_producto,cajas:o.cajas,inicio:o.inicio,linea:o.linea}));
  return r;
}
// ---------- kardex valorizado de insumos (envases y aditivos; la leche va por litros y silos) ----------
// Mismo libro que el inventario, pero con soles: entradas al precio de la OC (sin IGV), salidas al costo promedio ponderado.
export function kardex({inicio,ops=[],ocs=[],ajustes=[]},ahora){
  const t=aMin(ahora),res={};
  for(const k of ENVASES){
    const I=INSUMOS[k],mov=[];
    mov.push({t:aMin(inicio),fecha:inicio,tipo:'INICIAL',ref:'Saldo inicial',cant:I.inicial,cu:I.precio});
    for(const oc of ocs.filter(o=>o.insumo===k&&o.recibida_sim&&(o.recibida_sim>=inicio||o.origen==='SIMULACION'||o.origen==='MANUAL')&&antes(o.creada_sim,ahora))){
      const f=aMin(oc.recibida_sim)+MIN_RECEPCION+MIN_DESCARGA_ALM;
      if(t>=f&&Number(oc.conformes||0)>0)mov.push({t:f,fecha:deMin(f),tipo:'ENTRADA',ref:oc.id_oc,detalle:oc.proveedor||I.proveedor,cant:Number(oc.conformes),cu:(oc.precio_cent!=null?Number(oc.precio_cent)/100:I.precio)});
    }
    for(const o of ops.filter(o=>o.inicio&&o.inicio>=inicio&&o.inicio<=ahora&&!String(o.id_plan).startsWith('INSP-'))){
      const c=consumoOP(o)[k];if(c)mov.push({t:aMin(o.inicio),fecha:o.inicio,tipo:'SALIDA',ref:o.id_plan,detalle:`${o.cajas} cajas de ${o.id_producto}`,cant:c});
    }
    // Ajustes manuales (merma, conteo físico, devolución al proveedor): solo los que tienen motivo; los de arranque de la simulación no son movimientos de almacén.
    for(const a of ajustes||[])if(a.motivo&&a.insumo===k&&a.sim<=ahora&&Number(a.cantidad))mov.push({t:aMin(a.sim),fecha:a.sim,tipo:'AJUSTE',ref:a.id,detalle:`${a.motivo==='MERMA'?'Merma':a.motivo==='CONTEO'?'Diferencia de conteo físico':'Devolución al proveedor'}${a.nota?' · '+a.nota:''}`,cant:Number(a.cantidad),motivo:a.motivo});
    mov.sort((a,b)=>a.t-b.t||(a.tipo==='SALIDA')-(b.tipo==='SALIDA'));
    let cant=0,valor=0;const filas=[];
    for(const m of mov){
      if(m.tipo==='SALIDA'){const cpp=cant>0?valor/cant:I.precio;const sale=Math.min(m.cant,Math.max(cant,0));m.cu=cpp;m.faltante=m.cant-sale;m.valor=Math.round(sale*cpp*100)/100;cant-=sale;valor-=m.valor;m.cant=sale;}
      else if(m.tipo==='AJUSTE'){const cpp=cant>0?valor/cant:I.precio;m.cu=cpp;m.faltante=0;
        if(m.cant<0){const sale=Math.min(-m.cant,Math.max(cant,0));m.valor=-Math.round(sale*cpp*100)/100;cant-=sale;valor+=m.valor;m.cant=-sale;}
        else{m.valor=Math.round(m.cant*cpp*100)/100;cant+=m.cant;valor+=m.valor;}}
      else{m.valor=Math.round(m.cant*m.cu*100)/100;cant+=m.cant;valor+=m.valor;}
      filas.push({fecha:m.fecha,tipo:m.tipo,ref:m.ref,detalle:m.detalle||'',cant:m.cant,cu:Math.round(m.cu*10000)/10000,valor:m.valor,faltante:m.faltante||0,saldo_cant:Math.round(cant),saldo_valor:Math.round(valor*100)/100,cpp:cant>0?Math.round(valor/cant*10000)/10000:0});
    }
    const ent=filas.filter(f=>f.tipo==='ENTRADA'),sal=filas.filter(f=>f.tipo==='SALIDA');
    res[k]={insumo:k,nombre:I.corto,unidad:I.unidad,saldo_cant:Math.round(cant),saldo_valor:Math.round(valor*100)/100,cpp:cant>0?Math.round(valor/cant*10000)/10000:I.precio,
      entradas_valor:Math.round(ent.reduce((s,f)=>s+f.valor,0)*100)/100,salidas_valor:Math.round(sal.reduce((s,f)=>s+f.valor,0)*100)/100,movimientos:filas};
  }
  return res;
}
// Cobertura: cuántas de las próximas OP (en orden) alcanza a cubrir el stock disponible de cada insumo.
export function cobertura(inv,ops,ahora){
  const prox=ops.filter(o=>o.inicio&&o.inicio>ahora&&!String(o.id_plan).startsWith('INSP-')).sort((a,b)=>a.inicio.localeCompare(b.inicio));
  const r={};
  for(const k of Object.keys(INSUMOS)){
    let s=inv[k].stock,n=0;const usan=prox.filter(o=>consumoOP(o)[k]);
    for(const o of usan){const c=consumoOP(o)[k];if(s>=c){s-=c;n++;}else break;}
    r[k]={ops:n,total:usan.length,semaforo:n>=Math.min(3,usan.length)?'verde':n>=1?'ambar':usan.length?'rojo':'verde',siguiente_falta:usan[n]?.referencia_pp_pi||null};
  }
  return r;
}
// MRP: inventario proyectado a 48 h (OP programadas) contra lo que ya viene en camino (incluye el programa diario).
export function propuestasMRP(inv,{ops=[],ocs=[],cisternas=[]},ahora,ots=[]){
  const t=aMin(ahora),lim=deMin(t+48*60),prox=ops.filter(o=>o.inicio&&o.inicio>ahora&&o.inicio<=lim&&!String(o.id_plan).startsWith('INSP-'));
  const req=Object.fromEntries(Object.keys(INSUMOS).map(k=>[k,prox.reduce((s,o)=>s+(consumoOP(o)[k]||0),0)]));
  const estados=ocs.map(o=>[o,estadoOC(o,ahora)]).filter(x=>x[1]);
  const vienen=e=>['PENDIENTE_APROBACION','ESPERANDO_ACEPTACION','ESPERANDO_ADELANTO','EN_TRANSITO','EN_MUELLE','EN_RECEPCION','DESCARGA_ALM'].includes(e.estado);
  const r=[];
  for(const k of ENVASES){
    const ent=estados.filter(([o,e])=>e.insumo===k&&vienen(e)&&(!o.aprobada_sim||o.aprobada_sim<=lim)).reduce((s,[,e])=>s+(e.conformes??e.cantidad),0);
    const proy=inv[k].stock+ent-req[k];
    const abiertaMRP=estados.some(([o,e])=>e.insumo===k&&o.origen!=='PROGRAMA'&&vienen(e));
    const rechazo=ocs.some(o=>o.insumo===k&&o.rechazada_sim&&o.rechazada_sim<=ahora&&t-aMin(o.rechazada_sim)<720);
    if(proy<INSUMOS[k].reorden&&!abiertaMRP&&!rechazo){const lote=INSUMOS[k].lote;r.push({insumo:k,cantidad:Math.max(lote,Math.ceil((INSUMOS[k].reorden-proy)/lote)*lote),proyectado:Math.round(proy),requerido_48h:Math.round(req[k])});}
  }
  // Leche: además del programa diario, una cisterna extra si el silo proyectado a 12 h cae bajo el reorden.
  const enCurso=cisternas.map(c=>estadoCisterna(c,ahora,ots)).filter(e=>e&&['LLENADO','TRANSITO','EN_CALIDAD','DESCARGANDO'].includes(e.estado));
  const entrante=enCurso.reduce((s,e)=>s+(e.litros_cisterna||0),0);
  const leche12=inv['INS-LECHE'].stock+entrante-CONSUMO_PLANTA_L_H*12-ops.filter(o=>o.inicio>ahora&&o.inicio<=deMin(t+720)).reduce((s,o)=>s+(consumoOP(o)['INS-LECHE']||0),0);
  const mrpEnCurso=cisternas.some(c=>c.origen==='MRP'&&['LLENADO','TRANSITO','EN_CALIDAD','DESCARGANDO'].includes(estadoCisterna(c,ahora,ots)?.estado));
  return {ocs:r,cisterna:leche12<INSUMOS['INS-LECHE'].reorden&&!mrpEnCurso,requerido_48h:req,leche_12h:Math.round(leche12)};
}
// Cuentas por pagar de abastecimiento (para Finanzas → CxP).
export function cuentasPorPagar(ocs,cisternas,ahora){
  const r=[];
  for(const oc of ocs){const e=estadoOC(oc,ahora);if(!e)continue;
    if(['PENDIENTE_PAGO','PAGADA'].includes(e.estado))r.push({id:'CXP-'+e.id_oc,tipo:'oc',ref:e.id_oc,proveedor:e.proveedor||INSUMOS[e.insumo].proveedor,concepto:`${INSUMOS[e.insumo].nombre} · ${e.conformes} ${INSUMOS[e.insumo].unidad} conformes`,condicion:INSUMOS[e.insumo].condicion,vencimiento:e.vencimiento,original_cent:e.total_cent,descuento_cent:e.descuento_cent||0,neto_cent:e.neto_cent,abonos:e.abonos,pagado_cent:e.pagado_cent,saldo_cent:e.saldo_cent,estado:e.estado,factura:e.factura});
    else if(e.adelanto_cent&&!['PENDIENTE_APROBACION','ESPERANDO_ACEPTACION','RECHAZADA'].includes(e.estado))r.push({id:'CXP-'+e.id_oc,tipo:'oc',ref:e.id_oc,proveedor:e.proveedor||INSUMOS[e.insumo].proveedor,concepto:`Adelanto 50 % · ${INSUMOS[e.insumo].nombre}`,condicion:INSUMOS[e.insumo].condicion,vencimiento:String(e.aprobada_sim).slice(0,10),original_cent:e.total_cent,descuento_cent:0,neto_cent:e.adelanto_cent,abonos:e.abonos,pagado_cent:e.pagado_cent,saldo_cent:Math.max(0,e.adelanto_cent-e.pagado_cent),estado:e.pagado_cent>=e.adelanto_cent?'ADELANTO_PAGADO':'ADELANTO_PENDIENTE'});
  }
  for(const c of cisternas){const e=estadoCisterna(c,ahora);if(e?.estado!=='RECIBIDA')continue;
    const total=totalCent('INS-LECHE',c.litros),abonos=(c.abonos||[]).filter(a=>antes(a.fecha,ahora)),pagado=abonos.reduce((s,a)=>s+a.monto_cent,0);
    r.push({id:'CXP-TRL-'+c.id,tipo:'cis',ref:c.id,proveedor:e.cal.nombre,concepto:`Liquidación de ${c.litros.toLocaleString('es-PE')} L × S/ 1,35 (exonerado de IGV)`,condicion:INSUMOS['INS-LECHE'].condicion,vencimiento:sumarDias(e.fin,15),original_cent:total,descuento_cent:0,neto_cent:total,abonos,pagado_cent:pagado,saldo_cent:Math.max(0,total-pagado),estado:pagado>=total?'PAGADA':'PENDIENTE_PAGO'});
  }
  return r;
}
// ---------- calendario de llegadas (7 días): cisternas y camiones de proveedores ----------
export function calendarioLlegadas(d,ahora,ots=[]){
  const fin=deMin(aMin(ahora)+7*1440),filas=[];
  for(const oc of d.ocs){const e=estadoOC(oc,ahora);if(!e||!['PENDIENTE_APROBACION','ESPERANDO_ACEPTACION','ESPERANDO_ADELANTO','EN_TRANSITO','EN_MUELLE','EN_RECEPCION','DESCARGA_ALM'].includes(e.estado))continue;const i=INSUMOS[oc.insumo];
    const eta=e.llegada||(oc.aprobada_sim?deMin(aMin(oc.aprobada_sim)+transitoOC(oc)):deMin(aMin(ahora)+transitoOC(oc)));
    filas.push({tipo:'OC',codigo:e.id_oc,origen:e.origen_prov?`${e.origen_prov.nombre} (${e.origen_prov.lugar})`:i.proveedor,material:`${i.corto} · ${Number(oc.cantidad).toLocaleString('es-PE')} ${i.unidad}`,destino:'Muelle ALM-MP',eta,
      estado:{PENDIENTE_APROBACION:e.programada?'Programada (pedido diario)':'Por aprobar · si se aprueba ahora',ESPERANDO_ACEPTACION:'Espera aceptación del proveedor',ESPERANDO_ADELANTO:'Espera adelanto',EN_TRANSITO:'En ruta',EN_MUELLE:'En muelle · lista para recepción',EN_RECEPCION:'Verificación física',DESCARGA_ALM:'Descarga a ALM-MP'}[e.estado],pct:e.pct,estimada:e.estado==='PENDIENTE_APROBACION'});}
  for(const c of d.cisternas){const e=estadoCisterna(c,ahora,ots);if(!e||['RECIBIDA','RECHAZADA'].includes(e.estado))continue;
    filas.push({tipo:'CIS',codigo:c.id,origen:e.cal.nombre,material:`Leche cruda · ${Number(c.litros).toLocaleString('es-PE')} L`,destino:'Plataforma → silos MP-*',eta:e.llegada,
      estado:{PROGRAMADA:'Programada',SUSPENDIDA:'Suspendida por mantenimiento',LLENADO:'Llenando en CAL',TRANSITO:'En ruta',EN_CALIDAD:'En plataforma · calidad',DESCARGANDO:'Descargando a silos'}[e.estado],pct:e.estado==='TRANSITO'?e.pct_fase:undefined,estimada:e.estado==='PROGRAMADA'||e.estado==='SUSPENDIDA'});}
  return filas.filter(f=>f.eta<=fin).sort((a,b)=>a.eta.localeCompare(b.eta));
}
