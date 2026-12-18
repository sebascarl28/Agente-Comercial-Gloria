// Mapa unificado de abastecimiento: Planta Huachipa, los 5 centros de acopio (CAL) que la abastecen y los
// proveedores de insumos; muestra en vivo las cisternas CIS-* (azul) y los camiones de proveedores OC-* (naranja)
// avanzando con el reloj de la simulación. Cada ruta origen → planta se pide a Google una sola vez por navegador
// (con tráfico, ruta óptima) y se guarda en localStorage para no gastar cupo.
import {cargarGoogle} from './mapas.js?v=3';
import {decodificar} from './tms-modelo.js?v=2';
import {CALS_HUACHIPA,PROVEEDORES,PLANTA_HUACHIPA,CENTRO_MAPA} from './abas-modelo.js?v=5';
import {cisternasAhora,ocsAhora} from './abas-ui.js?v=16';

let M=null;
const CLAVE_RUTAS='gloria_rutas_abas_v2';
const hm=iso=>iso?String(iso).slice(11,16):'—';
const pin=(txt,fondo,color='#fff')=>{const d=document.createElement('div');d.className='tms-pin';d.style.background=fondo;d.style.color=color;d.textContent=txt;return d;};
const rutasGuardadas=()=>{try{return JSON.parse(localStorage.getItem(CLAVE_RUTAS)||'{}');}catch{return {};}};
async function rutaA(clave,id,o){
  const g=rutasGuardadas();if(g[id])return g[id];
  const recta=[[o.lat,o.lng],[PLANTA_HUACHIPA.lat,PLANTA_HUACHIPA.lng]];
  try{
    const r=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':clave,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline'},
      body:JSON.stringify({origin:{location:{latLng:{latitude:o.lat,longitude:o.lng}}},destination:{location:{latLng:{latitude:PLANTA_HUACHIPA.lat,longitude:PLANTA_HUACHIPA.lng}}},travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE',regionCode:'PE'})});
    const j=await r.json();const poli=j.routes?.[0]?.polyline?.encodedPolyline;if(!poli)throw Error();
    g[id]=decodificar(poli);try{localStorage.setItem(CLAVE_RUTAS,JSON.stringify(g));}catch{}return g[id];
  }catch{return recta;}
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function puntoEn(pts,f){
  const seg=pts.slice(1).map((p,i)=>dist(pts[i],p)),tot=seg.reduce((s,x)=>s+x,0)||1;let d=Math.max(0,Math.min(1,f))*tot;
  for(let i=0;i<seg.length;i++){if(d<=seg[i]){const a=pts[i],b=pts[i+1],k=seg[i]?d/seg[i]:0;return {lat:a[0]+(b[0]-a[0])*k,lng:a[1]+(b[1]-a[1])*k};}d-=seg[i];}
  const u=pts.at(-1);return {lat:u[0],lng:u[1]};
}
// Pequeño desplazamiento para que los vehículos que esperan en planta no queden encimados.
const enPlanta=k=>({lat:PLANTA_HUACHIPA.lat-0.004-0.0025*(k%4),lng:PLANTA_HUACHIPA.lng+0.004+0.004*Math.floor(k/4)});

let MODO='leche';
// Leche: cisternas en vivo desde los CAL. Insumos: solo la ubicación de los proveedores (sus camiones no se siguen).
export function modoMapa(m){MODO=m==='insumos'?'insumos':'leche';}
export async function montarMapaAbas(host,clave){
  if(!host)return false;
  if(M){if(M.wrap.parentElement!==host)host.appendChild(M.wrap);return !!M.mapa;}
  const wrap=document.createElement('div');wrap.className='tms-mapa';host.appendChild(wrap);M={wrap,rutas:{},lineas:{},marcas:new Map()};
  try{
    const maps=await cargarGoogle(clave);
    const [{Map,Polyline,InfoWindow},{AdvancedMarkerElement}]=await Promise.all([maps.importLibrary('maps'),maps.importLibrary('marker')]);
    M.Marker=AdvancedMarkerElement;M.info=new InfoWindow();
    M.mapa=new Map(wrap,{center:{lat:CENTRO_MAPA.lat,lng:CENTRO_MAPA.lng},zoom:CENTRO_MAPA.zoom,mapId:'DEMO_MAP_ID',streetViewControl:false,mapTypeControl:false,fullscreenControl:true});
    M.fijos={};const fijo=(pos,titulo,html,content,z=20,id=null)=>{const m=new AdvancedMarkerElement({map:M.mapa,position:pos,title:titulo,content,zIndex:z,gmpClickable:true});m.addListener('click',()=>{M.info.setContent(html);M.info.open({map:M.mapa,anchor:m});});if(id)M.fijos[id]=m;return m;};
    fijo(PLANTA_HUACHIPA,PLANTA_HUACHIPA.nombre,`<b>🏭 ${PLANTA_HUACHIPA.nombre}</b><br>${PLANTA_HUACHIPA.dir}<br>Silos MP-01/03/05/07 · muelle ALM-MP`,pin('🏭 Planta Huachipa','#1f2937'),30);
    const origenes=[...CALS_HUACHIPA.map(c=>({id:c.id,o:c,tipo:'cal'})),...Object.entries(PROVEEDORES).filter(([id])=>id!=='ENV-GLO').map(([id,p])=>({id,o:p,tipo:'prov'}))];
    for(const {id,o,tipo} of origenes){
      const cal=tipo==='cal';
      fijo({lat:o.lat,lng:o.lng},`${o.nombre} · ${o.dir||o.lugar}`,cal?`<b>🥛 ${o.nombre}</b><br>${o.dir}<br>${o.km} km · ~${Math.round(o.min/60*10)/10} h a Planta Huachipa`:`<b>🏬 ${o.nombre}</b><br>${o.lugar}<br>~${o.min} min a Planta Huachipa`,pin(cal?`🥛 ${id}`:`🏬 ${o.nombre.split(' ')[0]}`,cal?'#0f766e':'#9a3412'),20,id);
      M.rutas[id]=await rutaA(clave,id,o);
      M.lineas[id]=new Polyline({map:M.mapa,path:M.rutas[id].map(([lat,lng])=>({lat,lng})),strokeColor:cal?'#0f766e':'#c2410c',strokeOpacity:0.28,strokeWeight:3});
    }
  }catch(e){wrap.innerHTML=`<div class="notice error">${e.message}</div>`;return false;}
  return true;
}
function marca(id,pos,texto,fondo,titulo,html){
  let m=M.marcas.get(id);
  if(!m){m=new M.Marker({map:M.mapa,position:pos,title:titulo,content:pin('',fondo),zIndex:40,gmpClickable:true});m.addListener('click',()=>{M.info.setContent(m.__html);M.info.open({map:M.mapa,anchor:m});});M.marcas.set(id,m);}
  m.position=pos;m.title=titulo;m.__html=html;m.content.textContent=texto;m.content.style.background=fondo;
}
// Mueve todos los vehículos en curso: cisternas (CAL → silos) y camiones de proveedores (origen → muelle ALM-MP).
export function moverVehiculos(abas,ahora){
  if(!M?.mapa||!abas)return;
  for(const [id,m] of Object.entries(M.fijos||{})){const ver=id.startsWith('CAL-')?MODO==='leche':MODO==='insumos';m.map=ver?M.mapa:null;}
  for(const [id,l] of Object.entries(M.lineas||{}))l.setMap((id.startsWith('CAL-')?MODO==='leche':MODO==='insumos')?M.mapa:null);
  const vivos=new Set(),activas=new Set();let k=0;
  for(const c of (MODO==='leche'?cisternasAhora(abas,ahora):[])){
    if(!['LLENADO','TRANSITO','EN_CALIDAD','DESCARGANDO'].includes(c.estado))continue;
    const ruta=M.rutas[c.cal.id];if(!ruta)continue;vivos.add(c.id);activas.add(c.cal.id);const t=c.tiempos||{};
    const pos=c.estado==='LLENADO'?{lat:c.cal.lat,lng:c.cal.lng}:c.estado==='TRANSITO'?puntoEn(ruta,c.pct_fase/100):enPlanta(k++);
    const etiqueta=c.estado==='TRANSITO'?`${c.pct_fase} % · ETA ${hm(t.llegada_muelle)}`:c.estado==='LLENADO'?`llenando · sale ${hm(t.salida_cal)}`:c.estado==='EN_CALIDAD'?'en calidad':'descargando a silos';
    marca(c.id,pos,`🚛 ${c.id} · ${etiqueta}`,c.estado==='EN_CALIDAD'?'#d97706':c.estado==='DESCARGANDO'?'#16a34a':'#2563eb',`${c.id} · ${c.cal.nombre}`,
      `<b>🚛 ${c.id}</b> · placa ${c.placa}<br>${c.cal.nombre}<br>${c.litros.toLocaleString('es-PE')} L de leche cruda<br>Sale del CAL ${hm(t.salida_cal)} · ${t.ruta_min} min de ruta<br>Llega a plataforma ${hm(t.llegada_muelle)} · calidad ${t.calidad_min} min · descarga ${t.descarga_min} min<br><b>${c.texto}</b>`);
  }
  for(const o of ocsAhora(abas,ahora).filter(()=>false)){
    if(!['EN_TRANSITO','EN_MUELLE','EN_RECEPCION','DESCARGA_ALM'].includes(o.estado))continue;
    const origen=o.origen_id||Object.keys(PROVEEDORES).find(p=>PROVEEDORES[p].insumo===o.insumo),ruta=M.rutas[origen]||M.rutas[Object.keys(PROVEEDORES).find(p=>PROVEEDORES[p].insumo===o.insumo)];
    const t=o.tiempos||{},pos=o.estado==='EN_TRANSITO'&&ruta?puntoEn(ruta,o.pct/100):enPlanta(k++);vivos.add(o.id_oc);if(origen)activas.add(origen);
    marca(o.id_oc,pos,`🚚 ${o.id_oc} · ${o.estado==='EN_TRANSITO'?`${o.pct} % · ETA ${hm(t.llegada_muelle)}`:o.estado==='EN_MUELLE'?'en muelle':'en recepción'}`,'#ea580c',`${o.id_oc} · ${o.origen_prov?.nombre||''}`,
      `<b>🚚 ${o.id_oc}</b> · placa ${o.placa}<br>${o.origen_prov?.nombre||''} (${o.origen_prov?.lugar||''})<br>${Number(o.cantidad).toLocaleString('es-PE')} u. · ${o.insumo}<br>Sale ${hm(t.salida_origen)} · ${t.ruta_min} min de ruta · llega a muelle ${hm(t.llegada_muelle)}<br>Verificación ${t.inspeccion_min} min · descarga ${t.descarga_min} min<br><b>${o.texto}</b>`);
  }
  for(const [id,m] of M.marcas)if(!vivos.has(id)){m.map=null;M.marcas.delete(id);}
  // Las rutas con un vehículo en curso se resaltan; el resto queda tenue.
  for(const [id,l] of Object.entries(M.lineas)){const cal=id.startsWith('CAL-');l.setOptions(activas.has(id)?{strokeColor:cal?'#2563eb':'#ea580c',strokeOpacity:0.95,strokeWeight:6,zIndex:5}:{strokeColor:cal?'#0f766e':'#c2410c',strokeOpacity:0.28,strokeWeight:3,zIndex:1});}
}
