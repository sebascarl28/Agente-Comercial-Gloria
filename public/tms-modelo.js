// TMS del SIE Gloria (escenario académico Raciemsa / DEPRODECA). Módulo puro: servidor (planificación, validaciones)
// y navegador (mapa, telemetría, interior del camión). Horas locales de Lima 'YYYY-MM-DDTHH:MM:SS' sin zona.
import {aMin,deMin} from './produccion-plan.js?v=6';

export const PESO_CAJA=12,VOL_CAJA=0.04,CAJAS_PALLET=80;
export const PLANTA={nombre:'Planta Huachipa (Av. La Capitana 190, Lurigancho-Chosica, Lima)',lat:-12.0053247,lng:-76.9062706};
export const DIESEL_GALON=16.5,COSTO_HORA_TRIPULACION=28;
export const FRESCA='PRD-003',SECOS=['PRD-001','PRD-002'];
export const FLOTA_TMS=[
  {id:'VEH-01',tipo:'Furgón refrigerado ligero (3 t)',placa:'B4K-812',kg:3000,cajas:250,m3:10,pallets:3,km_gal:18,frio:true,seco:false},
  {id:'VEH-02',tipo:'Furgón seco mediano (8 t)',placa:'C7M-409',kg:8000,cajas:660,m3:26.4,pallets:8,km_gal:12,frio:false,seco:true},
  {id:'VEH-03',tipo:'Camión bi-temperatura compartimentado (15 t)',placa:'D2P-935',kg:15000,cajas:1250,m3:50,pallets:15,km_gal:9,frio:true,seco:true,bitemp:{frio:400,seco:850}},
  {id:'VEH-04',tipo:'Tractocamión / tráiler (30 t)',placa:'F9X-104',kg:30000,cajas:2500,m3:100,pallets:30,km_gal:6.5,frio:true,seco:true,unModo:true},
  {id:'VEH-05',tipo:'Furgón refrigerado mediano (6 t)',placa:'E3R-217',kg:6000,cajas:500,m3:20,pallets:6,km_gal:14,frio:true,seco:false},
  {id:'VEH-06',tipo:'Camión seco grande (12 t)',placa:'G5T-388',kg:12000,cajas:1000,m3:40,pallets:12,km_gal:10,frio:false,seco:true}
];
export const PERSONAL_TMS=[
  {id:'OP-TMS-01',nombre:'Fernando Ruiz',rol:'Planificador de Transporte y Torre de Control GPS',funciones:['Aprueba asignaciones manuales','Aprueba desvíos o reprogramaciones por incidentes','Monitorea la flota en vivo']},
  {id:'OP-TMS-02A',nombre:'Marcos Huamán',rol:'Conductor principal (licencia A-IIIc)',vehiculos:['VEH-01','VEH-03'],funciones:['Conduce VEH-01 y VEH-03','Confirma salida, pago contra entrega y entrega (POD)']},
  {id:'OP-TMS-02B',nombre:'Luis Cárdenas',rol:'Conductor principal (licencia A-IIIc)',vehiculos:['VEH-02','VEH-04'],funciones:['Conduce VEH-02 y VEH-04','Confirma salida, pago contra entrega y entrega (POD)']},
  {id:'OP-TMS-03',nombre:'Diego Quispe',rol:'Ayudante de reparto / estibador',funciones:['Estiba y descarga pallet por pallet','Obligatorio con más de 300 cajas, parada consolidada o mayorista sin rampa']}
];
const total=l=>l.reduce((s,x)=>s+Number(x.cajas),0);
const pal=c=>Math.ceil(c/CAJAS_PALLET);
export const cargaDe=lineas=>{const c=total(lineas);return {cajas:c,peso_kg:c*PESO_CAJA,volumen_m3:Math.round(c*VOL_CAJA*100)/100,pallets:pal(c)};};

