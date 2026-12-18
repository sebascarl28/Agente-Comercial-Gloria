// Pantallas por etapa de Almacén y Transporte (venta normal): un título, los pasos del agente y SOLO lo de la etapa actual.
// El chat registra cada acción; los botones quedan solo donde hay que elegir (camión, ayudantes, ruta, documentos).
import {FASES,PASOS_ALMACEN,PASOS_TMS,despuesDe,guiaActual} from './flujo-pedido.js?v=4';
import {programa,estadoEtapas} from './almacen-guia.js?v=3';
import {chipsHtml,sugerenciasAlmacen} from './chat-sugerencias.js?v=3';
import {FLOTA_TMS,CAJAS_PALLET,PESO_CAJA,PLANTA} from './tms-modelo.js?v=2';
import {resumenEntregas} from './pedido-entregas.js?v=3';

const hh=iso=>String(iso||'').slice(11,16)||String(iso||'');
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const NOM={'PRD-001':'Leche entera UHT (caja)','PRD-002':'Leche evaporada (lata)','PRD-003':'Leche fresca (botella)'};
const HITO={PICKING:'picking',PACKING:'packing',DOCUMENTOS:'docs',CARGA:'carga',FLOTA:'plan',TRIPULACION:'plan',RUTAS:'plan',TRANSITO:'salida',ENTREGA:'entrega'};

// ---------- pasos del agente ----------
function pasos(f,lista,rec,ahora,h){
  let hit=[];try{const p=programa(rec,ahora);hit=p?estadoEtapas(rec,p,ahora):[];}catch{}
  const items=(f.k==='CALIDAD'&&lista===PASOS_ALMACEN?['CALIDAD',...lista]:lista).map((k,i)=>{
    const est=f.k===k?'actual':despuesDe(f.k,k)?'hecho':'';const x=hit.find(y=>y.k===HITO[k]);
    return `<li class="${est}"><i>${est==='hecho'?'✓':i+1}</i><span>${h.esc(FASES[k].t)}</span>${x&&est!=='hecho'&&k!=='TRIPULACION'&&k!=='RUTAS'?`<small>${hh(x.ini)}</small>`:''}</li>`;});
  return `<ol class="flujo-pasos">${items.join('')}</ol>`;
}
function estado(f,h,{fin=false,ultimo=false,texto=''}={}){
  if(fin)return `<div class="flujo-fin"><b>${ultimo?'✅ PEDIDO ENTREGADO':`✅ ENTREGA ${f.entregaFin} FINALIZADA`}</b><span>${h.esc(texto)}</span></div>`;
  return `<div class="flujo-ahora"><b>👉 ${h.esc(f.texto||'')}</b>${f.espera?`<span class="flujo-espera">⏳ ${h.esc(f.espera.texto)} · pulsa <b>⏭ Siguiente acción</b> para adelantar el reloj</span>`:''}</div>`;
}
const cabecera=(icono,titulo,rec,f,h)=>h.head(icono,titulo,`Pedido #${corto(rec.pedido.id_pedido)} · ${rec.cliente?.razon_social||''} · ${f.total>1?`Entrega ${f.entrega} de ${f.total}`:'Entrega única'}`);

