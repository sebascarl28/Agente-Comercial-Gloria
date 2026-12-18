// Modelo WMS del SIE Gloria (escenario académico). Módulo puro, compartido por el servidor (sincronización y API)
// y por la interfaz (tabla y simulación 3D). Horas locales de Lima 'YYYY-MM-DDTHH:MM:SS' sin zona, como Producción.
import {LINEAS_OP,EVENTOS_WMS,aMin,deMin,sumarDiasISO} from './produccion-plan.js?v=6';

export const PRODUCTOS_PROPIOS=['PRD-001','PRD-002','PRD-003'];
export const OTROS={ATE:'PRD-OTR-ATE',FRIO:'PRD-OTR-FRIO'};
export const esOtros=id=>String(id||'').startsWith('PRD-OTR-');
export const NOMBRES_WMS={'PRD-001':'Leche entera UHT','PRD-002':'Leche evaporada','PRD-003':'Leche fresca','PRD-OTR-ATE':'Otros productos (seco)','PRD-OTR-FRIO':'Otros productos (frío)'};
export const ALMACEN_DE={'PRD-003':'ALM-FRIO','PRD-001':'ALM-ATE','PRD-002':'ALM-ATE','PRD-OTR-FRIO':'ALM-FRIO','PRD-OTR-ATE':'ALM-ATE'};
export const VIDA_UTIL_DIAS={'PRD-003':20,'PRD-001':180,'PRD-002':270};
// Ingreso del lote desde la puerta de planta: recepción (conteo, VI) + putaway al rack (TO). Suma = recepción de LINEAS_OP.
export const TIEMPOS_INGRESO={'PRD-003':{recepcion:5,putaway:7},'PRD-001':{recepcion:6,putaway:6},'PRD-002':{recepcion:9,putaway:9}};
export const ESTADOS_WMS=['EN_RECEPCION','EN_INSPECCION','LIBERADO','BLOQUEADO','RESERVADO','DESPACHADO'];

export const OPERARIOS=[
  {id:'OP-WMS-REC',nombre:'Carlos Mendoza',rol:'Auxiliar de Recepción',area:'Recepción',funciones:['Recibe el lote en la puerta de planta (TRP) y cuenta cajas','Emite el Vale de Ingreso PT (VI)','Ejecuta el putaway al rack con la Orden de Transporte interno (TO)','Deja el lote en cuarentena para Calidad']},
  {id:'OP-QM-01',nombre:'Dra. Elena Ríos',rol:'Analista de Control de Calidad',area:'Laboratorio QM',funciones:['Toma muestras de cada lote en cuarentena','Registra los análisis hasta completar el tiempo de Calidad','Autoriza «Liberar lote» (emite COA) o «Rechazar / Retener» (emite NC)']},
  {id:'OP-WMS-SEB',nombre:'Sebastián',rol:'Operario de Picking y Embalaje',area:'Pedido activo',funciones:['Recoge las cajas del pedido por FEFO e informa el conteo físico en el chat','Reporta incidencias (revisión del supervisor)','Confirma picking (total o parcial) y el embalaje']},
  {id:'OP-WMS-DES',nombre:'Pedro Salazar',rol:'Despachador de Muelle',area:'Muelle',funciones:['Arma el plan de carga (PC) tras la validación de Transporte','Entrega la Guía de Remisión Electrónica (GRE)','Carga el camión; la salida del conductor descuenta el stock']}
];

