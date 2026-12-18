// TMS interactivo (venta normal): planificación de flota, tripulación y rutas; despacho en Almacén con carga en vivo;
// paradas del camión durante el tránsito. Camión dibujado en 3D isométrico (SVG): pallets propios y de otros pedidos.
import {FLOTA_TMS,PLANTA,CAJAS_PALLET,PESO_CAJA,VOL_CAJA,decodificar} from './tms-modelo.js?v=2';
import {ordenesSinGoogle,tramosSinGoogle,MIN_AYUDANTE} from './tms-flujo.js?v=1';

const hhmm=x=>String(x||'').slice(11,16)||String(x||'');
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const COL={'PRD-001':'#2563eb','PRD-002':'#d97706','PRD-003':'#0891b2'};
// ---------- camión 3D isométrico ----------
// propios: cajas de nuestro pedido (rojo Gloria), otros: [{cajas,producto}] · visibles: fracción de nuestros pallets presentes.
export function camion3D(v,{propias=0,otros=[],visibles=1,ancho=300}={}){
  const filas=2,cols=Math.ceil(v.pallets/filas),cw=34,cd=30,ch=26,ox=40,oy=70;
  const iso=(x,y,z)=>[ox+(x-y)*0.866,oy+(x+y)*0.5-z];
  const pt=a=>a.map(p=>p.map(n=>n.toFixed(1)).join(',')).join(' ');
  const L=cols*cw,W=filas*cd,H=ch*1.6;
  const caja=(x,y,col,op=1,t='')=>{const a=iso(x,y,0),b=iso(x+cw-3,y,0),c=iso(x+cw-3,y+cd-3,0),d=iso(x,y+cd-3,0),a2=iso(x,y,ch),b2=iso(x+cw-3,y,ch),c2=iso(x+cw-3,y+cd-3,ch),d2=iso(x,y+cd-3,ch);
    return `<g opacity="${op}"><title>${t}</title><polygon points="${pt([a2,b2,c2,d2])}" fill="${col}" stroke="#0f172a" stroke-width=".6"/><polygon points="${pt([d,c,c2,d2])}" fill="${col}" stroke="#0f172a" stroke-width=".6" style="filter:brightness(.78)"/><polygon points="${pt([b,c,c2,b2])}" fill="${col}" stroke="#0f172a" stroke-width=".6" style="filter:brightness(.62)"/></g>`;};
  const slots=[];for(let i=0;i<cols;i++)for(let j=0;j<filas;j++)slots.push([i*cw,j*cd]);
  const pals=[];for(const o of otros){let c=o.cajas;while(c>0&&pals.length<slots.length){pals.push({col:'#94a3b8',t:`${o.cliente||'Otro pedido'} · ${Math.min(CAJAS_PALLET,c)} cajas`});c-=CAJAS_PALLET;}}
  const nP=Math.ceil(propias/CAJAS_PALLET),vis=Math.round(nP*visibles);
  for(let k=0;k<nP&&pals.length<slots.length;k++)pals.push({col:k<vis?'#b91c2b':'#fecaca',op:k<vis?1:0.18,t:`Tu pedido · pallet ${k+1}`});
  // Contenedor: piso y paredes traseras translúcidas; cabina al frente.
  const p0=iso(0,0,0),p1=iso(L,0,0),p2=iso(L,W,0),p3=iso(0,W,0),q0=iso(0,0,H),q1=iso(L,0,H),q3=iso(0,W,H);
  const cab=[iso(-24,0,0),iso(0,0,0),iso(0,W,0),iso(-24,W,0)],cabT=[iso(-24,0,H*0.8),iso(0,0,H*0.8),iso(0,W,H*0.8),iso(-24,W,H*0.8)];
  const orden=slots.map((s,i)=>({s,p:pals[i]})).filter(x=>x.p).sort((a,b)=>(a.s[0]+a.s[1])-(b.s[0]+b.s[1]));
  const maxX=iso(L,W,0)[0]+20,maxY=iso(L,W,0)[1]+20;
  return `<svg viewBox="0 0 ${Math.max(ancho,maxX)} ${maxY}" class="tms-iso" role="img" aria-label="Interior del camión en 3D">
    <polygon points="${pt([cabT[0],cabT[1],cabT[2],cabT[3]])}" fill="#cbd5e1" stroke="#334155"/><polygon points="${pt([cab[3],cab[2],cabT[2],cabT[3]])}" fill="#94a3b8" stroke="#334155"/>
    <polygon points="${pt([p0,p1,p2,p3])}" fill="#e2e8f0" stroke="#334155"/>
    <polygon points="${pt([p0,p1,q1,q0])}" fill="#f8fafc" fill-opacity=".55" stroke="#64748b"/><polygon points="${pt([p0,p3,q3,q0])}" fill="#f1f5f9" fill-opacity=".55" stroke="#64748b"/>
    ${orden.map(x=>caja(x.s[0]+1,x.s[1]+1,x.p.col,x.p.op??1,x.p.t)).join('')}</svg>`;
}
const barra=(n,p,extra='')=>`<div class="ef-progress-row"><span>${n}</span><b>${p} %${extra}</b><div class="ef-meter"><i style="width:${Math.min(100,p)}%"></i></div></div>`;
export const ETAPAS_PLAN=['Planificación y Flota','Tripulación','Rutas','Despacho (Almacén)','Tránsito GPS','Entrega y pago'];
const pasos=(i,h)=>`<div class="wms-etapas tms-etapas">${ETAPAS_PLAN.map((s,k)=>`<span class="${k<i?'hecho':k===i?'actual':''}">${k+1} · ${s}</span>`).join('')}</div>`;

