import {entregasCliente} from './entregas-cliente.js?v=1';
import {posicionDemo,puntoDemo} from './seguimiento-demo.js?v=2';
import {vistaAgenteCxP,vistaJefatura,vistaProveedor,vistaProveedores} from './cxp-ui.js?v=7';
import {vistaAbas,htmlBOM,htmlNuevaOC,htmlCisternas,htmlSeguimiento,htmlDocumento,htmlRedCAL,siguienteAbas} from './abas-ui.js?v=16';
import {montarMapaAbas,moverVehiculos,modoMapa} from './abas-mapa.js?v=16';
import {vistaFinanzasModulo,vistaCuentasPorCobrar,avisosControl} from './fin-ui.js?v=12';
import {htmlEstadoCuenta,alertaCobranza,semaforoPedido} from './cuenta-ui.js?v=1';
import {vistaTransporteEF} from './transporte-ui.js?v=ef21';
import {vistaTMS,guiasTMS,guiaSeleccionada,telemetriaGuia,kpis as kpisTMS,htmlInterior} from './tms-ui.js?v=7';
import {htmlDespacho,calcularRutasPlan,estadoCarga} from './tms-plan-ui.js?v=2';
import {setContextoChips} from './chat-sugerencias.js?v=3';
import {montarMapa,dibujarGuia,moverCamion,calcularRutasGoogle} from './tms-mapa.js?v=2';
import {abrirSelectorUbicacion,hidratarRutas} from './mapas.js?v=3';
import {vistaProduccion,actualizarProduccion,abrirDetalleOP} from './produccion-ui.js?v=11';
import {vistaMantenimientoPlan,actualizarMantenimiento} from './mantenimiento-ui.js?v=9';
const chatsTransporte=new Map();
const $ = (sel,root=document) => root.querySelector(sel);
const $$ = (sel,root=document) => [...root.querySelectorAll(sel)];
import {nombresProducto,sinPedido,panelSeguimiento,mensajeCambioEntrega,vistaAlmacen,vistaTransporte,vistaMantenimiento,vistaFinanzas,vistaEvidencia,cambioEntregaJefatura,documento,trackerCliente,vistaSeguimientoPersonal} from './recorrido-ui.js?v=ef20';
import {vistaAlmacenChat,setFiltroInventario,setBusquedaInventario,seleccionarUbicacionWMS,reiniciarInventarioWMS,htmlInventario,htmlBadges,htmlDetalleLote,describirSeleccion,lotesAhora,controlesWMS} from './almacen-ui.js?v=ef32';
import {montar3D,actualizar3D,vistaCamara,enfocarLote,guia3D} from './almacen-wms3d.js?v=7';
import {htmlProgramacion,programa,estadoEtapas,alertaTiempo,MSG as MSG_GUIA,nombreProd,faltaTxt,entregas as entregasDe} from './almacen-guia.js?v=3';
import {fase as faseDe,FASES,guiaActual} from './flujo-pedido.js?v=5';
import {vistaAlmacenFlujo,vistaTMSFlujo} from './flujo-ui.js?v=8';
import {vistaOrquestador2,htmlDocOrq} from './orquestador2-ui.js?v=6';
import {conFicha} from './agente-ficha.js?v=3';
import {montarDespacho3D,actualizarDespacho3D,montarInterior3D} from './despacho3d.js?v=1';
import {VELOCIDADES_SIM} from './reloj-sim.js?v=2';
import {configurarReloj,ahoraSim,velocidad,setVelocidad,alinearFecha,setAhora,moverMinutos,horaReal,irAFrontera,enHistorico,fronteraIso,minimoPermitido} from './reloj-sim.js?v=2';
import {produccionCalidad} from './recorrido-ui.js?v=ef20';
const chatsAlmacen=new Map();
import {vistaOrquestador,panelCEO,htmlPulso} from './orquestador-ui.js?v=ef19';
import {responderCEO,areaCEO} from './ceo-consultas.js?v=4';
// Portal único de venta normal. Se conservan las rutas de pruebas históricas solo en backend.
const ESCENARIO=null;
const ES_CASO_PC4=ESCENARIO==='pc4';
const ES_S15=['s15-normal','s15-excepcion'].includes(ESCENARIO);
// El caso PC4 usa los mismos datos y fechas del caso PC3 (escenario del servidor) y le suma el pedido ya confirmado.
const ES_CASO_PC3=ESCENARIO==='pc3'||ES_CASO_PC4;
const PENDIENTE_MENSAJE_PC3='gloria_demo_pc3_mensaje_pendiente';
function solicitaCasoPC3(texto=''){
  const m=String(texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  return /\b(?:caso\s+pc\s*3|escenario\s+pc\s*3|caso\s+del\s+informe)\b/.test(m)
    && /\b(?:quiero|prepara|preparar|iniciar|inicia|simular|mostrar|probar|trabajar|activar)\b/.test(m);
}
const DEMO_SESION_KEY=ES_S15?'gloria_demo_session_'+ESCENARIO:ES_CASO_PC4?'gloria_demo_session_pc4':ES_CASO_PC3?'gloria_demo_session_pc3_informe':'gloria_demo_session_v1';
function nuevaSesionId(){
  const id=crypto.randomUUID();
  sessionStorage.setItem(DEMO_SESION_KEY,id);
  return id;
}
const sesionActual=sessionStorage.getItem(DEMO_SESION_KEY)||nuevaSesionId();
const fechaKey=id=>'gloria_fecha_sim_'+id;
const fechaReal=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const guardada=sessionStorage.getItem(fechaKey(sesionActual));
let fechaDemo=!ES_CASO_PC3&&guardada&&guardada>=fechaReal()?guardada:null;
configurarReloj(sesionActual,fechaDemo);
// Reloj de simulación (velocidad 1x/60x/600x): si pasa la medianoche, la fecha simulada avanza con él (nunca retrocede).
function fechaDelReloj(){if(ES_CASO_PC3)return false;const d=ahoraSim().slice(0,10);if(d>(fechaDemo||fechaReal())){fechaDemo=d;sessionStorage.setItem(fechaKey(app.sesionId),d);return true;}return false;}
// Vista del CLIENTE (solo el chat y lo suyo) o del PERSONAL de Gloria (agentes, jefatura, finanzas, evidencia). Es un simulador: no hay inicio de sesión.
const ROL_KEY='gloria_rol_v1';
const rolInicial=(()=>{try{const r=new URLSearchParams(location.search).get('vista')||sessionStorage.getItem(ROL_KEY);return r==='personal'||r==='proveedor'?r:'cliente';}catch{return 'cliente';}})();
const app={sesionId:sesionActual,view:rolInicial==='personal'?'ag_orquestador':rolInicial==='proveedor'?'proveedor':'chat',rol:rolInicial,clienteId:'CLI-LA-001',cotizacionId:null,conversacionId:null,mensajes:[],datos:null,staff:{finanzas:[],jefatura:[]},ultimoMotor:null,ultimoProveedor:null,diagnosticoGroq:null,busy:false,recorrido:null,recorridoError:null};
let compras=[],comprasError='';
// Abastecimiento (MRP, acopio, compras) y Finanzas → CxP: estado a la hora simulada.
// Finanzas operativas y gerenciales (P&L, tesorería, CxC/CxP, radiografía del pedido).
const fin={tab:'general',det:{},error:''};
async function cargarFinanzas(){try{const d=await api('/api/recorrido?fin=1'+(pedidoActual()?'&id_pedido='+encodeURIComponent(pedidoActual().id_pedido):''));app.fin=d.finanzas;fin.error='';}catch(e){fin.error=e.message;}}
async function accionFin(body,msg){const d=await api('/api/recorrido',{method:'POST',body});if(d.finanzas)app.fin=d.finanzas;else await cargarFinanzas();if(pedidoActual())await cargarRecorrido();toast(msg?msg(d.resultado):d.resultado?.mensaje||'Listo.');render();}
// ---- Barra global de acciones pendientes (personal de Gloria): avisa y lleva directo a la pantalla ----
const pend={datos:null,abierto:false};
async function cargarPendientes(){if(app.rol!=='personal')return;try{const d=await api('/api/recorrido?pendientes=1'+(pedidoActual()?'&id_pedido='+encodeURIComponent(pedidoActual().id_pedido):''));pend.datos=d.pendientes;}catch{}pintarPendientes();}
function barraPendientes(){
  if(app.rol!=='personal')return '<span id="topAcciones"></span>';
  const it=[...(pend.datos?.items||[])];
  try{const rec=app.recorrido;if(rec&&pedidoActual()){const p=programa(rec,ahoraSim()),al=p&&alertaTiempo(p,estadoEtapas(rec,p,ahoraSim()));if(al&&al.nivel!=='info')it.unshift({area:'Almacén',icono:'⏰',prioridad:1,titulo:al.texto.replace(/^\S+\s/,''),detalle:`Entrega ${p.entrega.n} · salida ${p.salida.slice(11,16)}`,vista:'ag_almacen',id_pedido:rec.pedido.id_pedido});}}catch{}
  const fila=x=>`<button type="button" class="pend-item p${x.prioridad}" data-ir-vista="${esc(x.vista)}" ${x.id_pedido?`data-ir-pedido="${esc(x.id_pedido)}"`:''} title="${esc(x.detalle)}"><span>${x.icono}</span><b>${esc(x.titulo)}</b><small>${esc(x.area)}</small></button>`;
  const lista=pend.abierto?`<div class="top-alertas">${it.length?it.map(fila).join(''):'<p class="ef-muted">✅ Sin alertas: todo avanza a tiempo.</p>'}</div>`:'';
  const sig=pedidoActual()&&app.recorrido?`<button type="button" class="btn primary sm top-sig" data-siguiente title="Adelanta el reloj hasta la próxima acción del pedido y te lleva a esa pantalla">⏭ Siguiente acción</button>`:'';
  return `<span id="topAcciones">${sig}<span class="top-bell-wrap"><button type="button" class="top-bell ${it.length?'con':''}" data-pend-toggle title="Alertas" aria-label="${it.length} alertas">🔔${it.length?`<b>${it.length}</b>`:''}</button>${lista}</span></span>`;
}
function pintarPendientes(){const el=$('#topAcciones');if(!el)return;const html=barraPendientes();if(pend.html!==html){pend.html=html;el.outerHTML=html;}}
// Reloj global (abajo, en todas las pantallas): hora simulada, retroceder/adelantar, ir a una fecha, volver al presente y velocidad.
function pintarReloj(){const el=$('#relojBar');if(!el)return;el.hidden=!app.datos||app.rol==='cliente';if(el.hidden)return;
  const a=ahoraSim(),dias=['dom','lun','mar','mié','jue','vie','sáb'],d=new Date(a.slice(0,10)+'T12:00:00Z');
  if(!el.dataset.listo){el.dataset.listo='1';el.innerHTML=`<span class="rb-ico">🕒</span><b id="rbHora"></b><span id="rbEstado"></span>
    <span class="rb-grupo">${[['-1440','−1 d'],['-60','−1 h'],['60','+1 h'],['1440','+1 d']].map(([m,t])=>`<button type="button" data-reloj="${m}">${t}</button>`).join('')}</span>
    <span class="rb-grupo"><input type="datetime-local" id="rbFecha" step="60"><button type="button" data-reloj="ir">Ir</button><button type="button" data-reloj="frontera" title="Volver a la hora más reciente de la simulación">Presente</button></span>
    <span class="rb-grupo rb-vel">${VELOCIDADES_SIM.map(v=>`<button type="button" data-reloj-vel="${v}">x${v}</button>`).join('')}</span>`;}
  $('#rbHora').textContent=`${dias[d.getUTCDay()]} ${a.slice(8,10)}/${a.slice(5,7)}/${a.slice(0,4)} · ${a.slice(11,19)}`;
  const est=$('#rbEstado');est.textContent=enHistorico()?'⏪ viendo el pasado (solo lectura)':'';est.className=enHistorico()?'rb-hist':'';
  el.querySelectorAll('[data-reloj-vel]').forEach(b=>b.classList.toggle('sel',Number(b.dataset.relojVel)===velocidad()));}
setInterval(()=>{try{pintarReloj();}catch{}},1000);
// Botón «Siguiente acción»: adelanta el reloj hasta la próxima acción del pedido (si hay que esperar) y lleva a esa pantalla.
async function siguienteAccion(){
  const rec=app.recorrido,p=pedidoActual();if(!rec||!p)return toast('Primero elige un pedido.',true);
  const fr=[app.frontera,(rec.bitacora||[]).map(b=>b.ahora_sim).filter(Boolean).sort().at(-1)].filter(Boolean).sort().at(-1);
  if(fr&&ahoraSim()<String(fr).slice(0,19))await cambiarHora('hasta:'+String(fr).slice(0,16));
  // Entrega aceptada y sin facturar: el agente ya evaluó; la factura la autoriza una persona en Finanzas (no avanza sola).
  const df=(app.recorrido||rec).decision_factura;
  if(df?.estado==='PUEDE_FACTURARSE'&&df.pendientes_facturar>0){
    fin.tab='pedido';await cargarFinanzas();
    toast(`Entrega aceptada (${df.pendientes_facturar} cajas por facturar). Finanzas: revisa la decisión del agente y pulsa «Autorizar y emitir factura».`);
    return app.view==='ag_finanzas'?render():elegirVista('ag_finanzas');
  }
  if(df?.estado==='INCONSISTENCIA'){fin.tab='pedido';await cargarFinanzas();toast(`Finanzas detectó una inconsistencia (${df.regla||'revisión'}): ${df.motivo} No se avanza hasta resolverla.`,true);return app.view==='ag_finanzas'?render():elegirVista('ag_finanzas');}
  let f=faseDe(app.recorrido||rec,ahoraSim(),{wms:app.wms});
  if(f.k==='COMPLETO'){fin.tab='pedido';toast(rec.pedido.forma_pago==='CONTADO'?'Pedido entregado y pagado por completo.':'Pedido entregado y cobrado por completo.');return elegirVista('ag_finanzas');}
  if(f.k==='COBRO'){
    // Cada «Siguiente acción» aplica un abono del cliente: 50 % del saldo 15 días después; lo que queda, al vencimiento.
    // Si el abono siguiente caería después del vencimiento, el cliente salda esa factura el día que vence (sin mora).
    const hoyS=ahoraSim().slice(0,10);let dia=new Date(Date.parse(hoyS+'T00:00:00Z')+15*864e5).toISOString().slice(0,10),saldar=false;
    const abierta=(rec.cuentas_por_cobrar||[]).filter(c=>Number(c.saldo)>0.009).sort((x,y)=>String(x.vencimiento).localeCompare(String(y.vencimiento)))[0];
    const vence=abierta?.vencimiento?String(abierta.vencimiento).slice(0,10):null;
    if(vence&&vence<=dia){dia=vence>hoyS?vence:hoyS;saldar=true;}
    if(ahoraSim()<dia+'T10:00')await cambiarHora('hasta:'+dia+'T10:00');
    const d=await api('/api/recorrido',{method:'POST',body:{accion:'cobro_credito',id_pedido:p.id_pedido,saldar}});app.recorrido=d.seguimiento;
    fin.tab='pedido';await cargarFinanzas();toast(`${dia.slice(8,10)}/${dia.slice(5,7)} · ${d.resultado.mensaje}`);return elegirVista('ag_finanzas');}
  if(f.espera)await cambiarHora('hasta:'+f.espera.hasta);
  f=faseDe(app.recorrido,ahoraSim(),{wms:app.wms})||f;
  toast(`Entrega ${f.entrega} de ${f.total} · ${f.t}: ${f.texto}`);
  app.entregaSel=null;
  if(f.k==='CALIDAD')app.wmsFiltro='calidad';
  if(app.view!==f.vista)return elegirVista(f.vista);render();
}
// Estado de cuenta del cliente (Finanzas, solo lectura) para Comercial y para el propio cliente.
async function cargarCuenta(){if(!app.clienteId)return;try{const d=await api('/api/recorrido?cuenta=1&id_cliente='+encodeURIComponent(app.clienteId));app.cuenta=d.cuenta;}catch{app.cuenta=null;}}
async function cargarCompras(){try{const d=await api('/api/recorrido?abas=1');app.abas=d.abas;if(app.abas&&app.abasFoco)app.abas.foco=app.abasFoco;comprasError='';}catch(e){comprasError=e.message;}render();}
const ceo={pedidos:[],seleccion:'',mensajes:[],cargando:false,error:null};
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const money=x=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(x||0));
const day=x=>!x?'—':new Date(String(x).slice(0,10)+'T12:00:00Z').toLocaleDateString('es-PE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
const badge=(v,style='neutral')=>`<span class="badge ${style}">${esc(v)}</span>`;
const head=(icon,title,subtitle)=>`<div class="page-heading"><div class="heading-icon">${icon}</div><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div></div>`;
const button=(txt,attr='',variant='secondary')=>`<button type="button" class="btn ${variant}" ${attr}>${esc(txt)}</button>`;
const nombreCliente=()=>app.datos?.cliente?.cliente?.razon_social||'Seleccionar cliente';
const quote=()=>app.datos?.cotizacion;
// El resumen SOLO aparece al cerrar la negociación; una cotización borrador permanece en el chat.
function mostrarResumenFinal(q){
  if(!q)return false;
  if(q.estado==='CONFIRMADA')return true;
  const pendiente=(q.aprobaciones||[]).some(x=>['PENDIENTE_JEFATURA','OFERTADO'].includes(x.estado));
  const creditoOk=q.forma_pago!=='CREDITO'||(Number(q.linea_credito)-Number(q.deuda_vigente)>=Number(q.total));
  return !!q.direccion_confirmada && q.ventana_confirmada!==false && !!q.entrega_aceptada && !!q.entregas?.length &&
    !!q.forma_pago && q.forma_pago!=='SIN_DEFINIR' && !pendiente && creditoOk;
}
const dato=(str)=>esc(str);
let toastTimer;
// Los mensajes del servidor pueden citar códigos internos (PRD-002): se muestran con el nombre de la leche.
const sinCodigos=m=>String(m??'').replace(/PRD-\d{3}/g,id=>app.datos?.productos?.find(p=>p.id_producto===id)?.nombre||id);
function toast(mensaje,esError=false){const t=$('#toast');t.textContent=sinCodigos(mensaje);t.className='toast'+(esError?' error':'');t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},6000);}
// Las lecturas (GET) se reintentan una vez ante un corte transitorio; las escrituras (POST) NO,
// para no duplicar mensajes, cotizaciones ni pedidos. Todas tienen un tiempo máximo de espera.
const pausaMs=ms=>new Promise(r=>setTimeout(r,ms));
async function api(url,{method='GET',body}={}){
  const headers={'Content-Type':'application/json','X-Demo-Session':app.sesionId,'X-Demo-Scenario':ES_S15?ESCENARIO:ES_CASO_PC3?'pc3':'normal'};
  fechaDelReloj();
  if(fechaDemo&&!ES_CASO_PC3)headers['X-Demo-Date']=fechaDemo;
  if(!ES_CASO_PC3)headers['X-Demo-Ahora']=ahoraSim();
  const intentos=method==='GET'?2:1;
  for(let i=1;i<=intentos;i++){
    const ctl=new AbortController();const reloj=setTimeout(()=>ctl.abort(),25000);
    let error=null,reintentable=false;
    try{
      const r=await fetch(url,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',signal:ctl.signal});
      let data=null;try{data=await r.json()}catch{}
      if(data&&r.ok&&data.ok)return data;
      reintentable=!data?[502,503,504].includes(r.status):data.reintentable===true;
      error=new Error(data?(data.error||`Error HTTP ${r.status}`):`El servidor no respondió bien (HTTP ${r.status}). Vuelve a intentarlo en unos segundos.`);
    }catch(err){
      reintentable=true;
      error=new Error(err?.name==='AbortError'?'El servidor tardó demasiado en responder. Vuelve a intentarlo.':'No hay conexión con el servidor. Revisa tu internet y vuelve a intentarlo.');
    }finally{clearTimeout(reloj);}
    if(i<intentos&&reintentable){await pausaMs(1200);continue;}
    throw error;
  }
}
// ---- Recorrido posterior al pedido (PC4): seguimiento, agentes por área y evidencia ----
const VISTAS_REC=['ag_comercial','ag_almacen','ag_transporte','ag_mantenimiento','ag_finanzas','ag_orquestador','evidencia'];
const hUI={esc,money,day,badge,button,head,fechaLarga:iso=>fechaLarga(iso)};
const pedidoActual=()=>app.rol==='personal'&&app.pedidoOperativo?{id_pedido:app.pedidoOperativo}:app.datos?.cliente?.pedidos?.[0]||null;
// El recorrido solo se consulta donde se usa (no frena el resto de la aplicación ni exige el SQL 06 en la venta normal).
function necesitaRecorrido(){return !!pedidoActual()&&(VISTAS_REC.includes(app.view)||app.view==='jefatura'||(app.view==='chat'||app.view==='pedidos'));}
async function cargarRecorrido(){
  const p=pedidoActual();
  if(!p||!necesitaRecorrido()){app.recorrido=null;app.recorridoError=null;return;}
  try{const d=await api('/api/recorrido?id_pedido='+encodeURIComponent(p.id_pedido));app.recorrido=d.seguimiento;app.frontera=d.frontera||null;app.recorridoError=null;}
  catch(err){app.recorrido=null;app.recorridoError=err.message;}
}
const TITULOS_REC={ag_orquestador:['↔','Centro de orquestación','Coordinación y trazabilidad del pedido.'],ag_comercial:['📋','Agente Comercial · seguimiento','Vista interna: estado del pedido, indicadores y reglas de control.'],ag_almacen:['📦','Agente de Almacén','Preparación, despacho y control del pedido.'],ag_transporte:['🚚','Agente de Transporte','Entrega al cliente y confirmación de recepción.'],ag_mantenimiento:['🛠','Agente de Mantenimiento','Impacto de paradas en la producción.'],ag_finanzas:['🏦','Agente de Finanzas','Facturación, cuentas por cobrar y conciliación.'],evidencia:['🗂','Evidencia y control del pedido','Qué pasó, quién lo aprobó y cómo cuadran los documentos.']};
function avisoRecorrido(){
  if(app.recorridoError)return `<div class="notice error"><strong>No se pudo cargar el recorrido del pedido.</strong> ${esc(app.recorridoError)}<br/><small>Si es la primera vez, comprueba que el administrador ejecutó <code>sql/06_recorrido_postpedido.sql</code> en Supabase.</small></div>`;
  return '<div class="loader"><div class="spin"></div><p>Cargando el recorrido del pedido...</p></div>';
}
async function cargarPedidosCEO(){
  if(app.rol!=='personal'||ceo.cargando)return;
  ceo.cargando=true;ceo.error=null;
  try{const d=await api('/api/recorrido?listar=1');ceo.pedidos=d.pedidos||[];if(!ceo.pedidos.some(p=>p.id_pedido===ceo.seleccion))ceo.seleccion=(ceo.pedidos.find(p=>p.id_pedido===app.pedidoOperativo)||ceo.pedidos[0])?.id_pedido||'';}
  catch(e){ceo.error=e.message;}finally{ceo.cargando=false;}
}
// El Orquestador manda: si el mensaje pide una acción del pedido o de abastecimiento, la ejecuta en el agente que corresponde.
async function accionOrquestador(m){
  const t=m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),rec=app.recorrido;if(!rec||!/\b(confirm|ejecut|avanz|siguiente accion|libera|aprueb|verific|elijo|elige|paga|registra|entrega terminada|carga terminada)/.test(t))return false;
  const decir=(area,txt)=>ceo.mensajes.push({rol:'agente',texto:`✅ Hecho desde el Orquestador (${area}): ${txt}`,fuente:area});
  const ultimo=mapa=>(mapa.get(rec.pedido.id_pedido)?.mensajes||[]).filter(x=>x.rol==='agente').at(-1)?.texto||'Listo.';
  const f=faseActual();
  try{
    if(/siguiente accion|avanz|ejecuta la siguiente/.test(t)){await siguienteAccion();const g=faseActual();decir('Orquestador',`${g?`Entrega ${g.entrega} de ${g.total} · ${g.t}: ${g.texto}`:'listo'}`);app.view='ag_orquestador';return true;}
    if(/libera/.test(t)&&/lote/.test(t)){const p=(rec.produccion||[]).find(x=>x.estado!=='LIBERADA');const l=p&&(app.wms?.lotes||[]).find(x=>x.id_plan===p.id_plan);if(!l){ceo.mensajes.push({rol:'agente',texto:'No hay lotes de este pedido pendientes de liberar.'});return true;}
      const d=await api('/api/recorrido',{method:'POST',body:{accion:'wms_liberar_lote',id_lote:l.id_lote}});app.wms=d.wms;await cargarRecorrido();decir('Calidad',`lote ${l.id_lote} liberado y reservado al pedido.`);return true;}
    if(/oc-|cis-|cisterna|orden de compra/.test(t)){await accionAbas({accion:'chat_abastecimiento',mensaje:m});decir('Abastecimiento',(app.abas?.chat||[]).at(-1)?.texto||'Listo.');app.view='ag_orquestador';return true;}
    if(f&&['FLOTA','TRIPULACION','RUTAS','TRANSITO','ENTREGA'].includes(f.k)){await enviarTransporte(m);decir(`Transporte · entrega ${f.entrega}`,ultimo(chatsTransporte));app.view='ag_orquestador';return true;}
    if(f&&['PICKING','PACKING','DOCUMENTOS','CARGA','CALIDAD'].includes(f.k)){await enviarAlmacen(m);decir(`Almacén · entrega ${f.entrega}`,ultimo(chatsAlmacen));app.view='ag_orquestador';return true;}
    if(f?.k==='COBRO'&&/paga|cobr/.test(t)){await siguienteAccion();decir('Finanzas','cobro registrado.');app.view='ag_orquestador';return true;}
  }catch(e){ceo.mensajes.push({rol:'agente',texto:'No pude ejecutarlo: '+e.message});return true;}
  return false;
}
async function consultarCEO(texto){
  if(app.rol!=='personal')return;
  const m=String(texto||'').trim();if(!m)return;
  /* Al enviar, la vista se redibuja entera: se conserva la posición de la página y el chat baja al último mensaje. */ const redibujar=()=>{const y=window.scrollY;render();if(app.view!=='ag_orquestador')return;window.scrollTo(0,y);const b=$('.orq-chat .chat-messages');if(b)b.scrollTop=b.scrollHeight;}; ceo.mensajes.push({rol:'usuario',texto:m});redibujar();
  if(await accionOrquestador(m))return redibujar();
  try{const d=await api('/api/recorrido',{method:'POST',body:{accion:'chat_orquestador',mensaje:m,id_pedido:ceo.seleccion||undefined}});const r=d.resultado;
    ceo.mensajes.push({rol:'agente',texto:r.mensaje,area:r.area,id_pedido:r.id_pedido||ceo.seleccion||'',fuente:r.fuente,motor:r.motor});}
  catch(e){const rec=app.recorrido;ceo.mensajes.push(rec&&ceo.seleccion?{rol:'agente',texto:responderCEO(m,rec,app.datos.productos),area:areaCEO(m,rec),id_pedido:ceo.seleccion}:{rol:'agente',texto:'No pude consultar: '+e.message});}
  redibujar();
}
// ---- Torre de Control: pulso global + datos operativos del pedido seleccionado (solo lectura) ----
const torreUi={bit:'todas'};
async function cargarTorre(){try{const d=await api('/api/recorrido?torre=1'+(ceo.seleccion?'&id_pedido='+encodeURIComponent(ceo.seleccion):''));app.torre=d.torre;}catch(e){app.torre=null;}}
function irYUbicar(vista,foco){
  return run(async()=>{
    if(foco?.tipo==='guia')app.tmsSel=foco.id;
    await elegirVista(vista);
    if(foco?.tipo==='lote'){let n=0;const t=setInterval(()=>{n++;if(enfocarLote(foco.id,'seguir')||n>12){clearInterval(t);if(n>12)toast('El lote no tiene una posición visible en este momento.',true);}},500);}
    if(foco?.tipo==='guia')setTimeout(()=>{document.querySelector('#tmsMapaHost')?.scrollIntoView({behavior:'smooth',block:'center'});},600);
  });
}
// Datos de la escena 3D de packing / carga / interior del camión.
function datosDespacho(){const rec=app.recorrido,f=faseActual(),g=f?.guia||guiaActual(rec)||null,t=g?.transporte||null;
  return {cajas:t?.cajas||rec?.carga_pendiente?.cajas||rec?.cifras?.preparado||80,lotes:(t?.lotes||[]).map(l=>({id:l.id_lote,producto:l.id_producto,cajas:l.cajas})),
    vehiculo:t?.vehiculo||null,placa:t?.placa||'',frio:t?.modo==='frio',otros:t?.otros_pedidos||[],ayudantes:(t?.ayudantes||[]).map(a=>a.nombre),conductor:t?.conductor||'',cliente:rec?.cliente?.razon_social||'Tu pedido',
    inicio:f?.inicio||t?.carga?.inicio||ahoraSim(),fin:f?.fin||null};}
