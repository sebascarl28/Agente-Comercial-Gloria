// Flujo interactivo del TMS (venta normal): 1) flota con consolidación, 2) tripulación y ayudante, 3) rutas con
// varias paradas, luego despacho en Almacén y tránsito. Funciones puras (servidor y navegador), deterministas por día.
import {FLOTA_TMS,PESO_CAJA,VOL_CAJA,CAJAS_PALLET,PLANTA,FRESCA,SECOS,minutosDescarga,costoRuta,distKm,leerVentana} from './tms-modelo.js?v=2';

const hash=s=>[...String(s)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
const r1=n=>Math.round(n*10)/10,r2=n=>Math.round(n*100)/100;
const capVeh=v=>Math.min(v.cajas,v.pallets*CAJAS_PALLET,Math.floor(v.kg/PESO_CAJA),Math.floor(v.m3/VOL_CAJA));
export const CONDUCTORES=[
  {id:'OP-TMS-02A',nombre:'Marcos Huamán',edad:41,experiencia:16,licencia:'A-IIIc',vehiculos:['VEH-01','VEH-03'],zonas:'Lima Este y Centro',ruta_preferida:'evita la Vía Expresa en hora punta'},
  {id:'OP-TMS-02B',nombre:'Luis Cárdenas',edad:36,experiencia:11,licencia:'A-IIIc',vehiculos:['VEH-02','VEH-04'],zonas:'Lima Norte y Callao',ruta_preferida:'prefiere avenidas principales sin peaje'},
  {id:'OP-TMS-02C',nombre:'Jorge Paredes',edad:48,experiencia:22,licencia:'A-IIIc',vehiculos:['VEH-05'],zonas:'Lima Sur y Surco',ruta_preferida:'entra primero a las zonas con más tráfico'},
  {id:'OP-TMS-02D',nombre:'Ricardo Salas',edad:29,experiencia:5,licencia:'A-IIIb',vehiculos:['VEH-06'],zonas:'Lima Centro',ruta_preferida:'sigue la ruta del sistema'}
];
export const AYUDANTES=[
  {id:'OP-TMS-03',nombre:'Diego Quispe',edad:27,experiencia:6,especialidad:'Estiba de pallets y cadena de frío'},
  {id:'OP-TMS-04',nombre:'Kevin Rojas',edad:24,experiencia:3,especialidad:'Descarga manual en mercados'},
  {id:'OP-TMS-05',nombre:'Andrés Torres',edad:33,experiencia:8,especialidad:'Montacargas y rampa hidráulica'},
  {id:'OP-TMS-06',nombre:'Pedro Huanca',edad:45,experiencia:12,especialidad:'Estiba pesada (latas)'}
];
export const MIN_AYUDANTE=300;
// Clientes de otros pedidos que viajan en la flota ese día (paradas consolidadas).
const OTROS=[
  {cliente:'Supermercados Peruanos – Surco',distrito:'Santiago de Surco',lat:-12.1359,lng:-76.9918},
  {cliente:'Makro Independencia',distrito:'Independencia',lat:-11.9916,lng:-77.0584},
  {cliente:'Mercado Mayorista Caquetá',distrito:'Rímac',lat:-12.0262,lng:-77.0444},
  {cliente:'Distribuidora San Martín',distrito:'San Juan de Lurigancho',lat:-11.9788,lng:-77.0010},
  {cliente:'Tottus Ate',distrito:'Ate',lat:-12.0560,lng:-76.9418},
  {cliente:'Minimarket Los Olivos',distrito:'Los Olivos',lat:-11.9604,lng:-77.0750},
  {cliente:'Bodega Santa Rosa – La Molina',distrito:'La Molina',lat:-12.0810,lng:-76.9372},
  {cliente:'Mayorista Unicachi – Comas',distrito:'Comas',lat:-11.9395,lng:-77.0583}
];
const modoVeh=v=>v.bitemp?'bitemp':v.frio&&v.seco?'mixto':v.frio?'frio':'seco';
// Ocupación de la flota el día de la entrega: siempre hay camiones llenos, vacíos y parciales (1–2 pedidos).
export function flotaDelDia(fecha){
  const d=String(fecha).slice(0,10),base=hash(d)%6;
  const patron=['PARCIAL','LLENO','PARCIAL','VACIO','PARCIAL','PARCIAL'];
  return FLOTA_TMS.map((v,i)=>{
    const estado=patron[(i+base)%6],cap=capVeh(v),h=hash(d+v.id);
    let pedidos=[];
    if(estado==='LLENO'){pedidos=[0,1,2].map(k=>({...OTROS[(h+k)%OTROS.length],cajas:Math.floor(cap/3),producto:v.frio&&!v.seco?FRESCA:SECOS[(h+k)%2]}));pedidos[0].cajas+=cap-pedidos.reduce((s,p)=>s+p.cajas,0);}
    if(estado==='PARCIAL'){const n=1+h%2,pct=0.22+(h%20)/100;let tot=Math.floor(cap*pct);
      pedidos=Array.from({length:n},(_,k)=>({...OTROS[(h+k*3)%OTROS.length],cajas:Math.max(40,Math.floor(tot/n)),producto:v.frio&&!v.seco?FRESCA:v.seco&&!v.frio?SECOS[(h+k)%2]:v.unModo?(h%2?FRESCA:SECOS[(h+k)%2]):(k%2?FRESCA:SECOS[h%2])}));}
    pedidos=pedidos.map((p,k)=>({...p,id:`PED-${v.id.slice(-2)}${k+1}-${d.slice(5).replace('-','')}`}));
    const cajas=pedidos.reduce((s,p)=>s+p.cajas,0);
    return {...v,cap,modo_veh:modoVeh(v),estado,pedidos,cajas_ocupadas:cajas,ocupacion_pct:Math.round(100*cajas/cap),conductor:CONDUCTORES.find(c=>c.vehiculos.includes(v.id))};
  });
}
// Horas ya conducidas hoy (determinista por día) y estado físico.
export function evaluarConductor(c,fecha){
  const horas=r1((hash(String(fecha).slice(0,10)+c.id)%60)/10);
  return {...c,horas_hoy:horas,estado_fisico:horas>5?'Apto (con pausa obligatoria a mitad de ruta)':'Apto',puede_horas:r1(10-horas)};
}
// Opciones de vehículo para el pedido: solo camiones parciales con espacio y temperatura compatibles; llenos y
// vacíos se ven pero no se pueden elegir. Orden del más al menos recomendado.
export function opcionesVehiculo(carga,fecha,{ventana,destino}={}){
  const fresca=carga.lineas.filter(l=>l.id_producto===FRESCA).reduce((s,l)=>s+Number(l.cajas),0),seco=carga.cajas-fresca;
  const minutosDestino=destino?Math.round(distKm([PLANTA.lat,PLANTA.lng],[destino.lat,destino.lng])*1.35/22*60):60;
  const flota=flotaDelDia(fecha).map(v=>{
    const libre=v.cap-v.cajas_ocupadas,llevaFrio=v.pedidos.some(p=>p.producto===FRESCA),llevaSeco=v.pedidos.some(p=>p.producto!==FRESCA);
    const okTemp=(fresca===0||v.frio)&&(seco===0||v.seco)&&!(v.unModo&&((fresca&&seco)||(fresca&&llevaSeco)||(seco&&llevaFrio)));
    const okPeso=(v.cajas_ocupadas+carga.cajas)*PESO_CAJA<=v.kg,okVol=(v.cajas_ocupadas+carga.cajas)*VOL_CAJA<=v.m3,okEsp=libre>=carga.cajas;
    const cond=evaluarConductor(v.conductor,fecha),paradas=v.pedidos.length+1,horasRuta=r1((minutosDestino+paradas*35)/60);
    const okHoras=horasRuta<=cond.puede_horas;
    let motivo=null;
    if(v.estado==='LLENO')motivo='Camión completo: sin espacio';
    else if(v.estado==='VACIO')motivo='Camión vacío: se reserva para cargas completas';
    else if(!okTemp)motivo=fresca&&!v.frio?'No es refrigerado (la leche fresca va a 2–6 °C)':v.unModo?'Tráiler de una sola temperatura: ya lleva otra carga':'No admite carga seca';
    else if(!okEsp||!okPeso||!okVol)motivo=`Espacio insuficiente: quedan ${libre} cajas`;
    else if(!okHoras)motivo=`${cond.nombre} ya condujo ${cond.horas_hoy} h: no cubre la ventana`;
    const ocupFinal=Math.round(100*(v.cajas_ocupadas+carga.cajas)/v.cap);
    const puntaje=motivo?-1:ocupFinal-paradas*4-(cond.horas_hoy*2);
    return {...v,conductor:cond,libre,ocupacion_final_pct:ocupFinal,peso_final_kg:(v.cajas_ocupadas+carga.cajas)*PESO_CAJA,vol_final_m3:r2((v.cajas_ocupadas+carga.cajas)*VOL_CAJA),
      paradas,horas_ruta:horasRuta,habilitado:!motivo,motivo,puntaje};
  });
  const hab=flota.filter(v=>v.habilitado).sort((a,b)=>b.puntaje-a.puntaje);
  // Si ningún camión en ruta tiene espacio, se habilitan los vacíos compatibles como excepción.
  if(!hab.length)for(const v of flota)if(v.estado==='VACIO'&&!/refrigerado|carga seca/.test(v.motivo||'')&&v.cap>=carga.cajas){v.habilitado=true;v.motivo=null;v.excepcion='Ningún camión en ruta tiene espacio: se usa uno vacío';v.puntaje=v.ocupacion_final_pct;hab.push(v);}
  hab.forEach((v,i)=>{v.rank=i+1;});
  return {flota:flota.sort((a,b)=>(b.habilitado-a.habilitado)||(a.rank||99)-(b.rank||99)),recomendado:hab[0]?.id||null,carga:{...carga,fresca,seco}};
}
// Tripulación: se pueden asignar 0, 1 o varios ayudantes (los disponibles ese día).
export function opcionesTripulacion(vehiculo,carga,fecha){
  const v=flotaDelDia(fecha).find(x=>x.id===vehiculo),total=(v?.cajas_ocupadas||0)+carga.cajas;
  const cond=evaluarConductor(v.conductor,fecha);
  const ayudantes=AYUDANTES.map(a=>{const h=hash(String(fecha).slice(0,10)+a.id),disponible=h%5!==0;
    const puntaje=a.experiencia*2+(disponible?10:-50)+(carga.lineas?.some(l=>l.id_producto==='PRD-002')&&/latas|pesada/.test(a.especialidad)?4:0);
    return {...a,disponible,motivo:disponible?null:'Asignado a otra ruta hoy',puntaje};}).sort((a,b)=>b.puntaje-a.puntaje);
  return {conductor:cond,total_cajas:total,permite_ayudante:true,sugerido:total>=MIN_AYUDANTE,ayudantes:ayudantes.map((a,i)=>({...a,prioridad:i+1,habilitado:a.disponible}))};
}
// Paradas del camión: los pedidos que ya lleva + el nuestro.
export function paradasCamion(vehiculo,fecha,propio){
  const v=flotaDelDia(fecha).find(x=>x.id===vehiculo);
  return [...(v?.pedidos||[]).map(p=>({id:p.id,cliente:p.cliente,distrito:p.distrito,lat:p.lat,lng:p.lng,cajas:p.cajas,producto:p.producto,propio:false})),
    {id:propio.id,cliente:propio.cliente,distrito:propio.distrito||'',lat:propio.lat,lng:propio.lng,cajas:propio.cajas,propio:true}];
}
// Órdenes de visita sin Google: el sistema usa vecino más cercano; el conductor, su experiencia (barrido por zonas).
export function ordenesSinGoogle(paradas){
  const nn=[];let act=[PLANTA.lat,PLANTA.lng],resto=[...paradas];
  while(resto.length){resto.sort((a,b)=>distKm(act,[a.lat,a.lng])-distKm(act,[b.lat,b.lng]));const p=resto.shift();nn.push(p);act=[p.lat,p.lng];}
  const ang=p=>Math.atan2(p.lat-PLANTA.lat,p.lng-PLANTA.lng);
  const barrido=[...paradas].sort((a,b)=>ang(a)-ang(b));
  return {sistema:nn,conductor:JSON.stringify(barrido.map(p=>p.id))===JSON.stringify(nn.map(p=>p.id))?[...nn].reverse():barrido};
}
export function tramosSinGoogle(orden){
  let act={lat:PLANTA.lat,lng:PLANTA.lng};const legs=[],pts=[[act.lat,act.lng]];
  for(const p of orden){const km=r1(distKm([act.lat,act.lng],[p.lat,p.lng])*1.35);legs.push({km,min:Math.round(km/22*60)});for(let k=1;k<=10;k++)pts.push([act.lat+(p.lat-act.lat)*k/10,act.lng+(p.lng-act.lng)*k/10]);act=p;}
  return {legs,pts};
}
// Arma una ruta completa: tiempos de llegada a cada parada (con descarga), combustible y costo. La salida se
// calcula para llegar a nuestro cliente al abrir su ventana (nunca antes de las 06:00).
export function armarRuta({id,via,fuente,orden,legs,peajes=0,poli=null,pts=null,veh,ventana,fecha}){
  const v=FLOTA_TMS.find(x=>x.id===veh),w=leerVentana(ventana)||{desde:'09:00',hasta:'13:00'};
  const km=r1(legs.reduce((s,l)=>s+l.km,0)),minMov=legs.reduce((s,l)=>s+l.min,0);
  let t=0;const tiempos=orden.map((p,i)=>{t+=legs[i].min;const llegada=t,desc=minutosDescarga(p.cajas);t+=desc;return {...p,orden:i+1,leg_km:legs[i].km,leg_min:legs[i].min,llega_min:llegada,descarga_min:desc,sale_min:t};});
  const propio=tiempos.find(p=>p.propio),[dh,dm]=w.desde.split(':').map(Number),[hh,hm]=w.hasta.split(':').map(Number);
  const salida=Math.max(360,dh*60+dm-propio.llega_min),hhmm=m=>`${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(Math.round(m%60)).padStart(2,'0')}`;
  const paradas=tiempos.map(p=>({...p,eta:hhmm(salida+p.llega_min),fin_descarga:hhmm(salida+p.sale_min)}));
  const llegaPropio=salida+propio.llega_min,galones=r2(km/v.km_gal);
  return {id,via,fuente,km,min:minMov,min_total:t,peajes,poli,pts,galones,combustible:r2(galones*16.5),costo:costoRuta(km,t,peajes,v.km_gal),
    hora_salida:hhmm(salida),eta_propio:hhmm(llegaPropio),llega:llegaPropio<=hh*60+hm,paradas,orden_ids:orden.map(p=>p.id),fecha};
}