// Código de documento: <prefijo>-<correlativo>. Mismo formato corto para lotes (VI/TO/COA/NC) y pedidos (PC/GRE).
export function generarCodigoDoc(prefijo,correlativoId){
  const p=String(prefijo||'').toUpperCase();if(!/^[A-Z]{2,3}$/.test(p))throw new Error('Prefijo de documento inválido.');
  const id=String(correlativoId||'').trim();if(!id)throw new Error('Correlativo de documento vacío.');
  // Los pedidos usan UUID: se toma su primer bloque en mayúsculas (como en el resto de documentos del sistema).
  const c=/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id)?id.slice(0,8).toUpperCase():id;
  return `${p}-${c}`;
}
export const TIPOS_DOC={VI:'Vale de Ingreso PT',TO:'Orden de Transporte interno',COA:'Certificado de Análisis QM',NC:'No Conformidad QM',PC:'Plan de Carga',GRE:'Guía de Remisión Electrónica'};
export const doc=(prefijo,id,fecha,actor,extra={})=>({codigo:generarCodigoDoc(prefijo,id),tipo:prefijo,nombre:TIPOS_DOC[prefijo],fecha,actor,...extra});

// ---------- naves, racks y posiciones ----------
// Racks selectivos de 4 niveles (N1–N4). Posición <P>-<rack>-<hueco>: hueco = (bahía-1)·4 + nivel (1..4).
// N1 queda para los lotes de leche (PRD-001/002/003); Otros productos usan N2–N4.
export const NIVELES=4;
export const ALTURA_NIVEL=[0.15,1.85,3.55,5.25];
export const NAVES={
  'ALM-FRIO':{prefijo:'F',nombre:'Cámara Fría',x0:-68,x1:-12,z0:-34,z1:6,racks:4,bahias:16,staging:10,montacargas:['MC-F1','MC-F2','MC-F3'],reservados:['MC-F1'],muelles:3},
  'ALM-ATE':{prefijo:'A',nombre:'Cámara Seca',x0:12,x1:92,z0:-42,z1:6,racks:6,bahias:24,staging:24,montacargas:['MC-A1','MC-A2','MC-A3','MC-A4'],reservados:['MC-A1','MC-A2'],muelles:4}
};
export const RESERVA_LIBRE=0.30; // Otros productos nunca dejan menos del 30 % libre en racks y staging.
const dos=n=>String(n).padStart(2,'0');
export const zRack=(almacen,k)=>NAVES[almacen].z1-11-(k-1)*5;
export const anchoBahia=almacen=>{const n=NAVES[almacen];return (n.x1-n.x0-10)/n.bahias;};
export function posiciones(almacen){
  const n=NAVES[almacen],r=[];
  for(let k=1;k<=n.racks;k++)for(let h=1;h<=n.bahias*NIVELES;h++)r.push(`${n.prefijo}-${dos(k)}-${dos(h)}`);
  return r;
}
export const capacidad=almacen=>NAVES[almacen].racks*NAVES[almacen].bahias*NIVELES;
// Coordenadas 3D de una posición (centro del pallet) y del pasillo desde el que se atiende.
export function coordPosicion(pos){
  const m=String(pos||'').match(/^([FA])-(\d{2})-(\d{2})$/);if(!m)return null;
  const alm=m[1]==='F'?'ALM-FRIO':'ALM-ATE',n=NAVES[alm],rack=Number(m[2]),hueco=Number(m[3]);
  if(rack<1||rack>n.racks||hueco<1||hueco>n.bahias*NIVELES)return null;
  const bahia=Math.ceil(hueco/NIVELES),nivel=(hueco-1)%NIVELES,z=zRack(alm,rack);
  return {almacen:alm,rack,bahia,nivel,x:n.x0+5+anchoBahia(alm)*(bahia-0.5),y:ALTURA_NIVEL[nivel],z,pasillo_z:z+2.5};
}
const nivelDe=p=>(Number(String(p).slice(-2))-1)%NIVELES;
// Lotes de leche: primero N1 (de adelante hacia atrás). Otros: solo N2–N4, desde el fondo.
export function asignarPosicion(almacen,ocupadas,desdeElFondo=false){
  let lista=posiciones(almacen).filter(p=>!ocupadas.has(p));
  if(desdeElFondo)return lista.filter(p=>nivelDe(p)>0).reverse()[0]||null;
  lista.sort((a,b)=>nivelDe(a)-nivelDe(b)||a.localeCompare(b));
  return lista[0]||null;
}
export const zonas=almacen=>{
  const n=NAVES[almacen],cx=(n.x0+n.x1)/2;
  return {
    recepcion:{x:n.x0+16,z:n.z1-4},
    staging:{x:cx,z:n.z0+5},
    jaula:{x:n.x1-7,z:n.z1-4},
    lateral_x:n.x0+2.5,
    muelle:{x:cx,z:n.z0-1}
  };
};
export const LAB={x:0,z:-8,ancho:14,fondo:10};
export const PLANTA={'LP-01':{x:-40,z:24},'LP-02':{x:16,z:24},'LP-03':{x:62,z:24}};
// Ruta en ángulos de 90° que no atraviesa racks: baja por el pasillo lateral de la nave y entra por el pasillo del rack.
export function ruta(a,b,almacen){
  const n=NAVES[almacen],lat=zonas(almacen).lateral_x;
  const dentroRacks=p=>p.z<n.z1-8&&p.z>n.z0+8;
  const pa=dentroRacks(a)?{x:a.x,z:a.pasillo_z??a.z}:a,pb=dentroRacks(b)?{x:b.x,z:b.pasillo_z??b.z}:b;
  const pts=[{x:a.x,z:a.z},pa,{x:lat,z:pa.z},{x:lat,z:pb.z},pb,{x:b.x,z:b.z}];
  return pts.filter((p,i)=>!i||p.x!==pts[i-1].x||p.z!==pts[i-1].z);
}
// Punto a una fracción t (0..1) del recorrido.
export function puntoEnRuta(pts,t){
  if(pts.length<2)return {...pts[0],dir:0};
  const seg=pts.slice(1).map((p,i)=>Math.abs(p.x-pts[i].x)+Math.abs(p.z-pts[i].z)),total=seg.reduce((s,x)=>s+x,0)||1;
  let d=Math.max(0,Math.min(1,t))*total;
  for(let i=0;i<seg.length;i++){
    if(d<=seg[i]||i===seg.length-1){const a=pts[i],b=pts[i+1],f=seg[i]?Math.min(1,d/seg[i]):1;return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,dir:Math.atan2(b.x-a.x,b.z-a.z)};}
    d-=seg[i];
  }
  return {...pts.at(-1),dir:0};
}
// Turnos 24 h y franja operativa (lo que debe verse en escena a esa hora).
export const TURNOS=[['T1','06:00','14:00'],['T2','14:00','22:00'],['T3','22:00','06:00']];
export function actividadTurno(ahora){
  const h=Number(String(ahora).slice(11,13));
  const turno=h>=6&&h<14?'T1 · 06:00–14:00':h>=14&&h<22?'T2 · 14:00–22:00':'T3 · 22:00–06:00';
  const franja=h>=6&&h<10?['RECEPCION','Recepción y putaway intensos']:h>=10&&h<14?['ROTACION','Rotación interna y muestreo QM']:h>=14&&h<18?['STAGING','Tráfico a staging y carga de camiones']:h>=18&&h<22?['DESPACHO','Despacho de camiones']:['NOCTURNO','Reabastecimiento nocturno N2–N4 → N1'];
  return {turno,franja:franja[0],texto:franja[1],noche:h>=19||h<6};
}

