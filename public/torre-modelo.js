// Rastreador del pedido para la Torre de Control (funciones puras, solo lectura).
// rec: seguimiento del pedido · t: datos de la Torre (lotes WMS, OP, telemetría) · ahora: reloj de la simulación.
const aMin=iso=>Date.parse(String(iso).slice(0,16)+':00Z')/60000;
const deMin=m=>new Date(m*60000).toISOString().slice(0,16);
const hh=iso=>iso?String(iso).slice(11,16):'—';
const diaHora=(iso,ahora)=>!iso?'—':String(iso).slice(0,10)===String(ahora).slice(0,10)?`hoy a las ${hh(iso)} h`:`${String(iso).slice(8,10)}/${String(iso).slice(5,7)} a las ${hh(iso)} h`;
// Tiempos estándar (min) para estimar el próximo hito.
export const ESTANDAR={picking_caja:0.25,embalaje:20,plan_carga:30,salida:15,factura:20,cobro_credito_dias:30,liberacion_qm:30};

export function hitos(rec,t){
  const c=rec.cifras,prod=rec.produccion||[],stockLibre=!prod.length,g=rec.guias||[];
  const opsPend=prod.filter(p=>p.estado!=='LIBERADA'),lotes=t?.lotes||[];
  const fabricado=opsPend.every(p=>lotes.some(l=>l.id_plan===p.id_plan));
  const H=[
    {n:1,clave:'pedido',titulo:'Pedido / Crédito',hecho:!!rec.pedido,detalle:rec.pedido?.forma_pago==='CREDITO'?'Crédito aprobado':rec.pedido?.forma_pago||''},
    {n:2,clave:'abas',titulo:'Abastecimiento',hecho:stockLibre||t?.orquestacion?.codigo!=='REPOSICION_PENDIENTE',detalle:stockLibre?'Atendido con stock libre':'Insumos para la OP'},
    {n:3,clave:'op',titulo:'Producción OP',hecho:stockLibre||!opsPend.length||fabricado,detalle:stockLibre?'Atendido con stock libre':(t?.ops||[]).map(o=>`${o.linea||''} ${o.referencia_pp_pi||o.id_plan}`).join(', ')},
    {n:4,clave:'qm',titulo:'Calidad QM',hecho:!opsPend.length,detalle:stockLibre?'Stock ya liberado':opsPend.length?'Cuarentena / análisis':'Lotes liberados (COA)'},
    {n:5,clave:'picking',titulo:'Picking / Embalaje',hecho:c.preparado>=c.pedido&&rec.embalaje!==null&&(rec.embalaje||c.despachado>0),detalle:`${c.preparado}/${c.pedido} cajas`},
    {n:6,clave:'guia',titulo:'Guía',hecho:g.length>0,detalle:g.map(x=>x.numero).join(', ')||'Pendiente'},
    {n:7,clave:'transito',titulo:'Tránsito / Descarga',hecho:c.entregado>=c.pedido||g.some(x=>x.estado==='ENTREGADA'),detalle:c.despachado?`${c.despachado} despachadas`:'Sin salida'},
    {n:8,clave:'cierre',titulo:'POD y Factura',hecho:c.entregado>=c.pedido&&c.facturado>=c.pedido,detalle:`${c.entregado} entregadas · ${c.facturado} facturadas`}
  ];
  const actual=H.find(h=>!h.hecho)?.n||9;
  return H.map(h=>({...h,actual:h.n===actual}));
}