async function previsualizarRuta(){const x=app.recorrido?.tms_plan;if(!x?.rutas)return;const r=x.rutas.find(z=>z.id===app.rutaVer)||x.rutas[0];
  if(!await montarMapa($('#tmsRutaMapa'),app.datos.maps_key))return;
  await dibujarGuia({id:'prev-'+r.id,transporte:{ruta:{id:r.id,pts:r.pts,poli:r.poli,km:r.km},paradas:r.paradas.map(p=>({...p,cliente:p.propio?(app.recorrido.cliente?.razon_social||p.cliente):p.cliente}))}});}
function faseActual(){try{return app.recorrido&&pedidoActual()?faseDe(app.recorrido,ahoraSim(),{wms:app.wms}):null;}catch(e){console.error(e);return null;}}
function recorridoView(v){return conFicha(v,recorridoViewBase(v),hUI);}
function recorridoViewBase(v){
  const n=nombresProducto(app.datos.productos),t=TITULOS_REC[v];
  if(v==='ag_orquestador')return vistaOrquestador2(ceo.seleccion&&app.recorrido?.pedido?.id_pedido===ceo.seleccion?app.recorrido:null,hUI,{ahora:ahoraSim(),wms:app.wms,ceo,items:(pend.datos?.items||[]).filter(i=>!i.id_pedido||i.id_pedido===ceo.seleccion),bit:app.orqBit,abre:app.orqAbre||{}});
  if(v==='ag_almacen'&&!app.datos?.escenario_pc3&&pedidoActual()&&app.recorrido){const f=faseActual();if(f){const ui={ahora:ahoraSim(),velocidad:velocidad(),error:app.wmsError,historico:enHistorico(),frontera:fronteraIso(),minimo:minimoPermitido()};
    return vistaAlmacenFlujo(app.recorrido,f,hUI,{chatA:chatsAlmacen.get(app.recorrido.pedido.id_pedido),ahora:ahoraSim(),controles:controlesWMS(app.wms,hUI,n,ui),inventario:htmlInventario(app.wms,hUI,n,ahoraSim(),app.recorrido),hayCalidad:(app.recorrido.produccion||[]).some(x=>x.estado!=='LIBERADA'),entregaSel:app.entregaSel,wms:app.wms});}}
  if(v==='ag_almacen'&&!app.datos?.escenario_pc3)return vistaAlmacenChat(pedidoActual()?app.recorrido:null,{...hUI,head:(...x)=>hUI.head(...x)+(pedidoActual()&&app.recorrido?progHtml()+htmlDespacho(app.recorrido,hUI,ahoraSim()):'')},n,app.recorrido?chatsAlmacen.get(app.recorrido.pedido.id_pedido):null,produccionCalidad,app.wms,{ahora:ahoraSim(),velocidad:velocidad(),error:app.wmsError,historico:enHistorico(),frontera:fronteraIso(),minimo:minimoPermitido()});
  if(v==='ag_mantenimiento')return app.datos?.escenario_pc3?vistaMantenimiento(app.datos,app.recorrido,hUI,n):vistaMantenimientoPlan(app.datos,hUI,fechaOperativa())+htmlRedCAL(app.abas,hUI);
  if(v==='ag_finanzas'&&!app.datos?.escenario_pc3)return vistaFinanzasModulo(app.fin,app.recorrido,hUI,{tab:fin.tab,error:fin.error,id_pedido:pedidoActual()?.id_pedido,...fin.det,estado:(pedidoActual()?estadoPagoHtml(app.recorrido):'')+pagoContadoHtml(app.recorrido),
    operacion:app.recorrido?`<details class="card wms-detalle-pedido" ${fin.det.det_op?'open':''} data-fin-det="op"><summary>+ Registro detallado del pedido · adelantos, aplicaciones y conciliación documental</summary>${vistaFinanzas(app.recorrido,{...hUI,head:()=>''},n,ahoraSim())}</details>`:''});
  if(!pedidoActual())return head(...t)+sinPedido(hUI);
  if(!app.recorrido)return head(...t)+avisoRecorrido();
  if(v==='ag_transporte'&&!app.datos?.escenario_pc3){const f=faseActual();if(f)return vistaTMSFlujo(app.recorrido,f,hUI,{chatT:chatsTransporte.get(app.recorrido.pedido.id_pedido),ahora:ahoraSim(),rutaVer:app.rutaVer,mapsKey:!!app.datos?.maps_key,entregaSel:app.entregaSel,wms:app.wms});}
  if(v==='ag_transporte'&&!app.datos?.escenario_pc3&&(guiasTMS(app.recorrido).length||!app.recorrido.guias?.length))return vistaTMS(app.recorrido,{...hUI,head:(...x)=>hUI.head(...x)+progHtml()},n,chatsTransporte.get(app.recorrido.pedido.id_pedido),{ahora:ahoraSim(),sel:app.tmsSel,detalle:app.tmsDetalle,historico:enHistorico()});
  if(v==='ag_transporte')return vistaTransporteEF(app.recorrido,hUI,n,chatsTransporte.get(app.recorrido.pedido.id_pedido));
  if(v==='ag_almacen')return vistaAlmacenChat(app.recorrido,hUI,n,chatsAlmacen.get(app.recorrido.pedido.id_pedido),produccionCalidad);
  return {ag_orquestador:vistaOrquestador,ag_comercial:vistaSeguimientoPersonal,ag_almacen:vistaAlmacen,ag_transporte:vistaTransporte,ag_finanzas:vistaFinanzas,evidencia:vistaEvidencia}[v](app.recorrido,hUI,n);
}
const MENSAJES_REC={
  registrar_anticipo:r=>r.duplicado?'Abono ya registrado.':'Adelanto validado. Factura '+r.factura.numero+' emitida por '+money(r.factura.total)+'.',
  revisar_incidencia:()=> 'Revisión registrada. No se modificó el inventario ni la promesa de entrega.',
  finalizar_almacen:r=>r.mensaje,
  embalar:()=> 'Embalaje confirmado. Transporte puede planificar la carga.',planificar_transporte:r=>'Almacén emitió '+r.numero+'. Guía disponible para el conductor.',salida_guia:r=>'Salida registrada con '+r.numero+'.',retraso:r=>'ETA actualizada: '+r.transporte.eta_actual,
  preparar:r=>r.completo?'Pedido preparado completo.':`Preparación registrada: faltan ${r.faltante_total} cajas.${r.solicitud?' El agente propuso una entrega parcial y la escaló a Jefatura Comercial.':''}`,
  liberar_calidad:r=>r.movimientos?.length?`Inventario actualizado: ${r.movimientos.reduce((t,x)=>t+x.cajas,0)} cajas incorporadas y reservadas.`:`Calidad liberó ${r.liberadas.reduce((t,x)=>t+x.cajas,0)} cajas de producción el ${day(r.fecha)}.`,
  despachar:r=>`Despachado con la guía ${r.numero}.`,confirmar_recepcion:r=>r.bloqueado?r.mensaje:r.factura?'Entrega confirmada. Factura '+r.factura.numero+' emitida automáticamente.':r.decision?'Entrega registrada. Finanzas debe revisar y autorizar la factura.':'Entrega registrada.',
  facturar:r=>r.bloqueado?r.mensaje:r.factura?`Factura ${r.factura.numero} emitida por ${money(r.factura.total)}.`:'Entrega cubierta por el anticipo; no se emitió una factura duplicada.',conciliar:r=>`Conciliación: ${String(r.estado).replaceAll('_',' ').toLowerCase()}.`,
  registrar_cobro:r=>r.bloqueado?r.mensaje:r.duplicado?'Abono ya registrado.':'Cobro registrado.',responder_cambio_entrega:r=>r.estado==='RECHAZADA_CLIENTE'?'Rechazaste la nueva entrega.':r.estado==='APLICADA'?'Aceptado: ya rige la promesa renegociada.':'Aceptaste la nueva entrega; falta la aprobación de Jefatura Comercial.',
  decidir_cambio_entrega:r=>r.estado==='APLICADA'?'Aprobado: ya rige la promesa renegociada.':r.estado==='APROBADA_JEFATURA'?'Aprobado; falta la aceptación del cliente.':'Cambio de entrega rechazado.'
};
async function accionRecorrido(el){
  const p=pedidoActual();if(!p)return toast('Primero confirma un pedido.',true);
  const sol=el.dataset.sol,comentario=$('[data-cambio-comentario]')?.value||'';
  const acciones={
    registrar_anticipo:['registrar_anticipo',{monto:Number($('#anticipoMonto')?.value),referencia:$('#anticipoReferencia')?.value||''}],
    revisar_incidencia:['revisar_incidencia',{id_incidencia:el.dataset.incidencia,comentario:$(`[data-revision-incidencia="${el.dataset.incidencia}"]`)?.value||''}],
    finalizar_almacen:['finalizar_almacen',{}],
    embalar:['embalar',{conforme:$('#embalajeConforme')?.checked===true}],
    planificar_transporte:['planificar_transporte',{vehiculo:$('[data-veh]')?.value,ventana:$('[data-ventana]')?.value,fecha:$('[data-despacho-fecha]')?.value||undefined,hora_salida:$('[data-hora-salida]')?.value||undefined}],
    salida_guia:['salida_guia',{id_guia:el.dataset.guia}],
    retraso:['retraso',{id_guia:el.dataset.guia,minutos:Number($('[data-retraso]')?.value)}],
    preparar:['preparar',{}],liberar_calidad:['liberar_calidad',{fecha:$('[data-calidad-fecha]')?.value||undefined}],
    preparar_manual:['preparar',{lineas:$$('[data-prep]').map(i=>({id_producto:i.dataset.prep,cajas:Number(i.value||0)})).filter(l=>l.cajas>0)}],
    despachar:['despachar',{vehiculo:$('[data-veh]')?.value||undefined,ventana:$('[data-ventana]')?.value||undefined,fecha:$('[data-despacho-fecha]')?.value||undefined}],recepcion:['confirmar_recepcion',{id_guia:el.dataset.guia,recibido_por:$(`[data-pod-nombre="${el.dataset.guia}"]`)?.value||'',hora:$(`[data-pod-hora="${el.dataset.guia}"]`)?.value||''}],facturar:['facturar',{autoriza:app.rol==='personal'&&app.view==='ag_finanzas'&&app.recorrido?.decision_factura?.estado==='PUEDE_FACTURARSE'}],conciliar:['conciliar',{}],
    proyectar_cobro:['proyectar_cobro',{id_cxc:el.dataset.cxc,fecha:$(`[data-proyeccion="${el.dataset.cxc}"]`)?.value}],
    cobrar:['registrar_cobro',{id_cxc:el.dataset.cxc,monto:Number($(`[data-cobro="${el.dataset.cxc}"]`)?.value),referencia:$(`[data-cobro-ref="${el.dataset.cxc}"]`)?.value||'',fecha:$(`[data-cobro-fecha="${el.dataset.cxc}"]`)?.value||undefined}],
    cliente_acepta:['responder_cambio_entrega',{id_solicitud:sol,aceptar:true}],cliente_rechaza:['responder_cambio_entrega',{id_solicitud:sol,aceptar:false}],
    jefatura_aprueba:['decidir_cambio_entrega',{id_solicitud:sol,decision:'APROBAR',comentario}],jefatura_rechaza:['decidir_cambio_entrega',{id_solicitud:sol,decision:'RECHAZAR',comentario}]
  };
  const par=acciones[el.dataset.rec];if(!par)return;
  const [accion,extra]=par;
  const d=await api('/api/recorrido',{method:'POST',body:{accion,id_pedido:p.id_pedido,...extra}});
  app.recorrido=d.seguimiento;app.recorridoError=null;
  const msg=(MENSAJES_REC[accion]||(()=>'Operación registrada.'))(d.resultado);
  toast(msg,!!d.resultado.bloqueado);anotarBotonOperativo(accion,p.id_pedido,msg,!!d.resultado.bloqueado);
  await cargar({silencioso:true,recorridoListo:true});
}
// Una acción hecha con botón queda escrita en el chat del área (el chat la reconoce y dice qué pasó).
const BOTONES_OP={finalizar_almacen:['almacen','Confirmar preparación'],embalar:['almacen','Confirmar embalaje y revisión física'],preparar:['almacen','Preparar pedido'],liberar_calidad:['almacen','Incorporar producción liberada por Calidad'],revisar_incidencia:['almacen','Revisar incidencia de picking'],planificar_transporte:['almacen','Emitir guía y planificar carga'],
  salida_guia:['transporte','Confirmar salida con la guía'],despachar:['transporte','Despachar'],retraso:['transporte','Reportar retraso'],confirmar_recepcion:['transporte','Registrar entrega (POD)'],tms_incidente:['transporte','Simular incidente en ruta'],tms_aprobar_desvio:['transporte','Aprobar desvío'],tms_pago_contra_entrega:['transporte','Confirmar pago contra entrega'],tms_ruta:['transporte','Calcular ruta óptima']};