// ---------- estado WMS de un lote propio ----------
// lote: {id_producto,cajas,calidad,reservadas,fin,recepcion_fin,disponible} (fin = TRP en la puerta de almacén).
export function estadoLote(l,ahora){
  const t=aMin(ahora),ing=TIEMPOS_INGRESO[l.id_producto];
  if(l.calidad==='BLOQUEADO')return {estado:'BLOQUEADO',etapa:'Jaula segregada',pct:100,pct_calidad:100};
  if(Number(l.cajas)<=0)return {estado:'DESPACHADO',etapa:'Despachado',pct:100,pct_calidad:100};
  if(l.calidad==='LIBERADO')return Number(l.reservadas)>0?{estado:'RESERVADO',etapa:'Reservado a pedido',pct:100,pct_calidad:100}:{estado:'LIBERADO',etapa:'Disponible FEFO',pct:100,pct_calidad:100};
  if(l.fin&&ing){
    const f=aMin(l.fin);
    if(t<f+ing.recepcion)return {estado:'EN_RECEPCION',etapa:'Recepción',subfase:'RECEPCION',pct:Math.round(100*Math.max(0,t-f)/ing.recepcion),pct_calidad:0};
    if(t<f+ing.recepcion+ing.putaway)return {estado:'EN_RECEPCION',etapa:'Putaway a rack',subfase:'PUTAWAY',pct:Math.round(100*(t-f-ing.recepcion)/ing.putaway),pct_calidad:0};
  }
  const ini=l.recepcion_fin?aMin(l.recepcion_fin):null,fin=l.disponible?aMin(l.disponible):null;
  const pc=ini!==null&&fin!==null&&fin>ini?Math.max(0,Math.min(100,Math.floor(100*(t-ini)/(fin-ini)))):100;
  return {estado:'EN_INSPECCION',etapa:pc>=100?'Lista para decisión de Calidad':'Cuarentena · Calidad',pct:pc,pct_calidad:pc};
}
// Datos del lote a crear cuando la OP llega a su TRP (fin). Devuelve null si aún no llega.
export function loteDesdeOP(op,ahora){
  if(!op?.lote||!op.fin||!PRODUCTOS_PROPIOS.includes(op.id_producto)||String(op.id_plan).startsWith('INSP-'))return null;
  if(aMin(ahora)<aMin(op.fin))return null;
  const ing=TIEMPOS_INGRESO[op.id_producto];
  const docs=[doc('VI',op.lote,op.fin,'Carlos Mendoza (OP-WMS-REC)')];
  const iniPut=deMin(aMin(op.fin)+ing.recepcion);
  if(aMin(ahora)>=aMin(iniPut))docs.push(doc('TO',op.lote,iniPut,'Carlos Mendoza (OP-WMS-REC)'));
  return {id_lote:op.lote,id_producto:op.id_producto,referencia_op:op.referencia_pp_pi||op.id_plan,almacen:ALMACEN_DE[op.id_producto],cajas:Number(op.cajas),
    calidad:'EN_INSPECCION',estado_wms:'EN_RECEPCION',fecha_vencimiento:sumarDiasISO(String(op.fin).slice(0,10),VIDA_UTIL_DIAS[op.id_producto]),documentos:docs};
}
export const horasCalidad=id=>LINEAS_OP[id]?.calidad_h??null;