// ¿Cuánto de fresca (f) y seco (s) puede llevar este vehículo? (modo: 'frio'|'seco' para el tráiler de un solo modo)
function capacidad(v,modo){
  const maxCajas=Math.min(v.cajas,v.pallets*CAJAS_PALLET,Math.floor(v.kg/PESO_CAJA),Math.floor(v.m3/VOL_CAJA));
  if(v.bitemp)return {f:Math.min(v.bitemp.frio,maxCajas),s:Math.min(v.bitemp.seco,maxCajas),tot:maxCajas};
  if(v.unModo)return modo==='frio'?{f:maxCajas,s:0,tot:maxCajas}:{f:0,s:maxCajas,tot:maxCajas};
  return {f:v.frio?maxCajas:0,s:v.seco?maxCajas:0,tot:maxCajas};
}
// Reparte las líneas del pedido en el mínimo número de camiones compatibles (y, a igualdad, la menor capacidad).
export function asignarFlota(lineas){
  const f=total(lineas.filter(l=>l.id_producto===FRESCA)),s=total(lineas.filter(l=>SECOS.includes(l.id_producto)));
  let mejor=null;
  for(let m=1;m<16;m++){
    const sub=FLOTA_TMS.slice(0,4).filter((_,i)=>m&(1<<i));
    for(const modo of ['frio','seco']){
      const caps=sub.map(v=>({v,...capacidad(v,modo)}));
      // Fresca primero en los vehículos solo-frío; el resto en los mixtos. Secos después, respetando el total por vehículo.
      let rf=f,rs=s;const asig=caps.map(c=>({...c,af:0,as:0}));
      for(const a of [...asig].sort((x,y)=>(y.s===0)-(x.s===0))){const t=Math.min(rf,a.f,a.tot);a.af=t;rf-=t;}
      for(const a of [...asig].sort((x,y)=>(y.f===0)-(x.f===0))){const t=Math.min(rs,a.s,a.tot-a.af);a.as=t;rs-=t;}
      if(rf>0||rs>0||asig.some(a=>a.af+a.as===0))continue;
      const pallets=asig.every(a=>pal(a.af)+pal(a.as)<=a.v.pallets);if(!pallets)continue;
      const costo=[sub.length,sub.reduce((x,v)=>x+v.kg,0)];
      if(!mejor||costo[0]<mejor.costo[0]||(costo[0]===mejor.costo[0]&&costo[1]<mejor.costo[1]))mejor={costo,asig,modo};
    }
  }
  if(!mejor)return null;
  // Líneas concretas por camión (por producto, en el orden del pedido).
  const quedan=new Map(lineas.map(l=>[l.id_producto,Number(l.cajas)]));
  return mejor.asig.map(a=>{
    const ls=[];let af=a.af,as=a.as;
    for(const [id,c] of quedan){const tomar=id===FRESCA?Math.min(af,c):SECOS.includes(id)?Math.min(as,c):0;if(tomar>0){ls.push({id_producto:id,cajas:tomar});quedan.set(id,c-tomar);if(id===FRESCA)af-=tomar;else as-=tomar;}}
    const modo=a.v.unModo?(ls.some(l=>l.id_producto===FRESCA)?'frio':'seco'):a.v.bitemp?'bitemp':a.v.frio?'frio':'seco';
    return {vehiculo:a.v.id,placa:a.v.placa,tipo:a.v.tipo,modo,lineas:ls,...cargaDe(ls)};
  });
}
// Parada consolidada: si quedan ≥25 % libres de peso y volumen, se suma un cliente secundario compatible (120–220 cajas).
export function consolidado(camion,semilla,destino){
  const v=FLOTA_TMS.find(x=>x.id===camion.vehiculo),cap=capacidad(v,camion.modo==='frio'?'frio':'seco');
  const libreKg=1-camion.peso_kg/v.kg,libreM3=1-camion.volumen_m3/v.m3;
  if(libreKg<0.25||libreM3<0.25)return null;
  const h=[...String(semilla)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
  const fresca=camion.modo==='frio'||(camion.modo==='bitemp'&&cap.f-camion.lineas.filter(l=>l.id_producto===FRESCA).reduce((s,l)=>s+l.cajas,0)>=120&&h%2===0);
  const producto=fresca?FRESCA:SECOS[h%2];
  const libre=Math.min(cap.tot-camion.cajas,v.pallets*CAJAS_PALLET-pal(camion.cajas)*CAJAS_PALLET,fresca&&v.bitemp?v.bitemp.frio-camion.lineas.filter(l=>l.id_producto===FRESCA).reduce((s,l)=>s+l.cajas,0):Infinity);
  const cajas=Math.min(220,Math.max(120,120+h%101),libre);
  if(cajas<120)return null;
  const ang=(h%360)*Math.PI/180,d=0.012+(h%7)*0.002;
  return {cliente:['Distribuidora San Martín','Bodega Los Andes','Minimarket Santa Rosa'][h%3]+' (cliente secundario en zona)',producto,cajas,
    lat:destino?.lat!=null?Number(destino.lat)+Math.sin(ang)*d:null,lng:destino?.lng!=null?Number(destino.lng)+Math.cos(ang)*d:null};
}
// Tripulación: conductor por vehículo y ayudante si >300 cajas, parada consolidada o mayorista sin rampa hidráulica.
export function tripulacion(camion,{mayorista=true,ocupados=new Set()}={}){
  const pref=PERSONAL_TMS.find(p=>p.vehiculos?.includes(camion.vehiculo)),otro=PERSONAL_TMS.find(p=>p.vehiculos&&p!==pref);
  const conductor=ocupados.has(pref.id)?otro:pref;
  const motivos=[camion.cajas>300&&'más de 300 cajas',camion.consolidado&&'parada consolidada',mayorista&&'mayorista sin rampa hidráulica'].filter(Boolean);
  return {conductor:{id:conductor.id,nombre:conductor.nombre},ayudante:motivos.length?{id:'OP-TMS-03',nombre:'Diego Quispe',motivo:motivos.join(', ')}:null};
}
export const minutosDescarga=cajas=>Math.round(15+2*Number(cajas)/50);
// Costo de una alternativa de ruta (S/): combustible + peajes + horas de tripulación.
export function costoRuta(km,min,peajes,kmGal){return Math.round(((km/kmGal)*DIESEL_GALON+Number(peajes||0)+(min/60)*COSTO_HORA_TRIPULACION)*100)/100;}
export function leerVentana(v){const m=String(v||'').match(/^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/);return m?{desde:m[1],hasta:m[2]}:null;}
const hm=m=>String(Math.floor(((m%1440)+1440)%1440/60)).padStart(2,'0')+':'+String(Math.round(((m%60)+60)%60)).padStart(2,'0');
// Horario: salir para llegar al abrir la ventana (nunca antes de 06:00). Devuelve si llega dentro.
export function horarioRuta(ventana,min){
  const w=leerVentana(ventana);if(!w)return null;
  const [dh,dm]=w.desde.split(':').map(Number),[hh,hmm]=w.hasta.split(':').map(Number);
  const salida=Math.max(6*60,dh*60+dm-Math.round(min)),eta=salida+Math.round(min);
  return {hora_salida:hm(salida),eta_prevista:hm(eta),llega:eta<=hh*60+hmm};
}
// Elige la ruta óptima: menor costo que llegue a tiempo. Si ninguna llega, se pide coordinar otra ventana.
export function elegirRuta(alternativas,ventana,vehiculo){
  const v=FLOTA_TMS.find(x=>x.id===vehiculo);
  const alts=alternativas.map((a,i)=>{const h=horarioRuta(ventana,a.min);return {...a,id:a.id||'R'+(i+1),costo:costoRuta(a.km,a.min,a.peajes,v.km_gal),galones:Math.round(a.km/v.km_gal*100)/100,...h};});
  const ok=alts.filter(a=>a.llega).sort((a,b)=>a.costo-b.costo);
  return {alternativas:alts,elegida:ok[0]?.id||null,coordinar_ventana:!ok.length};
}

// ---------- polilínea y telemetría (sin GPS: se calcula con el reloj de la simulación) ----------
export function decodificar(str){
  const pts=[];let i=0,lat=0,lng=0;
  while(i<String(str||'').length){for(const k of [0,1]){let r=0,s=0,b;do{b=str.charCodeAt(i++)-63;r|=(b&31)<<s;s+=5;}while(b>=32);const d=r&1?~(r>>1):r>>1;if(k)lng+=d;else lat+=d;}pts.push([lat/1e5,lng/1e5]);}
  return pts;
}
const R=6371,rad=x=>x*Math.PI/180;
export const distKm=(a,b)=>{const dl=rad(b[0]-a[0]),dg=rad(b[1]-a[1]),h=Math.sin(dl/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(h));};
// Ruta provisional (sin Google): línea con puntos intermedios y 1,35 × la distancia recta a 22 km/h.
export function rutaProvisional(origen,destino){
  const pts=[];for(let k=0;k<=20;k++)pts.push([origen.lat+(destino.lat-origen.lat)*k/20,origen.lng+(destino.lng-origen.lng)*k/20]);
  const km=Math.round(distKm([origen.lat,origen.lng],[destino.lat,destino.lng])*1.35*10)/10;
  return {id:'R1',via:'Ruta estimada (sin Google)',km,min:Math.round(km/22*60),peajes:0,pts};
}
const cachePerfil=new Map();
// Perfil de la ruta: muestras cada ~150 m con km acumulado y velocidad relativa (vía rápida en tramos rectos largos,
// avenida urbana en el resto) y semáforos cada ~1,3 km. Calibrado para que el total coincida con el tiempo de Google.
function perfil(ruta){
  const clave=(ruta.poli||'')+'|'+ruta.km+'|'+ruta.min;if(cachePerfil.has(clave))return cachePerfil.get(clave);
  const pts=ruta.pts||decodificar(ruta.poli);if(pts.length<2)return null;
  const acum=[0];for(let i=1;i<pts.length;i++)acum.push(acum[i-1]+distKm(pts[i-1],pts[i]));
  const kmGeo=acum.at(-1)||1,esc=(ruta.km||kmGeo)/kmGeo;
  const n=Math.max(20,Math.ceil(ruta.km/0.15)),m=[];
  for(let k=0;k<=n;k++){const s=ruta.km*k/n,p=puntoKm(pts,acum,s/esc);const p2=puntoKm(pts,acum,Math.min(kmGeo,(s+1)/esc));
    const recta=distKm(p.pt,p2.pt)*esc>0.93;m.push({s,rapida:recta,lat:p.pt[0],lng:p.pt[1],dir:p.dir});}
  const semaforos=[];for(let s=1.3;s<ruta.km-0.3;s+=1.3)semaforos.push(s);
  const paradaMin=semaforos.length*0.75,movMin=Math.max(1,ruta.min-paradaMin);
  // velocidad relativa: rápida 2.0, urbana 1.0 → se escala para que el recorrido dure movMin.
  let t=0;for(let k=1;k<m.length;k++)t+=(m[k].s-m[k-1].s)/(m[k].rapida?2:1);
  const vBase=t/(movMin/60);// km/h para factor 1
  const r={m,semaforos,vBase,pts,acum,esc};cachePerfil.set(clave,r);return r;
}
function puntoKm(pts,acum,s){
  let i=1;while(i<acum.length-1&&acum[i]<s)i++;
  const a=pts[i-1],b=pts[i],seg=acum[i]-acum[i-1]||1,f=Math.max(0,Math.min(1,(s-acum[i-1])/seg));
  return {pt:[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f],dir:Math.atan2(b[1]-a[1],b[0]-a[0])};
}
export const INCIDENTES={
  TRAFICO:{nombre:'Tráfico pesado',icono:'🚧',dur:25,vel:[12,18],consumo:1.25},
  ACCIDENTE:{nombre:'Accidente / pista cerrada',icono:'🚨',dur:null,vel:[0,0],consumo:1},
  MARCHA:{nombre:'Marcha / paro',icono:'📢',dur:20,vel:[5,5],consumo:1.1},
  LLUVIA:{nombre:'Lluvia / pista mojada',icono:'🌧️',dur:null,factor:0.8,consumo:1.05}
};
// Velocidad en un instante (sin incidentes): urbana 18–35, rápida 50–65 (ondula suave según la posición).
function velBase(P,s){const k=Math.min(P.m.length-1,Math.round(s/P.m.at(-1).s*(P.m.length-1)));const r=P.m[k].rapida;const v=P.vBase*(r?2:1);const ond=Math.sin(s*3.1)*0.12+Math.sin(s*0.7)*0.08;return v*(1+ond);}
// Telemetría del vehículo a la hora «ahora». t: transporte de la guía (ruta elegida, salida_sim, incidentes, descarga).
export function telemetria(t,ahora,{cajasPedido=0}={}){
  if(t?.paradas?.length)return telemetriaParadas(t,ahora);
  const ruta=t?.ruta,veh=FLOTA_TMS.find(v=>v.id===t?.vehiculo)||FLOTA_TMS[1];
  const temp=t?.modo==='seco'?21.5:3.6;
  const base={estado:'PROGRAMADO',km:0,km_total:ruta?.km||0,pct:0,vel:0,transcurrido_min:0,galones:0,temp_c:temp,pos:ruta?.pts?.[0]?{lat:ruta.pts[0][0],lng:ruta.pts[0][1]}:{lat:PLANTA.lat,lng:PLANTA.lng},dir:0,eta:null,descarga:null};
  if(!ruta||!t.salida_sim||String(ahora)<t.salida_sim)return base;
  const P=perfil(ruta);if(!P)return base;
  const t0=aMin(t.salida_sim),tf=aMin(ahora),inc=(t.incidentes||[]).filter(i=>String(i.inicio)<=String(ahora));
  let s=0,tm=t0,gal=0,estado='EN_RUTA',vel=0,llegada=null,parado=0,proxSem=0;const dt=0.25;
  const activo=(i,x)=>aMin(i.inicio)<=x&&(i.tipo==='ACCIDENTE'?!(i.aprobado&&aMin(i.aprobado)<=x):i.tipo==='LLUVIA'?true:x<aMin(i.inicio)+INCIDENTES[i.tipo].dur);
  while(tm<tf&&s<ruta.km){
    const act=inc.filter(i=>activo(i,tm));
    if(parado>0){parado-=dt;tm+=dt;vel=0;estado='DETENIDO_SEMAFORO';continue;}
    let v=velBase(P,s),cons=1;
    for(const i of act){const d=INCIDENTES[i.tipo];if(d.factor)v*=d.factor;if(d.vel){const w=i.tipo==='TRAFICO'?d.vel[0]+((Math.sin(tm)+1)/2)*(d.vel[1]-d.vel[0]):d.vel[0];v=Math.min(v,w);}cons=Math.max(cons,d.consumo);}
    const desvio=inc.find(i=>i.tipo==='ACCIDENTE'&&i.aprobado&&aMin(i.aprobado)<=tm);if(desvio)v*=desvio.factor_desvio||0.85;
    estado=act.some(i=>i.tipo==='ACCIDENTE')?'DESVIO_INCIDENTE':act.length?'EN_RUTA_INCIDENTE':'EN_RUTA';
    const ds=v*dt/60;s=Math.min(ruta.km,s+ds);gal+=ds/veh.km_gal*cons;tm+=dt;vel=v;
    if(proxSem<P.semaforos.length&&s>=P.semaforos[proxSem]){proxSem++;if(!act.length)parado=0.5+((proxSem*37)%5)*0.125;}
    if(s>=ruta.km)llegada=tm;
  }
  const p=puntoKm(P.pts,P.acum,s/P.esc);
  // ETA: lo que falta a la velocidad media del perfil (con el factor de los incidentes activos).
  const act=inc.filter(i=>activo(i,tf)),f=act.some(i=>i.tipo==='ACCIDENTE')?0.6:act.reduce((x,i)=>x*(INCIDENTES[i.tipo].factor||0.45),1);
  const resta=(ruta.km-s)/Math.max(1,(ruta.km/(ruta.min/60))*f)*60;
  const r={...base,estado,km:Math.round(s*10)/10,pct:Math.min(100,Math.round(100*s/ruta.km)),vel:Math.round(vel),transcurrido_min:Math.round(tf-t0),galones:Math.round(gal*100)/100,
    pos:{lat:p.pt[0],lng:p.pt[1]},dir:p.dir,eta:llegada!==null?deMin(llegada):deMin(tf+resta),llegada:llegada!==null?deMin(llegada):null,incidentes_activos:act.map(i=>i.tipo)};
  if(llegada!==null){
    const dur=minutosDescarga(cajasPedido||t.cajas||0),fin=llegada+dur,pct=Math.min(100,Math.max(0,Math.round(100*(tf-llegada)/dur)));
    r.vel=0;r.descarga={inicio:deMin(llegada),fin:deMin(fin),min:dur,pct,completa:tf>=fin};
    r.estado=tf>=fin?'DESCARGA_COMPLETA':'EN_DESCARGA';
  }
  return r;
}
// Etapas del TMS por camión (1..5) y la que corresponde ahora.
export const ETAPAS_TMS=['Planificación y Flota','Tripulación y Pagos','Ruta Óptima (Google Maps)','Tránsito GPS en vivo','Descarga, POD y Factura'];
export function etapaTMS(g,{finanzasOk=true,factura=false}={},tel=null){
  const t=g?.transporte||{};
  const hechos=[!!g,!!(t.docs?.MC&&finanzasOk),!!(t.ruta?.elegida||t.ruta?.real),!!(tel?.llegada||g?.estado==='ENTREGADA'),!!(g?.estado==='ENTREGADA'&&factura)];
  return {hechos,idx:hechos.findIndex(x=>!x)===-1?5:hechos.findIndex(x=>!x)};
}

// ---------- Telemetría con varias paradas (camión consolidado) ----------
// Avanza tramo por tramo con el reloj: en las paradas de otros pedidos descarga el tiempo estimado; en la de nuestro
// pedido espera la confirmación de entrega (pod_sim) y recién entonces descarga. Un retraso nuestro se suma a las siguientes.
export function telemetriaParadas(t,ahora){
  const ruta=t.ruta,veh=FLOTA_TMS.find(v=>v.id===t.vehiculo)||FLOTA_TMS[1],ps=t.paradas;
  const pts=ruta.pts||decodificar(ruta.poli),acum=[0];for(let i=1;i<pts.length;i++)acum.push(acum[i-1]+distKm(pts[i-1],pts[i]));
  const esc=(ruta.km||acum.at(-1)||1)/(acum.at(-1)||1),kmParada=[];let c=0;for(const p of ps){c+=p.leg_km;kmParada.push(c);}
  const iProp=ps.findIndex(p=>p.propio),temp=t.modo==='seco'?21.5:3.6;
  const pos0={lat:pts[0][0],lng:pts[0][1]};
  const base={estado:'PROGRAMADO',km:0,km_total:ruta.km,pct:0,pct_pedido:0,vel:0,galones:0,temp_c:temp,pos:pos0,dir:0,eta:null,llegada:null,descarga:null,incidentes_activos:[],
    paradas:ps.map(p=>({...p,estado:'PENDIENTE'})),proxima:ps[0]?{cliente:ps[0].cliente,distrito:ps[0].distrito,orden:1}:null};
  if(!t.salida_sim||String(ahora)<t.salida_sim)return base;
  const inc=(t.incidentes||[]).filter(i=>String(i.inicio)<=String(ahora)),t0=aMin(t.salida_sim),tf=aMin(ahora);
  const activo=(i,x)=>aMin(i.inicio)<=x&&(i.tipo==='ACCIDENTE'?!(i.aprobado&&aMin(i.aprobado)<=x):i.tipo==='LLUVIA'?true:x<aMin(i.inicio)+INCIDENTES[i.tipo].dur);
  const pod=t.pod_sim&&String(t.pod_sim)<=String(ahora)?aMin(t.pod_sim):null;
  let tm=t0,s=0,gal=0,leg=0,estado='EN_RUTA',vel=0,hasta=null,llegadaProp=null,descProp=null;const est=ps.map(p=>({...p,estado:'PENDIENTE'}));
  const dt=0.25;
  while(tm<tf&&leg<ps.length){
    if(hasta!==null){ // detenido en una parada
      if(tm>=hasta){est[leg].estado='ENTREGADA';est[leg].salida_real=deMin(hasta);leg++;hasta=null;estado='EN_RUTA';continue;}
      tm=Math.min(tf,hasta);vel=0;continue;}
    const p=ps[leg],act=inc.filter(i=>activo(i,tm));
    let v=p.leg_km/Math.max(1,p.leg_min)*60*(1+Math.sin(s*3.1)*0.15),cons=1;
    for(const i of act){const d=INCIDENTES[i.tipo];if(d.factor)v*=d.factor;if(d.vel)v=Math.min(v,i.tipo==='TRAFICO'?d.vel[0]+((Math.sin(tm)+1)/2)*(d.vel[1]-d.vel[0]):d.vel[0]);cons=Math.max(cons,d.consumo);}
    const desvio=inc.find(i=>i.tipo==='ACCIDENTE'&&i.aprobado&&aMin(i.aprobado)<=tm);if(desvio)v*=desvio.factor_desvio||0.85;
    estado=act.some(i=>i.tipo==='ACCIDENTE')?'DESVIO_INCIDENTE':act.length?'EN_RUTA_INCIDENTE':'EN_RUTA';
    const ds=v*dt/60;s=Math.min(kmParada[leg],s+ds);gal+=ds/veh.km_gal*cons;tm+=dt;vel=v;
    if(s>=kmParada[leg]-1e-9){est[leg].llegada_real=deMin(tm);
      if(p.propio){llegadaProp=tm;
        if(pod===null){estado='EN_CLIENTE';est[leg].estado='EN_CLIENTE';tm=tf;vel=0;break;}
        const ini=Math.max(tm,pod);descProp={ini,fin:ini+p.descarga_min};est[leg].estado='EN_DESCARGA';hasta=descProp.fin;tm=Math.min(tf,ini);}
      else{est[leg].estado='EN_DESCARGA';hasta=tm+p.descarga_min;}
      estado='EN_DESCARGA_PARADA';}
  }
  if(hasta!==null&&tm>=hasta&&leg<ps.length){est[leg].estado='ENTREGADA';est[leg].salida_real=deMin(hasta);leg++;hasta=null;estado='EN_RUTA';}
  const p=puntoKm(pts,acum,s/esc);
  // ETA de cada parada pendiente: desde ahora a la velocidad prevista + descargas intermedias.
  let tEta=tf+(hasta!==null?Math.max(0,hasta-tf):0),sEta=s;
  for(let k=leg+(hasta!==null?1:0);k<ps.length;k++){const q=ps[k],kmR=kmParada[k]-sEta,vel0=q.leg_km/Math.max(1,q.leg_min)*60;tEta+=kmR/Math.max(5,vel0)*60;sEta=kmParada[k];
    est[k].eta=deMin(tEta);if(est[k].estado==='PENDIENTE')tEta+=q.propio&&pod===null?q.descarga_min:q.descarga_min;}
  const iSig=est.findIndex(x=>['PENDIENTE','EN_CLIENTE','EN_DESCARGA'].includes(x.estado));
  const prop=est[iProp],kmProp=kmParada[iProp];
  const r={...base,estado,km:r1x(s),pct:Math.min(100,Math.round(100*s/ruta.km)),pct_pedido:Math.min(100,Math.round(100*Math.min(s,kmProp)/kmProp)),vel:Math.round(vel),galones:Math.round(gal*100)/100,
    transcurrido_min:Math.round(tf-t0),pos:{lat:p.pt[0],lng:p.pt[1]},dir:p.dir,paradas:est,incidentes_activos:inc.filter(i=>activo(i,tf)).map(i=>i.tipo),
    eta:prop.llegada_real||prop.eta||null,llegada:llegadaProp!==null?deMin(llegadaProp):null,
    proxima:iSig>=0?{orden:iSig+1,cliente:est[iSig].cliente,distrito:est[iSig].distrito,eta:est[iSig].llegada_real||est[iSig].eta,km_restante:r1x(Math.max(0,kmParada[iSig]-s)),propio:est[iSig].propio}:null};
  if(descProp){const dur=descProp.fin-descProp.ini,pct=Math.min(100,Math.max(0,Math.round(100*(tf-descProp.ini)/dur)));r.descarga={inicio:deMin(descProp.ini),fin:deMin(descProp.fin),min:dur,pct,completa:tf>=descProp.fin};if(r.estado!=='EN_RUTA'&&!r.descarga.completa)r.estado='EN_DESCARGA';else if(r.descarga.completa&&leg>=ps.length)r.estado='RUTA_COMPLETA';}
  if(leg>=ps.length&&hasta===null)r.estado='RUTA_COMPLETA';
  return r;
}
const r1x=n=>Math.round(n*10)/10;