function anotarBotonOperativo(accion,idPedido,msg,bloqueado){
  const b=BOTONES_OP[accion];if(!b||!msg)return;
  if(b[0]==='almacen'){const c=chatsAlmacen.get(idPedido)||{mensajes:[],producto:null};chatsAlmacen.set(idPedido,c);c.mensajes.push({rol:'operario',texto:'[Botón] '+b[1]},{rol:'agente',texto:(bloqueado?'⛔ ':'✅ ')+msg});}
  else{const c=chatsTransporte.get(idPedido)||{mensajes:[]};chatsTransporte.set(idPedido,c);c.mensajes.push({rol:'conductor',texto:'[Botón] '+b[1]},{rol:'agente',texto:(bloqueado?'⛔ ':'✅ ')+msg});}
}
async function iniciarCasoS15(){
  const d=await api('/api/recorrido',{method:'POST',body:{accion:'iniciar_caso_s15'}});
  app.recorrido=d.seguimiento;app.cotizacionId=d.resultado.id_cotizacion;
  app.rol='personal';app.view='ag_transporte';
  toast(d.resultado.ya_iniciado?'Caso S15 existente recuperado.':'Caso S15 listo: pedido y guía despachada, falta la recepción.');
  await cargar({silencioso:true,recorridoListo:true});
}
async function iniciarCasoPC4(){
  const d=await api('/api/recorrido',{method:'POST',body:{accion:'iniciar_caso_pc4'}});
  app.recorrido=d.seguimiento;app.view=vistaInicial();
  toast(d.resultado.ya_iniciado?'El caso PC4 ya estaba iniciado.':'Caso PC4 listo: pedido confirmado de 360 cajas, prometido completo.');
  await cargar({silencioso:true});
}
async function cargar({silencioso=false,recorridoListo=false}={}){
  try{
    const qs=new URLSearchParams({cliente_id:app.clienteId});if(app.cotizacionId)qs.set('cotizacion_id',app.cotizacionId);
    const d=await api('/api/bootstrap?'+qs);
    app.datos=d;
    if(!app.conversacionId && d.cliente?.ultima_conversacion){
      app.conversacionId=d.cliente.ultima_conversacion.id_conversacion;
      app.mensajes=d.cliente.ultima_conversacion.mensajes||[];
    }
    if(!app.cotizacionId && d.cotizacion?.id_cotizacion)app.cotizacionId=d.cotizacion.id_cotizacion;
    if(!d.cliente && d.clientes.length)app.clienteId=d.clientes[0].id_cliente;
    if(!recorridoListo)await cargarRecorrido();
    if(app.view==='ag_orquestador'){await cargarPedidosCEO();await cargarTorre();if(ceo.seleccion&&app.recorrido?.pedido.id_pedido!==ceo.seleccion){app.pedidoOperativo=ceo.seleccion;await cargarRecorrido();}}
    if(['compras','compras_ins','cxp','finanzas','proveedor','proveedores','ag_mantenimiento'].includes(app.view))await cargarCompras();
    if(['ag_finanzas','cxc'].includes(app.view))await cargarFinanzas();
    if(['clientes','pedidos','cotizaciones'].includes(app.view))await cargarCuenta();
    cargarPendientes();
    if(app.view==='ag_almacen'&&!d.escenario_pc3)await cargarWMS();
    render();
  }catch(err){
    if(silencioso)toast(err.message,true);
    else $('#workspace').innerHTML=head('⚠️','Configuración pendiente','Conecta Supabase y ejecuta el SQL del proyecto nuevo.')+`<div class="notice warn"><strong>${esc(err.message)}</strong><p>Revisa el archivo <code>README.md</code>, configura <code>DATABASE_URL</code> en Vercel y ejecuta <code>01_esquema.sql</code> y <code>02_datos_demo.sql</code> en Supabase.</p></div>`;
  }
}
const VISTAS_CLIENTE=['chat','productos','cotizaciones','pedidos'];
const vistaInicial=()=>app.rol==='personal'?'ag_orquestador':app.rol==='proveedor'?'proveedor':'chat';
const permitida=v=>app.rol==='personal'?v!=='chat'&&v!=='proveedor':app.rol==='proveedor'?v==='proveedor':VISTAS_CLIENTE.includes(v);
function aplicarRol(){
  document.body.classList.toggle('modo-personal',app.rol==='personal');
  document.body.classList.toggle('modo-cliente',app.rol==='cliente');
  document.body.classList.toggle('modo-proveedor',app.rol==='proveedor');
  $$('[data-modo]').forEach(b=>b.classList.toggle('selected',b.dataset.modo===app.rol));
}
function setRol(rol){
  app.rol=rol==='personal'||rol==='proveedor'?rol:'cliente';app.pedidoOperativo=null;
  try{sessionStorage.setItem(ROL_KEY,app.rol);}catch{}
  elegirVista(vistaInicial());
}
async function elegirVista(view){
  if(view==='agentes')view='ag_orquestador';
  if(view==='compras_ins'){app.abasTab='insumos';view='compras';}
  if(view==='jefatura_fin'){app.jefFinTab='topes';view='finanzas';}
  if(!permitida(view))view=vistaInicial();
  if(app.view!==view)window.scrollTo(0,0);
  app.view=view;render();
  if(['finanzas','jefatura'].includes(view))cargarStaff(view);
  if(view==='cxc'){await cargarFinanzas();render();}
  if(['compras','compras_ins','cxp','finanzas','proveedor','proveedores','ag_mantenimiento'].includes(view))await cargarCompras();
  if(view==='ag_finanzas'){await cargarFinanzas();render();}
  if(['clientes','pedidos','cotizaciones'].includes(view)){await cargarCuenta();render();}
  if((view==='ag_almacen'||view==='stock')&&!app.datos?.escenario_pc3){await cargarWMS();render();}
  if(necesitaRecorrido()){await cargarRecorrido();render();}
  if(view==='ag_orquestador'){await cargarPedidosCEO();await cargarTorre();if(ceo.seleccion){app.pedidoOperativo=ceo.seleccion;await cargarRecorrido();}render();}
}
function cambiarCliente(id){app.pedidoOperativo=null;app.clienteId=id;app.cotizacionId=null;app.conversacionId=null;app.mensajes=[];app.view=vistaInicial();cargar();}
function menu(){
  aplicarRol();
  // «Agente Comercial» (sublista) comparte vista con «Atención de Clientes»: solo esta se resalta.
  $$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===app.view&&!(b.classList.contains('side-sub-link')&&app.view==='chat')));
  const topActual=['finanzas','jefatura','evidencia'].includes(app.view)?app.view:app.view.startsWith('ag_')||['cxp','cxc'].includes(app.view)?'agentes':'chat';
  $$('[data-top]').forEach(b=>b.classList.toggle('selected',b.dataset.top===topActual));
  $('#subAgentes')?.classList.toggle('abierto',app.view.startsWith('ag_')||['cxp','cxc'].includes(app.view)||$('#subAgentes').classList.contains('abierto'));
  const corte=ES_CASO_PC3?app.datos?.escenario_pc3?.fecha_corte:fechaDemo;
  const control=$('#demoDateControl'),entrada=$('#demoDate');if(control&&entrada){control.hidden=ES_CASO_PC3||app.rol!=='personal';entrada.min=fechaDemo||app.datos?.fecha_servidor||fechaReal();entrada.value=fechaDemo||app.datos?.fecha_servidor||fechaReal();}
  // En el caso PC3 la pantalla muestra la fecha SIMULADA (la del caso), no la real, para que todo sea coherente.
  $('#dateBadge').textContent=corte?'Simulación: '+new Intl.DateTimeFormat('es-PE',{timeZone:'UTC',weekday:'short',day:'2-digit',month:'short',year:'numeric'}).format(new Date(corte+'T12:00:00Z')):new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',weekday:'short',day:'2-digit',month:'short',year:'numeric'}).format(new Date());
}
// ---- Programación por entrega y picking guiado (Sebastián) ----
const guias={};let etapaVer=null;
function progHtml(){try{return htmlProgramacion(app.recorrido,ahoraSim(),hUI,{ver:etapaVer});}catch{return '';}}
const claveGuia=rec=>rec.pedido.id_pedido+'|E'+(entregasDe(rec).actual?.n||0);
function chatA(id){const c=chatsAlmacen.get(id)||{mensajes:[]};chatsAlmacen.set(id,c);return c;}
async function tickGuia(){
  const rec=app.recorrido,p0=pedidoActual();if(!rec||!p0||app.rol!=='personal'||app.datos?.escenario_pc3||app.busy||enHistorico())return;
  const ahora=ahoraSim(),p=programa(rec,ahora);if(!p)return;
  const et=estadoEtapas(rec,p,ahora),st=guias[claveGuia(rec)]||(guias[claveGuia(rec)]={fase:null,idx:0,cum:{},cargados:0}),idp=rec.pedido.id_pedido,lots=p.lotes,c=chatA(idp);
  const pick=et.find(x=>x.k==='picking'),pack=et.find(x=>x.k==='packing');
  const items3D=lots.map(l=>({id:l.id_lote,cajas:Number(l.cajas)||0,prod:l.id_producto})),g3=x=>guia3D({id_pedido:idp,lotes:lots.map(l=>l.id_lote),items:items3D,cargados:st.cargados,...x});
  let cambio=false;
  if(pack.estado==='HECHO'){if(st.fase!=='EMBALADO'){st.fase='EMBALADO';g3({fase:'EMBALADO'});}setContextoChips({guia:null});return;}
  if(pick.estado==='HECHO'){
    if(!['PACKING','CONFIRMAR'].includes(st.fase)){st.fase='PACKING';st.pack_ini=(rec.bitacora||[]).findLast(b=>b.detalle?.tipo==='PICKING_CERRADO')?.ahora_sim||st.pack_ini||ahora;c.mensajes.push({rol:'agente',texto:MSG_GUIA.inicioPack(p.min.packing,new Date((Date.parse(st.pack_ini.slice(0,16)+':00Z')/60000+p.min.packing)*60000).toISOString())});cambio=true;}
    const pct=Math.min(100,Math.round(100*(Date.parse(ahora.slice(0,16)+':00Z')-Date.parse(st.pack_ini.slice(0,16)+':00Z'))/60000/p.min.packing));
    if(st.fase==='PACKING'&&pct>=100){st.fase='CONFIRMAR';c.mensajes.push({rol:'agente',texto:MSG_GUIA.confirmaPack()});cambio=true;}
    g3({fase:'PACKING',pct});setContextoChips({guia:{fase:st.fase}});if(cambio)render();return;}
  if(!lots.length)return;
  const tIni=Date.parse(pick.ini.slice(0,16)+':00Z'),tNow=Date.parse(ahora.slice(0,16)+':00Z');
  if(!st.fase||st.fase==='ANTES'){
    if(tNow<tIni){if(st.fase!=='ANTES'){st.fase='ANTES';g3({fase:'ANTES'});}return;}
    st.fase='IR';st.idx=0;st.llega=Date.now()+6000;c.mensajes.push({rol:'agente',texto:MSG_GUIA.hora(lots[0],idp)});g3({fase:'IR',idx:0,t0:performance.now(),dur:6000});cambio=true;}
  if(st.fase==='IR'&&Date.now()>=st.llega){
    if(st.idx<lots.length){st.fase='ESPERA';c.mensajes.push({rol:'agente',texto:MSG_GUIA.llego(lots[st.idx],idp,st.idx)});g3({fase:'ESPERA',idx:st.idx});cambio=true;}
    else{st.fase='CERRANDO';app.busy=true;
      try{const d=await api('/api/recorrido',{method:'POST',body:{accion:'chat_almacen',id_pedido:idp,mensaje:'Confirmar picking'}});app.recorrido=d.seguimiento;
        const ok=d.seguimiento.cifras.preparado>rec.cifras.preparado||!!d.seguimiento.carga_pendiente;
        c.mensajes.push({rol:'agente',texto:ok?MSG_GUIA.fin():'⛔ '+d.resultado.mensaje+' Vuelve a confirmar las cajas lote por lote.'});
        if(ok){st.fase='PACKING';st.pack_ini=ahoraSim();c.mensajes.push({rol:'agente',texto:MSG_GUIA.inicioPack(p.min.packing,new Date((Date.parse(st.pack_ini.slice(0,16)+':00Z')/60000+p.min.packing)*60000).toISOString())});}else{st.fase='ESPERA';st.idx=0;st.cum={};st.cargados=0;}}
      catch(e){c.mensajes.push({rol:'agente',texto:'No pude cerrar el picking: '+e.message});st.fase='ESPERA';st.idx=Math.min(st.idx,lots.length-1);}finally{app.busy=false;}cambio=true;}}
  setContextoChips({guia:st.fase==='ESPERA'?{fase:'ESPERA',cajas:lots[st.idx]?.cajas}:{fase:st.fase}});
  if(cambio&&!(document.activeElement?.matches?.('textarea,input')&&document.activeElement.value))render();
}
setInterval(()=>{tickGuia().catch(()=>{});},1000);
// Respuesta de Sebastián dentro del picking guiado: cantidad encontrada o fin del packing.
async function respuestaGuia(m){
  const rec=app.recorrido,st=guias[claveGuia(rec)],idp=rec.pedido.id_pedido,c=chatA(idp);if(!st)return false;
  const p=programa(rec,ahoraSim()),lots=p?.lotes||[];
  if(st.fase==='ESPERA'){const n=Number(String(m).match(/\d+/)?.[0]);if(!n)return false;const l=lots[st.idx];if(!l)return false;
    c.mensajes.push({rol:'operario',texto:m});st.cum[l.id_producto]=(st.cum[l.id_producto]||0)+n;
    const desp=rec.lineas.find(x=>x.id_producto===l.id_producto)?.despachado||0;
    const d=await api('/api/recorrido',{method:'POST',body:{accion:'chat_almacen',id_pedido:idp,mensaje:`Encontré ${st.cum[l.id_producto]} cajas de ${nombreProd(l.id_producto)}${desp>0?' de esta entrega':''}`}});app.recorrido=d.seguimiento;
    if(n<l.cajas)c.mensajes.push({rol:'agente',texto:`Registré ${n} de las ${l.cajas} cajas de este lote. ${d.resultado.mensaje}`});
    st.cargados++;
    if(st.idx+1<lots.length){c.mensajes.push({rol:'agente',texto:MSG_GUIA.siguiente(st.idx,lots[st.idx+1])});st.idx++;}else{c.mensajes.push({rol:'agente',texto:MSG_GUIA.packing(st.idx,l.almacen)});st.idx=lots.length;}
    st.fase='IR';st.llega=Date.now()+6000;guia3D({id_pedido:idp,lotes:lots.map(x=>x.id_lote),items:lots.map(l=>({id:l.id_lote,cajas:Number(l.cajas)||0,prod:l.id_producto})),cargados:st.cargados,fase:'IR',idx:st.idx,t0:performance.now(),dur:6000});render();return true;}
  if(st.fase==='CONFIRMAR'&&/\b(si|sí|listo|termin\w*|confirm\w*|ok|ya)\b/i.test(m)){
    c.mensajes.push({rol:'operario',texto:m});
    const d=await api('/api/recorrido',{method:'POST',body:{accion:'embalar',id_pedido:idp,conforme:true}});app.recorrido=d.seguimiento;st.fase='EMBALADO';
    c.mensajes.push({rol:'agente',texto:'✅ Packing y embalaje confirmados. El pallet queda listo con su film y banda Gloria. Ahora Transporte elige camión, tripulación y ruta.'});
    toast('Embalaje confirmado: pasamos a Planificación de Flota (TMS).');await elegirVista('ag_transporte');return true;}
  return false;
}
// ---- Avisos del chat según la etapa (Almacén y Transporte): aparecen solos, una vez por etapa ----
const fechaDM=iso=>String(iso||'').slice(8,10)+'/'+String(iso||'').slice(5,7);
function avisoTransporte(rec,ahora){
  const x=rec.tms_plan,id=String(rec.pedido.id_pedido).slice(0,8).toUpperCase(),cli=rec.cliente?.razon_social||'el cliente';
  if(x){
    if(x.etapa===1){const hab=x.flota.filter(v=>v.habilitado);return ['P1',`Selecciona el vehículo más óptimo para cubrir la entrega del pedido #${id}. Te muestro los disponibles, del más recomendado al menos recomendado:\n${hab.map(v=>`${v.rank}) ${v.id} (placa ${v.placa}) · ${v.conductor.nombre} · lleva ${v.pedidos.length} pedido(s) y con el tuyo queda al ${v.ocupacion_final_pct} %`).join('\n')}\nLos camiones llenos o vacíos no se pueden elegir.`];}
    if(x.etapa===2){const o=x.tripulacion_opciones,a=o.ayudantes.find(y=>y.habilitado);return ['P2'+x.vehiculo,`Vehículo confirmado: ${x.vehiculo} con ${o.conductor.nombre} (${o.conductor.edad} años, ${o.conductor.experiencia} de experiencia, ${o.conductor.horas_hoy} h conducidas hoy, ${o.conductor.estado_fisico.toLowerCase()}).\nLa carga total del camión es ${o.total_cajas} cajas: ${o.permite_ayudante?`puedes asignar un ayudante; te sugiero a ${a?.nombre||'uno disponible'}.`:'no requiere ayudante.'} Confirma la tripulación para pasar a las rutas.`];}
    if(x.etapa===3&&x.rutas){const s=x.rutas.find(r=>r.fuente==='sistema'),c=x.rutas.find(r=>r.fuente==='conductor');return ['P3'+x.rutas.map(r=>r.id).join(),`Calculé las rutas para las ${x.paradas.length} paradas:\n• Óptima del sistema: ${s?.km} km, S/ ${s?.costo}, sales ${s?.hora_salida} y llegas a ${cli} ${s?.eta_propio}.${c?`\n• Recomendada por ${x.tripulacion?.conductor?.nombre||'el conductor'}: ${c.km} km, S/ ${c.costo}, llegas ${c.eta_propio}.`:''}\n¿Cuál confirmas?`];}
    return null;
  }
  const f=faseDe(rec,ahora,{wms:app.wms}),g=f?.guia;if(!g||!['TRANSITO','ENTREGA'].includes(f.k))return null;
  const t=g.transporte,tel=f.tel,prop=tel?.paradas?.find(p=>p.propio),dir=[rec.cliente?.direccion,rec.cliente?.distrito].filter(Boolean).join(', ');
  if(f.k==='ENTREGA'){const contado=rec.pedido.forma_pago==='CONTADO';
    return ['E'+g.id,`🚚 El camión llegó a la parada ${prop?.orden||''}: ${cli}${dir?` (${dir})`:''}.\nConfírmame cuando hayas terminado de entregar las ${t.cajas} cajas del pedido #${id} a ${rec.cliente?.contacto||'la persona encargada'}.`+(contado?`\nEs al contado: confirma la entrega y el pago («Entrega y pago recibidos»).`:`\nNo olvides avisarle que es a crédito (${rec.cliente?.plazo_credito_dias||30} días).`)];}
  return ['R'+g.id,`🚦 Salimos a las ${String(t.salida_sim||'').slice(11,16)} con ${t.conductor}. Tu pedido es la parada ${prop?.orden} de ${tel.paradas.length}; llegada estimada ${String(tel.eta||'').slice(11,16)}. Pregúntame «¿Dónde estás?» cuando quieras.`];
}
function avisoAlmacen(rec,ahora){
  const f=faseDe(rec,ahora,{wms:app.wms}),id=String(rec.pedido.id_pedido).slice(0,8).toUpperCase();if(!f)return null;
  if(f.k==='DOCUMENTOS'){const t=f.guia.transporte;return ['D'+f.guia.id,`📄 Transporte confirmó ${t.vehiculo} (placa ${t.placa}) con ${t.conductor}. Generé el plan de carga ${t.docs?.PC||''} y la guía de remisión ${f.guia.numero}.\nRevísalos: si algo debe cambiar, dímelo; si están conformes, escribe «Confirmo el PC y la guía».`];}
  if(f.k==='CARGA'){const t=f.guia.transporte;return f.espera?['L'+f.guia.id,`🚜 Empezamos a cargar las ${t.cajas} cajas del pedido #${id} en ${t.vehiculo}${(t.ayudantes||[]).length?` con ${t.ayudantes.map(a=>a.nombre).join(' y ')}`:` (el chofer ${t.conductor} ayuda a cargar)`}. Avísame con «Carga terminada» cuando todo esté arriba.`]
    :['A'+f.guia.id,`¿Ya terminaron de cargar el pedido #${id} (${t.cajas} cajas) en ${t.vehiculo}, placa ${t.placa}? Confírmame con «Carga terminada».`];}
  if(f.k==='CALIDAD')return ['Q'+f.entrega+(f.espera?'e':'l'),f.espera?`🧪 Calidad está analizando la producción de este pedido. ${f.espera.texto}.`:`🧪 Calidad ya terminó el análisis: libera los lotes de este pedido con el botón «Liberar» del inventario.`];
  const p=programa(rec,ahora);if(!p||!['PICKING','PACKING'].includes(f.k))return null;const al=alertaTiempo(p,estadoEtapas(rec,p,ahora));if(!al)return null;
  const m=p.faltan_salida,b=m<=0?'0':m<=60?'1':m<=120?'2':m<=180?'3':'P';return ['T'+p.entrega.n+b,al.texto];
}
function avisosChat(){
  const rec=app.recorrido,p=pedidoActual();if(!rec||!p||app.rol!=='personal'||app.datos?.escenario_pc3)return;
  const ahora=ahoraSim();setContextoChips({ahora});
  for(const [mapa,fn,rol] of [[chatsTransporte,avisoTransporte,'agente'],[chatsAlmacen,avisoAlmacen,'agente']]){
    let a=null;try{a=fn(rec,ahora);}catch{}
    if(!a)continue;const c=mapa.get(p.id_pedido)||{mensajes:[]};mapa.set(p.id_pedido,c);
    const clave='E'+(entregasDe(rec).actual?.n||0)+':'+a[0];
    if(c.ultimoAviso!==clave){c.ultimoAviso=clave;c.mensajes.push({rol,texto:a[1]});}
  }
}
// Acciones del TMS interactivo (botones y chips): cada una deja su rastro en el chat y lleva a la etapa siguiente.
// Finanzas: estado de entregas y pagos del pedido (lo que pasó en cada entrega).
function estadoPagoHtml(rec){
  if(!rec?.pedido||app.datos?.escenario_pc3)return '';
  const E=entregasDe(rec),f=faseActual(),contado=rec.pedido.forma_pago==='CONTADO',fdm=x=>String(x||'').slice(8,10)+'/'+String(x||'').slice(5,7);
  const cxcDe=fa=>(rec.cuentas_por_cobrar||[]).find(c=>c.id_factura===fa.id);
  const facts=(rec.facturas||[]).map(fa=>{const c=cxcDe(fa),pag=c&&Number(c.saldo)<=0;return `<li><b>${esc(fa.numero)}</b><span>${money(fa.total)}</span>${pag?badge('Pagada','success'):badge(`Pendiente${c?.vencimiento?` · vence ${fdm(c.vencimiento)}`:''}`,'warn')}</li>`;}).join('');
  const ban=f?.k==='COMPLETO'?'<div class="flujo-fin"><b>✅ PEDIDO ENTREGADO Y PAGADO</b><span>Todas las entregas se hicieron y el cliente pagó el total.</span></div>'
    :f?.k==='COBRO'?`<div class="flujo-ahora"><b>💳 Pedido entregado · pago a crédito pendiente (${rec.cliente?.plazo_credito_dias||30} días)</b><span class="flujo-espera">Aún no hay pagos. Cada <b>⏭ Siguiente acción</b> simula un abono del cliente (50 % del saldo 15 días después; el resto, al vencimiento) con su referencia de pago.</span></div>`
    :E.lista.some(x=>x.estado==='ENTREGADA')?`<div class="flujo-fin"><b>✅ ENTREGA ${E.lista.filter(x=>x.estado==='ENTREGADA').length} FINALIZADA</b><span>${(rec.facturas||[]).length>=E.lista.filter(x=>x.estado==='ENTREGADA').length?(contado?'Factura autorizada y pago al contado confirmado.':'Factura autorizada; nació la cuenta por cobrar a crédito.'):'Falta que Finanzas autorice la factura de lo entregado (abajo, «Autorizar y emitir factura»).'} Pulsa ⏭ Siguiente acción para seguir con la entrega ${E.actual?.n||''}.</span></div>`:'';
  return `<section class="card flujo-top fin-estado"><h2>Pedido #${esc(String(rec.pedido.id_pedido).slice(0,8).toUpperCase())} · ${esc(rec.cliente?.razon_social||'')} · ${contado?'al contado':'a crédito'}</h2>${ban}
    <div class="fin-estado-grid"><ul>${E.lista.map(x=>`<li><b>Entrega ${x.n}</b><span>${fdm(x.fecha)} · ${x.cajas} cajas</span>${x.estado==='ENTREGADA'?badge('Entregada','success'):badge('Pendiente','neutral')}</li>`).join('')}</ul><ul>${facts||'<li class="ef-muted">Aún sin facturas.</li>'}</ul></div></section>`;
}
function pagoContadoHtml(rec){
  if(!rec||rec.pedido?.forma_pago!=='CONTADO'||!(rec.cifras?.entregado>0))return '';
  const cxc=(rec.cuentas_por_cobrar||[]).find(c=>Number(c.saldo)>0);
  // La factura al contado se autoriza en la tarjeta de decisión; este formulario solo queda para una factura al contado ya emitida y sin pago.
  if(!(rec.facturas||[]).length||!cxc)return '';
  const monto=Number(cxc.saldo);
  return `<section class="card ef-panel fin-contado"><h2>💵 Pago al contado · pedido #${esc(String(rec.pedido.id_pedido).slice(0,8).toUpperCase())}</h2>
    <p>El conductor entregó a <b>${esc(rec.cliente?.razon_social||'')}</b>. La factura ya está emitida y falta confirmar el pago. Registra el monto exacto pagado.</p>
    <div class="fin-accion"><label class="field">Monto pagado (S/)<input id="finMontoContado" type="number" step="0.01" min="0.01" value="${monto.toFixed(2)}"></label>${button('Confirmar pago al contado','data-fin-pago-contado','primary')}</div>
    <small class="ef-muted">Debe coincidir con el total a pagar: ${money(monto)} (incluye IGV).</small></section>`;
}
async function accionPlanTMS(tipo,el){
  const p=pedidoActual(),idp=p.id_pedido,chatT=chatsTransporte.get(idp)||{mensajes:[]};chatsTransporte.set(idp,chatT);
  const cA=chatsAlmacen.get(idp)||{mensajes:[]};chatsAlmacen.set(idp,cA);
  const post=async body=>{const d=await api('/api/recorrido',{method:'POST',body:{id_pedido:idp,...body}});app.recorrido=d.seguimiento;return d.resultado;};
  const txt=el.dataset?.texto;
  if(tipo==='vehiculo'){const r=await post({accion:'tms_vehiculo',vehiculo:el.dataset.veh});chatT.mensajes.push({rol:'conductor',texto:txt||`Elijo ${el.dataset.veh}`},{rol:'agente',texto:'✅ '+r.mensaje});}
  if(tipo==='tripulacion'){const ays=$$('input[name="tmsAyudante"]:checked').map(i=>i.value);const r=await post({accion:'tms_tripulacion',ayudantes:ays});
    const noms=ays.map(id=>app.recorrido.tms_plan?.tripulacion?.ayudantes?.find(a=>a.id===id)?.nombre||id);
    chatT.mensajes.push({rol:'conductor',texto:txt||`Confirmo la tripulación ${noms.length?`con ${noms.join(' y ')}`:'sin ayudante'}`},{rol:'agente',texto:'✅ '+r.mensaje});app.rutaVer=null;}
  if(tipo==='ruta'){const r=await post({accion:'tms_confirmar_ruta',ruta:el.dataset.ruta});chatT.mensajes.push({rol:'conductor',texto:txt||`Confirmo la ruta ${el.dataset.ruta}`},{rol:'agente',texto:'✅ '+r.mensaje});
    cA.mensajes.push({rol:'agente',texto:`🚛 Transporte confirmó camión, tripulación y ruta. Generé el plan de carga y la guía de remisión: revísalos y confírmalos, o dime qué cambiar.`});toast('Ruta confirmada: Almacén revisa el plan de carga y la guía.');return elegirVista('ag_almacen');}
  if(tipo==='docs'){const r=await post({accion:'tms_confirmar_docs',id_guia:el.dataset.guia||undefined});cA.mensajes.push({rol:'operario',texto:txt||'Confirmo el PC y la guía'},{rol:'agente',texto:'✅ '+r.mensaje});toast('Documentos confirmados: empieza la carga.');}
  if(tipo==='carga'){const r=await post({accion:'tms_confirmar_carga',id_guia:el.dataset.guia});cA.mensajes.push({rol:'operario',texto:txt||'Carga terminada'},{rol:'agente',texto:'✅ '+r.mensaje});
    chatT.mensajes.push({rol:'agente',texto:`🚚 ${r.mensaje}`});app.tmsSel=el.dataset.guia;toast('Carga terminada: el camión salió. Pasamos a Tránsito.');return elegirVista('ag_transporte');}
  if(tipo==='entrega'){const contado=app.recorrido.pedido.forma_pago==='CONTADO';
    // Constancia de entrega (POD): el nombre lo escribe quien entrega; no se rellena con el contacto del cliente.
    const quien=String($('#podNombre')?.value||'').trim()||(String(txt||'').match(/\b(?:recibi[oó]|a)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ .'-]{2,60}?)(?:\s+a las\b|$)/)?.[1]||'').trim();
    if(!quien){toast('Escribe el nombre de quien recibe la entrega (constancia POD).',true);$('#podNombre')?.focus();return;}
    const r=await post({accion:'tms_entrega',id_guia:el.dataset.guia,hora:ahoraSim().slice(11,16),recibido_por:quien});
    chatT.mensajes.push({rol:'conductor',texto:txt||`Entrega terminada: recibió ${quien}${contado?' (pagó al contado)':''}`});
    if(r?.bloqueado){chatT.mensajes.push({rol:'agente',texto:'⛔ '+r.mensaje});render();return;}
    chatT.mensajes.push({rol:'agente',texto:'✅ '+r.mensaje+(contado?'':` Recuérdale a ${app.recorrido.cliente?.razon_social||'el cliente'} que paga a crédito (${app.recorrido.cliente?.plazo_credito_dias||30} días).`)});
    fin.tab='pedido';await cargarFinanzas();toast('Entrega registrada. Finanzas debe autorizar la factura'+(contado?' y confirmar el pago al contado.':'.'));return elegirVista('ag_finanzas');}
  render();
}
 async function enviarTransporte(mensaje){
 const p=pedidoActual();if(!p||!app.recorrido)return;
 const mt=String(mensaje||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),f=faseActual(),d={texto:mensaje};
 const veh=mt.match(/\b(veh-0\d)\b/i);if(f?.k==='FLOTA'&&veh)return (accionPlanTMS('vehiculo',{dataset:{...d,veh:veh[1].toUpperCase()}}));
 if(f?.k==='TRIPULACION'&&/confirm\w*|listo|^si\b|sin ayudante/.test(mt))return (accionPlanTMS('tripulacion',{dataset:d}));
 const ru=mt.match(/\br(\d)\b/);if(f?.k==='RUTAS'&&ru)return (accionPlanTMS('ruta',{dataset:{...d,ruta:'R'+ru[1]}}));
 if(f?.k==='ENTREGA'&&/(entreg|termin|pago|listo|confirm)/.test(mt))return (accionPlanTMS('entrega',{dataset:{...d,guia:f.guia.id}}));
 const chat=chatsTransporte.get(p.id_pedido)||{mensajes:[]};chatsTransporte.set(p.id_pedido,chat);
 chat.mensajes.push({rol:'conductor',texto:mensaje});render();
 try{const d=await api('/api/recorrido',{method:'POST',body:{accion:'chat_transporte',id_pedido:p.id_pedido,mensaje}});
 app.recorrido=d.seguimiento;app.recorridoError=null;chat.motor=d.resultado.motor;chat.mensajes.push({rol:'agente',texto:d.resultado.mensaje});await cargar({silencioso:true,recorridoListo:true});}
 catch(e){chat.mensajes.push({rol:'agente',texto:e.message||'No se pudo registrar la operación.'});render();}
}
async function enviarAlmacen(mensaje){
  const p=pedidoActual();if(!p||!app.recorrido||app.rol!=='personal')return;
  if(await respuestaGuia(String(mensaje||'').trim()))return;
  const f=faseActual(),mt=String(mensaje||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),dd={texto:String(mensaje||'').trim()};
  if(f?.k==='PACKING'&&/(termin|listo|confirm|embalad|^si\b|^ya\b)/.test(mt)){const idp=p.id_pedido,c=chatA(idp);c.mensajes.push({rol:'operario',texto:dd.texto});
    return (async()=>{const d=await api('/api/recorrido',{method:'POST',body:{accion:'embalar',id_pedido:idp,conforme:true}});app.recorrido=d.seguimiento;const st=guias[claveGuia(app.recorrido)];if(st)st.fase='EMBALADO';
      c.mensajes.push({rol:'agente',texto:'✅ Packing y embalaje confirmados: las cajas quedan listas para despacho. Ahora Transporte elige camión, tripulación y ruta.'});
      chatsTransporte.set(idp,chatsTransporte.get(idp)||{mensajes:[]});toast('Embalaje confirmado: pasamos a Planificación y flota.');await elegirVista('ag_transporte');})();}
  if(f?.k==='DOCUMENTOS'){if(/(confirm|conforme|ok\b|correcto|aprob|^si\b)/.test(mt)&&!/cambi/.test(mt))return (accionPlanTMS('docs',{dataset:{...dd,guia:f.guia.id}}));
    const c=chatA(p.id_pedido);c.mensajes.push({rol:'operario',texto:dd.texto});
    return (async()=>{const d=await api('/api/recorrido',{method:'POST',body:{accion:'tms_observar_docs',id_pedido:p.id_pedido,observacion:dd.texto}});app.recorrido=d.seguimiento;c.mensajes.push({rol:'agente',texto:d.resultado.mensaje});render();})();}
  if(f?.k==='CARGA'&&/(termin|cargad|subi|listo|confirm|^si\b|^ya\b|todo)/.test(mt))return (accionPlanTMS('carga',{dataset:{...dd,guia:f.guia.id}}));
  const m=String(mensaje||'').trim();if(!m)return;
  const chat=chatsAlmacen.get(p.id_pedido)||{mensajes:[],producto:app.recorrido.picking_guia?.producto||null,bienvenida:{rol:'agente',texto:'Buenos días, Sebastián. 🙂\nTienes un pedido de '+(app.recorrido.cliente?.razon_social||'cliente')+' por '+app.recorrido.cifras.pedido+' cajas:\n'+app.recorrido.lineas.map(l=>(app.datos.productos.find(p=>p.id_producto===l.id_producto)?.nombre||l.id_producto)+': '+l.pedido+' cajas').join('\n')+'\n'+(app.recorrido.picking_guia?.texto||'Consulta la siguiente tarea.')}};chatsAlmacen.set(p.id_pedido,chat);
  chat.mensajes.push({rol:'operario',texto:m});render();
  try{const d=await api('/api/recorrido',{method:'POST',body:{accion:'chat_almacen',id_pedido:p.id_pedido,mensaje:m,producto_contexto:chat.producto}});
    chat.producto=d.resultado.producto_contexto||null;
    chat.mensajes.push({rol:'agente',texto:d.resultado.mensaje});chat.motor=d.resultado.motor;app.recorrido=d.seguimiento;app.recorridoError=null;await cargarWMS();render();
  }catch(err){chat.mensajes.push({rol:'agente',texto:'No pude registrar la operación: '+err.message+'. Revisa el estado antes de repetir.'});render();}
}
// ---- Redibujo estable: los refrescos automáticos no deben sacar de pantalla completa, cerrar ventanas de detalle,
// plegar «Más detalle», mover el scroll ni bajar los chats que se están leyendo ----
let ultimaInteraccion=0,redibujoDiferido=false;
for(const ev of ['pointerdown','keydown','submit','change'])document.addEventListener(ev,()=>{ultimaInteraccion=Date.now();},true);
let ultimoEnvio=0;document.addEventListener('submit',()=>{ultimoEnvio=Date.now();},true); // al enviar un mensaje de chat, la página no debe volver arriba
const claveDet=(d,i)=>d.id||(d.dataset.finDet&&'fin:'+d.dataset.finDet)||'s:'+(d.querySelector('summary')?.textContent||'').trim().slice(0,60)+':'+i;
function render(){
  const ws=$('#workspace');
  const auto=Date.now()-ultimaInteraccion>1500;
  // Refresco automático con algo abierto (pantalla completa o ventana de detalle): se pospone, no se interrumpe.
  if(auto&&ws&&(document.fullscreenElement&&ws.contains(document.fullscreenElement)||ws.querySelector('dialog[open]'))){redibujoDiferido=true;return;}
  redibujoDiferido=false;
  const vista=app.view,mismaVista=render.vista===vista,y=window.scrollY;
  const dets=new Map(),chats=new Map();
  if(ws&&mismaVista){ws.querySelectorAll('details').forEach((d,i)=>dets.set(claveDet(d,i),d.open));
    ws.querySelectorAll('.chat-messages').forEach((b,i)=>chats.set(i,{top:b.scrollTop,abajo:b.scrollHeight-b.scrollTop-b.clientHeight<40,n:b.children.length}));}
  renderBase();render.vista=vista;
  if(!ws||!mismaVista)return;
  ws.querySelectorAll('details').forEach((d,i)=>{const k=claveDet(d,i);if(dets.has(k)&&d.open!==dets.get(k))d.open=dets.get(k);});
  ws.querySelectorAll('.chat-messages').forEach((b,i)=>{const c=chats.get(i);if(c&&!c.abajo&&b.children.length===c.n)b.scrollTop=c.top;});
  if(auto||Date.now()-ultimoEnvio<10000)window.scrollTo(0,y);
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&redibujoDiferido)setTimeout(render,50);});
document.addEventListener('close',e=>{if(e.target?.tagName==='DIALOG'&&redibujoDiferido)setTimeout(render,50);},true);
function renderBase(){menu();pintarReloj();if(!app.datos)return;avisosChat();queueMicrotask(()=>{if(app.datos?.maps_key&&document.querySelector('[data-gmap-ruta]'))hidratarRutas(app.datos.maps_key);});
  const v=app.view;
  pintarPendientes();$('#workspace').innerHTML=selectorEscenario()+(v==='cxp'?vistaAgenteCxP(app.abas,hUI,{error:comprasError}):v==='jefatura_fin'?vistaJefatura(app.abas,hUI,{error:comprasError}):v==='proveedor'?vistaProveedor(app.abas,hUI,{error:comprasError,proveedor:app.provSel,hoy:ahoraSim().slice(0,10)}):v==='proveedores'?vistaProveedores(app.abas,hUI,{error:comprasError}):v==='compras'||v==='compras_ins'?vistaAbas(app.abas,hUI,{tab:app.abasTab||'leche',ahora:ahoraSim(),detalle:app.abasDetalle,error:comprasError}):v==='chat'?chatView():v==='clientes'?clientesView():v==='productos'?productosView():v==='cotizaciones'?cotizacionesView():v==='pedidos'?pedidosView():v==='stock'?stockView():v==='produccion'?produccionView():v==='finanzas'?jefaturaFinView():v==='cxc'?vistaCuentasPorCobrar(app.fin,hUI,{error:fin.error}):v==='jefatura'?staffView(v):VISTAS_REC.includes(v)?recorridoView(v):chatView());
  if(v==='ag_finanzas'){const box=$('.fin-chat');if(box)box.scrollTop=box.scrollHeight;}
  if(v==='chat'||v==='ag_almacen'||v==='ag_transporte'){const box=$('.chat-messages');if(box)box.scrollTop=box.scrollHeight;}
  if(v==='ag_almacen')montarAlmacen3D();
  if(v==='ag_transporte'&&$('#tmsMapaHost')){const f=faseActual();if(f?.guia)app.tmsSel=f.guia.id;montarTMS();}
  if(v==='ag_transporte'&&$('#tmsRutaMapa')&&app.datos?.maps_key)previsualizarRuta();
  const d3=$('#despacho3dHost');if(d3)montarDespacho3D(d3,d3.dataset.modo,datosDespacho());
  if(v==='ag_transporte')rutasPlanAuto();
  if((v==='compras'||v==='compras_ins')&&$('#abasMapaHost')){modoMapa(app.abasTab||'leche');montarMapaAbas($('#abasMapaHost'),app.datos?.maps_key).then(ok=>{if(ok&&app.abas)moverVehiculos(app.abas,ahoraSim());});}
}
async function accionAbas(body){
  const d=await api('/api/recorrido',{method:'POST',body});app.abas=d.abas;app.abasFoco=null;$('#abasModal')?.close();
  if(app.view==='ag_finanzas')await cargarFinanzas();
  if(body.accion==='chat_abastecimiento')render();else{toast(d.resultado.mensaje);if(d.resultado?.ir_cxp)return elegirVista('cxp');render();}
}
const enfocado=()=>document.activeElement?.matches?.('textarea,input,select');
setInterval(()=>{if(!['compras','compras_ins'].includes(app.view)||!app.abas)return;moverVehiculos(app.abas,ahoraSim());
  const c=$('#abasCisternas');if(c&&!c.contains(document.activeElement))c.innerHTML=htmlCisternas(app.abas,ahoraSim(),hUI);},1000);