// ---------- cámara fría y montacargas ----------
// Temperatura simulada estable (3,2–4,8 °C). Sobre 6 °C se dispara la alerta y el bloqueo preventivo de leche fresca.
export function temperaturaCamara(ahora){
  const t=aMin(ahora);return Math.round((4+0.8*Math.sin(t/180))*10)/10;
}
export function alertaCamara(ahora,temperatura=temperaturaCamara(ahora)){
  const e=EVENTOS_WMS.CAMARA_FRIA;return {tipo:e.tipo,temperatura_c:temperatura,umbral_c:e.umbral_c,alerta:temperatura>e.umbral_c,bloquea:temperatura>e.umbral_c?'PRD-003':null};
}
// Recarga diaria de baterías: MC-A3 13:00–13:40 y MC-F2 15:00–15:30. Reduce temporalmente los montacargas disponibles.
export const RECARGAS=[['MC-A3','13:00',40],['MC-F2','15:00',30],['MC-F3','03:00',30],['MC-A4','02:00',40]];
export function montacargasEnRecarga(ahora){
  const d=String(ahora).slice(0,10),t=aMin(ahora);
  return RECARGAS.filter(([,h,m])=>{const i=aMin(`${d}T${h}:00`);return t>=i&&t<i+m;}).map(([id,h,m])=>({id,tipo:EVENTOS_WMS.MONTACARGAS.tipo,inicio:`${d}T${h}:00`,fin:deMin(aMin(`${d}T${h}:00`)+m),motivo:'Recarga de batería'}));
}