// ---------- etapas 1–3 (antes de la guía) ----------
export function htmlPlanTMS(rec,h,ui={}){
  const e=h.esc,x=rec.tms_plan,idp=corto(rec.pedido.id_pedido),c=x.carga;
  const resumen=`<p class="ef-muted">Pedido <b>#${idp}</b> · ${e(rec.cliente?.razon_social||'')} · ${c.cajas} cajas (${c.peso_kg} kg · ${c.volumen_m3} m³ · ${c.fresca?`${c.fresca} de leche fresca en frío`:'carga seca'}) · entrega ${e(x.fecha)} · ventana ${e(x.ventana)}</p>`;
  let cuerpo='';
  if(x.etapa===1){
    cuerpo=`<h3>1 · Elige el vehículo</h3><p class="ef-muted">Solo se pueden elegir camiones que ya llevan 1 o 2 pedidos y tienen espacio y temperatura compatibles. Los llenos y los vacíos se ven, pero quedan bloqueados.</p>
    <div class="tms-flota">${x.flota.map(v=>`<article class="tms-veh ${v.habilitado?'ok':'bloq'} ${v.id===x.recomendado?'reco':''}">
      <header><b>${e(v.id)} · ${e(v.placa)}</b>${v.habilitado?h.badge(v.rank===1?'★ Recomendado':`Opción ${v.rank}`,v.rank===1?'success':'neutral'):h.badge(v.estado==='LLENO'?'Lleno':v.estado==='VACIO'?'Vacío':'No compatible','neutral')}</header>
      <small>${e(v.tipo)}</small>${camion3D(v,{propias:v.habilitado?c.cajas:0,otros:v.pedidos})}
      ${barra('Ocupado hoy',v.ocupacion_pct)}${v.habilitado?barra('Con tu pedido',v.ocupacion_final_pct,` · ${v.peso_final_kg} kg`):''}
      <ul class="tms-veh-ped">${v.pedidos.map(p=>`<li>📦 ${e(p.cliente)} · ${p.cajas} cajas</li>`).join('')||'<li>Sin pedidos cargados</li>'}</ul>
      <p class="tms-veh-cond">👤 ${e(v.conductor.nombre)} · ${v.conductor.horas_hoy} h conducidas hoy · ${e(v.conductor.estado_fisico)}</p>
      ${v.habilitado?`<p class="ef-muted">${v.paradas} parada(s) · ~${v.horas_ruta} h de ruta${v.excepcion?` · ${e(v.excepcion)}`:''}</p>${h.button(`Elegir ${v.id}`,`data-tms-plan="vehiculo" data-veh="${e(v.id)}"`,v.id===x.recomendado?'primary sm':'outline sm')}`:`<p class="tms-veh-motivo">🔒 ${e(v.motivo)}</p>`}
    </article>`).join('')}</div>`;
  }else if(x.etapa===2){
    const o=x.tripulacion_opciones,cd=o.conductor,sel=ui.ayudante||'';
    cuerpo=`<h3>2 · Tripulación</h3><div class="tms-crew-plan"><article class="tms-cond"><small>CONDUCTOR DE ${e(x.vehiculo)}</small><b>${e(cd.nombre)}</b>
      <ul><li>Edad: ${cd.edad} años</li><li>Experiencia: ${cd.experiencia} años · licencia ${e(cd.licencia)}</li><li>Horas conducidas hoy: ${cd.horas_hoy} h (puede ${cd.puede_horas} h más)</li><li>Estado físico: ${e(cd.estado_fisico)}</li><li>Conoce: ${e(cd.zonas)}</li></ul></article>
      <article><small>AYUDANTE DE CARGA</small><p>Carga total del camión: <b>${o.total_cajas} cajas</b> (tu pedido + los que ya lleva).</p>
      ${o.permite_ayudante?`<p class="ef-muted">Con ${MIN_AYUDANTE} cajas o más puedes asignar un ayudante (orden de prioridad):</p>`:`<div class="notice">Carga total menor a ${MIN_AYUDANTE} cajas: no requiere ayudante.</div>`}
      <div class="tms-ayud">${o.ayudantes.map(a=>`<label class="${a.habilitado?'':'bloq'}"><input type="radio" name="tmsAyudante" value="${e(a.id)}" ${a.habilitado?'':'disabled'} ${sel===a.id?'checked':''}> <b>${a.prioridad}. ${e(a.nombre)}</b> · ${a.edad} años · ${a.experiencia} años de experiencia · ${e(a.especialidad)}${a.motivo?` · <i>${e(a.motivo)}</i>`:''}</label>`).join('')}
      <label><input type="radio" name="tmsAyudante" value="" ${sel===''?'checked':''}> Sin ayudante</label></div></article></div>
      ${h.button('Confirmar tripulación','data-tms-plan="tripulacion"','primary')}`;
  }else if(x.etapa===3){
    const rs=x.rutas;
    cuerpo=`<h3>3 · Rutas para las ${x.paradas.length} paradas</h3>${!rs?`<div class="loader"><div class="spin"></div><p>Calculando rutas con el tráfico de ahora (Google Maps)…</p></div>`:
      `<div class="tms-rutas">${rs.map(r=>`<article class="tms-ruta-op"><header><b>${r.fuente==='conductor'?`🧑‍✈️ Recomendada por ${e(x.tripulacion?.conductor?.nombre||'el conductor')}`:'🧭 Óptima del sistema'}</b><small>${e(r.via||'')}</small></header>
        <div class="tms-ruta-kpi"><span>${r.km} km</span><span>${Math.round(r.min_total)} min con descargas</span><span>${r.galones} gal · S/ ${r.costo}</span><span>Sale ${e(r.hora_salida)}</span></div>
        <ol class="tms-paradas">${r.paradas.map(p=>`<li class="${p.propio?'propia':''}"><b>${p.orden}. ${e(p.cliente)}</b> · ${p.cajas} cajas · llega ${e(p.eta)}${p.propio?' ← tu pedido':''}</li>`).join('')}</ol>
        ${r.llega?'':`<div class="notice warn">No llega dentro de la ventana ${e(x.ventana)}.</div>`}
        ${h.button('Confirmar esta ruta y volver a Almacén','data-tms-plan="ruta" data-ruta="'+e(r.id)+'"',r.fuente==='sistema'?'primary':'outline')}</article>`).join('')}</div>`}`;
  }
  return pasos(x.etapa-1,h)+`<section class="card ef-panel tms-plan">${resumen}${cuerpo}</section>`;
}
// Rutas con Google (paradas optimizadas por el sistema y orden del conductor) o estimadas si no hay clave.
export async function calcularRutasPlan(clave,x){
  const ps=x.paradas,o=ordenesSinGoogle(ps),alts=[];
  const google=async(orden,{optimizar=false,sinPeaje=false}={})=>{
    const ult=orden.at(-1),inter=orden.slice(0,-1).map(p=>({location:{latLng:{latitude:p.lat,longitude:p.lng}}}));
    const r=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':clave,
      'X-Goog-FieldMask':'routes.description,routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.distanceMeters,routes.legs.duration,routes.optimizedIntermediateWaypointIndex,routes.travelAdvisory.tollInfo'},
      body:JSON.stringify({origin:{location:{latLng:{latitude:PLANTA.lat,longitude:PLANTA.lng}}},destination:{location:{latLng:{latitude:ult.lat,longitude:ult.lng}}},intermediates:inter,travelMode:'DRIVE',routingPreference:'TRAFFIC_AWARE',
        optimizeWaypointOrder:optimizar&&inter.length>1,extraComputations:['TOLLS'],routeModifiers:{avoidTolls:sinPeaje,vehicleInfo:{emissionType:'DIESEL'}},languageCode:'es-419',regionCode:'PE',units:'METRIC'})});
    const j=await r.json();if(!r.ok||!j.routes?.[0])throw Error(j?.error?.message||'Google no devolvió rutas.');
    const x0=j.routes[0],idx=x0.optimizedIntermediateWaypointIndex,ord=optimizar&&Array.isArray(idx)&&idx.length?[...idx.map(i=>orden[i]),ult]:orden;
    return {via:x0.description||'Ruta Google',orden:ord.map(p=>p.id),legs:x0.legs.map(l=>({km:Math.round(Number(l.distanceMeters||0)/100)/10||0.1,min:Math.max(1,Math.round(Number(String(l.duration||'60s').replace('s',''))/60))})),
      peajes:(x0.travelAdvisory?.tollInfo?.estimatedPrice||[]).reduce((s,p)=>s+Number(p.units||0)+Number(p.nanos||0)/1e9,0),poli:x0.polyline?.encodedPolyline};
  };
  if(clave){try{
    alts.push({id:'R1',fuente:'sistema',...await google(o.sistema,{optimizar:true})});
    alts.push({id:'R2',fuente:'sistema',...await google(o.sistema,{optimizar:true,sinPeaje:true}),via:'Sistema: orden óptimo evitando peajes'});
    alts.push({id:'R3',fuente:'conductor',...await google(o.conductor,{sinPeaje:true}),via:'Chofer: su orden por zonas, sin peajes'});
    alts.push({id:'R4',fuente:'conductor',...await google(o.conductor),via:'Chofer: su orden por zonas, por vías rápidas'});}catch{alts.length=0;}}
  if(!alts.length)for(const [id,fuente,orden,via,fk,fm,peaje] of [['R1','sistema',o.sistema,'Sistema: vecino más cercano (estimada)',1,1,0],['R2','sistema',o.sistema,'Sistema: por Vía Expresa con peaje (estimada)',1.06,0.9,5.5],
    ['R3','conductor',o.conductor,'Chofer: barrido por zonas (estimada)',1,1,0],['R4','conductor',o.conductor,'Chofer: evita la hora punta por avenidas (estimada)',1.1,0.95,0]]){
    const t=tramosSinGoogle(orden);alts.push({id,fuente,via,orden:orden.map(p=>p.id),legs:t.legs.map(l=>({km:Math.round(l.km*fk*10)/10,min:Math.max(1,Math.round(l.min*fm))})),pts:t.pts,peajes:peaje});}
  return alts;
}

