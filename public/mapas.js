// Mapas reales de Google: ubicación exacta de entrega (chat del cliente) y rutas con tráfico en vivo (Transporte).
// La clave es de navegador y está restringida al dominio de la aplicación.
// Para no gastar cupo, un mapa ya creado se reutiliza entre redibujos y las rutas se guardan 5 minutos.

// Almacén de despacho: el mismo origen para todos los clientes (Gloria S.A. – Planta Huachipa, La Capitana 190, Lurigancho-Chosica).
export const ALMACEN={nombre:'Almacén Gloria · Planta Huachipa (La Capitana 190, Lurigancho-Chosica)',lat:-12.0053247,lng:-76.9062706};
const LIMA={lat:-12.0464,lng:-77.0428};
let cargando=null;
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

export function cargarGoogle(clave){
  if(window.google?.maps?.importLibrary)return Promise.resolve(window.google.maps);
  if(!clave)return Promise.reject(new Error('Falta la clave de Google Maps (GOOGLE_MAPS_API_KEY en Vercel).'));
  if(!cargando)cargando=new Promise((ok,mal)=>{
    window.__gloriaMapsListo=()=>ok(window.google.maps);
    const s=document.createElement('script');
    s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(clave)}&v=weekly&language=es&region=PE&loading=async&callback=__gloriaMapsListo`;
    s.async=true;s.onerror=()=>{cargando=null;mal(new Error('No se pudo cargar Google Maps. Revisa la clave y sus restricciones.'));};
    document.head.appendChild(s);
  });
  return cargando;
}

// ---------- Selector de ubicación (cliente) ----------
function dialogo(){
  let d=document.getElementById('mapaDialog');
  if(!d){d=document.createElement('dialog');d.id='mapaDialog';d.className='modal gmap-dialog';document.body.appendChild(d);}
  return d;
}
function distritoDe(componentes=[]){
  const tipo=t=>componentes.find(c=>(c.types||[]).includes(t));
  return (tipo('locality')||tipo('sublocality')||tipo('administrative_area_level_3')||tipo('administrative_area_level_2'))?.longText||'';
}
// onConfirmar({direccion,distrito,referencia,lat,lng,place_id,alcance})
export async function abrirSelectorUbicacion({clave,inicial,onConfirmar}){
  const d=dialogo();
  d.innerHTML=`<div class="modal-head"><h2>📍 Ubicación exacta de entrega</h2><button class="close-x" data-gmap-cerrar aria-label="Cerrar">×</button></div>
  <div class="modal-body"><p class="gmap-ayuda">Busca tu local o dirección, elige el resultado y mueve el marcador hasta la puerta exacta donde recibirán el pedido. También puedes tocar el mapa.</p>
  <div class="gmap-buscador" data-gmap-buscador></div><div class="gmap-mapa" data-gmap-mapa><p class="gmap-cargando">Cargando Google Maps…</p></div>
  <label class="field">Dirección de entrega<input data-gmap-dir maxlength="200" placeholder="Se completa al elegir el punto; puedes corregirla"></label>
  <label class="field">Referencia para el conductor (opcional)<input data-gmap-ref maxlength="200" placeholder="Ej.: puerta lateral, frente al grifo"></label>
  <p class="gmap-elegido" data-gmap-elegido>Aún no has elegido una ubicación.</p></div>
  <div class="modal-foot"><button type="button" class="btn secondary" data-gmap-alcance="PEDIDO" disabled>Solo para este pedido</button><button type="button" class="btn primary" data-gmap-alcance="TODOS" disabled>Para todos mis pedidos</button></div>`;
  d.showModal();
  d.querySelector('[data-gmap-cerrar]').onclick=()=>d.close();
  const elegido={};const campoDir=d.querySelector('[data-gmap-dir]');
  campoDir.addEventListener('input',()=>{elegido.direccion=campoDir.value;elegido.editada=true;});
  const pintar=()=>{
    if(!elegido.editada)campoDir.value=elegido.direccion||'';
    d.querySelector('[data-gmap-elegido]').innerHTML=elegido.lat?`<b>${esc(elegido.direccion)}</b>${elegido.distrito?' · '+esc(elegido.distrito):''}<br><small>${elegido.lat.toFixed(6)}, ${elegido.lng.toFixed(6)}${elegido.ajustado?' · punto ajustado a mano':''}</small>`:'Aún no has elegido una ubicación.';
    d.querySelectorAll('[data-gmap-alcance]').forEach(b=>b.disabled=!elegido.lat);
  };
  try{
    const maps=await cargarGoogle(clave);
    const [{Map},{AdvancedMarkerElement},{PlaceAutocompleteElement}]=await Promise.all([maps.importLibrary('maps'),maps.importLibrary('marker'),maps.importLibrary('places')]);
    const centro=inicial?.lat?{lat:Number(inicial.lat),lng:Number(inicial.lng)}:LIMA;
    const caja=d.querySelector('[data-gmap-mapa]');caja.innerHTML='';
    const mapa=new Map(caja,{center:centro,zoom:inicial?.lat?17:12,mapId:'DEMO_MAP_ID',streetViewControl:false,mapTypeControl:true,fullscreenControl:true});
    const marcador=new AdvancedMarkerElement({map:mapa,position:inicial?.lat?centro:null,gmpDraggable:true,title:'Punto de entrega'});
    if(inicial?.lat)Object.assign(elegido,{lat:centro.lat,lng:centro.lng,direccion:inicial.direccion||'',distrito:inicial.distrito||''});
    const {Place,SearchNearbyRankPreference}=await maps.importLibrary('places');
    let consulta=0;
    // Al mover el marcador a mano, la dirección pasa a ser la del lugar más cercano a ese punto (no la anterior).
    const buscarCerca=async p=>{
      const n=++consulta;elegido.direccion='Buscando la dirección de este punto…';elegido.distrito='';elegido.place_id=null;elegido.editada=false;pintar();
      try{
        const {places}=await Place.searchNearby({fields:['displayName','formattedAddress','addressComponents','id'],locationRestriction:{center:p,radius:80},maxResultCount:1,rankPreference:SearchNearbyRankPreference.DISTANCE});
        if(n!==consulta)return;const l=places?.[0];
        if(l){const dir=l.formattedAddress||'';Object.assign(elegido,{direccion:l.displayName&&!dir.startsWith(l.displayName)?`${l.displayName}, ${dir}`:dir,distrito:distritoDe(l.addressComponents),place_id:l.id});}
        else Object.assign(elegido,{direccion:`Punto marcado (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})`});
      }catch{if(n===consulta)Object.assign(elegido,{direccion:`Punto marcado (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})`});}
      if(n===consulta)pintar();
    };
    const mover=(pos,ajuste)=>{const p=typeof pos.lat==='function'?{lat:pos.lat(),lng:pos.lng()}:pos;marcador.position=p;Object.assign(elegido,{lat:p.lat,lng:p.lng});if(ajuste){elegido.ajustado=true;buscarCerca(p);}else pintar();};
    marcador.addListener('dragend',()=>mover(marcador.position,true));
    mapa.addListener('click',e=>mover(e.latLng,true));
    const auto=new PlaceAutocompleteElement({includedRegionCodes:['pe'],locationBias:{center:LIMA,radius:50000}});
    auto.setAttribute('placeholder','Busca tu local o dirección (ej.: Plaza Vea Ate)');
    d.querySelector('[data-gmap-buscador]').appendChild(auto);
    auto.addEventListener('gmp-select',async({placePrediction})=>{
      const lugar=placePrediction.toPlace();
      await lugar.fetchFields({fields:['displayName','formattedAddress','location','addressComponents','id']});
      const dir=lugar.formattedAddress||lugar.displayName||'';
      consulta++;Object.assign(elegido,{direccion:lugar.displayName&&!dir.startsWith(lugar.displayName)?`${lugar.displayName}, ${dir}`:dir,distrito:distritoDe(lugar.addressComponents),place_id:lugar.id,ajustado:false,editada:false});
      mapa.setCenter(lugar.location);mapa.setZoom(18);mover(lugar.location,false);
    });
    pintar();
  }catch(err){d.querySelector('[data-gmap-mapa]').innerHTML=`<div class="notice error">${esc(err.message)}</div>`;}
  d.querySelectorAll('[data-gmap-alcance]').forEach(b=>b.onclick=()=>{
    if(!elegido.lat)return;
    const textoDir=campoDir.value.trim();
    if(!textoDir||/^Buscando/.test(textoDir)){campoDir.focus();return;}
    elegido.direccion=textoDir;
    const ref=d.querySelector('[data-gmap-ref]').value.trim();
    d.close();
    onConfirmar({direccion:String(elegido.direccion).slice(0,200),distrito:elegido.distrito||'',referencia:ref,lat:elegido.lat,lng:elegido.lng,place_id:elegido.place_id||null,alcance:b.dataset.gmapAlcance});
  });
}

// ---------- Rutas reales con tráfico (Transporte) ----------
const cacheRutas=new Map(),cacheMapas=new Map(),cacheGeo=new Map();
const COLORES=['#b91c2b','#2563eb','#7c3aed'];
const minutos=s=>Math.round(Number(String(s||'0').replace('s',''))/60);
async function destinoDe(maps,el){
  if(el.dataset.lat&&el.dataset.lng)return {lat:Number(el.dataset.lat),lng:Number(el.dataset.lng),exacto:true};
  const texto=el.dataset.destino;if(!texto)return null;
  if(cacheGeo.has(texto))return cacheGeo.get(texto);
  const {Place}=await maps.importLibrary('places');
  const {places}=await Place.searchByText({textQuery:texto+', Lima, Perú',fields:['location'],maxResultCount:1,region:'pe'});
  const r=places?.[0]?.location?{lat:places[0].location.lat(),lng:places[0].location.lng(),exacto:false}:null;
  cacheGeo.set(texto,r);return r;
}
async function calcularRutas(clave,origen,destino){
  const k=[origen.lat,origen.lng,destino.lat,destino.lng].map(x=>x.toFixed(5)).join(',');
  const c=cacheRutas.get(k);if(c&&Date.now()-c.t<5*60*1000)return c.rutas;
  const r=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':clave,
    'X-Goog-FieldMask':'routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,routes.polyline.encodedPolyline,routes.warnings,routes.travelAdvisory.speedReadingIntervals,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.legs.steps.localizedValues'},
    body:JSON.stringify({origin:{location:{latLng:{latitude:origen.lat,longitude:origen.lng}}},destination:{location:{latLng:{latitude:destino.lat,longitude:destino.lng}}},
      travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE',computeAlternativeRoutes:true,extraComputations:['TRAFFIC_ON_POLYLINE'],languageCode:'es-419',regionCode:'PE',units:'METRIC'})});
  const j=await r.json();
  if(!r.ok)throw new Error(j?.error?.message||'Google no devolvió rutas.');
  const rutas=(j.routes||[]).map((x,i)=>({i,min:minutos(x.duration),min_sin_trafico:minutos(x.staticDuration),km:(Number(x.distanceMeters||0)/1000).toFixed(1),
    via:x.description||'Ruta '+(i+1),poli:x.polyline?.encodedPolyline,trafico:x.travelAdvisory?.speedReadingIntervals||[],
    pasos:(x.legs||[]).flatMap(l=>l.steps||[]).map(s=>({texto:s.navigationInstruction?.instructions||'',dist:s.localizedValues?.distance?.text||''})).filter(s=>s.texto)}))
    .sort((a,b)=>a.min-b.min);
  cacheRutas.set(k,{t:Date.now(),rutas});return rutas;
}
function panelRutas(el,rutas,sel,destino){
  const lista=rutas.map((r,i)=>`<button type="button" class="gmap-ruta-op ${i===sel?'sel':''}" data-gmap-ruta-op="${i}"><span class="dot" style="background:${COLORES[i]||'#64748b'}"></span><b>${i===0?'⭐ Óptima · ':''}${esc(r.via)}</b><small>${r.min} min con tráfico actual · ${r.km} km${r.min>r.min_sin_trafico?` · +${r.min-r.min_sin_trafico} min por tráfico`:''}</small></button>`).join('');
  const pasos=(rutas[sel]?.pasos||[]).map(p=>`<li>${esc(p.texto)}${p.dist?` <small>(${esc(p.dist)})</small>`:''}</li>`).join('');
  el.querySelector('[data-gmap-panel]').innerHTML=`<div class="gmap-rutas">${lista}</div>${destino.exacto?'':'<p class="gmap-aviso">Destino aproximado: la dirección no tiene punto exacto marcado en el mapa.</p>'}<details class="gmap-pasos" open><summary>Indicaciones de la ruta seleccionada</summary><ol>${pasos||'<li>Sin indicaciones.</li>'}</ol></details>`;
}
// Busca en la página los contenedores [data-gmap-ruta] y los llena (reutilizando el mapa si ya existía).
export async function hidratarRutas(clave){
  for(const el of document.querySelectorAll('[data-gmap-ruta]')){
    const clavePedido=el.dataset.gmapRuta;
    const previo=cacheMapas.get(clavePedido);
    if(previo){el.replaceWith(previo.nodo);continue;}
    if(el.dataset.listo)continue;el.dataset.listo='1';
    try{
      const maps=await cargarGoogle(clave);
      const [{Map,TrafficLayer,Polyline},{AdvancedMarkerElement,PinElement},geometria,{LatLngBounds}]=await Promise.all([maps.importLibrary('maps'),maps.importLibrary('marker'),maps.importLibrary('geometry'),maps.importLibrary('core')]);
      const destino=await destinoDe(maps,el);
      if(!destino)throw new Error('El pedido no tiene dirección de entrega.');
      const caja=el.querySelector('[data-gmap-lienzo]');caja.innerHTML='';
      const mapa=new Map(caja,{center:ALMACEN,zoom:12,mapId:'DEMO_MAP_ID',streetViewControl:false,fullscreenControl:true});
      new TrafficLayer().setMap(mapa);
      new AdvancedMarkerElement({map:mapa,position:ALMACEN,title:ALMACEN.nombre,content:new PinElement({glyph:'🏭',background:'#24374e',borderColor:'#fff'}).element});
      new AdvancedMarkerElement({map:mapa,position:destino,title:el.dataset.destino||'Destino',content:new PinElement({glyph:'📦',background:'#b91c2b',borderColor:'#fff'}).element});
      const rutas=await calcularRutas(clave,ALMACEN,destino);
      if(!rutas.length)throw new Error('Google no encontró rutas para este destino.');
      let sel=0;const lineas=[];const limites=new LatLngBounds();limites.extend(ALMACEN);limites.extend(destino);
      const dibujar=()=>{lineas.forEach((l,i)=>l.setOptions({strokeOpacity:i===sel?0.95:0.45,strokeWeight:i===sel?7:4,zIndex:i===sel?10:1}));panelRutas(el,rutas,sel,destino);};
      rutas.forEach((r,i)=>{
        const path=geometria.encoding.decodePath(r.poli||'');path.forEach(p=>limites.extend(p));
        const linea=new Polyline({map:mapa,path,strokeColor:COLORES[i]||'#64748b',clickable:true});
        linea.addListener('click',()=>{sel=i;dibujar();});lineas.push(linea);
      });
      mapa.fitBounds(limites,40);dibujar();
      el.addEventListener('click',e=>{const b=e.target.closest('[data-gmap-ruta-op]');if(!b)return;sel=Number(b.dataset.gmapRutaOp);dibujar();});
      el.querySelector('[data-gmap-estado]').textContent=`Tráfico en vivo de Google · actualizado ${new Date().toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'})}. Toca una ruta para ver sus indicaciones.`;
      cacheMapas.set(clavePedido,{nodo:el});
    }catch(err){el.querySelector('[data-gmap-lienzo]').innerHTML=`<div class="notice error">${esc(err.message)}</div>`;}
  }
}
export function contenedorRutas(idPedido,cliente){
  const destino=[cliente?.direccion,cliente?.distrito].filter(Boolean).join(', ');
  return `<section class="card ef-panel gmap-transporte" data-gmap-ruta="${esc(idPedido+'|'+(cliente?.lat||destino))}" data-destino="${esc(destino)}" ${cliente?.lat&&cliente?.lng?`data-lat="${esc(cliente.lat)}" data-lng="${esc(cliente.lng)}"`:''}>
  <h2>🗺️ Ruta real con tráfico en vivo</h2><p class="ef-muted" data-gmap-estado>Calculando rutas con Google Maps…</p>
  <div class="gmap-mapa" data-gmap-lienzo><p class="gmap-cargando">Cargando mapa…</p></div><div data-gmap-panel></div>
  <p class="ef-muted">Origen: ${esc(ALMACEN.nombre)} → ${esc(destino||'destino por confirmar')}. La línea roja más gruesa es la ruta seleccionada; los colores del mapa muestran el tráfico actual.</p></section>`;
}
