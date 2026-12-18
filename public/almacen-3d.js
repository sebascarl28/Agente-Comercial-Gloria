// Maqueta isométrica académica. Solo dibuja las ubicaciones y cantidades que entrega el WMS.
// No supone escaneo de posición por caja: el picking se informa por producto.
let filtroWMS='TODOS', busquedaWMS='', ubicacionWMS='';
const normalizar=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function modeloInventario(rec){
 const lotes=rec.inventario;
 if(!Array.isArray(lotes))return null;
 return lotes.map(l=>{
  const fisico=Number(l.cajas)||0,reservado=Number(l.reservadas)||0;
  const elegible=l.calidad==='LIBERADO'&&String(l.fecha_vencimiento||'')>String(rec.hoy||'');
  const libre=elegible?Math.max(0,fisico-reservado):0;
  const estado=!elegible?(l.calidad==='LIBERADO'?'Vencido':'En inspección'):libre===0&&reservado>0?'Reservado':reservado>0?'Parcialmente reservado':'Disponible';
  return {...l,fisico,reservado,libre,elegible,estado};
 });
}
export function filtrarInventario(rec,filtro='TODOS',busqueda='',ubicacion=''){
 const datos=modeloInventario(rec);if(!datos)return [];
 const q=normalizar(busqueda);
 return datos.filter(l=>{
  const status=filtro==='TODOS'||(filtro==='DISPONIBLE'&&l.libre>0)||(filtro==='RESERVADO'&&l.reservado>0)||(filtro==='INSPECCION'&&l.estado==='En inspección')||(filtro==='VENCIDO'&&l.estado==='Vencido');
  const texto=normalizar([l.id_lote,l.id_producto,l.ubicacion_demo].join(' '));
  return status&&(!q||texto.includes(q))&&(!ubicacion||l.ubicacion_demo===ubicacion);
 });
}
export function setFiltroInventario(valor){filtroWMS=['TODOS','DISPONIBLE','RESERVADO','INSPECCION','VENCIDO'].includes(valor)?valor:'TODOS';}
export function setBusquedaInventario(valor){busquedaWMS=String(valor||'').slice(0,80);}
export function seleccionarUbicacionWMS(valor){ubicacionWMS=ubicacionWMS===valor?'':String(valor||'');}
export function reiniciarInventarioWMS(){filtroWMS='TODOS';busquedaWMS='';ubicacionWMS='';}
export function vistaInventario3D(rec,h,n){
 const e=h.esc,datos=modeloInventario(rec);
 if(!datos)return '<section class="card ef-panel"><h2>Inventario por ubicación</h2><p>No se ha podido consultar el inventario general.</p></section>';
 const visibles=filtrarInventario(rec,filtroWMS,busquedaWMS,ubicacionWMS);
 const posiciones=[...new Set(datos.map(l=>l.ubicacion_demo).filter(Boolean))].sort(),svgHeight=Math.max(260,Math.ceil(Math.max(1,posiciones.length)/4)*146+110);
 const total=key=>datos.reduce((s,l)=>s+Number(l[key]||0),0);
 const inspeccion=datos.filter(l=>!l.elegible).reduce((s,l)=>s+l.fisico,0);
 const color=l=>!l||!l.elegible?'#e9a11b':l.reservado>0&&l.libre===0?'#2563eb':l.reservado>0?'#6797dc':'#15975b';
 const cubo=(x,y,c)=>'<polygon points="'+x+','+y+' '+(x+24)+','+(y-12)+' '+(x+48)+','+y+' '+(x+24)+','+(y+12)+'" fill="'+c+'" stroke="#fff" stroke-width=".7"/><polygon points="'+x+','+y+' '+(x+24)+','+(y+12)+' '+(x+24)+','+(y+34)+' '+x+','+(y+22)+'" fill="'+c+'" opacity=".7"/><polygon points="'+(x+24)+','+(y+12)+' '+(x+48)+','+y+' '+(x+48)+','+(y+22)+' '+(x+24)+','+(y+34)+'" fill="'+c+'" opacity=".88"/>';
 const racks=posiciones.map((p,i)=>{
  const x=52+(i%4)*144,y=56+Math.floor(i/4)*146+(i%4)*7,ls=datos.filter(z=>z.ubicacion_demo===p),l=ls.find(z=>z.reservado>0)||ls[0],q=ls.reduce((s,z)=>s+z.fisico,0),sel=p===ubicacionWMS;
  return '<g class="wms-rack '+(sel?'selected':'')+'" tabindex="0" role="button" aria-pressed="'+sel+'" aria-label="Ver ubicación '+e(p)+', '+q+' cajas físicas" data-wms-ubicacion="'+e(p)+'"><title>'+e(p+' · '+q+' cajas físicas · '+ls.length+' lotes')+'</title><polygon points="'+(x-14)+','+(y+75)+' '+(x+38)+','+(y+49)+' '+(x+98)+','+(y+79)+' '+(x+46)+','+(y+105)+'" fill="'+(sel?'#c7ddff':'#e2e8f0')+'" stroke="'+(sel?'#2563eb':'#94a3b8')+'" stroke-width="'+(sel?3:1)+'"/>'+[0,1,2].map(j=>q?cubo(x+22*j,y+12*j,color(l)):'').join('')+'<text x="'+(x+42)+'" y="'+(y+124)+'" text-anchor="middle" font-size="12" fill="#18304d">'+e(p)+'</text><text x="'+(x+42)+'" y="'+(y+141)+'" text-anchor="middle" font-size="12" font-weight="bold" fill="#18304d">'+e(q)+' cajas</text></g>';
 }).join('');
 const posicionesUI=posiciones.map(p=>{
  const q=datos.filter(l=>l.ubicacion_demo===p),fis=q.reduce((s,l)=>s+l.fisico,0),libre=q.reduce((s,l)=>s+l.libre,0),sel=p===ubicacionWMS;
  return '<button type="button" class="wms-location-chip '+(sel?'selected':'')+'" data-wms-ubicacion="'+e(p)+'"><b>'+e(p)+'</b><span>'+e(fis)+' físicas · '+e(libre)+' libres</span></button>';
 }).join('');
 const filas=visibles.map(l=>'<tr><td>'+e(l.ubicacion_demo||'Sin posición asignada')+'</td><td>'+e(n[l.id_producto]||l.id_producto)+'<br><small>'+e(l.id_lote)+'</small></td><td>'+e(l.fisico)+'</td><td>'+e(l.reservado)+'</td><td>'+e(l.libre)+'</td><td>'+e(l.pedido_reservadas||0)+'</td><td><span class="wms-state '+(l.elegible?'available':l.estado==='Reservado'?'reserved':'blocked')+'">'+e(l.estado)+'</span></td></tr>').join('');
 const detalle=ubicacionWMS?(()=>{const ls=datos.filter(l=>l.ubicacion_demo===ubicacionWMS);return '<div class="wms-location-detail"><h3>Ubicación '+e(ubicacionWMS)+'</h3><p>'+e(ls.reduce((s,l)=>s+l.fisico,0))+' cajas físicas · '+e(ls.reduce((s,l)=>s+l.reservado,0))+' reservadas · '+e(ls.reduce((s,l)=>s+l.libre,0))+' libres</p><small>'+e(ls.length)+' lotes registrados en esa posición.</small></div>';})():'<div class="wms-location-detail"><h3>Detalle por ubicación</h3><p>Selecciona una posición del plano para consultar sus lotes y cantidades.</p></div>';
 const options=[['TODOS','Todos'],['DISPONIBLE','Disponible'],['RESERVADO','Reservado'],['INSPECCION','Inspección / bloqueado'],['VENCIDO','Vencido']].map(([v,label])=>'<option value="'+v+'" '+(filtroWMS===v?'selected':'')+'>'+label+'</option>').join('');
 const picking=(rec.picking_borrador||[]).reduce((s,l)=>s+Number(l.cajas||0),0);
 return '<section class="card ef-panel"><h2>Almacén · inventario por ubicación</h2><p>Vista isométrica interactiva. Las posiciones y cantidades provienen del WMS de la simulación.</p><div class="wms-inventory-kpis"><span>Físico <b>'+e(total('fisico'))+'</b></span><span>Reservado <b>'+e(total('reservado'))+'</b></span><span>Libre <b>'+e(total('libre'))+'</b></span><span>Inspección / no elegible <b>'+e(inspeccion)+'</b></span><span>Picking reportado (por producto) <b>'+e(picking)+'</b></span></div><div class="wms-controls"><label>Buscar lote, producto o ubicación<input type="search" maxlength="80" data-wms-buscar value="'+e(busquedaWMS)+'" placeholder="Ej. LOT-UHT-01"></label><label>Estado<select data-wms-filtro>'+options+'</select></label><button type="button" class="btn outline" data-wms-ubicacion="">Quitar ubicación seleccionada</button></div><div class="wms-location-picker">'+posicionesUI+'</div>'+detalle+'<div class="wms-map-wrap"><svg viewBox="0 0 640 '+svgHeight+'" role="img" aria-label="Plano isométrico simulado del almacén"><rect x="15" y="15" width="610" height="'+(svgHeight-50)+'" rx="8" fill="#dbe4ed" stroke="#94a3b8"/>'+racks+'<text x="320" y="'+(56+Math.floor(Math.max(0,posiciones.length-1)/4)*146+170)+'" text-anchor="middle" fill="#475569" font-size="12">Zona de preparación y despacho · maqueta, no escala real</text></svg></div><p><span class="wms-dot available"></span> Disponible · <span class="wms-dot reserved"></span> Reservado · <span class="wms-dot blocked"></span> Inspección, bloqueado o vencido</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Ubicación</th><th>Producto / lote</th><th>Existencia</th><th>Reservada</th><th>Libre</th><th>Este pedido</th><th>Estado</th></tr></thead><tbody>'+filas+'</tbody></table></div><p class="ef-muted">El picking se registra por producto; el WMS de esta demo no registra escaneo de cada caja en una posición. El stock físico disminuye al confirmar el despacho. Calidad cambia la elegibilidad, no elimina unidades físicas.</p><p class="ef-muted">'+(ubicacionWMS?'Mostrando lotes de '+e(ubicacionWMS)+'. ':'')+'Coincidencias: '+e(visibles.length)+' lotes. Los lotes sin ubicación aparecen en la tabla, no en el plano.</p></section>';
}