setInterval(()=>{if(!document.hidden&&!app.busy)cargarPendientes();},20000);
// Chat comercial: si Jefatura o el Ejecutivo responden, el mensaje aparece solo (sin que el cliente pregunte).
setInterval(async()=>{if(app.view!=='chat'||!app.conversacionId||app.busy||document.hidden)return;
  try{const d=await api('/api/chat?id_conversacion='+encodeURIComponent(app.conversacionId));
    if(Array.isArray(d.mensajes)&&d.mensajes.length>(app.mensajes||[]).length){app.mensajes=d.mensajes;await cargar({silencioso:true});toast('Nueva respuesta en el chat');}}catch{}},5000);
setInterval(async()=>{if(app.view!=='ag_orquestador'||app.busy||document.hidden||enfocado())return;await cargarTorre();render();},15000);
setInterval(async()=>{if(app.view!=='ag_finanzas'||app.busy||document.hidden||enfocado())return;try{await cargarFinanzas();if(!enfocado())render();}catch{}},12000);
setInterval(async()=>{if(!['compras','compras_ins','cxp','finanzas','proveedor','proveedores','ag_mantenimiento'].includes(app.view)||app.busy||document.hidden||enfocado())return;
  try{const d=await api('/api/recorrido?abas=1');app.abas=d.abas;if(app.abasFoco)app.abas.foco=app.abasFoco;if(!enfocado())render();}catch{}},8000);
// ---- TMS: mapa en vivo, ruta óptima (Google una vez por guía), telemetría con el reloj simulado ----
const rutasIntentadas=new Set();
const rutasPlanPedidas=new Set();
async function rutasPlanAuto(){const x=app.recorrido?.tms_plan;if(app.view!=='ag_transporte'||!x||x.etapa!==3||x.rutas)return;const k=app.recorrido.pedido.id_pedido+'|E'+(entregasDe(app.recorrido).actual?.n||0)+'|'+x.vehiculo;if(rutasPlanPedidas.has(k))return;rutasPlanPedidas.add(k);
  try{const alts=await calcularRutasPlan(app.datos?.maps_key,x);const d=await api('/api/recorrido',{method:'POST',body:{accion:'tms_rutas',id_pedido:app.recorrido.pedido.id_pedido,alternativas:alts}});app.recorrido=d.seguimiento;render();}catch(e){rutasPlanPedidas.delete(k);toast('Rutas: '+e.message,true);}}
async function montarTMS(){
  const g=guiaSeleccionada(app.recorrido,app.tmsSel);if(!g)return;
  if(!await montarMapa($('#tmsMapaHost'),app.datos?.maps_key))return;
  await dibujarGuia(g);
  // Rutas reales: cada guía emitida sin ruta de Google la calcula una vez y el servidor elige la óptima por costo y ventana.
  for(const x of guiasTMS(app.recorrido).filter(x=>x.estado==='EMITIDA'&&!x.transporte.paradas&&!x.transporte.ruta?.real&&!rutasIntentadas.has(x.id))){
    rutasIntentadas.add(x.id);
    try{const r=await calcularRutasGoogle(app.datos.maps_key,x);if(!r)continue;
      const d=await api('/api/recorrido',{method:'POST',body:{accion:'tms_ruta',id_pedido:app.recorrido.pedido.id_pedido,id_guia:x.id,...r}});
      app.recorrido=d.seguimiento;render();}
    catch(e){toast('Rutas de Google: '+e.message+' Se usa la ruta estimada.',true);}
  }
  actualizarTMS(true);
}
function actualizarTMS(forzar=false){
  if(app.view!=='ag_transporte'||!app.recorrido)return;
  const g=guiaSeleccionada(app.recorrido,app.tmsSel);if(!g?.transporte?.tms)return;
  const tel=telemetriaGuia(g,ahoraSim()),k=$('#tmsKpis');if(k)k.innerHTML=kpisTMS(tel,g);
  moverCamion(tel,g.estado!=='EMITIDA');
  // Llegada, fin de descarga: se redibuja una vez para habilitar el siguiente paso.
  const marca=[g.id,g.estado,!!tel.llegada,!!tel.descarga?.completa].join('|');
  if(!forzar&&app.tmsMarca&&marca!==app.tmsMarca&&!app.busy&&!document.activeElement?.matches?.('textarea,input'))render();
  app.tmsMarca=marca;
}
setInterval(()=>actualizarTMS(),1000);
setInterval(()=>{if(!['ag_almacen','ag_transporte'].includes(app.view)||!app.recorrido||app.busy||document.activeElement?.matches?.('textarea,input'))return;
  let sig='';try{sig=JSON.stringify([avisoTransporte(app.recorrido,ahoraSim())?.[0],avisoAlmacen(app.recorrido,ahoraSim())?.[0]]);}catch{}
  if(app.sigAvisos!==undefined&&sig!==app.sigAvisos)render();app.sigAvisos=sig;},1500);