// ---------- Otros productos: stock base + ciclo diario automático (no pide permisos, no se asigna a pedidos) ----------
export const CICLO_OTROS=[
  ['06:00','INGRESO',12,'Ingresan 12 lotes (8 seco, 4 frío) a Recepción y van a rack en 20 min'],
  ['10:00','LIBERACION',10,'10 lotes antiguos pasan de Inspección a Liberado y rotan de rack'],
  ['14:00','STAGING',14,'14 lotes pasan de rack a Staging (picking automático 30 min)'],
  ['18:00','SALIDA',14,'Salen los camiones de Otros productos'],
  ['22:00','REABASTECIMIENTO',6,'Reabastecimiento nocturno interno de 6 pallets']
];
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
// Stock permanente de Otros productos: ~60 % de los niveles N2–N4 (determinista por posición).
export const DENSIDAD_BASE=0.6;
export function stockBaseOtros(almacen,ocupadas=new Set()){
  return posiciones(almacen).filter(p=>nivelDe(p)>0&&!ocupadas.has(p)&&hash(p)%1000<DENSIDAD_BASE*1000)
    .map(p=>({id_lote:`OTR-BASE-${p}`,id_producto:almacen==='ALM-FRIO'?OTROS.FRIO:OTROS.ATE,almacen,cajas:40+hash(p+'c')%5*10,estado:'LIBERADO',posicion:p,base:true}));
}
// Simulación determinista desde las 00:00 de hace 2 días hasta «ahora». Siempre respeta el 30 % libre de racks y staging.
// ocupadasPropias: Set de posiciones de lotes propios (tienen prioridad). Devuelve lotes con estado y posición.
export function otrosProductos(ahora,ocupadasPropias=new Set()){
  const hoy=String(ahora).slice(0,10),t=aMin(ahora),inicio=sumarDiasISO(hoy,-2);
  const propiasPor=alm=>[...ocupadasPropias].filter(p=>p.startsWith(NAVES[alm].prefijo+'-')).length;
  const max=alm=>Math.floor(capacidad(alm)*(1-RESERVA_LIBRE))-propiasPor(alm);
  const maxStaging=alm=>Math.floor(NAVES[alm].staging*(1-RESERVA_LIBRE));
  const base=Object.keys(NAVES).flatMap(alm=>stockBaseOtros(alm,ocupadasPropias));
  let lotes=[],n=0;
  const nuevo=(alm,estado,dia,i)=>({id_lote:`OTR-${alm==='ALM-FRIO'?'F':'A'}-${dia.replaceAll('-','')}-${dos(i)}`,id_producto:alm==='ALM-FRIO'?OTROS.FRIO:OTROS.ATE,almacen:alm,cajas:40+((i*7+n++)%5)*10,estado,ingreso:dia,orden:n});
  for(let i=1;i<=18;i++)lotes.push(nuevo(i<=13?'ALM-ATE':'ALM-FRIO','LIBERADO',sumarDiasISO(inicio,-3),i));
  for(let i=1;i<=10;i++)lotes.push(nuevo(i<=7?'ALM-ATE':'ALM-FRIO','EN_INSPECCION',sumarDiasISO(inicio,-1),i));
  const eventos=[];let diferidos=0;
  for(let d=inicio;d<=hoy;d=sumarDiasISO(d,1)){
    for(const [h,tipo,cant] of CICLO_OTROS){
      const te=aMin(`${d}T${h}:00`);if(te>t)break;
      eventos.push({fecha:`${d}T${h}:00`,tipo,cantidad:cant});
      const enRack=alm=>base.filter(l=>l.almacen===alm).length+lotes.filter(l=>l.almacen===alm&&['EN_RECEPCION','EN_INSPECCION','LIBERADO'].includes(l.estado)).length;
      if(tipo==='INGRESO'){
        for(let i=1;i<=12;i++){const alm=i<=8?'ALM-ATE':'ALM-FRIO';if(enRack(alm)>=max(alm)){diferidos++;continue;}
          const l=nuevo(alm,t<te+20?'EN_RECEPCION':'EN_INSPECCION',d,i);l.desde=`${d}T${h}:00`;lotes.push(l);}
      }else if(tipo==='LIBERACION'){
        lotes.filter(l=>l.estado==='EN_INSPECCION'&&l.ingreso<d).sort((a,b)=>a.orden-b.orden).slice(0,cant).forEach(l=>{l.estado='LIBERADO';l.rotado=true;});
      }else if(tipo==='STAGING'){
        const cupo={'ALM-ATE':maxStaging('ALM-ATE'),'ALM-FRIO':maxStaging('ALM-FRIO')};let k=0;
        for(const l of lotes.filter(l=>l.estado==='LIBERADO').sort((a,b)=>a.orden-b.orden)){if(k>=cant)break;if(cupo[l.almacen]<=0)continue;cupo[l.almacen]--;k++;l.estado=t<te+30?'EN_PICKING':'STAGING';l.desde=`${d}T${h}:00`;}
      }else if(tipo==='SALIDA'){
        lotes=lotes.filter(l=>!['STAGING','EN_PICKING'].includes(l.estado));
      }else if(tipo==='REABASTECIMIENTO'){
        lotes.filter(l=>l.estado==='LIBERADO').slice(0,cant).forEach(l=>{l.rotado=!l.rotado;});
      }
    }
  }
  // Posiciones: los Otros del ciclo llenan N2–N4 desde el fondo, sin tocar lotes propios ni el stock base.
  for(const alm of Object.keys(NAVES)){
    const ocup=new Set([...ocupadasPropias,...base.filter(b=>b.almacen===alm).map(b=>b.posicion)]);let s=0;
    for(const l of lotes.filter(l=>l.almacen===alm)){
      if(['STAGING','EN_PICKING'].includes(l.estado)){l.posicion=`ST-${NAVES[alm].prefijo}-${dos(++s)}`;continue;}
      if(l.estado==='EN_RECEPCION'){l.posicion=`REC-${NAVES[alm].prefijo}`;continue;}
      const p=asignarPosicion(alm,ocup,true);l.posicion=p;if(p)ocup.add(p);
    }
  }
  lotes=[...base,...lotes];
  const totales={};
  for(const alm of Object.keys(NAVES)){
    const ls=lotes.filter(l=>l.almacen===alm);
    totales[alm]={lotes:ls.length,cajas:ls.reduce((s,l)=>s+l.cajas,0),recepcion:ls.filter(l=>l.estado==='EN_RECEPCION').length,
      inspeccion:ls.filter(l=>l.estado==='EN_INSPECCION').length,liberados:ls.filter(l=>l.estado==='LIBERADO').length,staging:ls.filter(l=>['STAGING','EN_PICKING'].includes(l.estado)).length};
  }
  return {lotes,totales,eventos,diferidos};
}