// Dónde está físicamente el pedido en este minuto, con el enlace para ubicarlo en vivo.
export function ubicacion(rec,t,ahora){
  const c=rec.cifras,g=(rec.guias||[]).find(x=>x.estado==='DESPACHADA');
  if(g){const tel=t?.telemetria?.[g.id],veh=g.transporte?.vehiculo?.id||g.transporte?.vehiculo||'';
    const via=g.transporte?.ruta?.via||'ruta óptima';
    if(tel?.descarga)return {texto:`En el cliente — descarga ${tel.descarga.pct} % con ${veh} (${g.numero})`,modulo:'TMS',vista:'ag_transporte',foco:{tipo:'guia',id:g.id},pct:tel.descarga.pct};
    return {texto:`En ruta TMS — ${via}, camión ${veh} (${tel?tel.pct:0} %, km ${tel?.km??0})`,modulo:'TMS',vista:'ag_transporte',foco:{tipo:'guia',id:g.id},pct:tel?.pct||0};}
  if(c.entregado>=c.pedido&&c.pedido)return {texto:`Entregado en ${rec.cliente?.direccion||'el local del cliente'}${rec.cliente?.distrito?', '+rec.cliente.distrito:''}`,modulo:'TMS',vista:'ag_transporte',pct:100};
  if(rec.guia_pendiente)return {texto:`Muelle de despacho — carga lista con la guía ${rec.guia_pendiente.numero} (Pedro Salazar)`,modulo:'WMS',vista:'ag_almacen',foco:rec.lotes?.[0]?{tipo:'lote',id:rec.lotes[0].id_lote}:null,pct:100};
  const lote=(rec.lotes||[])[0];
  if(c.preparado>0||lote&&(rec.produccion||[]).every(p=>p.estado==='LIBERADA')){
    const pct=Math.round(100*c.preparado/Math.max(1,c.pedido)),alm=lote?.id_almacen||lote?.almacen||'';
    return {texto:`${alm==='ALM-FRIO'?'Cámara Fría ALM-FRIO':'Cámara Seca ALM-ATE'}${lote?.ubicacion_demo||lote?.posicion?`, Rack ${lote.ubicacion_demo||lote.posicion}`:''} — Picking con Sebastián (${pct} %)`,modulo:'WMS',vista:'ag_almacen',foco:lote?{tipo:'lote',id:lote.id_lote}:null,pct};}
  const lt=(t?.lotes||[]).find(l=>l.calidad==='EN_INSPECCION');
  if(lt)return {texto:`Cuarentena ${lt.almacen}${lt.posicion?` (${lt.posicion})`:''} — lote ${lt.id_lote}, análisis de Calidad ${Math.round(lt.pct_calidad||0)} %`,modulo:'WMS',vista:'ag_almacen',foco:{tipo:'lote',id:lt.id_lote},pct:Math.round(lt.pct_calidad||0)};
  const op=(t?.ops||[]).find(o=>o.inicio<=ahora&&ahora<o.fin);
  if(op){const pct=Math.round(100*(aMin(ahora)-aMin(op.inicio))/Math.max(1,aMin(op.fin)-aMin(op.inicio)));return {texto:`Fabricándose en ${op.linea||'la línea'} — OP ${op.referencia_pp_pi||op.id_plan} (${pct} %)`,modulo:'MES',vista:'produccion',pct};}
  const opF=(t?.ops||[]).find(o=>o.inicio>ahora);
  if(opF)return {texto:`Programado en ${opF.linea||'la línea'} — la OP ${opF.referencia_pp_pi||opF.id_plan} inicia ${diaHora(opF.inicio,ahora)}`,modulo:'MES',vista:'produccion',pct:0};
  const l0=(rec.lotes||[])[0];
  return {texto:`Stock reservado en ${l0?(l0.id_almacen||l0.almacen||'almacén'):'almacén'}${l0?` (lote ${l0.id_lote})`:''} — espera picking`,modulo:'WMS',vista:'ag_almacen',foco:l0?{tipo:'lote',id:l0.id_lote}:null,pct:0};
}

// Próximo hito y su hora estimada (tiempos estándar desde la etapa actual).
export function proximoHito(rec,t,ahora){
  const c=rec.cifras,now=aMin(ahora),E=ESTANDAR,g=(rec.guias||[]).find(x=>x.estado==='DESPACHADA'),tel=g&&t?.telemetria?.[g.id];
  if(g){if(tel?.descarga)return {titulo:'Registro de POD (Marcos Huamán)',estimado:tel.descarga.fin,responsable:'Transporte'};
    return {titulo:'Llegada al cliente y descarga',estimado:tel?.eta||null,responsable:'Transporte'};}
  if(c.entregado>c.facturado)return {titulo:'Factura electrónica (C.P.C. Roberto Chávez)',estimado:deMin(now+E.factura),responsable:'Finanzas'};
  if(c.facturado>=c.pedido&&c.pedido){const v=(rec.cuentas_por_cobrar||[]).find(x=>Number(x.saldo)>0);return v?{titulo:'Cobro de la factura',estimado:`${v.vencimiento}T23:59`,responsable:'Finanzas'}:{titulo:'Pedido cerrado',estimado:null,responsable:'—'};}
  if(rec.guia_pendiente)return {titulo:'Confirmación de salida del conductor',estimado:deMin(now+E.salida),responsable:'Transporte'};
  if(c.preparado>=c.pedido)return {titulo:'Plan de Carga y Guía (Pedro Salazar)',estimado:deMin(now+E.plan_carga+(rec.embalaje?0:E.embalaje)),responsable:'Almacén'};
  const lt=(t?.lotes||[]).find(l=>l.calidad==='EN_INSPECCION');
  if(lt){const falta=lt.pct_calidad>=100?E.liberacion_qm:Math.round((100-(lt.pct_calidad||0))/100*240);return {titulo:`Liberación del lote ${lt.id_lote} (Dra. Elena Ríos)`,estimado:deMin(now+falta),responsable:'Calidad'};}
  const op=(t?.ops||[])[0];
  if(op&&(rec.produccion||[]).some(p=>p.estado!=='LIBERADA'))return {titulo:`Fin de fabricación OP ${op.referencia_pp_pi||op.id_plan}`,estimado:op.fin,responsable:'Producción'};
  return {titulo:'Picking y embalaje (Sebastián)',estimado:deMin(now+Math.round((c.pedido-c.preparado)*E.picking_caja)+E.embalaje),responsable:'Almacén'};
}