async function accionTMS(accion,extra,mensaje){
  const d=await api('/api/recorrido',{method:'POST',body:{accion,id_pedido:app.recorrido.pedido.id_pedido,...extra}});
  app.recorrido=d.seguimiento;const msg=mensaje(d.resultado);toast(msg);anotarBotonOperativo(accion,app.recorrido.pedido.id_pedido,msg,false);render();
}
// ---- Almacén WMS: escena 3D persistente, sincronización cada 8 s y decisiones de Calidad ----
function datos3D(){const rec=pedidoActual()?app.recorrido:null,ahora=ahoraSim();let fase=null,items=[];
  try{fase=rec?faseActual():null;items=rec?(programa(rec,ahora)?.lotes||[]).map(l=>({id:l.id_lote,cajas:Number(l.cajas)||0,prod:l.id_producto,pos:l.posicion,alm:l.almacen})):[];}catch{}
  return {wms:app.wms,rec,fase,items,ahora};}
function montarAlmacen3D(){
  const host=$('#wms3dHost');if(!host||app.datos?.escenario_pc3)return;
  const n=nombresProducto(app.datos.productos);
  if(montar3D(host,{describir:(u,d)=>describirSeleccion(u,{...d,ahora:ahoraSim()},hUI,n)}))actualizar3D(datos3D());
}
async function cargarWMS(){
  try{const d=await api('/api/recorrido?wms=1');app.wms=d.wms;app.wmsError=null;}
  catch(e){app.wmsError='No se pudo sincronizar el almacén: '+e.message;}
}
function refrescarAlmacenDOM(){
  if(app.view!=='ag_almacen')return;
  const n=nombresProducto(app.datos.productos),inv=$('#wmsInventario'),b=$('#wmsBadges');
  if(inv)inv.innerHTML=htmlInventario(app.wms,hUI,n,ahoraSim(),pedidoActual()?app.recorrido:null);
  if(b)b.innerHTML=htmlBadges(app.wms,ahoraSim());
  actualizar3D(datos3D());
}
// Control maestro de fecha/hora: adelanta o retrocede el reloj. Al retroceder, todo se ve como estaba a esa hora.
async function cambiarHora(accion){
  if(accion==='real')horaReal();else if(accion==='frontera')irAFrontera();
  else if(String(accion).startsWith('hasta:'))setAhora(String(accion).slice(6,22)+':00');
  else if(accion==='fijar'){const v=$('#wmsFechaHora')?.value;if(!v)throw Error('Elige una fecha y hora.');setAhora(v.length===16?v+':00':v);}
  else moverMinutos(Number(accion));
  const d=ahoraSim().slice(0,10),real=fechaReal();
  fechaDemo=d>real?d:null;
  if(fechaDemo)sessionStorage.setItem(fechaKey(app.sesionId),fechaDemo);else sessionStorage.removeItem(fechaKey(app.sesionId));
  toast(enHistorico()?`Viendo el ${day(d)} ${ahoraSim().slice(11,16)} (modo histórico: lo posterior queda oculto).`:`Reloj de simulación: ${day(d)} ${ahoraSim().slice(11,16)}.`);
  await cargar({silencioso:true});
}
function loteWMS(id){return lotesAhora(app.wms,ahoraSim()).find(l=>l.id_lote===id);}
function abrirLoteWMS(id,modo=''){
  const d=$('#wmsModal');if(!d)return;
  d.innerHTML=htmlDetalleLote(loteWMS(id),hUI,nombresProducto(app.datos.productos),modo);if(!d.open)d.showModal();
  if(modo==='rechazar')$('#wmsMotivo')?.focus();
}
async function decidirLoteWMS(id,modo){
  if(modo==='liberar'&&!$('#wmsConforme')?.checked)throw Error('Marca la conformidad de los análisis antes de liberar el lote.');
  const body=modo==='liberar'?{accion:'wms_liberar_lote',id_lote:id}:{accion:'wms_rechazar_lote',id_lote:id,motivo:$('#wmsMotivo')?.value||''};
  const d=await api('/api/recorrido',{method:'POST',body});
  app.wms=d.wms;$('#wmsModal')?.close();
  const r=d.resultado;
  toast(modo==='liberar'?`Lote ${id} liberado (${r.documento.codigo}).${r.movimientos?.length?' '+r.movimientos.reduce((s,m)=>s+m.cajas,0)+' cajas quedan reservadas a pedidos.':''}`:`Lote ${id} retenido en jaula segregada (${r.documento.codigo}).${r.afectados?.length?' Comercial debe reprogramar los pedidos afectados.':''}`);
  await cargar({silencioso:true});
}
setInterval(()=>{
  if(!app.datos)return;
  if(fechaDelReloj()&&!app.busy){cargar({silencioso:true});return;}
  if(app.view==='ag_almacen'){const r=$('#wmsReloj');if(r){const a=ahoraSim();r.textContent=`${a.slice(8,10)}/${a.slice(5,7)} ${a.slice(11,19)}`;}
    // Al alcanzar de nuevo la frontera (o salir de ella) se redibuja el aviso de modo histórico.
    const h=enHistorico();if(h!==app.historicoPrevio){app.historicoPrevio=h;if(!app.busy&&!document.activeElement?.matches?.('textarea,input'))render();}}
},1000);
setInterval(async()=>{
  if(app.view!=='ag_almacen'||!app.datos||app.busy||document.hidden||app.datos.escenario_pc3)return;
  await cargarWMS();refrescarAlmacenDOM();
},8000);
function barCliente(){const c=app.datos.cliente?.cliente;return `<div class="client-bar card"><strong>Cliente:</strong><select id="selectCliente" aria-label="Seleccionar cliente">${app.datos.clientes.map(x=>`<option value="${esc(x.id_cliente)}" ${x.id_cliente===app.clienteId?'selected':''}>${esc(x.razon_social)}</option>`).join('')}</select>${c?`<div class="credit">${Number(c.linea_credito)>0?badge('✓ Crédito aprobado','success'):badge('Sin crédito aprobado','warn')}<small>Línea: ${money(c.linea_credito)} &nbsp; | &nbsp; Plazo: ${c.plazo_credito_dias||0} días</small></div>`:''}</div>`;}
function welcome(){return [{rol:'agente',texto:`¡Hola! Soy el Agente Comercial Gloria 👋\nYa tengo registrada a ${nombreCliente()}.\n¿En qué puedo ayudarte hoy?`,fecha:new Date().toISOString()}];}
function sugerenciasDelMomento(q){
  if(q?.estado==='CONFIRMADA')return [['Nueva cotización','Quiero otra cotización'],['Ver pedido','¿Cómo va mi pedido?']];
  const ultimo=[...app.mensajes].reverse().find(m=>m.rol==='agente'&&m.estado_chat);
  const estado=ultimo?.estado_chat||{};
  const espera=estado.esperando;
  if(espera==='ACLARAR_CAMBIO_PRODUCTOS')return [['Reemplazar productos','Reemplazar productos'],['Conservar los demás','Conservar los demas'],['Cancelar','Cancelar']];
  if(espera==='ACLARAR_FECHA_CANTIDAD')return [['Solo cambiar fecha','Solo fecha'],['Modificar cantidades','Modificar cantidades']];
  if(espera==='PEDIR_FECHA_EXACTA' && estado.fechas_sugeridas?.length){
    return estado.fechas_sugeridas.map(f=>[day(f),f]);
  }
  if(espera==='ELEGIR_FECHA')return [['La próxima semana','La próxima semana'],['Esta semana','Esta semana'],['Lo antes posible','Lo antes posible']];
  if(espera==='ACLARAR_SELECCION_PRODUCTOS')return [['Reemplazar selección','Reemplazar selección'],['Añadir leche','Añadir leche'],['Cancelar','Cancelar']];
  if(espera==='CONFIRMAR_PRODUCTOS_INTERPRETADOS')return [['Sí, es correcto','Sí'],['Corregir','Corregir']];
  if(espera==='ELEGIR_ACCION_MULTIPRODUCTO')return [['Reemplazar cantidades','Quiero modificar'],['Sumar esas cajas','Quiero sumar'],['Cancelar cambio','Cancelar']];
  if(espera==='SELECCIONAR_LECHES')return [['Leche UHT entera','Leche entera'],['Leche evaporada','Leche evaporada'],['Leche fresca','Leche fresca']];
  if(espera==='CANTIDAD_SELECCION'){
    const faltan=(estado.seleccion_productos?.items||[]).filter(x=>x.cantidad===null).length;
    return faltan>1?[['50 de cada una','50 cajas de cada una'],['100 de cada una','100 cajas de cada una']]:[['10 cajas','10 cajas'],['30 cajas','30 cajas'],['50 cajas','50 cajas']];
  }
  if(espera==='MODIFICAR_LINEAS')return [['Ver cotización','¿Cómo va mi cotización?'],['Añadir otra leche','¿Puedo añadir otro producto?']];
  if(espera==='PEDIR_PRODUCTO')return [['Leche UHT entera','Leche entera'],['Leche evaporada','Leche evaporada'],['Leche fresca','Leche fresca']];
  if(espera==='PEDIR_CANTIDAD')return [['10 cajas','10 cajas'],['30 cajas','30 cajas'],['50 cajas','50 cajas'],['Consultar stock','¿Cuánto stock hay?']];
  if(espera==='CONFIRMAR_TIPO_LECHE')return [['Sí, es ese','Sí'],['No, otro producto','No']];
  if(espera==='AGREGAR_PRODUCTO')return [['Leche UHT','Leche UHT'],['Leche evaporada','Leche evaporada'],['Leche fresca','Leche fresca']];
  if(espera==='ELEGIR_CAMBIO_LINEA')return [['Sumar cajas','Sumar esas cajas'],['Cambiar cantidad','Cambiar a esa cantidad']];
  if(espera==='CANTIDAD_ADICIONAL')return [['10 cajas','10 cajas'],['30 cajas','30 cajas'],['50 cajas','50 cajas']];
  if(espera==='ACEPTAR_DESCUENTO')return [['Acepto descuento','Acepto el descuento'],['Consultar Jefatura','¿Qué decidió Jefatura?'],['Seguir negociando','Quiero negociar otro descuento']];
  if(espera==='ESPERAR_JEFATURA')return [['Estado de descuento','¿Ya respondió Jefatura?'],['Revisar cotización','¿Cómo va mi cotización?']];
  if(espera==='ACEPTAR_DIRECCION_NUEVA'||espera==='CONFIRMAR_DIRECCION')return [['Confirmar dirección','Sí']];
  if(espera==='ACEPTAR_ENTREGA'&&estado.escalera){
    const nombres={ACEPTAR:'Aceptar',SOLO:'Solo lo disponible',TODO:'Todo junto',FECHA_RESTO:'Elegir fecha del resto'};
    const ops=Object.entries(estado.escalera.opciones||{A:'ACEPTAR'}).map(([l,a])=>[`${l}) ${nombres[a]||a}`,l]);
    return Number(estado.escalera.nivel)<4?[...ops,['Lo necesito antes','Lo necesito antes']]:ops;
  }
  if(espera==='DIRECCION_MULTI')return [['Misma para todas','La misma para todas'],['Otra para una entrega','Otra dirección para una entrega']];
  if(espera==='DIRECCION_ELEGIR_FECHA')return (estado.fechas_multi||[]).map(f=>[day(f),f]);
  if(espera==='VENTANA_MULTI')return [['Mismo horario para todas','El mismo para todas'],['Otro horario para una','Otro horario para una entrega']];
  if(espera==='DIRECCION_FECHA_MAPA')return [];
  if(espera==='ALCANCE_VENTANA')return [['Solo este pedido','Solo para este pedido'],['Todos mis pedidos','Para todos mis pedidos']];
  if(espera==='ACEPTAR_ENTREGA')return [['Aceptar entregas','Acepto la entrega'],['Quiero otra fecha','Quiero cambiar la fecha'],['Todo junto','Prefiero todo junto']];
  if(espera==='ELEGIR_PAGO')return [['Pagar a crédito','Con mi crédito aprobado'],['Pago al contado','Pagar al contado'],['Adelanto negociable','Quiero pagar con anticipo'],['Pago anticipado 100 %','Contado anticipado']];
  if(espera==='DESCUENTO_OPCIONAL'||espera==='PEDIR_DESCUENTO')return [['Sin descuento','Sin descuento'],['Solicitar 5 %','Quiero 5% de descuento'],['Solicitar 8 %','Quiero 8% de descuento']];
  if(espera==='CONFIRMAR_PEDIDO'&&mostrarResumenFinal(q))return [['Confirmar pedido','Sí'],['Cambiar algo','Quiero modificar mi cotización']];
  if(espera==='ACLARAR_FECHA')return [['Vencimiento','Fecha de vencimiento'],['Entrega','Fecha de entrega']];
  if(espera==='REDUCIR_CANTIDAD'&&q)return [['Mantener cantidad','Quiero mantener el pedido completo'],['Entrega parcial','Prefiero entrega parcial'],['Revisar Planeamiento','Consultar Planeamiento']];
  if(!q)return [['Ver tipos de leche','¿Qué leches tienes?'],['Consultar stock','¿Qué stock tienes de leche UHT?'],['Cotizar leche fresca','Quiero cotizar leche fresca']];
  if(!q.entregas?.length)return [['Añadir otra leche','¿Puedo añadir otro producto?'],['Modificar cantidades','Quiero modificar'],['¿Qué stock hay?','¿Qué stock tienes del producto?'],['Negociar entrega','Quiero acordar una fecha de entrega']];
  if(!q.entrega_aceptada)return [['Aceptar propuesta','Acepto la entrega'],['Cambiar fechas','Quiero cambiar las fechas']];
  if(q.forma_pago==='SIN_DEFINIR')return [['Con mi crédito','Quiero pagar con el crédito aprobado'],['Pago contado','Quiero pagar al contado'],['Adelanto negociable','Quiero pagar con anticipo']];
  return [['Añadir otra leche','¿Puedo añadir otro producto?'],['Consultar cotización','¿Cómo va mi cotización?'],['Solicitar descuento','Quiero solicitar descuento']];
}
function panelCasoPC3(){
  const e=app.datos?.escenario_pc3;
  if(!e)return '';
  const m=e.mantenimiento?.[0];
  const hoy=fechaLarga(e.fecha_corte),f1=fechaLarga(e.fecha_solicitada),f2=fechaLarga(e.fecha_alternativa);
  return `<details class="card" style="padding:12px 18px;margin:0 0 15px;border-left:4px solid #0c58ca;background:#f3f7ff">
    <summary style="cursor:pointer;font-weight:700">Caso PC3 · Datos del escenario (consulta opcional)</summary>
    <p style="margin:9px 0 5px">Solicitud: 180 cajas UHT, 60 de evaporada 400 g y 120 de fresca. Inventario liberado para el ${esc(f1)}: 340 de las 360 cajas. Las otras 20 son de evaporada y se prevén desde el ${esc(f2)} por OP-EVA-1711; no hay promesa de despacho.</p>
    <p style="margin:6px 0">Parada de cerradora: ${esc(m?.duracion_horas||2)} h el ${esc(hoy)} (día de la simulación). Capacidad: 19,200 → 17,600 cajas; brecha agregada: 400.</p>
    ${!quote()?'<button class="quick-btn" style="margin:8px 0 4px;font-size:15px;padding:11px 18px" data-chat-suggest="Quiero preparar el caso PC3 del informe">▶ Iniciar caso PC3 · 360 cajas</button><br>':''}
    <small>Información académica sintética. Para iniciar el caso pulsa «Iniciar caso PC3» (o escribe «Quiero preparar el caso PC3 del informe») y acepta las entregas con los botones del chat. Stock, Calidad, logística y aceptación se validan por separado.</small>
  </details>`;
}
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function fechaLarga(iso){const p=String(iso||'').slice(0,10).split('-').map(Number);return p.length===3&&p[1]?`${p[2]} de ${MESES[p[1]-1]}`:'';}
function selectorEscenario(){
  return `<div class="scenario-nav" aria-label="Entorno de operación"><span>Venta normal</span><span class="scenario-actions"><button class="btn outline sm" type="button" data-nueva-simulacion title="Iniciar una sesión independiente">↻ Nueva simulación</button></span></div>`;
}
// En el caso PC4 el chat va a la izquierda y el seguimiento del pedido a la derecha.
function chatView(){
  const base=chatBase();
  const estado=pedidoActual()&&app.recorrido?trackerCliente(app.recorrido,hUI):'';
  if(!estado)return base;
  return `<div class="rc-cliente">${base}${estado}</div>`;
}
function esperaActual(){return [...app.mensajes].reverse().find(m=>m.rol==='agente'&&m.estado_chat)?.estado_chat?.esperando;}
function pideUbicacion(q){
  if(!q||q.estado==='CONFIRMADA'||!app.datos?.maps_key)return false;
  const ultimo=[...app.mensajes].reverse().find(m=>m.rol==='agente'&&m.estado_chat);
  return ['CONFIRMAR_DIRECCION','PEDIR_DIRECCION','ACEPTAR_DIRECCION_NUEVA','DIRECCION_FECHA_MAPA'].includes(ultimo?.estado_chat?.esperando)||(!!q.entrega_aceptada&&q.forma_pago!=='SIN_DEFINIR'&&!q.direccion_confirmada);
}
async function enviarUbicacion(u){
  if(app.busy)return;app.busy=true;
  const msg=`📍 Ubicación marcada en el mapa: ${u.direccion}${u.distrito&&!u.direccion.includes(u.distrito)?', '+u.distrito:''}${u.referencia?' ('+u.referencia+')':''} · ${u.alcance==='TODOS'?'para todos mis pedidos':'solo para este pedido'}`;
  try{
    const d=await api('/api/chat',{method:'POST',body:{mensaje:msg.slice(0,1200),ubicacion:u,id_cliente:app.clienteId,id_conversacion:app.conversacionId,id_cotizacion:app.cotizacionId}});
    app.mensajes=d.mensajes;app.conversacionId=d.id_conversacion;app.cotizacionId=d.cotizacion?.id_cotizacion||null;await cargar({silencioso:true});
  }catch(err){toast(err.message,true);}finally{app.busy=false;}
}
function chatBase(){
  const mensajes=app.mensajes.length?app.mensajes:welcome();
  const q=quote();
  const qactions=sugerenciasDelMomento(q);
  return `${head('🤖','Atención Comercial con IA','Conversa, cotiza, negocia y gestiona pedidos.')}
  ${barCliente()}
  <section class="card chat-card" aria-label="Conversación"><div class="chat-messages" id="chatHistory">${mensajes.map(m=>`<div class="chat-row ${m.rol==='cliente'?'client':'agente'}">${m.rol==='cliente'?'':'<div class="avatar">🤖</div>'}<div class="bubble">${esc(m.texto)}<div class="msg-meta">${m.fecha?new Date(m.fecha).toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'}):''}</div></div></div>`).join('')}${app.recorrido?mensajeCambioEntrega(app.recorrido,hUI,nombresProducto(app.datos.productos)):''}</div></section>
  <div class="chat-actions">${qactions.map(([label,mensaje])=>`<button class="quick-btn" data-chat-suggest="${esc(mensaje)}">${esc(label)}</button>`).join('')}${pideUbicacion(q)?`<button class="quick-btn gmap-btn" data-mapa-entrega>📍 ${esperaActual()==='DIRECCION_FECHA_MAPA'?'Marcar en el mapa la dirección de esta entrega':'Elegir otra ubicación en el mapa'}</button>`:''}</div>
  <form id="chatForm" class="composer"><textarea id="chatMessage" placeholder="Escribe tu mensaje al Agente Comercial Gloria..." aria-label="Mensaje" rows="1" maxlength="1200" required></textarea><button title="Enviar" aria-label="Enviar mensaje" type="submit" ${app.busy?'disabled':''}>➤</button></form>
  <p class="compact-note" data-solo="personal">${app.ultimoMotor==='groq'?`✓ ${app.ultimoProveedor==='deepseek'?'DeepSeek':'Groq'} respondió · Operaciones validadas por el backend`:app.ultimoMotor==='respaldo_groq'?`⚠ La IA no respondió (${esc(app.diagnosticoGroq||'causa por revisar')}). Modo guiado activo; revisa Vercel → Logs → /api/chat.`:app.ultimoMotor==='reglas_contextuales'?'✓ Consulta resuelta con reglas ERP/CRM verificadas (sin consumir cuota de IA).':app.ultimoMotor==='reglas_sin_groq'?'Modo guiado: falta configurar la clave de IA.':app.datos.con_groq?'IA configurada · Envía un mensaje para verificar la conexión':'Modo guiado: envía un mensaje para verificar la conexión.'}</p>
  ${creditoOferta()?creditoOferta():''}${mostrarResumenFinal(q)?summaryView(q):''}`;
}
function creditoOferta(){const c=app.datos.cliente?.creditos?.find(x=>x.estado==='OFERTADO');if(!c)return '';return `<section class="card panel" style="margin-top:12px"><strong>🏦 Finanzas respondió a tu solicitud</strong><p>Se ha autorizado ofrecer ${money(c.monto_ofrecido)} a ${c.plazo_ofrecido} días; la línea todavía no está activada.</p><div class="chat-actions">${button('Aceptar crédito',`data-responder-credit="${esc(c.id_solicitud)}" data-acepta="true"`,'primary')}${button('Rechazar oferta',`data-responder-credit="${esc(c.id_solicitud)}" data-acepta="false"`,'outline')}</div></section>`;}
function summaryView(q){
  const ap=q.aprobaciones?.find(x=>['PENDIENTE_JEFATURA','OFERTADO'].includes(x.estado));
  const credito=app.datos.cliente?.creditos?.find(x=>x.estado==='OFERTADO');
  const deliveries=q.entregas?.length?(app.rol==='cliente'?entregasCliente(q.entregas):q.entregas).map(e=>`${(q.items||[]).find(i=>i.id_producto===e.id_producto)?.producto_nombre||q.producto_nombre}: ${e.cajas} cajas · ${day(e.fecha)}${e.origen==='PRODUCCION'?' (producción pendiente QM)':''}`).join(' / '):'Pendiente de acordar';
  const reservadas=q.estado==='CONFIRMADA'?(q.entregas||[]).filter(e=>e.origen==='STOCK').reduce((n,e)=>n+Number(e.cajas||0),0):0;
  const pendientes=[];if(!q.direccion_confirmada)pendientes.push('confirmar dirección');if(q.ventana_confirmada===false)pendientes.push('indicar horario de recepción');if(q.forma_pago==='SIN_DEFINIR')pendientes.push('definir pago');if(!q.entrega_aceptada)pendientes.push('aceptar entregas');if(ap)pendientes.push('resolver descuento con Jefatura y cliente');
  const listo=!pendientes.length&&q.estado!=='CONFIRMADA';
  return `<section class="card summary"><div class="summary-header"><h2>▤ Resumen final ${q.estado==='CONFIRMADA'?'del pedido':'de la cotización'} · V${q.version}</h2>${badge(q.estado==='CONFIRMADA'?'CONFIRMADA':pendientes.length?'EN NEGOCIACIÓN':'LISTA PARA CONFIRMAR',q.estado==='CONFIRMADA'||!pendientes.length?'success':'warn')}</div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Cajas</th><th>Unidades</th><th>Precio/caja sin IGV</th><th>Importe con descuento, sin IGV</th></tr></thead><tbody>${(q.items||[]).map(x=>`<tr><td>${esc(x.producto_nombre)}</td><td>${x.cantidad}</td><td>${x.unidades_caja?Number(x.cantidad)*Number(x.unidades_caja):'—'}</td><td>${money(x.precio_unitario)}</td><td>${money(x.subtotal)}</td></tr>`).join('')}</tbody></table></div>
  <div class="summary-body">
    <div class="kv"><span class="key">Cliente</span><span class="value">${esc(q.razon_social)}</span></div>
    <div class="kv"><span class="key">Producto</span><span class="value">${esc((q.items||[]).map(x=>`${x.cantidad} cajas · ${x.producto_nombre}`).join(' / ')||q.producto_nombre)}</span></div>
    <div class="kv"><span class="key">Dirección</span><span class="value">${esc((q.direccion||'')+', '+(q.distrito||''))} ${q.direccion_confirmada?'✓':'(por confirmar)'}</span></div>
    ${q.ventana_confirmada!==undefined?`<div class="kv"><span class="key">Horario de recepción</span><span class="value">${q.ventana_desde&&q.ventana_hasta?`${esc(q.ventana_desde)} a ${esc(q.ventana_hasta)} ✓`:'(por indicar)'}</span></div>`:''}
    <div class="kv"><span class="key">Cantidad</span><span class="value">${q.cantidad} cajas</span></div>
    <div class="kv"><span class="key">${q.estado==='CONFIRMADA'?'Stock reservado para este pedido':'Stock disponible ahora'}</span><span class="value">${q.estado==='CONFIRMADA'?reservadas+' cajas reservadas de lotes liberados':(q.items||[]).map(x=>`${x.producto_nombre}: ${x.disponibilidad?.disponibles??0} cajas`).join(' / ')}</span></div>
    ${q.estado==='CONFIRMADA'?`<div class="kv"><span class="key">Stock libre tras la reserva</span><span class="value">${(q.items||[]).map(x=>`${x.producto_nombre}: ${x.disponibilidad?.disponibles??0}`).join(' / ')} cajas libres para otros pedidos</span></div>`:''}
    <div class="kv"><span class="key">Descuento aplicado</span><span class="value">${q.descuento_pct}% ${ap?'(solicitud pendiente)':''}</span></div>
    <div class="kv"><span class="key">Pago</span><span class="value">${esc(q.forma_pago==='ANTICIPO'?'Adelanto '+Number(q.porcentaje_anticipo??40)+' %':q.forma_pago.replaceAll('_',' '))}</span></div>
    <div class="kv"><span class="key">Entrega</span><span class="value">${esc(deliveries)}</span></div>
    <div class="kv"><span class="key">Subtotal sin IGV</span><span class="value">${money(q.calculo?.subtotal??q.subtotal)}</span></div>
    <div class="kv"><span class="key">IGV (18%)</span><span class="value">${money(q.calculo?.igv??q.igv)}</span></div>
    <div class="kv"><span class="key">Total con IGV</span><span class="value">${money(q.total)}</span></div>
  </div>
  ${!q.direccion_confirmada?`<div class="notice" style="margin:0 20px 14px"><strong>Confirma la dirección de entrega:</strong><div class="chat-actions"><select id="direccionSeleccionada" aria-label="Dirección de entrega">${(app.datos.cliente?.direcciones||[]).map(dir=>`<option value="${esc(dir.id_direccion)}" ${dir.id_direccion===q.id_direccion?'selected':''}>${esc(dir.direccion+', '+dir.distrito)}</option>`).join('')}</select>${button('Confirmar dirección','data-confirmar-direccion','primary')}</div></div>`:''}
  ${q.direccion_confirmada&&q.ventana_confirmada===false?`<div class="notice" style="margin:0 20px 14px"><strong>${q.ventana_habitual_desde?'Confirma el horario de recepción:':'¿En qué horario pueden recibir el pedido ese día?'}</strong>${q.ventana_habitual_desde?` <small>Es el último que indicaron en esta dirección; cámbialo si ese día solo pueden en otro.</small>`:''}<div class="chat-actions"><label>Desde <input type="time" id="ventanaDesde" value="${esc(q.ventana_habitual_desde||'')}" min="06:00" max="20:00" step="900"/></label><label>Hasta <input type="time" id="ventanaHasta" value="${esc(q.ventana_habitual_hasta||'')}" min="06:00" max="20:00" step="900"/></label>${button('Confirmar horario','data-confirmar-ventana','primary')}</div></div>`:''}
  ${ap?.estado==='OFERTADO'?`<div class="notice" style="margin:0 20px 14px">Jefatura ofrece <strong>${ap.ofrecido_pct}%</strong>. ¿Aceptas el porcentaje?<div class="chat-actions">${button('Aceptar descuento',`data-responder-desc="${esc(ap.id_solicitud)}" data-acepta="true"`,'primary')}${button('Rechazar oferta',`data-responder-desc="${esc(ap.id_solicitud)}" data-acepta="false"`,'outline')}</div></div>`:''}
  ${credito?`<div class="notice" style="margin:0 20px 14px">Finanzas ofrece ${money(credito.monto_ofrecido)} a ${credito.plazo_ofrecido} días.${button('Aceptar crédito',`data-responder-credit="${esc(credito.id_solicitud)}" data-acepta="true"`,'primary')} ${button('Rechazar',`data-responder-credit="${esc(credito.id_solicitud)}" data-acepta="false"`,'outline')}</div>`:''}
  ${pendientes.length&&q.estado!=='CONFIRMADA'?`<div class="notice warn" style="margin:0 20px 14px">Antes de confirmar: ${esc(pendientes.join(' · '))}.</div>`:''}
  <div class="summary-footer">
   ${q.estado!=='CONFIRMADA'?`${button('Modificar cotización','data-fast="modificar"','outline')} ${!q.entrega_aceptada&&q.entregas?.length?button('Aceptar entregas','data-aceptar-entrega="true"','secondary'):''} ${button('Confirmar pedido','data-confirmar="true" '+(listo?'':'disabled'),'primary')}`:badge('Pedido registrado','success')}
  </div></section>`;
}
function clientesView(){const c=app.datos.cliente;return `${head('♧','Portal de clientes','Solo empresas mayoristas y distribuidoras.')}${app.rol==='personal'?alertaCobranza(app.cuenta,hUI):''}
  <div class="toolbar">${button('+ Registrar nuevo cliente','data-fast="nuevo_cliente"','primary')} ${button('Solicitar crédito a Finanzas','data-fast="credito"','secondary')}</div>
  <div class="cards">${app.datos.clientes.map(x=>`<article class="card item-card"><div class="staff-meta"><h3>${esc(x.razon_social)}</h3>${badge(x.segmento,'neutral')}</div><p>RUC demo: ${esc(x.ruc)}<br/>Celular: ${esc(x.celular)}<br/>Correo: ${esc(x.correo)}</p><div class="smallinfo">Crédito: <strong>${money(x.linea_credito)}</strong> · ${x.plazo_credito_dias} días</div><div class="card-actions">${button('Seleccionar cliente',`data-cliente="${esc(x.id_cliente)}"`,'secondary')}</div></article>`).join('')}</div>
  ${c?`<h2 class="section-title">Datos registrados de ${esc(c.cliente.razon_social)}</h2><div class="grid2"><div class="card panel"><h2>Contactos</h2>${c.contactos.map(x=>`<p><strong>${esc(x.nombre)}</strong> · ${esc(x.cargo)}<br/>${esc(x.celular)} · ${esc(x.correo)}</p>`).join('')}</div><div class="card panel"><h2>Direcciones</h2>${c.direcciones.map(x=>`<p><strong>${esc(x.distrito)}</strong> · ${esc(x.direccion)}<br/>${esc(x.referencia)}</p>`).join('')}</div></div>`:''}
  ${c&&app.rol==='personal'?htmlEstadoCuenta(app.cuenta,hUI,{titulo:'Estado de cuenta de '+c.cliente.razon_social+' (Finanzas · solo lectura)'}):''}
  <p class="footnote">Los RUC, correos y teléfonos precargados son datos sintéticos. Un cliente nuevo empieza sin crédito y solicita evaluación opcional.</p>`;}
function productosView(){return `${head('▣','Catálogo de productos','Solo leches Gloria · Imágenes ilustrativas del prototipo.')}<div class="cards">${app.datos.productos.map(p=>`<article class="card item-card"><img class="product-img" src="${esc(p.imagen)}" alt="Ilustración de ${esc(p.nombre)}"/><h3>${esc(p.nombre)}</h3><p>${esc(p.presentacion)} · SKU ${esc(p.sku)}</p><div class="smallinfo">Precio lista sin IGV: <strong>${money(p.precio)} / caja</strong></div><div class="card-actions">${button(quote()&&quote().estado!=='CONFIRMADA'?'Añadir a la cotización':'Cotizar producto',`data-producto-cotizar="${esc(p.id_producto)}"`,'primary')}</div></article>`).join('')}</div>`;}
function cotizacionesView(){const arr=app.datos.cliente?.cotizaciones||[];return `${head('▤','Cotizaciones','Versiones y estados de negociación del cliente seleccionado.')}${barCliente()}${alertaCobranza(app.cuenta,hUI)}<div class="toolbar">${button('+ Nueva cotización','data-fast="cotizar"','primary')}</div>${arr.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Creada</th><th>Versión</th><th>Producto</th><th>Cajas</th><th>Descuento</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>${arr.map(q=>`<tr><td>${day(q.fecha_emision)}</td><td>V${q.version}</td><td>${esc(q.producto_nombre)}</td><td>${q.cantidad}</td><td>${q.descuento_pct}%</td><td>${money(q.total)}</td><td>${badge(q.estado,q.estado==='CONFIRMADA'?'success':'warn')}</td><td>${button('Continuar',`data-abrir-cotizacion="${esc(q.id_cotizacion)}"`,'secondary')}</td></tr>`).join('')}</tbody></table></div>`:'<div class="card empty">Aún no hay cotizaciones para este cliente.</div>'}`;}
function pedidosView(){const arr=app.datos.cliente?.pedidos||[];return `${head('▧','Pedidos','Solo se crean después de aprobaciones y aceptación del cliente.')}${barCliente()}${arr.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Pedido</th><th>Estado</th><th>Total</th><th>Forma de pago</th><th>Pago</th><th>Entregas</th></tr></thead><tbody>${arr.map(p=>`<tr><td>${day(p.creado_en)}</td><td>${esc(p.id_pedido.slice(0,8).toUpperCase())}</td><td>${badge(p.estado,p.estado==='PROGRAMADO_CONDICIONAL'?'warn':'success')}</td><td>${money(p.total)}</td><td>${esc(p.forma_pago)}</td><td>${semaforoPedido(app.cuenta,p.id_pedido,hUI)}</td><td>${(app.rol==='cliente'?entregasCliente(p.entregas):p.entregas).map(e=>`${esc(app.datos.productos.find(x=>x.id_producto===e.id_producto)?.nombre||'Leche')}: ${e.cajas} cajas (${day(e.fecha)})`).join(' / ')}</td></tr>`).join('')}</tbody></table></div>`:'<div class="card empty">Aún no hay pedidos confirmados.</div>'}${htmlEstadoCuenta(app.cuenta,hUI,{titulo:app.rol==='cliente'?'Mis facturas y pagos':'Estado de cuenta del cliente (Finanzas · solo lectura)'})}<div class="notice" style="margin-top:14px">Un pedido con producción programada se registra como <b>condicional</b> hasta la liberación de Calidad y la validación logística.</div>`;}
// Stock y lotes: la MISMA fuente que el Almacén (WMS) a la hora de la simulación: estado, posición, reservas y liberación estimada.
function stockView(){
  if(app.datos?.escenario_pc3||!app.wms){const l=app.datos.lotes||[];return `${head('◫','Stock y lotes','El ERP considera disponibles solo los lotes liberados por Calidad y no reservados.')}<div class="table-wrap"><table class="data-table"><thead><tr><th>Lote</th><th>Producto</th><th>Almacén</th><th>Cajas físicas</th><th>Calidad</th><th>Vencimiento</th></tr></thead><tbody>${l.map(x=>`<tr><td>${esc(x.id_lote)}</td><td>${esc(x.producto)}</td><td>${esc(x.almacen)}</td><td>${x.cajas}</td><td>${badge(x.calidad,x.calidad==='LIBERADO'?'success':'warn')}</td><td>${day(x.fecha_vencimiento)}</td></tr>`).join('')}</tbody></table></div>`;}
  const n=nombresProducto(app.datos.productos),ls=lotesAhora(app.wms,ahoraSim()).filter(l=>Number(l.cajas)>0||l.estado_wms==='EN_RECEPCION').sort((a,b)=>String(a.id_producto).localeCompare(String(b.id_producto))||String(a.id_lote).localeCompare(String(b.id_lote)));
  const EST={LIBERADO:['Liberado','success'],RESERVADO:['Reservado','success'],EN_INSPECCION:['En Calidad','warn'],EN_RECEPCION:['En recepción','warn'],BLOQUEADO:['Bloqueado','error'],DESPACHADO:['Despachado','neutral']};
  const fh=iso=>iso?`${day(String(iso).slice(0,10))} ${String(iso).slice(11,16)}`:'—';
  const filas=ls.map(l=>{const [t,c]=EST[l.estado_wms]||[l.estado_wms||l.calidad,'neutral'],res=(l.pedidos||[]).reduce((s,x)=>s+Number(x.cajas),0);
    return `<tr><td><b>${esc(l.id_lote)}</b><br><small>${esc(l.referencia_op||'')}</small></td><td>${esc(n[l.id_producto]||l.id_producto)}</td><td>${esc(l.almacen||'')}<br><small>${esc(l.posicion||'—')}</small></td><td class="num">${l.cajas}</td><td class="num">${res||'—'}</td><td class="num">${Math.max(0,Number(l.cajas)-res)}</td><td>${badge(t,c)}${l.estado_wms==='EN_INSPECCION'?`<br><small>${l.pct_calidad} %</small>`:''}</td><td>${['EN_INSPECCION','EN_RECEPCION'].includes(l.estado_wms)?fh(l.disponible):'Liberado'}</td><td>${day(l.fecha_vencimiento)}</td></tr>`;}).join('');
  return `${head('◫','Stock y lotes','Mismo inventario que el Almacén (WMS), a la hora de la simulación. El ERP considera disponibles solo los lotes liberados y no reservados.')}
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Lote</th><th>Producto</th><th>Almacén · posición</th><th class="num">Cajas</th><th class="num">Reservadas</th><th class="num">Libres</th><th>Estado</th><th>Liberación estimada</th><th>Vencimiento</th></tr></thead><tbody>${filas||'<tr><td colspan="9">Cargando inventario del almacén…</td></tr>'}</tbody></table></div>
  <div class="notice" style="margin-top:14px">Los lotes en Calidad aún no están liberados: Comercial los ofrece de forma condicional desde su liberación estimada. Los lotes de otros pedidos los libera Calidad automáticamente; los de tu pedido, tú. Las reservas de pedidos confirmados y los despachos diarios de otros pedidos descuentan stock.</div>`;}
function produccionView(){return vistaProduccion(app.datos,hUI,fechaOperativa());}
const fechaOperativa=()=>fechaDemo||app.datos?.fecha_servidor||fechaReal();
// Reloj operativo en vivo: avance de OP y estado de mantenimientos, sin redibujar la vista.
setInterval(()=>{if(!app.datos)return;if(app.view==='produccion')actualizarProduccion(app.datos,fechaOperativa());else if(app.view==='ag_mantenimiento'&&!app.datos.escenario_pc3)actualizarMantenimiento(fechaOperativa());},1000);
function jefaturaFinView(){const tab=app.jefFinTab==='topes'?'topes':'creditos';
  const tabs=`<div class="fin-tabs">${[['creditos','Solicitudes de crédito','Líneas de crédito de clientes'],['topes','Casos y parámetros de pago','Casos escalados de Cuentas por pagar y topes FIN']].map(([k,t,s])=>`<button type="button" class="fin-tab ${tab===k?'activa':''}" data-jf-tab="${k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>`;
  return head('⚖','Jefatura de Finanzas','Decisiones de la Jefatura: líneas de crédito, casos escalados de pago y parámetros FIN.')+avisosControl(app.fin,hUI)+tabs+(tab==='topes'?vistaJefatura(app.abas,hUI,{error:comprasError,sinCabecera:true}):staffView('finanzas',{sinCabecera:true}));}
function staffView(rol,opc={}){const fin=rol==='finanzas',arr=app.staff[rol];return `${opc.sinCabecera?'':head(fin?'▤':'♙',fin?'Jefatura de Finanzas':'Jefatura Comercial',fin?'Evaluación humana de líneas de crédito.':'Descuentos especiales mayores al 5 % y hasta 12 %, sujetos a margen mínimo.')}
  <div class="notice">${fin?'Finanzas puede aprobar una línea, ofrecer un monto menor o rechazarla. El cliente debe aceptar antes de que se active el crédito.':'Jefatura puede aprobar el porcentaje, ofrecer uno menor o rechazarlo; el descuento nunca se aplica sin aceptación del cliente.'}</div>
  <div class="toolbar" style="margin-top:13px">${button('Actualizar solicitudes',`data-actualizar-staff="${rol}"`,'secondary')}</div>
  <h2 class="section-title">Solicitudes recibidas</h2>
  ${!arr.length?'<div class="card empty">No hay solicitudes cargadas o pendientes. Pulsa «Actualizar solicitudes» para revisar.</div>':arr.map(s=>renderSolicitud(s,rol)).join('')}
  ${rol==='jefatura'&&app.recorrido?cambioEntregaJefatura(app.recorrido,hUI,nombresProducto(app.datos.productos)):''}`;}
function renderSolicitud(s,rol){const fin=rol==='finanzas';const pending=fin?s.estado==='PENDIENTE_FINANZAS':s.estado==='PENDIENTE_JEFATURA';const ev=s.evaluacion?`<div class="notice" style="margin-top:8px"><b>Evaluación del Agente Comercial:</b> tope sugerido ${esc(s.evaluacion.tope)} % (margen permite ${esc(s.evaluacion.cap_margen)} %).<br>${s.evaluacion.factores.map(f=>`${f.efecto>0?'➕':f.efecto<0?'➖':'•'} ${esc(f.factor)}: ${esc(f.texto)}`).join('<br>')}</div>`:'';return `<article class="card staff-card" data-staff-card="${esc(s.id_solicitud)}"><div class="staff-meta"><strong>${esc(s.razon_social)}</strong>${badge(s.estado,pending?'warn':s.estado==='OFERTADO'||s.estado==='ACEPTADA_CLIENTE'?'success':'neutral')}</div>${ev}
  <p>${fin?`Solicitó crédito: <strong>${money(s.monto_solicitado)}</strong> · ${s.plazo_solicitado} días. Línea actual: ${money(s.linea_credito)}.`:`Descuento solicitado: <strong>${s.solicitado_pct}%</strong> · ${esc(s.producto_nombre)} · ${s.cantidad} cajas. Margen mínimo: ${s.margen_minimo}%.`}</p>
  ${pending?`<div class="staff-actions">${fin?`<label class="field">Monto a ofrecer<input data-value="monto" type="number" step="0.01" min="1" value="${s.monto_solicitado}"/></label><label class="field">Plazo días<input data-value="plazo" type="number" min="1" max="120" value="${s.plazo_solicitado}"/></label>`:`<label class="field">% a ofrecer (máx. 12)<input data-value="pct" type="number" min="0" max="12" step="0.5" value="${s.solicitado_pct}"/></label>`}<label class="field comment">Observación<input data-value="comentario" maxlength="500" placeholder="Motivo / evidencia"/></label>${button('Aprobar',`data-staff-decision="APROBAR" data-id="${esc(s.id_solicitud)}" data-rol="${rol}"`,'primary')}${button('Ofrecer otro monto / %',`data-staff-decision="CONTRAOFERTAR" data-id="${esc(s.id_solicitud)}" data-rol="${rol}"`,'secondary')}${button('Rechazar',`data-staff-decision="RECHAZAR" data-id="${esc(s.id_solicitud)}" data-rol="${rol}"`,'danger')}</div>`:`<p><strong>Decisión:</strong> ${esc(s.estado)}${s.monto_ofrecido?' · '+money(s.monto_ofrecido):''}${s.ofrecido_pct!=null?' · '+s.ofrecido_pct+'%':''}${s.comentario?' · '+esc(s.comentario):''}</p>`}</article>`;}
function modal(titulo,cuerpo,botones=''){const dlg=$('#modal');$('#modalInner').innerHTML=`<div class="modal-head"><h2>${esc(titulo)}</h2><button class="close-x" data-close aria-label="Cerrar">×</button></div><div class="modal-body">${cuerpo}</div>${botones?`<div class="modal-foot">${botones}</div>`:''}`;dlg.showModal();}
function cerrarModal(){const dlg=$('#modal');if(dlg.open)dlg.close();}
function formQuote(idProduct){const products=app.datos.productos;const anadir=!!idProduct&&quote()&&quote().estado!=='CONFIRMADA';modal(anadir?'Añadir producto a la cotización':'Nueva cotización',`<form id="modalQuoteForm" data-anadir="${anadir?'1':'0'}" class="form-grid"><label class="field wide">Producto<select name="producto">${products.map(p=>`<option value="${esc(p.id_producto)}" ${(idProduct||'PRD-001')===p.id_producto?'selected':''}>${esc(p.nombre)} · ${money(p.precio)}/caja</option>`).join('')}</select></label><label class="field wide">Cantidad de cajas<input name="cantidad" type="number" min="1" max="10000" value="300" required /></label><button type="submit" class="btn">Preparar cotización</button></form><p class="footnote">El agente verificará inventario, calidad y planes de producción.</p>`);}
function formModificacion(){const q=quote();if(!q)return toast('Primero crea una cotización.',true);if(q.items?.length>1){toast('Esta cotización tiene varias líneas. Puedes decir en el chat: cambia UHT a 20 cajas o quita leche fresca.',true);return;}modal('Modificar cotización',`<form id="modalEditQuote" class="form-grid"><label class="field wide">Producto<select name="producto">${app.datos.productos.map(p=>`<option value="${esc(p.id_producto)}" ${p.id_producto===q.id_producto?'selected':''}>${esc(p.nombre)}</option>`).join('')}</select></label><label class="field wide">Cantidad de cajas<input name="cantidad" type="number" value="${q.cantidad}" min="1" max="10000" required /></label><button type="submit" class="btn">Guardar nueva versión</button></form><p class="footnote">Cambiar producto o cantidad obliga a revisar las aprobaciones de descuentos y las entregas anteriores.</p>`);}
function formDescuento(){if(!quote())return toast('Primero prepara una cotización.',true);modal('Solicitar descuento',`<form id="modalDiscount" class="form-grid"><label class="field wide">Porcentaje solicitado<input type="number" name="pct" step="0.5" min="0" max="12" value="8" required /></label><div class="notice wide">Hasta 5 %: agente, si se cumple margen. Más de 5 % y hasta 12 %: Jefatura Comercial; puede aprobar menos de lo solicitado.</div><button class="btn" type="submit">Presentar solicitud</button></form>`);}
function formPago(){const q=quote();if(!q)return toast('Primero prepara una cotización.',true);modal('Condiciones de pago',`<p>Selecciona la modalidad de pago para ${money(q.total)}.</p><div class="chat-actions" style="padding-top:0">${button('Contado contra entrega','data-pago="CONTADO"','primary')}${button('Crédito aprobado','data-pago="CREDITO"','secondary')}<label>Adelanto (%) <input type="number" id="anticipoPct" min="1" max="100" step="1" placeholder="Ej. 25" value="${q.forma_pago==='ANTICIPO'?Number(q.porcentaje_anticipo??40):''}"></label>${button('Confirmar adelanto','data-pago="ANTICIPO"','secondary')}</div><p class="footnote">El anticipo es una política académica simulada. No registra un pago real.</p>`);}
function formEntrega(){const q=quote();if(!q)return toast('Primero prepara una cotización.',true);if(q.items?.length>1){modal('Entregas por producto',`<p>Esta cotización incluye ${q.items.length} leches. Las fechas se validan para cada tipo y lote.</p><div class=\"chat-actions\">${button('Entregas por partes','data-quick-entrega=\"DOS_PARTES\"','primary')}${button('Todo junto','data-quick-entrega=\"TODO_DESPUES\"','secondary')}</div><p class=\"footnote\">Puedes negociar fechas precisas por chat.</p>`);return;}const d=q.disponibilidad;const f=d.planes?.[0]?.fecha_disponibilidad;const dp=f?String(f).slice(0,10):'';const hoy=app.datos.fecha_servidor;const manana=new Date(hoy+'T12:00:00Z');manana.setUTCDate(manana.getUTCDate()+1);const f1=ES_CASO_PC3?'2026-11-16':manana.toISOString().slice(0,10);const primero=Math.min(q.cantidad,d.disponibles);const segundo=q.cantidad-primero;
  modal('Proponer entregas y fechas',`<p>Pedido: <strong>${q.cantidad} cajas</strong>. Stock libre: <strong>${d.disponibles}</strong> · Producción prevista: <strong>${d.planificadas}</strong>.</p>
  <div class="chat-actions" style="padding:0 0 15px">${button('250 ahora + faltante después','data-quick-entrega="DOS_PARTES"','primary')}${button('Todo junto después','data-quick-entrega="TODO_DESPUES"','secondary')}</div>
  <div class="notice">O también registra una distribución de fechas propuesta por el cliente. Se verificará contra el stock y PP-PI.</div>
  <form id="modalCustomDelivery" class="form-grid" style="margin-top:14px"><label class="field">Primera entrega (cajas)<input type="number" name="cantidad1" min="1" max="${q.cantidad}" value="${primero}" required /></label><label class="field">Fecha primera entrega<input type="date" name="fecha1" value="${f1}" min="${hoy}" required /></label><label class="field">Segunda entrega (cajas)<input type="number" name="cantidad2" min="0" max="${q.cantidad}" value="${segundo}" required /></label><label class="field">Fecha segunda entrega<input type="date" name="fecha2" value="${dp||f1}" min="${hoy}" required /></label><button type="submit" class="btn">Validar fechas y proponer</button></form><p class="footnote">Las fechas se proponen, no se prometen automáticamente. La liberación QM y la logística son condiciones posteriores.</p>`);}
function formCredito(){const previo=Number(app.datos?.cliente?.cliente?.linea_credito||0);const sugerido=previo>0?previo+5000:3000;modal('Solicitar línea de crédito a Finanzas',`<p>Cliente seleccionado: <strong>${esc(nombreCliente())}</strong>. Línea actual: <strong>${money(previo)}</strong>; el importe solicitado representa la nueva línea total, no un adicional.</p><form id="modalCredit" class="form-grid"><label class="field">Línea total solicitada (S/)<input name="monto" type="number" min="1" step="100" value="${sugerido}" required /></label><label class="field">Plazo (días)<select name="plazo"><option value="15">15 días</option><option value="30" selected>30 días</option><option value="45">45 días</option></select></label><button type="submit" class="btn">Enviar a Finanzas</button></form><p class="footnote">Finanzas puede aprobar, ofrecer un monto menor o rechazar; después responde el cliente.</p>`);}
function formCliente(){modal('Registrar cliente nuevo',`<p>Solo mayoristas o distribuidores. Ejemplo con datos ficticios.</p><form id="modalClient" class="form-grid"><label class="field wide">Razón social<input name="razon_social" required maxlength="120" placeholder="Distribuidora Ejemplo S.A.C."/></label><label class="field">RUC de prueba<input name="ruc" required pattern="[0-9]{11}" maxlength="11" placeholder="20600000004"/></label><label class="field">Segmento<select name="segmento"><option value="MAYORISTA">Mayorista</option><option value="DISTRIBUIDOR">Distribuidor</option></select></label><label class="field">Contacto<input name="contacto" required placeholder="Persona encargada"/></label><label class="field">Celular<input name="celular" required placeholder="900000404"/></label><label class="field wide">Correo<input name="correo" type="email" required placeholder="contacto@ejemplo.invalid"/></label><label class="field wide">Dirección<input name="direccion" required placeholder="Av. Ejemplo 123"/></label><label class="field">Distrito<input name="distrito" required placeholder="Ate"/></label><button class="btn" type="submit">Guardar cliente</button></form>`);}
async function cargarStaff(rol){try{const a=await api('/api/gestion?rol='+rol);app.staff[rol]=a.solicitudes;render();}catch(err){toast(err.message,true);app.staff[rol]=[];render();}}
async function action(accion,rest={},notify=true){const d=await api('/api/action',{method:'POST',body:{accion,...rest}});const r=d.resultado;if(notify)toast(r.mensaje||'Operación realizada.');if(r.cotizacion?.id_cotizacion)app.cotizacionId=r.cotizacion.id_cotizacion; if(r.id_cotizacion)app.cotizacionId=r.id_cotizacion;await cargar({silencioso:true});return r;}
async function sendChat(){const textarea=$('#chatMessage');const msg=textarea?.value.trim();if(!msg||app.busy)return;
  app.busy=true;const history=$('.chat-messages');if(history)history.insertAdjacentHTML('beforeend',`<div class="chat-row client"><div class="bubble">${esc(msg)}</div></div>`);textarea.value='';try{
  const d=await api('/api/chat',{method:'POST',body:{mensaje:msg,id_cliente:app.clienteId,id_conversacion:app.conversacionId,id_cotizacion:app.cotizacionId}});
  app.mensajes=d.mensajes;app.ultimoMotor=d.motor;app.ultimoProveedor=d.proveedor_ia||null;app.diagnosticoGroq=d.diagnostico_groq||null;app.conversacionId=d.id_conversacion;app.cotizacionId=d.cotizacion?.id_cotizacion||null;await cargar({silencioso:true});
 }catch(err){toast(err.message,true);app.mensajes.push({rol:'cliente',texto:msg,fecha:new Date().toISOString()});render();}finally{app.busy=false;$('#chatForm button[type="submit"]')?.removeAttribute('disabled');}
}
async function run(fn){if(app.busy)return;app.busy=true;try{await fn();}catch(err){toast(err.message,true);}finally{app.busy=false;cargarPendientes();$('#chatForm button[type="submit"]')?.removeAttribute('disabled');}}
function enviarDatos(form){return Object.fromEntries(new FormData(form).entries());}
document.addEventListener('toggle',ev=>{const d=ev.target;if(d?.dataset?.finDet)fin.det['det_'+d.dataset.finDet]=d.open;if(d?.dataset?.orqDet)(app.orqAbre=app.orqAbre||{})[d.dataset.orqDet]=d.open;},true);
document.addEventListener('change',ev=>{
 if(ev.target.matches?.('[data-fin-sel]')){app.pedidoOperativo=ev.target.value;app.recorrido=null;render();return run(async()=>{await cargarRecorrido();render();});}
 if(ev.target.id==='selectCliente')cambiarCliente(ev.target.value);
 if(ev.target.matches('[data-wms-filtro]')){setFiltroInventario(ev.target.value);render();}
 if(ev.target.matches('[data-wms-buscar]')){setBusquedaInventario(ev.target.value);render();}
 if(ev.target.id==='ceoPedido'){ceo.seleccion=ev.target.value;ceo.mensajes=[];app.pedidoOperativo=ceo.seleccion||null;app.recorrido=null;render();if(ceo.seleccion)run(async()=>{await Promise.all([cargarRecorrido(),cargarTorre()]);render();});}
 if(ev.target.matches('[data-veh]')&&app.recorrido?.carga_pendiente){
  const f=app.recorrido.flota.find(v=>v.id===ev.target.value),c=app.recorrido.carga_pendiente;
  if(!f)return;
  const tipo=$('[data-tipo-vehiculo]');if(tipo)tipo.textContent=f.tipo+' · '+f.id;
  for(const [u,v,m] of [['kg',c.peso_kg,f.capacidad_kg],['m³',c.volumen_m3,f.capacidad_m3]]){
   const fila=$('[data-capacidad="'+u+'"]');if(!fila)continue;
   const porcentaje=Math.round(100*v/m);
   fila.querySelector('b').textContent=Number(v).toLocaleString('es-PE')+' / '+Number(m).toLocaleString('es-PE')+' '+u+' ('+porcentaje+'%)';
   const i=fila.querySelector('i');i.style.width=Math.min(100,porcentaje)+'%';i.style.background=porcentaje>100?'#b91c2b':'#16864b';
  }
 }
});
document.addEventListener('submit',e=>{const form=e.target;e.preventDefault();
  if(form.id==='chatForm'){sendChat();return;}
  if(form.id==='ceoChatForm'){const m=form.elements.mensaje.value;return run(()=>consultarCEO(m));}
  if(form.id==='finChatForm'){const m=$('#finChatMsg')?.value.trim();if(!m)return;return run(()=>accionFin({accion:'chat_finanzas',mensaje:m,id_pedido:pedidoActual()?.id_pedido},()=>'Finanzas respondió en el chat.'));}
  if(form.id==='abasAjusteForm'){const f=form.elements;return run(()=>accionAbas({accion:'abas_ajustar_inventario',insumo:f.insumo.value,motivo:f.motivo.value,cantidad:Number(f.cantidad.value),nota:f.nota.value}));}
  if(form.id==='abasChatForm'){const m=form.elements.mensaje.value;return run(()=>accionAbas({accion:'chat_abastecimiento',mensaje:m}));}
  if(form.id==='transporteChatForm'){return run(()=>enviarTransporte(form.elements.mensaje.value));}
  if(form.id==='almacenChatForm'){const m=form.elements.mensaje.value;return run(()=>enviarAlmacen(m));}
  run(async()=>{
    if(form.id==='modalQuoteForm'){const x=enviarDatos(form);const actual=quote();const anadir=form.dataset.anadir==='1'&&actual&&actual.estado!=='CONFIRMADA';const r=anadir?await action('agregar_producto',{id_cotizacion:actual.id_cotizacion,id_producto:x.producto,cantidad:Number(x.cantidad)}):await action('crear_cotizacion',{id_cliente:app.clienteId,id_producto:x.producto,cantidad:Number(x.cantidad)});app.cotizacionId=r.id_cotizacion;app.view='chat';cerrarModal();await cargar();return;}
    if(form.id==='modalEditQuote'){const x=enviarDatos(form);await action('modificar_cotizacion',{id_cotizacion:app.cotizacionId,cambios:{id_producto:x.producto,cantidad:Number(x.cantidad)}});cerrarModal();return;}
    if(form.id==='modalDiscount'){await action('solicitar_descuento',{id_cotizacion:app.cotizacionId,porcentaje:Number(form.pct.value)});cerrarModal();return;}
    if(form.id==='modalCustomDelivery'){const x=enviarDatos(form);const partes=[{cajas:Number(x.cantidad1),fecha:x.fecha1}];if(Number(x.cantidad2)>0)partes.push({cajas:Number(x.cantidad2),fecha:x.fecha2});await action('proponer_entrega',{id_cotizacion:app.cotizacionId,datos:{modo:'PERSONALIZADA',partes}});cerrarModal();return;}
    if(form.id==='modalCredit'){await action('solicitar_credito',{id_cliente:app.clienteId,monto:Number(form.monto.value),plazo_dias:Number(form.plazo.value)});cerrarModal();return;}
    if(form.id==='modalClient'){const r=await action('nuevo_cliente',{datos:enviarDatos(form)});cerrarModal();cambiarCliente(r.cliente.id_cliente);toast('Nuevo cliente registrado. Puede solicitar crédito opcionalmente desde Clientes.');return;}
  });
});
document.addEventListener('keydown',e=>{
 if(e.target.matches('[data-wms-ubicacion]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();seleccionarUbicacionWMS(e.target.dataset.wmsUbicacion||'');render();return;}
 if(['chatMessage','finChatMsg'].includes(e.target.id)&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.target.closest('form')?.requestSubmit();}
});
document.addEventListener('click',e=>{const fi=e.target.closest('[data-fin-integracion]');if(fi&&!fi.disabled)return run(async()=>{
    const d=await api('/api/recorrido',{method:'POST',body:{accion:fi.dataset.finIntegracion,id_pedido:pedidoActual().id_pedido}});app.recorrido=d.seguimiento;await cargarFinanzas();toast(d.resultado.mensaje);render();});
  const pc=e.target.closest('[data-fin-pago-contado]');if(pc)return run(async()=>{const idp=pedidoActual().id_pedido;
    const d=await api('/api/recorrido',{method:'POST',body:{accion:'pago_contado',id_pedido:idp,monto:Number($('#finMontoContado')?.value)}});app.recorrido=d.seguimiento;await cargarFinanzas();
    const c=chatsTransporte.get(idp)||{mensajes:[]};chatsTransporte.set(idp,c);c.mensajes.push({rol:'agente',texto:`💵 ${d.resultado.mensaje}`});toast('Pago confirmado: volvemos a Transporte.');await elegirVista('ag_transporte');});
  const tp=e.target.closest('[data-tms-plan],[data-fin-contado]');if(tp&&!tp.disabled){if(tp.dataset.finContado!==undefined){fin.tab='pedido';return run(()=>elegirVista('ag_finanzas'));}return run(()=>accionPlanTMS(tp.dataset.tmsPlan,tp));}
  const ev=e.target.closest('[data-etapa-ver]');if(ev){etapaVer=ev.dataset.etapaVer;render();return;}
  const tb=e.target.closest('[data-torre-bit],[data-torre-ir]');if(tb){if(tb.dataset.torreBit){torreUi.bit=tb.dataset.torreBit;render();return;}let f=null;try{f=JSON.parse(tb.dataset.torreFoco||'null');}catch{}return irYUbicar(tb.dataset.torreIr,f);}
  if(e.target.closest('[data-siguiente]'))return run(siguienteAccion);
  const at=e.target.closest('[data-abas-tab]');if(at){app.abasTab=at.dataset.abasTab;render();return;}
  const rl=e.target.closest('[data-reloj]');if(rl){const v=rl.dataset.reloj;if(v==='ir'){const x=$('#rbFecha')?.value;if(!x)return toast('Elige fecha y hora.',true);return run(()=>cambiarHora('hasta:'+x));}return run(()=>cambiarHora(v));}
  const rvl=e.target.closest('[data-reloj-vel]');if(rvl){setVelocidad(Number(rvl.dataset.relojVel));pintarReloj();toast(`Velocidad del reloj: x${velocidad()}`);return;}
  const oi=e.target.closest('[data-orq-ir]');if(oi){app.entregaSel=Number(oi.dataset.orqEntrega)||null;if(oi.dataset.orqIr==='ag_finanzas')fin.tab='pedido';return run(()=>elegirVista(oi.dataset.orqIr));}
  const es=e.target.closest('[data-entrega-sel]');if(es){app.entregaSel=Number(es.dataset.entregaSel);render();return;}
  const od=e.target.closest('[data-orq-doc]');if(od){const d=$('#orqDoc');if(d&&app.recorrido){d.innerHTML=htmlDocOrq(app.recorrido,od.dataset.orqDoc,od.dataset.orqId,hUI);if(!d.open)d.showModal();}return;}
  if(e.target.closest('[data-orq-cerrar]')){$('#orqDoc')?.close();return;}
  const ob=e.target.closest('[data-orq-bit]');if(ob){app.orqBit=ob.dataset.orqBit;render();return;}
  const cc=e.target.closest('[data-ceo-chip]');if(cc)return run(()=>consultarCEO(cc.dataset.ceoChip));
  const fl=e.target.closest('[data-flujo]');if(fl)return run(()=>accionPlanTMS(fl.dataset.flujo,fl));
  const rv=e.target.closest('[data-ruta-ver]');if(rv){app.rutaVer=rv.dataset.rutaVer;render();return;}
  if(pend.abierto&&!e.target.closest('.top-bell-wrap')){pend.abierto=false;pintarPendientes();}
  const pi=e.target.closest('[data-ir-vista],[data-pend-toggle],[data-chat-completar]');if(pi){
    if(pi.dataset.pendToggle!==undefined){pend.abierto=!pend.abierto;pintarPendientes();return;}
    if(pi.dataset.chatCompletar!==undefined){const t=$(pi.dataset.destino);if(t){t.value=pi.dataset.chatCompletar;t.focus();t.setSelectionRange(t.value.length,t.value.length);}return;}
    pend.abierto=false;return run(async()=>{if(pi.dataset.irPedido){app.pedidoOperativo=pi.dataset.irPedido;app.recorrido=null;if(pi.dataset.irVista==='ag_finanzas')fin.tab='pedido';}await elegirVista(pi.dataset.irVista);});}
  const fb=e.target.closest('[data-fin-tab],[data-fin-pedido],[data-fin-msg],[data-fin-accion]');if(fb&&!fb.disabled){
    if(fb.dataset.finTab){fin.tab=fb.dataset.finTab;render();return;}
    if(fb.dataset.finPedido){fin.tab='pedido';app.pedidoOperativo=fb.dataset.finPedido;app.recorrido=null;render();return run(async()=>{await cargarRecorrido();render();});}
    if(fb.dataset.finMsg)return run(()=>accionFin({accion:'chat_finanzas',mensaje:fb.dataset.finMsg,id_pedido:pedidoActual()?.id_pedido},()=>'Finanzas respondió en el chat.'));
    const a=fb.dataset.finAccion,idp=fb.dataset.pedido;
    if(a==='banco_identificar')return run(()=>accionFin({accion:'banco_identificar',id_linea:fb.dataset.linea,id_cxc:$(`[data-banco-cxc="${fb.dataset.linea}"]`)?.value},r=>r?.bloqueado?r.mensaje:'Abono identificado y aplicado a la factura.'));
    if(a==='banco_escalar')return run(()=>accionFin({accion:'banco_escalar',id_linea:fb.dataset.linea},()=>'Abono escalado a la Jefatura de Finanzas.'));
    if(a==='cobro')return run(()=>accionFin({accion:'registrar_cobro',id_pedido:idp,id_cxc:fb.dataset.id,monto:Number($(`[data-fin-monto="${fb.dataset.id}"]`)?.value),referencia:$(`[data-fin-ref="${fb.dataset.id}"]`)?.value||''},r=>r?.bloqueado?r.mensaje:'Cobro registrado. La caja y la CxC se actualizaron.'));
    if(a==='adelanto')return run(()=>accionFin({accion:'registrar_anticipo',id_pedido:idp,monto:Number(fb.dataset.monto),referencia:$(`[data-fin-ref="ADEL-${idp}"]`)?.value||''},r=>'Adelanto validado'+(r?.factura?` · factura ${r.factura.numero}`:'')+'. Transporte puede confirmar la salida.'));
    if(a==='facturar')return run(()=>accionFin({accion:'facturar',id_pedido:idp,autoriza:true},r=>r?.bloqueado?r.mensaje:r?.factura?`Factura ${r.factura.numero} emitida por ${money(r.factura.total)}.`:'Sin factura nueva.'));
  }
  const doc=e.target.closest('[data-abas-doc]');if(doc){const d=$('#abasModal');if(d&&app.abas){d.innerHTML=htmlDocumento(app.abas,doc.dataset.abasDoc,ahoraSim(),hUI);if(!d.open)d.showModal();}return;}
  const fila=e.target.closest('[data-abas-seg]');if(fila){const d=$('#abasModal');if(d&&app.abas){d.innerHTML=htmlSeguimiento(app.abas,fila.dataset.abasSeg,ahoraSim(),hUI);if(!d.open)d.showModal();}return;}
  const el=e.target.closest('button,[data-wms-ubicacion]');if(!el||el.disabled)return;
 if(el.matches('[data-op-detalle]')){abrirDetalleOP(el.dataset.opDetalle);return;}
 if(el.matches('[data-mapa-entrega]')){const q=quote();abrirSelectorUbicacion({clave:app.datos?.maps_key,inicial:q?.lat?{lat:q.lat,lng:q.lng,direccion:q.direccion,distrito:q.distrito}:null,onConfirmar:enviarUbicacion});return;}
  if(el.dataset.wmsUbicacion!==undefined){seleccionarUbicacionWMS(el.dataset.wmsUbicacion);render();return;}
  if(el.dataset.wmsCam){vistaCamara(el.dataset.wmsCam);return;}
  if(el.dataset.abasModal){const d=$('#abasModal');if(d){d.innerHTML=el.dataset.abasModal==='bom'?htmlBOM(hUI):htmlNuevaOC(hUI,app.abas);if(!d.open)d.showModal();}return;}
  if(el.dataset.abasCerrar!==undefined){$('#abasModal')?.close();return;}
  if(el.dataset.abasMsg)return run(()=>accionAbas({accion:'chat_abastecimiento',mensaje:el.dataset.abasMsg}));
  if(el.dataset.jfTab){app.jefFinTab=el.dataset.jfTab;render();return;}
  if(el.dataset.abasSig!==undefined)return run(async()=>{const tabA=app.abasTab||'leche';let x=siguienteAbas(app.abas,ahoraSim(),tabA);
    if(x?.tipo==='reloj'){await cambiarHora('hasta:'+x.hasta);await cargarCompras();x=siguienteAbas(app.abas,ahoraSim(),tabA)||x;}
    if(x?.vista&&['compras','compras_ins'].includes(x.vista)&&x.tipo==='foco'){const tb=x.vista==='compras_ins'?'insumos':'leche';if(tb!==app.abasTab||app.view!=='compras'){app.abasTab=tb;await elegirVista('compras');}}
    if(!x)return;toast(x.texto);
    if(x.tipo==='vista'){await elegirVista(x.vista);const c=x.id&&document.getElementById('cxp-'+x.id);if(c){c.classList.add('abas-foco');c.scrollIntoView({behavior:'smooth',block:'center'});}return;}
    if(x.tipo==='foco'){app.abasFoco=app.abas.foco=x.id;render();const c=document.getElementById('abas-'+x.id);if(x.abrir)c?.querySelector('details.abas-form')?.setAttribute('open','');c?.scrollIntoView({behavior:'smooth',block:'center'});}});
  if(el.dataset.abasHasta)return run(async()=>{await cambiarHora('hasta:'+el.dataset.abasHasta);await cargarCompras();});
  if(el.dataset.abas==='prov_sel'){app.provSel=el.dataset.prov;render();return;}
  if(el.dataset.abas){const x=el.dataset.abas,oc=el.dataset.oc,cis=el.dataset.cis,body=
    x==='nueva_oc'?{insumo:($('#abasInsumo')?.value||'').split('|')[0],id_proveedor:($('#abasInsumo')?.value||'').split('|')[1],cantidad:Number($('#abasCantidad')?.value)}:
    x==='aprobar_oc'||x==='rechazar_oc'?{id_oc:oc}:
    x==='recibir_oc'?{id_oc:oc,conformes:Number($(`[data-conf="${oc}"]`)?.value),danadas:Number($(`[data-dan="${oc}"]`)?.value),incidente:$(`[data-inc="${oc}"]`)?.value||''}:
    x==='factura_proveedor'?{id_oc:oc,numero:$(`[data-fnum="${oc}"]`)?.value||'',cantidad:Number($(`[data-fcant="${oc}"]`)?.value),precio:Number($(`[data-fprec="${oc}"]`)?.value),reemplaza:el.dataset.reemplaza||undefined}:
    x==='aceptar_oc'?{id_oc:oc}:
    x==='ofrecer_producto'?(el.dataset.ins?{id_proveedor:el.dataset.prov,insumo:el.dataset.ins,precio:Number($(`[data-pc-precio="${el.dataset.ins}"]`)?.value)}:{id_proveedor:el.dataset.prov,insumo:$('#pcInsumo')?.value,precio:Number($('#pcPrecio')?.value)}):
    x==='quitar_producto'?{id_proveedor:el.dataset.prov,insumo:el.dataset.ins}:
    x==='alta_proveedor'?{ruc:$('#pvRuc')?.value,razon_social:$('#pvRazon')?.value,contacto:$('#pvContacto')?.value,correo:$('#pvCorreo')?.value,telefono:$('#pvTel')?.value,cuenta:$('#pvCuenta')?.value}:
    x==='verificar_cuenta_proveedor'?{id_proveedor:el.dataset.prov}:
    x==='cambiar_cuenta_proveedor'?{id_proveedor:el.dataset.prov,cuenta:$(`[data-pv-cuenta="${el.dataset.prov}"]`)?.value}:
    x==='proponer_lote'?{ids:el.dataset.cxp?[el.dataset.cxp]:undefined}:
    x==='aplicar_lote'?{id_lote:el.dataset.lote}:
    x==='decidir_caso'?{id_caso:el.dataset.caso,decision:el.dataset.decision,nota:$(`[data-caso-nota="${el.dataset.caso}"]`)?.value||''}:
    x==='fijar_parametro'?{clave:el.dataset.clave,valor:Number($(`[data-param="${el.dataset.clave}"]`)?.value)}:
    x==='dictamen'?{id_cisterna:cis,aprobar:el.dataset.aprobar==='1',motivo:$(`[data-motivo-cis="${cis}"]`)?.value||'',litros:Number($(`[data-litros-cis="${cis}"]`)?.value)||undefined}:
    x==='cerrar_cisterna'?{id_cisterna:cis}:x==='pagar_contado'?{id_oc:oc}:
    x==='programar'?{cal:el.dataset.cal}:
    x==='ot_abrir'?{cal:el.dataset.cal,equipo:$(`[data-ot-equipo="${el.dataset.cal}"]`)?.value,descripcion:$(`[data-ot-desc="${el.dataset.cal}"]`)?.value||''}:
    x==='ot_cerrar'?{id:el.dataset.ot}:
    {};
    return run(()=>accionAbas({accion:'abas_'+({programar:'programar_cisterna',aplicar_lote:'aplicar_pago_lote',factura_proveedor:'factura_proveedor'}[x]||x),...body}));}
  if(el.dataset.tmsCamion){app.tmsSel=el.dataset.tmsCamion;app.tmsMarca=null;render();return;}
  if(el.dataset.tmsIncidente)return run(()=>accionTMS('tms_incidente',{id_guia:el.dataset.guia,tipo:el.dataset.tmsIncidente},r=>`Incidente simulado. ETA ${r.transporte.eta_actual}${r.transporte.riesgo_ventana?' · ventana en riesgo: Fernando Ruiz debe aprobar':''}.`));
  if(el.dataset.tmsAccion==='aprobar')return run(()=>accionTMS('tms_aprobar_desvio',{id_guia:el.dataset.guia},r=>`Fernando Ruiz aprobó. Nueva ETA ${r.transporte.eta_actual}.`));
  if(el.dataset.tmsAccion==='pago')return run(()=>accionTMS('tms_pago_contra_entrega',{id_guia:el.dataset.guia},()=>'Pago contra entrega confirmado.'));
  if(el.dataset.tmsInterior){const g=(app.recorrido?.guias||[]).find(x=>x.id===el.dataset.tmsInterior),d=$('#tmsModal');if(g&&d){const t=g.transporte,tel=telemetriaGuia(g,ahoraSim()),prop=tel?.paradas?.find(p=>p.propio);
    const entregados=new Set((tel?.paradas||[]).filter(p=>p.estado==='ENTREGADA').map(p=>p.id));
    d.innerHTML=`<header class="wms-modal-head"><div><small>INTERIOR DEL CAMIÓN · ${esc(g.numero)}</small><h2>${esc(t.vehiculo)} · ${esc(t.placa)}</h2></div><button class="btn outline sm" data-tms-cerrar>Cerrar</button></header><div id="interior3dHost" class="despacho3d-host interior"></div><p class="ef-muted">Gris: otros pedidos. Rojo: ${esc(app.recorrido.cliente?.razon_social||'tu pedido')} (pasa el mouse para ver el detalle).</p>`;
    if(!d.open)d.showModal();montarInterior3D($('#interior3dHost'),{...datosDespacho(),vehiculo:t.vehiculo,frio:t.modo==='frio',otros:(t.otros_pedidos||[]).filter(o=>!entregados.has(o.id)),cajas:prop&&entregados.has(prop.id)||g.estado==='ENTREGADA'?0:t.cajas,lotes:(t.lotes||[]).map(l=>({id:l.id_lote,producto:l.id_producto,cajas:l.cajas})),pedido:String(app.recorrido.pedido.id_pedido).slice(0,8).toUpperCase()});}return;}
  if(el.dataset.tmsCerrar!==undefined){$('#tmsModal')?.close();return;}
  if(el.dataset.tmsDetalle!==undefined){const d=$('#tmsDetalle');if(d){d.open=!d.open;app.tmsDetalle=d.open;if(d.open)d.scrollIntoView({behavior:'smooth',block:'start'});}return;}
  if(el.dataset.wmsUbicar||el.dataset.wmsSeguir){const id=el.dataset.wmsUbicar||el.dataset.wmsSeguir;$('#wms3dHost')?.scrollIntoView({behavior:'smooth',block:'center'});
    if(!enfocarLote(id,el.dataset.wmsSeguir?'seguir':'ubicar'))toast('Ese lote no tiene una posición visible en este momento.',true);return;}
  if(el.dataset.wmsTiempo)return run(()=>cambiarHora(el.dataset.wmsTiempo));
  if(el.dataset.rutaAdelantar)return run(()=>cambiarHora('hasta:'+el.dataset.rutaAdelantar));
  if(el.dataset.wmsVel){setVelocidad(Number(el.dataset.wmsVel));$$('[data-wms-vel]').forEach(b=>b.className='btn sm '+(Number(b.dataset.wmsVel)===velocidad()?'primary':'outline'));toast(`Velocidad de simulación ${velocidad()}x.`);return;}
  if(el.dataset.wmsDetalle){abrirLoteWMS(el.dataset.wmsDetalle);return;}
  if(el.dataset.wmsDecidir){abrirLoteWMS(el.dataset.lote,el.dataset.wmsDecidir);return;}
  if(el.dataset.wmsCerrar!==undefined){$('#wmsModal')?.close();return;}
  if(el.dataset.wmsConfirmar)return run(()=>decidirLoteWMS(el.dataset.lote,el.dataset.wmsConfirmar));
  if(el.dataset.avanzarFecha!==undefined)return run(async()=>{
    const nueva=$('#demoDate')?.value,min=fechaDemo||app.datos?.fecha_servidor||fechaReal();
    if(!nueva||nueva<min)throw Error('Selecciona una fecha igual o posterior a la fecha simulada.');
    if(nueva===fechaDemo)return;
    const anterior=fechaDemo;fechaDemo=nueva;
    try{const d=await api('/api/bootstrap?'+new URLSearchParams({cliente_id:app.clienteId}));if(d.fecha_servidor!==nueva)throw Error('El servidor no confirmó la fecha simulada.');}
    catch(e){fechaDemo=anterior;render();throw e;}
    sessionStorage.setItem(fechaKey(app.sesionId),nueva);alinearFecha(nueva);
    await cargar({silencioso:true});toast('Fecha de simulación: '+day(nueva)+'. Se conservan los pedidos y las promesas.');
  });
  if(el.dataset.comprasRecargar!==undefined)return run(cargarCompras);
  if(el.dataset.compra&&app.rol==='personal')return run(async()=>{const c=el.closest('[data-oc]');const d=await api('/api/gestion',{method:'POST',body:{rol:app.view==='cxp'?'cxp':'compras',accion:el.dataset.compra,id_oc:c.dataset.oc,cantidad:c.querySelector('[data-compra-cantidad]')?.value,monto:c.querySelector('[data-compra-monto]')?.value,referencia:c.querySelector('[data-compra-ref]')?.value,conforme:c.querySelector('[data-compra-conforme]')?.checked===true}});compras=d.compras;comprasError='';render();toast('Operación registrada.');});
  if(el.dataset.ceoAbrir&&app.rol==='personal')return run(async()=>{app.pedidoOperativo=el.dataset.pedido;await elegirVista(el.dataset.ceoAbrir);});
  if(el.dataset.ceoActualizar!==undefined)return run(async()=>{await cargarPedidosCEO();render();});
  if(el.dataset.nuevaSimulacion!==undefined){
    if(!confirm('¿Iniciar otra simulación limpia? Se conservarán los datos originales de Gloria.'))return;
    app.sesionId=nuevaSesionId();configurarReloj(app.sesionId,null);app.wms=null;app.abas=null;app.pedidoOperativo=null;reiniciarInventarioWMS();compras=[];comprasError='';fechaDemo=null;chatsAlmacen.clear();chatsTransporte.clear();ceo.pedidos=[];ceo.seleccion='';ceo.mensajes=[];ceo.error=null;
    app.view=vistaInicial();app.clienteId='CLI-LA-001';app.cotizacionId=null;app.conversacionId=null;
    app.mensajes=[];app.datos=null;app.staff={finanzas:[],jefatura:[]};app.ultimoMotor=null;app.ultimoProveedor=null;app.diagnosticoGroq=null;
    return cargar();
  }
  if(el.dataset.close!==undefined)return cerrarModal();
  if(el.dataset.modo!==undefined)return setRol(el.dataset.modo);
  if(el.dataset.doc!==undefined){const d=app.recorrido&&documento(el.dataset.doc,el.dataset.id,app.recorrido,app.datos.productos,hUI);if(!d)return toast('No se encontró el documento.',true);return modal(d.titulo,d.html,button('Imprimir / guardar PDF','data-imprimir','primary'));}
  if(el.dataset.imprimir!==undefined)return window.print();
  if(el.dataset.toggleAgentes!==undefined)return $('#subAgentes')?.classList.toggle('abierto');
  if(el.dataset.iniciarS15!==undefined)return run(iniciarCasoS15);
  if(el.dataset.iniciarPc4!==undefined)return run(iniciarCasoPC4);
  if(el.dataset.transporteMsg!==undefined)return run(()=>enviarTransporte(el.dataset.transporteMsg));
  if(el.dataset.almacenMsg!==undefined)return run(()=>enviarAlmacen(el.dataset.almacenMsg));
  if(el.dataset.rec!==undefined)return run(async()=>{await accionRecorrido(el);if(app.view==='jefatura')await cargarStaff('jefatura');});
  if(el.dataset.top!==undefined)return elegirVista(el.dataset.top);
  if(el.dataset.view!==undefined)return elegirVista(el.dataset.view);
  if(el.dataset.actualizarStaff!==undefined)return cargarStaff(el.dataset.actualizarStaff);
  if(el.dataset.chatSuggest!==undefined){const input=$('#chatMessage');if(input){input.value=el.dataset.chatSuggest;sendChat();}return;}
  if(el.dataset.cliente!==undefined)return cambiarCliente(el.dataset.cliente);
  if(el.dataset.productoCotizar!==undefined)return formQuote(el.dataset.productoCotizar);
  if(el.dataset.abrirCotizacion!==undefined){app.cotizacionId=el.dataset.abrirCotizacion;app.view='chat';return cargar();}
  if(el.dataset.fast!==undefined){const k=el.dataset.fast;return ({catalogo:()=>elegirVista('productos'),cotizar:()=>formQuote(),nuevo_cliente:formCliente,credito:formCredito,modificar:formModificacion,descuento:formDescuento,pago:formPago,entrega:formEntrega})[k]?.();}
  if(el.dataset.pago!==undefined)return run(async()=>{await action('definir_pago',{id_cotizacion:app.cotizacionId,modalidad:el.dataset.pago,porcentaje_anticipo:el.dataset.pago==='ANTICIPO'?Number($('#anticipoPct')?.value):undefined});cerrarModal();});
  if(el.dataset.quickEntrega!==undefined)return run(async()=>{await action('proponer_entrega',{id_cotizacion:app.cotizacionId,datos:{modo:el.dataset.quickEntrega}});cerrarModal();});
  if(el.dataset.confirmarDireccion!==undefined)return run(()=>action('confirmar_direccion',{id_cotizacion:app.cotizacionId,id_direccion:$('#direccionSeleccionada')?.value}));
  if(el.dataset.confirmarVentana!==undefined)return run(()=>action('confirmar_ventana',{id_cotizacion:app.cotizacionId,desde:$('#ventanaDesde')?.value,hasta:$('#ventanaHasta')?.value}));
  if(el.dataset.aceptarEntrega!==undefined)return run(()=>action('aceptar_entrega',{id_cotizacion:app.cotizacionId,aceptar:true}));
  if(el.dataset.confirmar!==undefined)return run(()=>action('confirmar_pedido',{id_cotizacion:app.cotizacionId}));
  if(el.dataset.responderDesc!==undefined)return run(()=>action('responder_descuento',{id_solicitud:el.dataset.responderDesc,aceptar:el.dataset.acepta==='true'}));
  if(el.dataset.responderCredit!==undefined)return run(()=>action('responder_credito',{id_solicitud:el.dataset.responderCredit,aceptar:el.dataset.acepta==='true'}));
  if(el.dataset.staffDecision!==undefined)return run(async()=>{const rol=el.dataset.rol,c=el.closest('[data-staff-card]');const val=key=>c.querySelector(`[data-value="${key}"]`)?.value;const body={rol,id_solicitud:el.dataset.id,decision:el.dataset.staffDecision,comentario:val('comentario')||''};if(rol==='finanzas'){body.monto=Number(val('monto'));body.plazo_dias=Number(val('plazo'));}else body.porcentaje=Number(val('pct'));const r=await api('/api/gestion',{method:'POST',body});toast(r.resultado.mensaje);await cargarStaff(rol);await cargar({silencioso:true});});
});
async function iniciarAplicacion(){
  await cargar();
  // Tras entrar al caso desde el chat normal, enviar el mensaje que lo activó.
  if(ES_CASO_PC3 && app.datos){
    const pendiente=sessionStorage.getItem(PENDIENTE_MENSAJE_PC3);
    if(pendiente){
      sessionStorage.removeItem(PENDIENTE_MENSAJE_PC3);
      const input=$('#chatMessage');
      if(input){input.value=pendiente;await sendChat();}
    }
  }
}
iniciarAplicacion();

// Actualiza la maqueta localmente, sin llamadas continuas ni escrituras automáticas.
setInterval(()=>{if(app.view!=='ag_transporte'||!app.recorrido)return;const r=app.recorrido,g=r.guia_pendiente||r.guias?.findLast(x=>x.estado==='DESPACHADA')||r.guias?.at(-1),p=posicionDemo(g),pt=puntoDemo(p.porcentaje,g?.transporte?.ruta?.id);const marcador=document.querySelector('[data-posicion-demo]'),estado=document.querySelector('[data-estado-demo]');if(marcador)marcador.setAttribute('transform','translate('+pt.join(' ')+')');if(estado)estado.textContent=p.estado+(p.porcentaje===null?'':' · '+p.porcentaje+' %');},1000);