// Ocupación de racks y staging por nave (propios + otros) y montacargas. Garantiza el 30 % libre
// y que los montacargas reservados a la leche (MC-F1, MC-A1, MC-A2) nunca los use Otros productos.
export function ocupacion(lotesPropios,otros,ahora){
  const r={};
  const recarga=montacargasEnRecarga(ahora).map(x=>x.id);
  for(const [alm,n] of Object.entries(NAVES)){
    const prop=lotesPropios.filter(l=>l.almacen===alm&&/^[FA]-\d{2}-\d{2}$/.test(l.posicion||'')&&!['DESPACHADO','BLOQUEADO'].includes(l.estado_wms)).length;
    const otr=otros.lotes.filter(l=>l.almacen===alm&&/^[FA]-\d{2}-\d{2}$/.test(l.posicion||'')).length;
    const st=otros.lotes.filter(l=>l.almacen===alm&&String(l.posicion).startsWith('ST-')).length;
    const reservados=n.reservados.filter(m=>!recarga.includes(m)),deOtros=n.montacargas.filter(m=>!n.reservados.includes(m)&&!recarga.includes(m));
    r[alm]={capacidad:capacidad(alm),propios:prop,otros:otr,libre_pct:Math.round(100*(1-(prop+otr)/capacidad(alm))),
      staging:{capacidad:n.staging,otros:st,libre_pct:Math.round(100*(1-st/n.staging))},
      montacargas:{total:n.montacargas.length,en_recarga:n.montacargas.filter(m=>recarga.includes(m)),disponibles:n.montacargas.length-n.montacargas.filter(m=>recarga.includes(m)).length,usados_otros:deOtros.length,libres_pedidos:reservados.length}};
  }
  return r;
}
// ¿Hay una tarea puntual de Otros en curso? (ingreso 06:00–06:20, liberación 10:00–10:15, staging 14:00–14:30, salida 18:00–18:30, reabastecimiento 22:00–22:25)
export const VENTANAS_OTROS={INGRESO:20,LIBERACION:15,STAGING:30,SALIDA:30,REABASTECIMIENTO:25};
export function tareaOtros(ahora){
  const d=String(ahora).slice(0,10),t=aMin(ahora);
  for(const [h,tipo,cant,texto] of CICLO_OTROS){const i=aMin(`${d}T${h}:00`),m=VENTANAS_OTROS[tipo];if(t>=i&&t<i+m)return {tipo,cantidad:cant,texto,inicio:`${d}T${h}:00`,pct:(t-i)/m};}
  return null;
}
export const otrosActivos=(otros,ahora)=>!!tareaOtros(ahora);