// Confirmaciones humanas y documentos generados del pedido.
export function checklist(rec,t){
  const c=rec.cifras,fin=rec.finanzas||{},prod=rec.produccion||[];
  const conf=[
    ['Crédito / condición de pago',rec.pedido?.forma_pago==='ANTICIPO'?Number(fin.pendiente||0)<=0:true],
    ['Calidad COA (Dra. Elena Ríos)',!prod.some(p=>p.estado!=='LIBERADA')],
    ['Picking (Sebastián)',c.preparado>=c.pedido],
    ['Embalaje y revisión física',!!rec.embalaje||c.despachado>0],
    ['Salida del conductor',c.despachado>0],
    ['POD del conductor',c.entregado>=c.pedido&&c.pedido>0],
    ['Factura (Finanzas)',c.facturado>=c.pedido&&c.pedido>0],
    ['Cobro registrado',(rec.facturas||[]).length>0&&(rec.cuentas_por_cobrar||[]).every(x=>Number(x.saldo)<=0)]
  ].map(([texto,ok])=>({texto,ok}));
  const docs=[];
  docs.push({tipo:'COT',codigo:'COT-'+String(rec.pedido?.id_pedido||'').slice(0,8).toUpperCase(),listo:true});
  for(const o of t?.ops||[])docs.push({tipo:'OP',codigo:o.referencia_pp_pi||o.id_plan,listo:true});
  for(const l of t?.lotes||[])for(const d of l.documentos||[])if(['VI','TO','COA'].includes(String(d.tipo||d.codigo||'').slice(0,3).replace(/-.*/,'')))docs.push({tipo:String(d.tipo||d.codigo).slice(0,3).replace(/-$/,''),codigo:d.codigo||d.numero||d.tipo,listo:true});
  if(c.preparado>=c.pedido)docs.push({tipo:'PC',codigo:'PC-'+String(rec.pedido.id_pedido).slice(0,8).toUpperCase(),listo:!!rec.guias?.length});
  for(const g of rec.guias||[]){docs.push({tipo:'GR',codigo:g.numero,listo:true,doc:{tipo:'guia',id:g.id}});
    for(const [k,v] of Object.entries(g.transporte?.docs||{}))docs.push({tipo:k,codigo:v?.numero||v?.codigo||String(v),listo:true});}
  for(const r of rec.recepciones||[])docs.push({tipo:'POD',codigo:r.constancia?.numero||'POD-'+String(r.id).slice(0,8).toUpperCase(),listo:true,doc:{tipo:'guia',id:r.id_guia}});
  for(const f of rec.facturas||[])docs.push({tipo:'FAC',codigo:f.numero,listo:true,doc:{tipo:'factura',id:f.id}});
  return {confirmaciones:conf,documentos:docs};
}

// Bitácora maestra: ejecutadas (bitácora inmutable) + pendientes proyectadas con hora estimada y firma requerida.
export function bitacoraDual(rec,t,ahora){
  const ejec=(rec.bitacora||[]).map(b=>({fecha:b.ahora_sim||b.fecha_sim||String(b.creado_en||'').slice(0,16),modulo:b.rol||b.agente,responsable:b.actor||b.agente,accion:b.accion,estado:'EJECUTADA',doc:b.detalle?.numero||b.detalle?.factura||null}));
  const H=hitos(rec,t),prox=proximoHito(rec,t,ahora),E=ESTANDAR;
  const RESP={abas:['Abastecimiento','Valeria Soto / Ing. Raúl Medina',true],op:['Producción','Jefe de línea LP-01/02/03',false],qm:['Calidad','Dra. Elena Ríos',true],picking:['Almacén','Sebastián',true],guia:['Almacén','Pedro Salazar',true],transito:['Transporte','Marcos Huamán',true],cierre:['Finanzas','C.P.C. Roberto Chávez',true]};
  const DUR={abas:60,op:240,qm:240,picking:Math.round(rec.cifras.pedido*E.picking_caja)+E.embalaje,guia:E.plan_carga,transito:90,cierre:E.factura};
  let base=prox.estimado?aMin(prox.estimado):aMin(ahora);
  const pend=H.filter(h=>!h.hecho&&RESP[h.clave]).map((h,i)=>{const [mod,quien,firma]=RESP[h.clave];const est=i===0&&prox.estimado?prox.estimado:deMin(base+=DUR[h.clave]);
    return {fecha:'~'+est,modulo:mod,responsable:quien,accion:h.titulo+(h.detalle?` · ${h.detalle}`:''),estado:firma?'BLOQUEADO_ESPERANDO_FIRMA':'PROGRAMADO'};});
  return {ejecutadas:ejec.reverse(),pendientes:pend};
}
export {diaHora};
