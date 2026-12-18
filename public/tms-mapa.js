// Mapa en vivo del TMS (Google Maps JavaScript API): tráfico, rutas reales con alternativas, parada consolidada,
// incidentes y el camión moviéndose sobre la polilínea según el reloj de la simulación.
// El mapa se crea una sola vez por página y se reutiliza entre redibujos (no consume cupo extra).
import {cargarGoogle} from './mapas.js?v=3';
import {PLANTA,decodificar,INCIDENTES} from './tms-modelo.js?v=2';

let M=null;
const COLORES=['#b91c2b','#2563eb','#7c3aed'];
const pin=(txt,fondo)=>{const d=document.createElement('div');d.className='tms-pin';d.style.background=fondo;d.textContent=txt;return d;};
export async function montarMapa(host,clave){
  if(!host)return false;
  if(M){if(M.wrap.parentElement!==host)host.appendChild(M.wrap);return true;}
  const wrap=document.createElement('div');wrap.className='tms-mapa';host.appendChild(wrap);
  M={wrap,listo:null,lineas:[],marcas:[],claveRuta:null};
  M.listo=(async()=>{
    const maps=await cargarGoogle(clave);
    const [{Map,TrafficLayer},{AdvancedMarkerElement}]=await Promise.all([maps.importLibrary('maps'),maps.importLibrary('marker')]);
    M.maps=maps;M.Marker=AdvancedMarkerElement;
    M.mapa=new Map(wrap,{center:PLANTA,zoom:12,mapId:'DEMO_MAP_ID',streetViewControl:false,mapTypeControl:false,fullscreenControl:true});
    new TrafficLayer().setMap(M.mapa);
    new AdvancedMarkerElement({map:M.mapa,position:PLANTA,title:PLANTA.nombre,content:pin('🏭 Planta Huachipa','#1f2937')});
    M.camion=new AdvancedMarkerElement({map:null,position:PLANTA,title:'Camión',content:pin('🚚','#2563eb'),zIndex:50});
  })();
  try{await M.listo;}catch(e){wrap.innerHTML=`<div class="notice error">${e.message}</div>`;return false;}
  return true;
}
const limpiar=arr=>{for(const x of arr.splice(0)){if(x.setMap)x.setMap(null);else x.map=null;}};
// Dibuja la ruta de la guía (alternativas, elegida, tramo consolidado, destino, incidentes). Solo si cambió algo.
export async function dibujarGuia(g){
  if(!M?.listo)return;try{await M.listo;}catch{return;}
  const t=g?.transporte||{},r=t.ruta||{},clave=[g?.id,r.id,r.real,(t.incidentes||[]).map(i=>i.tipo+i.inicio+(i.aprobado||'')).join()].join('|');
  if(clave===M.claveRuta)return;M.claveRuta=clave;
  limpiar(M.lineas);limpiar(M.marcas);
  const {Polyline}=await M.maps.importLibrary('maps'),{LatLngBounds}=await M.maps.importLibrary('core');
  const lim=new LatLngBounds();lim.extend(PLANTA);
  const alts=t.paradas?[{id:r.id,pts:r.pts,poli:r.poli}]:r.alternativas?.length?r.alternativas:[{id:r.id||'R1',pts:r.pts,poli:r.poli}];
  // Varias paradas: un marcador numerado por cliente (el pedido seleccionado en rojo).
  for(const p of t.paradas||[]){if(p.lat==null)continue;M.marcas.push(new M.Marker({map:M.mapa,position:{lat:p.lat,lng:p.lng},title:p.cliente,content:pin(`${p.orden}. ${p.propio?'📦 '+p.cliente:p.cliente}`,p.propio?'#b91c2b':'#475569'),zIndex:p.propio?30:20}));lim.extend({lat:p.lat,lng:p.lng});}
  alts.forEach((a,i)=>{const pts=(a.pts||decodificar(a.poli)).map(([lat,lng])=>({lat,lng}));pts.forEach(p=>lim.extend(p));const sel=a.id===r.id;
    M.lineas.push(new Polyline({map:M.mapa,path:pts,strokeColor:sel?'#b91c2b':COLORES[(i+1)%3],strokeOpacity:sel?0.95:0.4,strokeWeight:sel?7:4,zIndex:sel?10:1}));});
  if(r.tramo_consolidado?.poli){const pts=decodificar(r.tramo_consolidado.poli).map(([lat,lng])=>({lat,lng}));M.lineas.push(new Polyline({map:M.mapa,path:pts,strokeColor:'#16a34a',strokeOpacity:0.8,strokeWeight:4,icons:[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,scale:3},offset:'0',repeat:'14px'}]}));}
  if(r.dest&&!t.paradas){M.marcas.push(new M.Marker({map:M.mapa,position:r.dest,title:r.destino,content:pin('📦 Cliente','#b91c2b')}));lim.extend(r.dest);}
  const c=t.consolidado;if(c?.lat){M.marcas.push(new M.Marker({map:M.mapa,position:{lat:c.lat,lng:c.lng},title:c.cliente,content:pin('➕ Parada consolidada','#16a34a')}));lim.extend({lat:c.lat,lng:c.lng});}
  // Incidentes en el punto del recorrido donde ocurrieron.
  const ruta=alts.find(a=>a.id===r.id)||alts[0],pts=ruta?.pts||decodificar(ruta?.poli);
  for(const i of t.incidentes||[]){const k=Math.min(pts.length-1,Math.round(pts.length*Math.min(1,(i.km||0)/(r.km||1))));const p=pts[k];if(!p)continue;
    M.marcas.push(new M.Marker({map:M.mapa,position:{lat:p[0],lng:p[1]},title:INCIDENTES[i.tipo]?.nombre,content:pin(`${INCIDENTES[i.tipo]?.icono||'⚠'} ${INCIDENTES[i.tipo]?.nombre||i.tipo}${i.aprobado?' · desvío aprobado':''}`,i.tipo==='ACCIDENTE'?'#dc2626':'#d97706')}));}
  M.mapa.fitBounds(lim,50);
}
export function moverCamion(tel,visible){
  if(!M?.camion)return;
  if(!visible){M.camion.map=null;return;}
  if(!M.camion.map)M.camion.map=M.mapa;
  M.camion.position=tel.pos;
  const el=M.camion.content;el.textContent=`🚚 ${tel.vel} km/h`;el.style.background=tel.estado==='DESVIO_INCIDENTE'?'#dc2626':tel.estado.startsWith('EN_DESCARGA')||tel.estado==='DESCARGA_COMPLETA'?'#16a34a':'#2563eb';
}
// Rutas reales con tráfico (Routes API): hasta 3 alternativas Planta → Cliente, peajes y el tramo a la parada consolidada.
const calculando=new Set();
export async function calcularRutasGoogle(clave,g){
  if(calculando.has(g.id))return null;calculando.add(g.id);
  try{
    const t=g.transporte,dest=t.ruta?.dest;if(!dest)throw Error('La guía no tiene el punto del cliente.');
    const pedir=async(o,d,alternativas)=>{
      const r=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':clave,
        'X-Goog-FieldMask':'routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,routes.polyline.encodedPolyline,routes.travelAdvisory.tollInfo'},
        body:JSON.stringify({origin:{location:{latLng:{latitude:o.lat,longitude:o.lng}}},destination:{location:{latLng:{latitude:d.lat,longitude:d.lng}}},travelMode:'DRIVE',
          routingPreference:'TRAFFIC_AWARE',computeAlternativeRoutes:alternativas,extraComputations:['TOLLS'],routeModifiers:{vehicleInfo:{emissionType:'DIESEL'}},languageCode:'es-419',regionCode:'PE',units:'METRIC'})});
      const j=await r.json();if(!r.ok)throw Error(j?.error?.message||'Google no devolvió rutas.');
      return (j.routes||[]).map(x=>({via:x.description||'Ruta',km:Math.round(Number(x.distanceMeters||0)/100)/10,min:Math.round(Number(String(x.duration||'0').replace('s',''))/60),
        min_sin_trafico:Math.round(Number(String(x.staticDuration||'0').replace('s',''))/60),peajes:(x.travelAdvisory?.tollInfo?.estimatedPrice||[]).reduce((s,p)=>s+Number(p.units||0)+Number(p.nanos||0)/1e9,0),poli:x.polyline?.encodedPolyline}));
    };
    const alternativas=(await pedir(PLANTA,dest,true)).slice(0,3);
    const c=t.consolidado;const leg2=c?.lat?(await pedir(dest,{lat:c.lat,lng:c.lng},false))[0]||null:null;
    return {alternativas,leg2};
  }finally{calculando.delete(g.id);}
}