// ---------- vista causal (retroceso del reloj) ----------
// Muestra el lote tal como estaba en «ahora»: si aún no llegaba, no existe; los documentos y decisiones posteriores
// se ocultan (COA/NC → vuelve a inspección; GRE de salida → las cajas vuelven al lote). No cambia la base de datos.
export function loteCausal(l,ahora){
  if(l.fin&&String(l.fin)>String(ahora)&&!String(l.id_plan||'').startsWith('INSP-'))return null;
  const docs=l.documentos||[],futuros=docs.filter(d=>d.fecha&&String(d.fecha)>String(ahora));
  if(!futuros.length)return l;
  let {calidad,cajas,reservadas,pedidos,posicion}=l;pedidos=[...(pedidos||[])];
  for(const d of futuros){
    if(d.tipo==='COA'){calidad='EN_INSPECCION';for(const r of d.reservas||[]){reservadas-=r.cajas;const i=pedidos.findIndex(p=>p.id_pedido===r.id_pedido);if(i>=0){pedidos[i]={...pedidos[i],cajas:pedidos[i].cajas-r.cajas};if(pedidos[i].cajas<=0)pedidos.splice(i,1);}}}
    if(d.tipo==='NC'){calidad='EN_INSPECCION';if(d.posicion_anterior)posicion=d.posicion_anterior;}
    if(d.tipo==='GRE'&&d.cajas)cajas+=Number(d.cajas);
  }
  return {...l,documentos:docs.filter(d=>!futuros.includes(d)),calidad,cajas,reservadas:Math.max(0,reservadas),pedidos,posicion,oculto_futuro:futuros.length};
}