// ---------- despacho en Almacén: plan de carga, guía y carga en vivo ----------
export function estadoCarga(g,ahora){
  const t=g.transporte;if(!t?.carga)return null;
  const ini=Date.parse(t.carga.inicio.slice(0,16)+':00Z'),fin=ini+t.carga.min*60000,now=Date.parse(String(ahora).slice(0,16)+':00Z');
  return {pct:Math.max(0,Math.min(100,Math.round(100*(now-ini)/(fin-ini)))),fin:new Date(fin).toISOString().slice(0,16),completa:now>=fin,confirmada:!!t.carga_confirmada_sim};
}
export function htmlDespacho(rec,h,ahora){
  const g=(rec.guias||[]).find(x=>x.estado==='EMITIDA'&&x.transporte?.paradas);if(!g)return '';
  const e=h.esc,t=g.transporte,v=FLOTA_TMS.find(x=>x.id===t.vehiculo),c=estadoCarga(g,ahora);
  return `<section class="card ef-panel tms-despacho"><h2>🚛 Despacho · plan de carga y guía</h2>
    <div class="tms-despacho-grid"><div>${camion3D(v,{propias:t.cajas,otros:t.otros_pedidos||[],visibles:c.pct/100})}</div>
    <div><p><b>${e(t.docs?.PC||'PC')}</b> Plan de carga · <b>${e(g.numero)}</b> Guía de remisión electrónica</p>
      <p>Camión <b>${e(t.vehiculo)}</b> · placa <b>${e(t.placa)}</b> · chofer <b>${e(t.conductor)}</b>${t.ayudante?` · ayudante ${e(t.ayudante.nombre)}`:''}</p>
      ${barra('Carga del pedido al camión',c.pct,` · fin ${hhmm(c.fin)}`)}
      <p class="ef-muted">Pedro Salazar sube ${t.cajas} cajas desde el staging (${Math.ceil(t.cajas/CAJAS_PALLET)} pallet(s)). Peso del camión al salir: ${((t.ocupacion_final_pct||0))} % de ocupación.</p>
      ${c.confirmada?`<div class="notice success">Carga confirmada. El conductor ya puede salir.</div>${h.button('Ir a Tránsito GPS →','data-view="ag_transporte"','primary sm')}`:c.completa?h.button('✅ Sí, todo el pedido está en el camión',`data-tms-plan="carga" data-guia="${e(g.id)}"`,'primary'):'<p class="ef-muted">Cuando termine el tiempo de carga te pediré confirmarlo en el chat.</p>'}</div></div></section>`;
}
// ---------- paradas durante el tránsito ----------
export function htmlParadas(g,tel,h){
  const e=h.esc,t=g.transporte;if(!t?.paradas||!tel)return '';
  const EST={PENDIENTE:['Pendiente','neutral'],EN_DESCARGA:['Descargando','warn'],EN_CLIENTE:['En el cliente','warn'],ENTREGADA:['Entregada','success']};
  const prop=tel.paradas.find(p=>p.propio),v=FLOTA_TMS.find(x=>x.id===t.vehiculo);
  const salen=tel.descarga?tel.descarga.pct/100:g.estado==='ENTREGADA'?1:0;
  const otrosEnCamion=(t.otros_pedidos||[]).filter(o=>!tel.paradas.find(p=>p.id===o.id&&p.estado==='ENTREGADA'));
  const cajasDentro=otrosEnCamion.reduce((s,o)=>s+o.cajas,0)+Math.round(t.cajas*(1-salen));
  return `<section class="card ef-panel"><h2>Paradas del camión ${e(t.vehiculo)} · tu pedido es la parada ${prop.orden}</h2>
    <div class="tms-despacho-grid"><ol class="tms-paradas en-vivo">${tel.paradas.map(p=>{const [tx,c]=EST[p.estado]||[p.estado,'neutral'];return `<li class="${p.propio?'propia':''}"><b>${p.orden}. ${e(p.cliente)}</b>${p.distrito?` · ${e(p.distrito)}`:''} · ${p.cajas} cajas ${h.badge(tx,c)}<br><small>${p.llegada_real?`Llegó ${hhmm(p.llegada_real)}`:`Llega ~${hhmm(p.eta)||e(p.eta||'')}`}${p.salida_real?` · salió ${hhmm(p.salida_real)}`:''}${p.propio?' ← tu pedido':''}</small></li>`;}).join('')}</ol>
    <div>${camion3D(v,{propias:t.cajas,otros:otrosEnCamion,visibles:1-salen})}
      ${barra('Peso a bordo',Math.round(100*cajasDentro*PESO_CAJA/v.kg),` · ${cajasDentro*PESO_CAJA} kg`)}${barra('Volumen a bordo',Math.round(100*cajasDentro*VOL_CAJA/v.m3))}
      ${tel.descarga?`<p><b>Descarga de tu pedido ${tel.descarga.pct} %</b> · termina ${hhmm(tel.descarga.fin)}</p>`:''}</div></div></section>`;
}