// ---------- chat ----------
function chat(id,titulo,mensajes,rolPropio,chips,attr,placeholder,h){
  const b=mensajes.map(m=>`<div class="chat-row ${m.rol===rolPropio?'client':''}">${m.rol===rolPropio?'':'<div class="avatar">'+(rolPropio==='operario'?'W':'T')+'</div>'}<div class="bubble">${h.esc(m.texto)}</div></div>`).join('');
  return `<section class="card ef-panel ef-wms-chat flujo-chat"><h2>${h.esc(titulo)}</h2><div class="chat-messages">${b}</div>${chipsHtml(chips,attr,h,{destino:`#${id} textarea`})}
    <form class="composer" id="${id}"><textarea name="mensaje" required maxlength="500" aria-label="Mensaje" placeholder="${h.esc(placeholder)}"></textarea><button type="submit" aria-label="Enviar mensaje">➤</button></form></section>`;
}

// ---------- documentos: plan de carga (PC) y guía de remisión electrónica (GRE) ----------
// Trazabilidad documental: cada documento muestra de qué nace y qué genera (pedido → OP → lote → PC → guía → POD → factura → cobro).
export function trazaDocumental(rec,g,h,actual=''){
  const e=h.esc,t=g?.transporte||{},pod=g&&(rec.recepciones||[]).find(r=>r.id_guia===g.id);
  const fe=pod&&(rec.bitacora||[]).find(b=>b.detalle?.tipo==='FACTURA_EMITIDA'&&b.detalle.recepciones?.some(x=>x.id_recepcion===pod.id));
  const fac=fe&&(rec.facturas||[]).find(f=>f.id===fe.detalle.id_factura),cx=fac&&(rec.cuentas_por_cobrar||[]).find(c=>c.id_factura===fac.id);
  const cobros=cx?(rec.cobros||[]).filter(c=>c.id_cxc===cx.id):[];
  const ops=[...new Set((rec.produccion||[]).map(p=>p.id_plan).filter(Boolean))];
  const lotes=[...new Set((t.lotes||[]).map(l=>l.id_lote).filter(x=>x&&!/^Producci/.test(x)))];
  const paso=(k,t2,v,ok=true)=>`<li class="${k===actual?'actual':''} ${ok?'':'pend'}"><small>${t2}</small><b>${v}</b></li>`;
  return `<ol class="doc-traza" aria-label="Documentos relacionados">
    ${paso('PED','Pedido','#'+e(corto(rec.pedido.id_pedido)))}
    ${paso('OP','OP',ops.length?ops.map(e).join(', '):'Stock disponible')}
    ${paso('LOT','Lote(s)',lotes.length?lotes.slice(0,3).map(e).join(', ')+(lotes.length>3?' …':''):'—',lotes.length>0)}
    ${paso('PC','Plan de carga',e(t.docs?.PC||'—'),!!t.docs?.PC)}
    ${paso('GRE','Guía',e(g?.numero||'—'),!!g)}
    ${paso('POD','POD',pod?`${e(pod.constancia?.recibido_por||'')} ${e(pod.constancia?.hora||'')}`:'Pendiente',!!pod)}
    ${paso('FAC','Factura',fac?e(fac.numero):'Sin autorizar',!!fac)}
    ${paso('COB','Cobro',cobros.length?cobros.map(c=>e(String(c.medio||'').replace(/^SIMULADO:/,''))).join(', '):rec.pedido.forma_pago==='CONTADO'?'Contra entrega':'Pendiente',cobros.length>0)}
  </ol>`;
}
const firmas=(...xs)=>`<div class="doc-firmas">${xs.map(([r,n])=>`<div><span>${n||'&nbsp;'}</span><small>${r}</small></div>`).join('')}</div>`;
export function htmlDocumentos(rec,g,h){
  const e=h.esc,t=g.transporte,c=rec.cliente||{},lotes=t.lotes||[],pal=Math.max(1,Math.ceil(t.cajas/CAJAS_PALLET));
  const ay=(t.ayudantes||[]).map(a=>a.nombre).join(', ')||'Sin ayudante';
  const filasPC=lotes.map((l,i)=>`<tr><td>${Math.floor(i*pal/Math.max(1,lotes.length))+1}</td><td>${e(NOM[l.id_producto]||l.id_producto)}</td><td>${e(l.id_lote)}</td><td>${l.cajas}</td><td>${l.cajas*PESO_CAJA} kg</td><td>${l.id_producto==='PRD-003'?'2–6 °C':'Ambiente'}</td></tr>`).join('');
  const prop=(t.paradas||[]).find(p=>p.propio);
  const pc=`<article class="doc-hoja"><header><div><small>PLAN DE CARGA</small><h3>${e(t.docs?.PC||'PC')}</h3></div><img src="/assets/logo-gloria.png" alt="Gloria" height="34"></header>${trazaDocumental(rec,g,h,'PC')}
    <dl><dt>Pedido</dt><dd>#${corto(rec.pedido.id_pedido)} · ${e(c.razon_social||'')}</dd><dt>Guía asociada</dt><dd>${e(g.numero)}</dd><dt>Camión</dt><dd>${e(t.vehiculo)} · placa ${e(t.placa)} · ${e(t.vehiculo_tipo||'')}</dd>
      <dt>Chofer</dt><dd>${e(t.conductor)}</dd><dt>Ayudante(s)</dt><dd>${e(ay)}</dd><dt>Salida</dt><dd>${e(String(g.fecha).slice(0,10))} ${e(t.hora_salida||'')}</dd>
      <dt>Parada</dt><dd>${prop?`${prop.orden} de ${t.paradas.length} (carga LIFO: tu pedido sube ${prop.orden===t.paradas.length?'primero':'según su orden de descarga'})`:'—'}</dd><dt>Temperatura</dt><dd>${e(t.temperatura_objetivo||'')}</dd></dl>
    <table class="data-table"><thead><tr><th>Pallet</th><th>Producto</th><th>Lote</th><th>Cajas</th><th>Peso</th><th>Conservación</th></tr></thead><tbody>${filasPC}</tbody>
    <tfoot><tr><td colspan="3"><b>Total · ${pal} pallet(s) · ${t.volumen_m3} m³</b></td><td><b>${t.cajas}</b></td><td><b>${t.peso_kg} kg</b></td><td></td></tr></tfoot></table>
    <p class="doc-obs"><b>Instrucciones:</b> cargar en orden inverso a la descarga (LIFO), sin apilar más de lo que admite el pallet; ${t.modo==='frio'?'cámara a 2–6 °C antes de cargar; ':''}precintar el furgón y anotar el precinto en la guía.</p>
    ${firmas(['Preparó · Almacén (WMS)','Pedro Salazar'],['Verificó la carga · Conductor',e(t.conductor)],['Precinto N.º',''])}</article>`;
  const lineas=(g.lineas||[]).map((l,i)=>`<tr><td>${i+1}</td><td>${e(l.id_producto)}</td><td>${e(NOM[l.id_producto]||l.id_producto)}</td><td>CAJ</td><td>${l.cajas}</td><td>${l.cajas*PESO_CAJA} kg</td></tr>`).join('');
  const gre=`<article class="doc-hoja"><header><div><small>GUÍA DE REMISIÓN ELECTRÓNICA · REMITENTE</small><h3>${e(g.numero)}</h3></div><img src="/assets/logo-gloria.png" alt="Gloria" height="34"></header>${trazaDocumental(rec,g,h,'GRE')}
    <dl><dt>Fecha de emisión</dt><dd>${e(String(g.fecha).slice(0,10))}</dd><dt>Remitente</dt><dd>Leche Gloria (demo) · RUC 20000000001</dd><dt>Destinatario</dt><dd>${e(c.razon_social||'')}${c.ruc?` · RUC ${e(c.ruc)}`:''}</dd>
      <dt>Punto de partida</dt><dd>${e(PLANTA.nombre)}</dd><dt>Punto de llegada</dt><dd>${e([c.direccion,c.distrito].filter(Boolean).join(', ')||c.razon_social||'')}</dd>
      <dt>Motivo</dt><dd>Venta</dd><dt>Modalidad</dt><dd>Transporte privado</dd><dt>Inicio del traslado</dt><dd>${e(String(g.fecha).slice(0,10))} ${e(t.hora_salida||'')}</dd>
      <dt>Vehículo</dt><dd>${e(t.placa)} · ${e(t.vehiculo_tipo||t.vehiculo||'')}</dd><dt>Conductor</dt><dd>${e(t.conductor)} · licencia A-IIIc</dd><dt>Documentos relacionados</dt><dd>Pedido #${corto(rec.pedido.id_pedido)} · ${e(t.docs?.PC||'')}</dd></dl>
    <table class="data-table"><thead><tr><th>#</th><th>Código</th><th>Descripción</th><th>Unidad</th><th>Cantidad</th><th>Peso</th></tr></thead><tbody>${lineas}</tbody>
    <tfoot><tr><td colspan="4"><b>Peso bruto total</b></td><td><b>${t.cajas}</b></td><td><b>${t.peso_kg} kg</b></td></tr></tfoot></table>
    ${(t.observaciones_docs||[]).length?`<p class="doc-obs"><b>Observaciones:</b> ${t.observaciones_docs.map(o=>e(o.texto)).join(' · ')}</p>`:''}
    ${(()=>{const pod=(rec.recepciones||[]).find(r=>r.id_guia===g.id);return firmas(['Remitente · Almacén','Leche Gloria'],['Transportista',e(t.conductor)],['Conformidad del cliente (POD)',pod?`${e(pod.constancia?.recibido_por||'')} · ${e(String(pod.fecha).slice(0,10))} ${e(pod.constancia?.hora||'')}`:'']);})()}</article>`;
  return `<div class="doc-par">${pc}${gre}</div>`;
}

// ---------- Almacén ----------
export function vistaAlmacenFlujo(rec,f,h,{chatA,ahora,controles='',inventario='',hayCalidad=false,entregaSel=null,wms=null}){
  const P=portal(rec,f,h,{ahora,wms,entregaSel,agente:'almacen'});if(P.html)return cabecera('▦','Almacén · WMS',rec,f,h)+P.tabs+P.html;
  const e=h.esc,fin=despuesDe(f.k,'CARGA'),ultimo=['COBRO','COMPLETO'].includes(f.k);
  const g=guiaActual(rec)||(rec.guias||[]).filter(x=>x.transporte?.paradas).at(-1);
  const sale=g?.transporte?.salida_sim?` El camión ${g.transporte.vehiculo} salió a las ${hh(g.transporte.salida_sim)}.`:'';
  const top=`<section class="card flujo-top">${pasos(fin?{...f,k:'TRANSITO'}:f,PASOS_ALMACEN,rec,ahora,h)}${fin?estado({...f,entregaFin:f.entrega},h,{fin:true,ultimo,texto:ultimo?'Todas las entregas salieron de Almacén.':`Almacén terminó su parte.${sale}`}):estado(f,h)}</section>`;
  const mensajes=chatA?.mensajes||[];
  const CH={PACKING:[{texto:'Packing y embalaje terminados',tipo:'confirmar'}],DOCUMENTOS:[{texto:'Confirmo el PC y la guía',tipo:'confirmar'},{texto:'Cambia la hora de salida a las ',tipo:'completar'}],
    CARGA:[{texto:'Carga terminada',tipo:'confirmar',detalle:'Avisa que todo el pedido ya subió al camión'}],CALIDAD:[{texto:'¿Qué lotes faltan liberar?',tipo:'pregunta'}]};
  const PH={PICKING:'Ej. Encontré 80 cajas',PACKING:'Ej. Packing y embalaje terminados',DOCUMENTOS:'Ej. Confirmo el PC y la guía',CARGA:'Ej. Carga terminada'};
  const chatHtml=chat('almacenChatForm','Chat · Sebastián (Almacén)',mensajes,'operario',CH[f.k]||sugerenciasAlmacen(rec),'data-almacen-msg',PH[f.k]||'Escribe al agente de almacén',h);
  let main='';
  if(f.k==='PACKING')main=`<section class="card flujo-escena"><div class="flujo-barra"><span class="flujo-anim"></span>📦 Packing y embalaje en la zona de staging · ${rec.cifras?.preparado||''} cajas · termina ${hh(f.fin)}</div><div class="wms3d-host" id="wms3dHost" aria-label="Simulación 3D del almacén"></div></section>`;
  else if(f.k==='DOCUMENTOS')main=`<section class="card flujo-docs"><h2>Documentos generados</h2><p class="ef-muted">Revísalos. Si algo debe cambiar, escríbelo en el chat; cuando estén conformes, confírmalos para empezar la carga.</p>${htmlDocumentos(rec,f.guia,h)}<div class="flujo-acciones">${h.button('✅ Confirmar PC y guía de remisión',`data-flujo="docs" data-guia="${e(f.guia.id)}"`,'primary')}</div></section>`;
  else if(f.k==='CARGA'){const t=f.guia.transporte,ay=(t.ayudantes||[]).map(a=>a.nombre);
    main=`<section class="card flujo-escena"><div class="flujo-barra"><span class="flujo-anim"></span>🚜 Cargando el pedido en ${e(t.vehiculo)} (placa ${e(t.placa)}) · ${e(t.conductor)}${ay.length?` con ${e(ay.join(' y '))}`:' (sin ayudante: el chofer ayuda a cargar)'} · escribe «Carga terminada» cuando acaben</div><div class="wms3d-host" id="wms3dHost" aria-label="Simulación 3D del almacén"></div></section>`;}
  else main=`<section class="wms3d-host" id="wms3dHost" aria-label="Simulación 3D del almacén"></section>`;
  const cuerpo=f.k==='DOCUMENTOS'?main+chatHtml:`<div class="flujo-grid">${main}${chatHtml}</div>`;
  return cabecera('▦','Almacén · WMS',rec,f,h)+P.tabs+top+cuerpo+(f.k==='CALIDAD'||hayCalidad?`<section class="card ef-panel"><h2>Inventario · libera los lotes de este pedido</h2><div id="wmsInventario">${inventario}</div></section>`:'')+
    `<details class="card wms-detalle-pedido" id="almDetalle"><summary>Más detalle · reloj, cámaras e inventario completo</summary>${controles}${f.k==='CALIDAD'||hayCalidad?'':`<div id="wmsInventario">${inventario}</div>`}</details><dialog class="wms-modal" id="wmsModal"></dialog>`;
}

// ---------- camión lateral (flota) ----------
export function camionLateral(v,{propias=0,otros=[],cliente='Tu pedido'}={}){
  const slots=Math.max(2,v.pallets||4),filas=2,cols=Math.ceil(slots/filas),X0=12,Y0=26,W=232,H=84,cw=W/cols,chh=H/filas;
  const pals=[];for(const o of otros){let c=o.cajas;while(c>0&&pals.length<slots){pals.push({t:'otro',tip:`Otro pedido · ${o.cliente} · ${Math.min(CAJAS_PALLET,c)} cajas${o.producto==='PRD-003'?' · frío':''}`});c-=CAJAS_PALLET;}}
  let c=propias;while(c>0&&pals.length<slots){pals.push({t:'propio',tip:`${cliente} · ${Math.min(CAJAS_PALLET,c)} cajas`});c-=CAJAS_PALLET;}
  const celdas=[];for(let i=0;i<slots;i++){const col=Math.floor(i/filas),fil=filas-1-(i%filas),x=X0+col*cw+2,y=Y0+fil*chh+2,p=pals[i];
    celdas.push(p?`<g><title>${p.tip}</title><rect x="${x}" y="${y}" width="${cw-4}" height="${chh-4}" rx="3" class="pal ${p.t}"/><line x1="${x+2}" y1="${y+chh-8}" x2="${x+cw-6}" y2="${y+chh-8}" class="pal-base"/></g>`:`<rect x="${x}" y="${y}" width="${cw-4}" height="${chh-4}" rx="3" class="pal libre"/>`);}
  const frio=v.frio,seco=v.seco,bi=!!v.bitemp;
  return `<svg viewBox="0 0 330 150" class="camion-lat" role="img" aria-label="Camión ${v.id}">
    <rect x="6" y="20" width="244" height="96" rx="6" class="caja-cont ${frio&&!seco?'frio':seco&&!frio?'seco':'mixto'}"/>
    ${frio?`<rect x="238" y="8" width="18" height="14" rx="2" class="reefer"/><text x="247" y="19" text-anchor="middle" class="reefer-t">❄</text>`:''}
    ${bi?`<line x1="${X0+W*0.32}" y1="22" x2="${X0+W*0.32}" y2="114" class="bi-div"/>`:''}
    ${celdas.join('')}
    <path d="M252 52 h40 l26 30 v34 h-66 z" class="cabina"/><path d="M258 58 h31 l18 22 h-49 z" class="ventana"/>
    <rect x="4" y="116" width="318" height="8" rx="3" class="chasis"/>
    ${[40,80,200,290].map(x=>`<circle cx="${x}" cy="128" r="11" class="rueda"/><circle cx="${x}" cy="128" r="4.5" class="aro"/>`).join('')}
  </svg>`;
}
const cond=v=>v.bitemp?['❄☀ Bi-temperatura','mixto']:v.frio&&v.seco?['❄/☀ Un solo modo por viaje','mixto']:v.frio?['❄ Refrigerado 2–6 °C','frio']:['☀ Seco · ambiente','seco'];
const barra=(txt,p,extra='')=>`<div class="ef-progress-row"><span>${txt}</span><b>${p} %${extra}</b><div class="ef-meter"><i style="width:${Math.min(100,p)}%"></i></div></div>`;

// ---------- Transporte ----------
export function vistaTMSFlujo(rec,f,h,{chatT,ahora,rutaVer=null,mapsKey=false,entregaSel=null,wms=null}){
  const P=portal(rec,f,h,{ahora,wms,entregaSel,agente:'tms'});if(P.html)return cabecera('🚚','Transporte · TMS',rec,f,h)+P.tabs+P.html;
  const e=h.esc,cli=rec.cliente?.razon_social||'el cliente',x=rec.tms_plan;
  const ultimo=['COBRO','COMPLETO'].includes(f.k),antes=!despuesDe(f.k,'PACKING'),entregada=ultimo||(antes&&f.entrega>1);
  const fk=ultimo?{...f,k:'COBRO'}:antes&&f.entrega>1?{...f,k:'COBRO'}:f;
  const top=`<section class="card flujo-top">${pasos(fk,PASOS_TMS,rec,ahora,h)}${entregada?estado({...f,entregaFin:ultimo?f.total:f.entrega-1},h,{fin:true,ultimo,texto:ultimo?`Las ${f.total} entregas a ${cli} se completaron.`:`Siguiente: entrega ${f.entrega} de ${f.total}. Almacén la preparará a su hora.`}):
    antes?`<div class="flujo-ahora"><b>⏳ Esperando a Almacén: ${e(FASES[f.k].t.toLowerCase())} de la entrega ${f.entrega}.</b>${f.espera?`<span class="flujo-espera">${e(f.espera.texto)}</span>`:''}</div>`:
    ['DOCUMENTOS','CARGA'].includes(f.k)?`<div class="flujo-ahora"><b>🏭 Almacén está ${f.k==='CARGA'?'cargando el camión':'revisando el plan de carga y la guía'}.</b></div>`:estado(f,h)}</section>`;
  const chips={FLOTA:(x?.flota||[]).filter(v=>v.habilitado).slice(0,3).map(v=>({texto:`Elijo ${v.id}`,tipo:v.rank===1?'confirmar':'accion'})),TRIPULACION:[{texto:'Confirmar tripulación',tipo:'confirmar'}],
    RUTAS:(x?.rutas||[]).map(r=>({texto:`Confirmo la ruta ${r.id}`,tipo:'accion'})),TRANSITO:[{texto:'¿Dónde estás?',tipo:'pregunta'}],
    ENTREGA:[{texto:'Entrega terminada',tipo:'confirmar'}]}[f.k]||[];
  const chatHtml=chat('transporteChatForm','Chat · chofer y torre de control',chatT?.mensajes||[],'conductor',chips,'data-transporte-msg',f.k==='ENTREGA'?(rec.pedido.forma_pago==='CONTADO'?'Ej. Entrega y pago recibidos':'Ej. Entrega terminada'):'Escribe al chofer o a la torre de control',h);
  let main='';
  if(f.k==='FLOTA'&&x){const c=x.carga;
    main=`<section class="card flujo-flota"><h2>Elige el camión · ${c.cajas} cajas${c.fresca?` (${c.fresca} de leche fresca: requiere frío)`:' (carga seca)'} · ventana ${e(x.ventana)}</h2>
      <div class="flota-grid">${x.flota.map(v=>{const [ct,cc]=cond(v);return `<article class="veh-card ${v.habilitado?'':'bloq'} ${v.id===x.recomendado?'reco':''}">
        <header><b>${e(v.id)}</b><span>${e(v.placa)}</span>${v.habilitado?(v.rank===1?'<em>★ Recomendado</em>':`<em class="op">Opción ${v.rank}</em>`):`<em class="no">${v.estado==='LLENO'?'Lleno':v.estado==='VACIO'?'Vacío':'No compatible'}</em>`}</header>
        <small>${e(v.tipo)}</small><span class="veh-cond ${cc}">${ct}</span>
        ${camionLateral(v,{propias:v.habilitado?c.cajas:0,otros:v.pedidos,cliente:cli})}
        <div class="veh-ley"><span><i class="otro"></i>Otros pedidos (${v.pedidos.length})</span><span><i class="propio"></i>${e(cli)}</span><span><i class="libre"></i>Libre</span></div>
        ${barra('Ocupación',v.habilitado?v.ocupacion_final_pct:v.ocupacion_pct,v.habilitado?` (hoy ${v.ocupacion_pct} %)`:'')}
        <p class="veh-chofer">👤 ${e(v.conductor.nombre)} · ${v.conductor.horas_hoy} h hoy</p>
        ${v.habilitado?h.button(`Elegir ${v.id}`,`data-tms-plan="vehiculo" data-veh="${e(v.id)}"`,v.id===x.recomendado?'primary sm':'outline sm'):`<p class="veh-motivo">🔒 ${e(v.motivo)}</p>`}</article>`;}).join('')}</div></section>`;}
  else if(f.k==='TRIPULACION'&&x){const o=x.tripulacion_opciones,cd=o.conductor;
    main=`<section class="card flujo-crew"><h2>Tripulación de ${e(x.vehiculo)}</h2><div class="crew-grid">
      <article class="crew-chofer"><small>CHOFER</small><b>👤 ${e(cd.nombre)}</b><span>${cd.edad} años · ${cd.experiencia} años de experiencia · ${cd.horas_hoy} h conducidas hoy · ${e(cd.estado_fisico)}</span></article>
      <article><small>AYUDANTES (puedes elegir 0, 1 o más)</small><p class="ef-muted">Carga total del camión: ${o.total_cajas} cajas${o.sugerido?' · se sugiere al menos un ayudante':''}.</p>
      <div class="crew-ay">${o.ayudantes.map(a=>`<label class="${a.habilitado?'':'bloq'}"><input type="checkbox" name="tmsAyudante" value="${e(a.id)}" ${a.habilitado?'':'disabled'}><b>${e(a.nombre)}</b><span>${a.edad} años · ${a.experiencia} años · ${e(a.especialidad)}${a.motivo?` · ${e(a.motivo)}`:''}</span></label>`).join('')}</div></article></div>
      <div class="flujo-acciones">${h.button('Confirmar tripulación','data-tms-plan="tripulacion"','primary')}</div></section>`;}
  else if(f.k==='RUTAS'&&x){const rs=x.rutas;
    if(!rs)main=`<section class="card"><div class="loader"><div class="spin"></div><p>Calculando rutas con el tráfico de ahora…</p></div></section>`;
    else{const sel=rs.find(r=>r.id===rutaVer)||rs[0];
      main=`<section class="card flujo-rutas"><div class="rutas-lista">${rs.map(r=>`<button type="button" class="ruta-op ${r.id===sel.id?'sel':''}" data-ruta-ver="${e(r.id)}"><b>${r.fuente==='conductor'?'🧑‍✈️ Chofer':'🧭 Sistema'} · ${e(r.id)}</b><span>${r.km} km · ${Math.round(r.min_total)} min · S/ ${r.costo}</span><small>Llega ${e(r.eta_propio)}${r.llega?'':' · fuera de ventana'}</small></button>`).join('')}</div>
        <div class="rutas-mapa"><div id="tmsRutaMapa" class="tms-mapa-host">${mapsKey?'':'<div class="ruta-sin-mapa">Mapa no disponible en esta sesión</div>'}</div>
        <div class="ruta-det"><b>${e(sel.via||'')}</b><span>Sale ${e(sel.hora_salida)} · llega a ${e(cli)} ${e(sel.eta_propio)} · ${sel.galones} gal · peajes S/ ${Number(sel.peajes||0).toFixed(2)}</span>
          <ol>${sel.paradas.map(p=>`<li class="${p.propio?'propia':''}">${p.orden}. ${e(p.cliente)} · ${p.cajas} cajas · ${e(p.eta)}</li>`).join('')}</ol>
          ${h.button(`Confirmar ruta ${sel.id}`,`data-tms-plan="ruta" data-ruta="${e(sel.id)}"`,'primary')}</div></div></section>`;}}
  else if(['TRANSITO','ENTREGA'].includes(f.k)){const g=f.guia,t=g.transporte,tel=f.tel;
    let acum=0;const ps=tel.paradas.map(p=>{acum+=Number(p.leg_km||0);const pct=p.estado==='ENTREGADA'||p.llegada_real?100:Math.min(100,Math.round(100*tel.km/Math.max(0.1,acum)));
      const dir=p.propio?[rec.cliente?.direccion,rec.cliente?.distrito].filter(Boolean).join(', '):p.distrito;
      return `<li class="${p.propio?'propia':''}"><div><b>${p.orden}. ${e(p.propio?cli:p.cliente)}</b><small>📍 ${e(dir||'')} (${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)})</small></div>${barra(p.estado==='ENTREGADA'?'Entregada':p.llegada_real?'En la parada':`Llega ${hh(p.eta)}`,pct)}</li>`;}).join('');
    const ev=(rec.bitacora||[]).filter(b=>['DESPACHO','CARGA_CONFIRMADA','POD_ACEPTADO','INCIDENTE_TRANSPORTE','GUIA_EMITIDA'].includes(b.detalle?.tipo)||/salió|salida/i.test(b.accion||'')).slice(-4).reverse();
    main=`<section class="card flujo-transito"><div class="transito-grid"><div id="tmsMapaHost" class="tms-mapa-host"></div>
      <aside class="transito-lado"><div class="transito-veh"><b>🚚 ${e(t.vehiculo)} · ${e(t.placa)}</b><span>${e(t.conductor)}${(t.ayudantes||[]).length?` + ${e(t.ayudantes.map(a=>a.nombre).join(', '))}`:''}</span></div>
        <div class="transito-kpi"><div><small>Recorrido</small><b>${tel.km} / ${tel.km_total} km</b></div><div><small>Combustible</small><b>${tel.galones} gal</b></div><div><small>Salida</small><b>${hh(t.salida_sim)}</b></div><div><small>Llegada estimada</small><b>${hh(tel.eta)}</b></div></div>
        <ol class="transito-paradas">${ps}</ol>
        <ul class="transito-log">${ev.map(b=>`<li><span>${e(String(b.ahora_sim||'').slice(11,16))}</span>${e(b.accion)}</li>`).join('')}</ul>
        ${f.k==='ENTREGA'?`<label class="pod-campo"><b>Constancia de entrega (POD)</b><input id="podNombre" maxlength="80" autocomplete="off" placeholder="Nombre y apellido de quien recibe"><small>Hora: la del reloj al confirmar. Sin nombre no hay POD ni factura.</small></label>`:''}
        ${h.button('🚛 Ver interior del camión',`data-tms-interior="${e(g.id)}"`,'outline sm')}</aside></div></section><dialog class="wms-modal tms-modal" id="tmsModal"></dialog>`;}
  return cabecera('🚚','Transporte · TMS',rec,f,h)+P.tabs+top+main+chatHtml;
}

// ---------- portales por entrega: una pestaña por entrega; la que no se está trabajando se ve como resumen ----------
const PASOS_DE={almacen:['PICKING','PACKING','DOCUMENTOS','CARGA'],tms:['FLOTA','TRIPULACION','RUTAS','TRANSITO','ENTREGA']};
function portal(rec,f,h,{ahora,wms,entregaSel,agente}){
  const e=h.esc,R=resumenEntregas(rec,ahora,{wms});if(!R.lista.length)return {tabs:'',html:''};
  const act=R.actual?.n||null,sel=entregaSel&&R.lista.some(x=>x.n===entregaSel)?entregaSel:act||R.lista.at(-1).n;
  const dm=x=>String(x||'').slice(8,10)+'/'+String(x||'').slice(5,7);
  const tabs=`<div class="ent-tabs">${R.lista.map(x=>`<button type="button" class="ent-tab ${x.n===sel?'sel':''} ${x.estado.toLowerCase()}" data-entrega-sel="${x.n}"><i>${x.estado==='HECHA'?'✓':x.estado==='ACTUAL'?'📍':'🗓'}</i><b>Entrega ${x.n}</b><small>${dm(x.fecha)} · ${x.cajas} cajas · ${x.estado==='HECHA'?'entregada':x.estado==='ACTUAL'?'en curso':'programada'}</small></button>`).join('')}</div>`;
  if(sel===act&&!['COBRO','COMPLETO'].includes(f.k))return {tabs,html:''};
  const x=R.lista.find(y=>y.n===sel),pasos=x.pasos.filter(p=>PASOS_DE[agente].includes(p.k));
  const hh=iso=>String(iso||'').slice(11,16);
  const cuerpo=x.estado==='PROGRAMADA'?`<div class="flujo-ahora"><b>🗓 Entrega ${x.n} programada para el ${dm(x.fecha)} · ${x.cajas} cajas.</b><span class="flujo-espera">Empieza cuando llegue su hora${act?` (ahora se trabaja la entrega ${act})`:''}. Usa ⏭ Siguiente acción para avanzar.</span></div>`
    :`<div class="flujo-fin"><b>✅ ENTREGA ${x.n} FINALIZADA</b><span>${x.llegada?`Entregada el ${dm(x.llegada)} a las ${hh(x.llegada)}${x.recibio?` · recibió ${e(x.recibio)}`:''}`:'Parte de este agente terminada'}</span></div>`;
  const det=x.estado==='PROGRAMADA'?'':`<div class="portal-grid"><div><h3>Pasos</h3><ul class="portal-pasos">${pasos.map(p=>`<li class="${p.estado.toLowerCase()}"><i>${p.estado==='HECHO'?'✓':'·'}</i>${e(p.t)}${p.hora?`<small>${dm(p.hora)} ${hh(p.hora)}</small>`:''}</li>`).join('')}</ul></div>
    <div><h3>Despacho</h3><dl class="portal-dl">${x.vehiculo?`<dt>Camión</dt><dd>${e(x.vehiculo)}</dd><dt>Chofer</dt><dd>${e(x.conductor||'')}</dd><dt>Ayudantes</dt><dd>${e(x.ayudantes.join(', ')||'Sin ayudante')}</dd><dt>Salida</dt><dd>${x.salida?dm(x.salida)+' '+hh(x.salida):'—'}</dd>`:'<dt>Camión</dt><dd>—</dd>'}${x.factura?`<dt>Factura</dt><dd>${e(x.factura.numero)} · ${x.factura.pagada?'pagada':'pendiente'}</dd>`:''}</dl></div>
    <div><h3>Documentos</h3><div class="portal-docs">${x.docs.map(d=>`<button type="button" class="orq-doc" data-orq-doc="${e(d.tipo)}" data-orq-id="${e(d.id)}"><b>${e(d.codigo)}</b><small>${e(d.nombre)}</small></button>`).join('')||'<span class="ef-muted">—</span>'}</div></div></div>`;
  return {tabs,html:`<section class="card flujo-top">${cuerpo}${det}</section><dialog class="wms-modal" id="orqDoc"></dialog>`};
}
