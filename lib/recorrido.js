import {evaluarFacturacion} from './decision-factura.js';
import {elegirRutaDemo} from './transporte.js';
import {posicionDemo} from '../public/seguimiento-demo.js';
import {asignarFlota,consolidado,tripulacion,rutaProvisional,horarioRuta,elegirRuta,telemetria,INCIDENTES,leerVentana,PLANTA} from '../public/tms-modelo.js';
import {generarCodigoDoc} from '../public/wms-modelo.js';
import {opcionesVehiculo,opcionesTripulacion,paradasCamion,armarRuta,flotaDelDia,MIN_AYUDANTE} from '../public/tms-flujo.js';
import {relojActual} from './reloj-ctx.js';
import {ahoraLima} from '../public/produccion-plan.js';
import {interpretarAlmacen,borradorPicking,capacidadPicking,ubicacionDemo,nombresAlmacen,guiaPicking,incidenciasPicking} from './almacen-chat.js';
import {estadoAnticipo,centimos,soles,referenciaPago} from './pago-anticipado.js';
import {decidirSiguiente} from './orquestador.js';
// Recorrido posterior al pedido: almacén → despacho → entrega → factura → cuenta por cobrar → conciliación.
// Aquí NO hay IA ni SQL: cada paso valida con las reglas de postpedido.js, escribe en la bitácora y deja la decisión
// humana a quien corresponde (Jefatura Comercial aprueba el cambio de entrega; Finanzas resuelve discrepancias).
// El acceso a datos se inyecta (repo): en producción es PostgreSQL (recorrido-db.js) y en las pruebas, una copia en memoria.
// Todo es genérico: cualquier cliente, producto, cantidad, precio o descuento del pedido; nada está fijo para un caso.
import {falla} from './http.js';
import {fechaLimaHoy,sumarDias,fechaValida} from './rules.js';
import {esFeriadoPE,fechaSimuladaActiva} from './escenario.js';
import {ESTADOS_PEDIDO_APROBADO,validarPreparacion,validarDespacho,validarRecepcion,validarFactura,pendientePorFacturar,montoDocumento,conciliar} from './postpedido.js';
import {otifDoble} from './otif.js';
import {FLOTA,VENTANAS,cargaDe,vehiculoSugerido,validarCarga,rutaPara,planHorario,estibaDemo,ventanaValida,ventanaDePedido} from './transporte.js';

const dinero=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
const f10=f=>typeof f==='string'?f.slice(0,10):new Date(f).toISOString().slice(0,10);
const rellenar=n=>String(n).padStart(3,'0');
// Las reglas puras lanzan Error simple; aquí se convierten en una falla de negocio (400) con el mismo mensaje.
const regla=f=>{try{return f();}catch(e){if(e.status)throw e;falla(e.message);}};
export const AGENTES={almacen:'Agente de Almacén',comercial:'Agente Comercial',finanzas:'Agente de Finanzas',reglas:'Reglas ERP',cliente:'Cliente',jefatura:'Jefatura Comercial',calidad:'Calidad (QM)',transporte:'Agente de Transporte'};

// ---------- utilidades de líneas ----------
export function sumarLineas(filas){
  const m=new Map();
  for(const fila of filas||[])for(const l of fila.lineas||[])m.set(l.id_producto,(m.get(l.id_producto)||0)+Number(l.cajas));
  return [...m].map(([id_producto,cajas])=>({id_producto,cajas}));
}
const sumarLineasPlano=lineas=>lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas)}));
const totalCajas=lineas=>(lineas||[]).reduce((t,l)=>t+Number(l.cajas),0);
const porProducto=lineas=>new Map((lineas||[]).map(l=>[l.id_producto,Number(l.cajas)]));
function restar(a,b){const m=porProducto(b);return (a||[]).map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas)-(m.get(l.id_producto)||0)})).filter(l=>l.cajas>0);}
// Promesa → partes por fecha [{fecha,cajas}] para el OTIF.
export function partesDe(promesa){
  const m=new Map();
  for(const l of promesa?.lineas||[])m.set(f10(l.fecha),(m.get(f10(l.fecha))||0)+Number(l.cajas));
  return [...m].map(([fecha,cajas])=>({fecha,cajas})).sort((a,b)=>a.fecha.localeCompare(b.fecha));
}
function diaHabilDesde(iso){let f=iso;for(;;){const d=new Date(f+'T12:00:00Z').getUTCDay();if(d!==0&&d!==6&&!esFeriadoPE(f))return f;f=sumarDias(f,1);}}

// ---------- carga y bitácora ----------
async function cargar(repo,id){
  const pedido=await repo.pedido(id);
  if(!pedido)falla('Pedido no encontrado.',404);
  const d=await repo.datos(id);
  await destinoDelTramo(repo,pedido,d);
  return {pedido,d};
}
// Dirección y horario pueden ser distintos en cada entrega (fecha) acordada con el cliente.
// Se toma la entrega en curso (la siguiente aún no despachada) y, si tiene los suyos, reemplazan a los del pedido.
async function destinoDelTramo(repo,pedido,d){
  const partes=[...(pedido.entregas||[])].map(e=>({...e,fecha:f10(e.fecha)})).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  if(!partes.some(p=>p.id_direccion||p.ventana_desde))return;
  const pendiente=d.guias?.find(g=>g.estado==='EMITIDA');
  const hecho=totalCajas(sumarLineas((d.guias||[]).filter(g=>g!==pendiente&&g.estado!=='EMITIDA')));
  let acum=0,actual=partes.at(-1);
  for(const p of partes){acum+=Number(p.cajas);if(hecho<acum){actual=p;break;}}
  const misma=partes.filter(p=>p.fecha===actual.fecha);
  const idDir=misma.find(p=>p.id_direccion)?.id_direccion,ven=misma.find(p=>p.ventana_desde);
  pedido.cliente={...(pedido.cliente||{}),tramo_fecha:actual.fecha};
  if(idDir&&repo.direccion){const dir=await repo.direccion(idDir);if(dir)Object.assign(pedido.cliente,{direccion:dir.direccion,distrito:dir.distrito,lat:dir.lat,lng:dir.lng});}
  if(ven)Object.assign(pedido.cliente,{ventana_desde:ven.ventana_desde,ventana_hasta:ven.ventana_hasta});
}
// La promesa original sale de las entregas acordadas al confirmar el pedido. Se registra una sola vez y queda congelada.
function promesaOriginalVirtual(pedido){
  const lineas=(pedido.entregas||[]).map(e=>({id_producto:e.id_producto,cajas:Number(e.cajas),fecha:f10(e.fecha)}));
  if(!lineas.length)falla('El pedido no tiene entregas acordadas; no hay promesa que medir.');
  return {version:1,tipo:'ORIGINAL',lineas,vigente:true,motivo:'Entrega acordada al confirmar el pedido'};
}
export function promesasEfectivas(pedido,d){
  const original=d.promesas.find(p=>p.tipo==='ORIGINAL')||promesaOriginalVirtual(pedido);
  const vigente=d.promesas.filter(p=>p.vigente).sort((a,b)=>b.version-a.version)[0]||original;
  return {original,vigente};
}
async function asegurarPromesa(repo,pedido,d,hoy){
  if(d.promesas.some(p=>p.tipo==='ORIGINAL'))return;
  const v=promesaOriginalVirtual(pedido);
  const fila=await repo.insertar('promesas_entrega',{id_pedido:pedido.id_pedido,...v});
  d.promesas.push(fila);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Reglas',actor:'Reglas ERP',accion:'Promesa original registrada y congelada (v1)',detalle:{partes:partesDe(fila)}});
}
async function anotar(repo,pedido,d,hoy,{agente,rol,actor,accion,detalle={}}){
  const fila=await repo.insertar('bitacora_eventos',{id_pedido:pedido.id_pedido,agente,rol,actor,accion,detalle,fecha_sim:hoy});
  d.bitacora.push(fila);
  return fila;
}
const reloj=a=>a?.hoy||fechaLimaHoy();
const dmy=iso=>String(iso).slice(0,10).split('-').reverse().join('/');
// Las fechas de la simulación no retroceden: nada se registra en el pasado de la simulación (que en el caso PC4 es el día de la
// parada de la cerradora) y cada paso ocurre el mismo día o después del anterior (despacho ≤ recepción ≤ factura ≤ cobro).
function fechaNoPasada(fecha,hoy,que){
  if(fecha<hoy)falla(`La fecha de ${que} (${dmy(fecha)}) ya pasó: hoy, en la simulación, es ${dmy(hoy)}. Usa ${dmy(hoy)} o una fecha posterior.`);
}
function fechaNoAnterior(fecha,minima,que,deQue){
  if(fecha<minima)falla(`La fecha de ${que} (${dmy(fecha)}) no puede ser anterior a ${deQue} (${dmy(minima)}).`);
}

// ---------- almacén ----------
// Total preparado por producto: manda el último registro de almacén.
const guiasSalidas=d=>d.guias.filter(g=>g.estado!=='EMITIDA');
const guiaPendiente=d=>d.guias.find(g=>g.estado==='EMITIDA');
const embalajeActual=d=>{const p=d.preparaciones.at(-1);return p?d.bitacora.findLast(b=>b.detalle?.tipo==='EMBALAJE_CONFIRMADO'&&b.detalle.id_preparacion===p.id):null;};
const preparadoActual=d=>d.preparaciones.length?d.preparaciones[d.preparaciones.length-1].lineas:[];

export function sugerirReparto(pedido,preparado,vigente,produccion=[],hoy){
  const faltantes=restar(pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas})),preparado);
  if(!faltantes.length)return null;
  const partes=partesDe(vigente);
  const fecha1=partes.length?partes[0].fecha:hoy;
  const ids=new Set(faltantes.map(l=>l.id_producto));
  const disponibles=produccion.filter(p=>ids.has(p.id_producto)).map(p=>f10(p.fecha_disponibilidad)).sort();
  const dePlan=disponibles.at(-1);
  const fecha2=dePlan&&dePlan>fecha1?dePlan:diaHabilDesde(sumarDias(fecha1,1));
  const lineas=[
    ...(preparado||[]).filter(l=>l.cajas>0).map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas),fecha:fecha1})),
    ...faltantes.map(l=>({id_producto:l.id_producto,cajas:l.cajas,fecha:fecha2}))
  ];
  return {lineas,faltantes,fecha_primera:fecha1,fecha_faltante:fecha2};
}

// El almacén registra lo realmente preparado (total por producto). Sin cantidades, se toma el stock físico reservado al pedido.
// La ventana de entrega la decide el cliente: si ya la confirmó, Transporte no la cambia; si no, elige entre las ventanas por defecto.
function ventanaDelViaje(pedido,pedida){
  const delCliente=ventanaDePedido(pedido);
  if(delCliente&&pedida&&pedida!==delCliente)falla(`El cliente solo puede recibir entre ${delCliente.replace('–',' y ')}: Transporte no cambia esa ventana. Coordina otro horario con él por el Agente Comercial.`);
  const ventana=delCliente||pedida||VENTANAS[0];
  if(!ventanaValida(ventana))falla('Ventana horaria inválida.');
  return {ventana,delCliente:!!delCliente};
}
export async function prepararPedido(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!ESTADOS_PEDIDO_APROBADO.includes(pedido.estado))falla('El pedido no está aprobado; no puede entrar al almacén.');
  if(incidenciasPicking(d.bitacora).some(i=>i.estado==='PENDIENTE'))falla('Hay incidencias de picking pendientes de revisión del supervisor.');
  if(guiaPendiente(d))falla('Ya existe una guía emitida. No se puede modificar su preparación.');
  await asegurarPromesa(repo,pedido,d,hoy);
  // Lo que realmente puede estar preparado: lo ya despachado + el stock reservado que SIGUE liberado por Calidad y vigente
  // + la producción que Calidad ya liberó. La producción pendiente de liberación NO cuenta, ni siquiera si el almacén la dicta.
  const produccion=await repo.produccionAsignada(pedido.id_pedido);
  const capacidad=porProducto(sumarLineas([{lineas:sumarLineasPlano([
    ...sumarLineas(guiasSalidas(d)),...await repo.reservadoStock(pedido.id_pedido,hoy),...produccion.filter(p=>!repo.incorporarProduccion&&p.estado==='LIBERADA'&&(!fechaSimuladaActiva()||fechaProduccionLiberada(p,d)<=hoy))])}]));
  // Sin cantidades: se prepara toda la capacidad disponible. Con cantidades: manda lo que dicta quien opera el almacén (total por producto).
  let prep;
  if(Array.isArray(a.lineas)&&a.lineas.length){
    prep=a.lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas)}));
    for(const l of prep){
      const cap=capacidad.get(l.id_producto)||0;
      if(l.cajas>cap){
        const sinLiberar=produccion.filter(p=>p.id_producto===l.id_producto&&p.estado!=='LIBERADA').reduce((t,p)=>t+p.cajas,0);
        falla(`No se pueden preparar ${l.cajas} cajas de ${l.id_producto}: solo hay ${cap} disponibles (stock liberado por Calidad y producción ya liberada).${sinLiberar?` Hay ${sinLiberar} cajas de producción pendientes de liberación de Calidad.`:''}`);
      }
    }
  }else prep=[...capacidad].map(([id_producto,cajas])=>({id_producto,cajas}));
  const resultado=regla(()=>validarPreparacion(pedido.lineas,prep));
  const despachado=porProducto(sumarLineas(guiasSalidas(d)));
  for(const l of prep)if(l.cajas<(despachado.get(l.id_producto)||0))falla(`No se puede preparar menos de lo ya despachado de ${l.id_producto}.`);
  const fila=await repo.insertar('preparaciones',{id_pedido:pedido.id_pedido,lineas:prep,registrada_por:a.actor||'Almacén (demo)'});
  d.preparaciones.push(fila);
  if(['REGISTRADO','PROGRAMADO_CONDICIONAL'].includes(pedido.estado)){await repo.setEstadoPedido(pedido.id_pedido,'EN_PREPARACION');pedido.estado='EN_PREPARACION';}
  const totalPedido=totalCajas(pedido.lineas),totalPrep=totalCajas(prep);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:a.actor||'Almacén (demo)',accion:`Preparó ${totalPrep} de ${totalPedido} cajas`,detalle:{preparado:prep}});
  const tramoAcordado=coincideTramo(pedido,d,prep,hoy);
  let sugerencia=null;
  if(!resultado.completo&&!tramoAcordado){
    const {vigente}=promesasEfectivas(pedido,d);
    sugerencia=sugerirReparto(pedido,prep,vigente,await repo.produccionAsignada(pedido.id_pedido),hoy);
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Reglas',actor:'Reglas ERP',accion:`Detectó un faltante de ${resultado.faltante_total} cajas frente a lo prometido`,detalle:{faltantes:resultado.lineas.filter(l=>l.faltante>0)}});
  }
  // El agente propone solo mientras rija la promesa original; una vez renegociada, el resto pendiente ya está acordado.
  let solicitud=null;
  if(a.auto_proponer&&sugerencia&&promesasEfectivas(pedido,d).vigente.tipo==='ORIGINAL'&&!d.solicitudes.some(abierta))
    solicitud=await proponerCambioEntrega(repo,{id_pedido:pedido.id_pedido,hoy});
  if(tramoAcordado&&!resultado.completo)await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:a.actor||'Almacén (demo)',accion:'Preparación del tramo acordado; las cajas restantes tienen entrega posterior autorizada.',detalle:{tipo:'TRAMO_ACORDADO',fecha:objetivoTramo(pedido,d,hoy).fecha,lineas:prep}});
  return {preparacion:fila,...resultado,tramo_acordado:tramoAcordado,propuesta_sugerida:sugerencia,solicitud};
}

// ---------- Calidad (QM): liberación de la producción asignada ----------
// La producción de un pedido nace CONDICIONAL. Solo una persona de Calidad puede liberarla, y nunca antes de la fecha en que
// la orden queda disponible. Sin liberación, esas cajas no cuentan para preparar ni se pueden despachar.
export async function liberarProduccion(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  const asignadas=await repo.produccionAsignada(pedido.id_pedido);
  const pendientes=asignadas.filter(p=>p.estado!=='LIBERADA'&&p.cajas>0);
  // Compatibilidad con sesiones antiguas: la incorporación se hace por una acción explícita, no al consultar.
  const previas=repo.incorporarProduccion?asignadas.filter(p=>p.estado==='LIBERADA'&&fechaProduccionLiberada(p,d)<=hoy):[];
  if(!pendientes.length){
    if(!previas.length)falla('No hay producción pendiente de liberación o incorporación. Si ya fue liberada, verifica su fecha de disponibilidad.');
    const movimientos=[];
    for(const p of previas)movimientos.push(await repo.incorporarProduccion(pedido.id_pedido,p,fechaProduccionLiberada(p,d)));
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.calidad,rol:'Calidad',actor:'Calidad (demo)',accion:'Incorporó producción previamente liberada al inventario reservado',detalle:{tipo:'PRODUCCION_A_STOCK',movimientos}});
    return {liberadas:[],movimientos,fecha:hoy};
  }
  const disponible=pendientes.map(p=>f10(p.fecha_disponibilidad)).sort().at(-1);
  const fecha=a.fecha?f10(a.fecha):(disponible<hoy?hoy:disponible); // sin fecha: el día en que queda disponible (o hoy, si ya pasó)
  if(!fechaValida(fecha))falla('Fecha de liberación inválida.');
  fechaNoPasada(fecha,hoy,'liberación');
  if((fechaSimuladaActiva()||repo.incorporarProduccion)&&fecha>hoy)falla('Avanza la fecha de simulación al '+dmy(fecha)+' antes de registrar la liberación de Calidad.');
  for(const p of pendientes)if(fecha<f10(p.fecha_disponibilidad))falla(`La producción de ${p.id_producto} estará disponible el ${f10(p.fecha_disponibilidad)}; Calidad no puede liberarla antes.`);
  const actor=a.actor||'Calidad (demo)';
  await repo.liberarProduccion(pedido.id_pedido,pendientes.map(p=>p.id_asignacion));
  const filas=[];
  for(const p of pendientes)filas.push(await repo.insertar('liberaciones_calidad',{id_pedido:pedido.id_pedido,id_plan:p.id_plan,id_producto:p.id_producto,cajas:p.cajas,fecha,responsable:actor}));
  const movimientos=[];
  if(repo.incorporarProduccion){
    for(const p of pendientes)movimientos.push(await repo.incorporarProduccion(pedido.id_pedido,p,fecha));
    for(const p of previas)movimientos.push(await repo.incorporarProduccion(pedido.id_pedido,p,fechaProduccionLiberada(p,d)));
  }
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.calidad,rol:'Calidad',actor,accion:`Liberó ${totalCajas(pendientes)} cajas de producción el ${fecha}`,detalle:{liberaciones:filas.map(f=>({id_producto:f.id_producto,cajas:f.cajas,id_plan:f.id_plan,fecha})),movimientos}});
  return {liberadas:filas,movimientos,fecha};
}

// ---------- cambio de entrega (el agente propone; cliente y una persona deciden) ----------
const abierta=s=>['PENDIENTE_JEFATURA','APROBADA_JEFATURA'].includes(s.estado);

export async function proponerCambioEntrega(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  await asegurarPromesa(repo,pedido,d,hoy);
  if(d.solicitudes.some(abierta))falla('Ya hay una solicitud de cambio de entrega en curso.');
  let lineas=a.lineas;
  if(!Array.isArray(lineas)||!lineas.length){
    if(!d.preparaciones.length)falla('Primero el almacén debe registrar la preparación del pedido.');
    const {vigente}=promesasEfectivas(pedido,d);
    const s=sugerirReparto(pedido,preparadoActual(d),vigente,await repo.produccionAsignada(pedido.id_pedido),hoy);
    if(!s)falla('No hay faltante: no hace falta cambiar la entrega.');
    lineas=s.lineas;
  }
  lineas=lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas),fecha:f10(l.fecha)}));
  // El nuevo reparto debe cubrir exactamente lo pedido, con fechas válidas y no pasadas.
  const pedidoPorProducto=porProducto(pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas})));
  const nuevo=porProducto(sumarLineas([{lineas}]));
  for(const l of lineas){
    if(!Number.isInteger(l.cajas)||l.cajas<=0)falla('Las cajas de cada entrega deben ser un entero positivo.');
    if(!fechaValida(l.fecha)||l.fecha<hoy)falla('Cada entrega necesita una fecha válida que no sea anterior a hoy.');
    if(!pedidoPorProducto.has(l.id_producto))falla(`El producto ${l.id_producto} no está en el pedido.`);
  }
  for(const [id,cajas] of pedidoPorProducto)if((nuevo.get(id)||0)!==cajas)falla(`El nuevo reparto debe cubrir las ${cajas} cajas de ${id}.`);
  const motivo=(a.motivo||'Entrega parcial por faltante en almacén').toString().slice(0,300);
  const fila=await repo.insertar('solicitudes_cambio_entrega',{id_pedido:pedido.id_pedido,propuesta:{lineas},motivo,estado:'PENDIENTE_JEFATURA',aceptada_cliente:false});
  d.solicitudes.push(fila);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.comercial,rol:'Agente',actor:'Agente comercial (reglas)',accion:'Propuso una entrega parcial y la escaló a Jefatura Comercial',detalle:{propuesta:lineas,motivo}});
  return fila;
}

async function aplicarSiCompleta(repo,pedido,d,solicitud,hoy){
  if(solicitud.estado!=='APROBADA_JEFATURA'||!solicitud.aceptada_cliente)return null;
  const version=Math.max(0,...d.promesas.map(p=>p.version))+1;
  for(const p of d.promesas.filter(p=>p.vigente)){await repo.actualizar('promesas_entrega',p.id,{vigente:false});p.vigente=false;}
  const promesa=await repo.insertar('promesas_entrega',{id_pedido:pedido.id_pedido,version,tipo:'RENEGOCIADA',lineas:solicitud.propuesta.lineas,vigente:true,motivo:solicitud.motivo});
  d.promesas.push(promesa);
  const s=await repo.actualizar('solicitudes_cambio_entrega',solicitud.id,{estado:'APLICADA'});
  Object.assign(solicitud,s);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Reglas',actor:'Reglas ERP',accion:`Promesa original congelada (v1) y promesa renegociada vigente (v${version})`,detalle:{partes:partesDe(promesa)}});
  return promesa;
}
const buscarSolicitud=(d,id)=>{const s=d.solicitudes.find(x=>x.id===id);if(!s)falla('Solicitud de cambio de entrega no encontrada.',404);return s;};

export async function responderClienteCambio(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),s=buscarSolicitud(d,a.id_solicitud);
  if(!abierta(s)||s.aceptada_cliente)falla('Esta solicitud ya fue respondida.');
  if(a.aceptar){
    Object.assign(s,await repo.actualizar('solicitudes_cambio_entrega',s.id,{aceptada_cliente:true}));
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.cliente,rol:'Cliente',actor:a.actor||'Cliente',accion:'Aceptó la nueva entrega',detalle:{propuesta:s.propuesta.lineas}});
    await aplicarSiCompleta(repo,pedido,d,s,hoy);
  }else{
    Object.assign(s,await repo.actualizar('solicitudes_cambio_entrega',s.id,{estado:'RECHAZADA_CLIENTE',decidido_en:new Date().toISOString()}));
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.cliente,rol:'Cliente',actor:a.actor||'Cliente',accion:'Rechazó la nueva entrega',detalle:{}});
  }
  return s;
}

// R5: el cambio solo se aplica con aceptación del cliente Y aprobación de una persona.
export async function decidirCambioEntrega(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),s=buscarSolicitud(d,a.id_solicitud);
  if(!['APROBAR','RECHAZAR'].includes(a.decision))falla('Decisión inválida.');
  if(s.estado!=='PENDIENTE_JEFATURA')falla('Esta solicitud ya fue procesada.');
  const comentario=String(a.comentario||'').trim().slice(0,300);
  if(a.decision==='RECHAZAR'&&!comentario)falla('Indica el motivo del rechazo para informar al cliente.');
  const actor=a.actor||'Jefatura Comercial (demo)';
  const cambios=a.decision==='APROBAR'?{estado:'APROBADA_JEFATURA',comentario,responsable:actor,decidido_en:new Date().toISOString()}
    :{estado:'RECHAZADA_JEFATURA',comentario,responsable:actor,decidido_en:new Date().toISOString()};
  Object.assign(s,await repo.actualizar('solicitudes_cambio_entrega',s.id,cambios));
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.jefatura,rol:'Jefatura Comercial',actor,accion:a.decision==='APROBAR'?'Aprobó el cambio de entrega':'Rechazó el cambio de entrega',detalle:{comentario}});
  await aplicarSiCompleta(repo,pedido,d,s,hoy);
  return s;
}

// ---------- despacho y entrega ----------
function fechaPendiente(partes,hecho){
  let acum=0;
  for(const p of partes){acum+=p.cajas;if(hecho<acum)return p.fecha;}
  return partes.at(-1)?.fecha;
}
async function estadoPedidoTras(repo,pedido,estado){await repo.setEstadoPedido(pedido.id_pedido,estado);pedido.estado=estado;}

// R1 y R2: sin pedido aprobado no se despacha, y nunca más de lo preparado que aún no salió.
export async function despachar(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!estadoAnticipo(pedido,d).liberado)falla('Finanzas debe validar el adelanto acordado antes de la salida.');
  await asegurarPromesa(repo,pedido,d,hoy);
  const preparado=preparadoActual(d),despachado=sumarLineas(guiasSalidas(d));
  const lineas=Array.isArray(a.lineas)&&a.lineas.length?a.lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas)})):restar(preparado,despachado);
  if(!lineas.length)falla('No hay cajas preparadas pendientes de despacho.');
  regla(()=>validarDespacho({estadoPedido:pedido.estado,preparado,despachado,solicitud:lineas}));
  const {vigente}=promesasEfectivas(pedido,d);
  // Sin fecha: la que corresponde a la promesa; si ya pasó, el despacho sale hoy (y el OTIF lo mide como tardío). Con fecha: nunca en el pasado.
  const prometida=fechaPendiente(partesDe(vigente),totalCajas(despachado))||hoy;
  const fecha=a.fecha?f10(a.fecha):(prometida<hoy?hoy:prometida);
  if(!fechaValida(fecha))falla('Fecha de despacho inválida.');
  fechaNoPasada(fecha,hoy,'despacho');
  const ultimaGuia=guiasSalidas(d).map(g=>f10(g.fecha)).sort().at(-1);
  if(ultimaGuia)fechaNoAnterior(fecha,ultimaGuia,'despacho','la guía anterior');
  // Lo que excede el stock reservado sale de producción: debe estar liberada por Calidad y ya disponible en la fecha del despacho.
  const enStock=porProducto(await repo.reservadoStock(pedido.id_pedido,fecha)),produccion=await repo.produccionAsignada(pedido.id_pedido);
  for(const l of lineas){
    const deProduccion=l.cajas-Math.min(l.cajas,enStock.get(l.id_producto)||0);
    if(deProduccion<=0)continue;
    const liberadas=produccion.filter(p=>p.id_producto===l.id_producto&&p.estado==='LIBERADA');
    const faltaLiberar=deProduccion-liberadas.reduce((t,p)=>t+p.cajas,0);
    if(faltaLiberar>0)falla(`No se pueden despachar ${deProduccion} cajas de producción de ${l.id_producto}: Calidad aún no libera ${faltaLiberar}.`);
    const desde=liberadas.map(p=>fechaProduccionLiberada(p,d)).sort().at(-1);
    if(desde&&fecha<desde)falla(`No se puede despachar producción de ${l.id_producto} antes del ${desde}, fecha en que queda disponible.`);
  }
  // Transporte acepta la carga que el almacén dejó lista: verifica peso y volumen contra el vehículo y fija ruta y ventana horaria.
  const carga=cargaDe(lineas);
  const tms=a.transporte_tms;
  const vehiculo=tms?{id:tms.vehiculo,tipo:tms.vehiculo_tipo,conductor:tms.conductor}:a.vehiculo?FLOTA.find(v=>v.id===a.vehiculo):vehiculoSugerido(carga);
  if(!vehiculo)falla(a.vehiculo?'Vehículo no encontrado en la flota.':'La carga excede la capacidad de toda la flota: despacha en varias salidas.');
  if(!tms)regla(()=>validarCarga(carga,vehiculo));
  const {ventana,delCliente}=ventanaDelViaje(pedido,a.ventana);
  const destino=[pedido.cliente?.direccion,pedido.cliente?.distrito].filter(Boolean).join(', ');
  const transporte=tms?{salida_sim:ahoraTMS(a)}:{vehiculo:vehiculo.id,vehiculo_tipo:vehiculo.tipo,conductor:vehiculo.conductor,ventana,...carga,ruta:rutaPara(destino)};
  const pendiente=tms?d.guias.find(x=>x.id===a.id_guia&&x.estado==='EMITIDA'):guiaPendiente(d);
  if(pendiente&&a.id_guia!==pendiente.id)falla('Confirma la salida de la guía emitida.');
  const numero=pendiente?pendiente.numero:'GR-'+rellenar(d.guias.length+1);
  const guia=pendiente?await repo.actualizar('guias_remision',pendiente.id,{estado:'DESPACHADA',transporte:{...pendiente.transporte,...transporte,ruta:pendiente.transporte?.ruta||transporte.ruta,salida_registrada:true,salida_registrada_en:new Date().toISOString()}}):await repo.insertar('guias_remision',{id_pedido:pedido.id_pedido,numero,fecha,lineas,estado:'DESPACHADA',transporte:{...transporte,salida_registrada_en:new Date().toISOString()}});
  if(!pendiente)d.guias.push(guia);
  // Efecto en el inventario: lo despachado sale del stock físico (y se libera su reserva).
  await repo.descontarStock?.(pedido.id_pedido,lineas,fecha);
  const completo=totalCajas(despachado)+totalCajas(lineas)>=totalCajas(pedido.lineas);
  await estadoPedidoTras(repo,pedido,completo?'DESPACHADO':'DESPACHO_PARCIAL');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:a.actor||'Transporte (demo)',accion:`Aceptó la carga y despachó ${totalCajas(lineas)} cajas con la guía ${numero} (${vehiculo.tipo})`,detalle:{guia:numero,fecha,lineas,transporte,inventario:'descontado del stock físico'}});
  return guia;
}

// Una guía despachada no acredita aceptación. No inventar nombre ni hora.
export function errorConstancia(a){
 const nombre=String(a.recibido_por||'').trim(),hora=String(a.hora||'').trim();
 const n=nombre.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(typeof a.recibido_por!=='string'||nombre.length<3||nombre.length>80||!/\p{L}{2}/u.test(nombre)||/^(?:a las?|las?|nadie|ninguno|sin (?:nombre|receptor|firma|aceptacion|constancia)|no (?:se|recibio|hay|tengo|acepto)(?:\s.*)?|desconocido|pendiente|n\/a|na|s\/n|por confirmar|cliente|receptor|almacen)[.!]?$/.test(n))
   return 'Falta la aceptación del cliente (quién recibió). No se puede facturar sin prueba de entrega.';
 if(typeof a.hora!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora))return 'Falta la hora real de recepción (HH:MM). No se puede facturar sin prueba de entrega.';
 return null;
}
const rechazosPOD=d=>d.bitacora.filter(e=>['POD_BLOQUEADO','FACTURA_BLOQUEADA'].includes(e.detalle?.tipo)).map(e=>({id:e.id,fecha:e.fecha_sim,creado_en:e.creado_en,actor:e.actor,...e.detalle,resuelto:d.bitacora.some(v=>v.detalle?.tipo==='POD_ACEPTADO'&&(!e.detalle.id_guia||e.detalle.id_guia===v.detalle.id_guia)&&d.bitacora.indexOf(v)>d.bitacora.indexOf(e))}));
async function bloquearPOD(repo,pedido,d,a,g,mensaje,tipo='POD_BLOQUEADO'){
 const evento=await anotar(repo,pedido,d,reloj(a),{agente:tipo==='FACTURA_BLOQUEADA'?AGENTES.finanzas:AGENTES.transporte,rol:tipo==='FACTURA_BLOQUEADA'?'Finanzas':'Transporte',actor:tipo==='FACTURA_BLOQUEADA'?'Finanzas (demo)':'Conductor (demo)',accion:mensaje+' Escalar a responsable de Transporte.',detalle:{tipo,id_guia:g?.id||null,guia:g?.numero||null,mensaje,requiere_persona:true}});
 return {bloqueado:true,mensaje,id_evento:evento.id,recepcion:null,factura:null,cuenta_por_cobrar:null};
}
function decisionFactura(pedido,d,hoy){
 return evaluarFacturacion({pedido,recepciones:d.recepciones,guias:d.guias,facturas:d.facturas,cubiertas:d.bitacora.filter(e=>e.detalle?.tipo==='ANTICIPO_APLICADO'&&!e.detalle.id_factura).flatMap(e=>e.detalle.lineas||[]),promesa:promesasEfectivas(pedido,d).vigente.lineas,hoy});
}
async function registrarDecisionFactura(repo,pedido,d,hoy,decision,tipo,actor){
 return anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor,accion:decision.estado+': '+decision.motivo,detalle:{tipo,decision,requiere_persona:true}});
}
// Impacto financiero de autorizar la factura de lo aceptado y aún no facturado (punto 4 del formato de S13):
// importe, la cuenta por cobrar que nacería y cuándo entra el dinero. No registra nada.
function impactoFactura(pedido,d,hoy){
 const pend=pendientePorFacturar(sumarLineas(d.recepciones),lineasCubiertas(d));
 if(!pend.length)return null;
 const m=montoDocumento(valorizar(pedido,pend)),credito=pedido.forma_pago==='CREDITO',dias=Number(pedido.plazo_credito_dias||pedido.cliente?.plazo_credito_dias||30);
 return {cajas:pend.reduce((t,l)=>t+l.cajas,0),subtotal:m.subtotal,igv:m.igv,total:m.total,cxc:credito?m.total:0,vencimiento:credito?sumarDias(hoy,dias):hoy,
   caja:credito?`Entra al cobrar: abonos hasta el ${sumarDias(hoy,dias)} (crédito ${dias} días). No mueve caja hoy.`:'Al contado: el chofer cobró en la entrega; entra a caja al confirmar el pago.'};
}
export async function intentarFacturar(repo,a){
 const {pedido,d}=await cargar(repo,a.id_pedido);
 if(a.requiere_autorizacion){
  const decision=decisionFactura(pedido,d,reloj(a));
  const puede=decision.estado==='PUEDE_FACTURARSE'&&a.autoriza===true;
  const ev=await registrarDecisionFactura(repo,pedido,d,reloj(a),decision,puede?'FACTURA_AUTORIZADA':'REVISION_FACTURA','Responsable de Finanzas (demo)');
  if(!puede)return {bloqueado:true,mensaje:decision.motivo+(decision.estado==='PUEDE_FACTURARSE'?' Falta autorización explícita.':''),decision,id_evento:ev.id};
  return facturar(repo,{...a,actor:'Responsable de Finanzas (demo)'});
 }
 if(!d.recepciones.length){
  const g=d.guias.find(x=>x.estado==='DESPACHADA');
  return bloquearPOD(repo,pedido,d,a,g,'Falta la aceptación del cliente. No se puede facturar sin prueba de entrega.','FACTURA_BLOQUEADA');
 }
 return facturar(repo,a);
}

export async function confirmarRecepcion(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  const guia=d.guias.find(g=>g.id===a.id_guia);
  if(!guia)falla('Guía de remisión no encontrada.',404);
  if(guia.estado==='EMITIDA')falla('Primero confirma la salida del vehículo. Una guía emitida no acredita el traslado.');
  const recibidoGuia=sumarLineas(d.recepciones.filter(r=>r.id_guia===guia.id));
  const lineas=Array.isArray(a.lineas)&&a.lineas.length?a.lineas.map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas)})):restar(guia.lineas,recibidoGuia);
  if(!lineas.length)falla('Esta guía ya fue recibida por completo.');
  regla(()=>validarRecepcion({despachado:guia.lineas,entregado:recibidoGuia,recepcion:lineas}));
  const fecha=a.fecha?f10(a.fecha):f10(guia.fecha);
  if(!fechaValida(fecha))falla('Fecha de recepción inválida.');
  fechaNoAnterior(fecha,f10(guia.fecha),'recepción','la fecha de despacho de la guía');
  // Constancia de entrega (POD): una hora estimada no acredita la entrega; se registra quién recibe y a qué hora.
  const recibidoPor=String(a.recibido_por||'').trim(),hora=String(a.hora||'').trim();
  const error=errorConstancia(a);if(error)falla(error+(error.startsWith('Falta la aceptación')?' Indica quién recibe la entrega.':' Indica la hora real de la entrega con el formato HH:MM.'));
  const rec=await repo.insertar('recepciones',{id_pedido:pedido.id_pedido,id_guia:guia.id,fecha,lineas,constancia:{recibido_por:recibidoPor,hora}});
  d.recepciones.push(rec);
  if(!restar(guia.lineas,sumarLineas(d.recepciones.filter(r=>r.id_guia===guia.id))).length){await repo.actualizar('guias_remision',guia.id,{estado:'ENTREGADA'});guia.estado='ENTREGADA';}
  const entregadoTotal=totalCajas(sumarLineas(d.recepciones));
  await estadoPedidoTras(repo,pedido,entregadoTotal>=totalCajas(pedido.lineas)?'ENTREGADO':'ENTREGADO_PARCIAL');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.cliente,rol:'Cliente',actor:a.actor||'Cliente (demo)',accion:`Confirmó la recepción de ${totalCajas(lineas)} cajas (${guia.numero}); recibió ${recibidoPor} a las ${hora}`,detalle:{tipo:'POD_ACEPTADO',id_guia:guia.id,id_recepcion:rec.id,guia:guia.numero,fecha,lineas,constancia:{recibido_por:recibidoPor,hora}}});
  const o=calcularOtif(pedido,d);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Reglas',actor:'Reglas ERP',accion:`OTIF actualizado: original ${o.original.estado}, renegociado ${o.renegociada.estado}`,detalle:{original:o.original.estado,renegociada:o.renegociada.estado,fill_rate_primera_pct:o.original.fill_rate_primera_pct}});
  return rec;
}
function calcularOtif(pedido,d){
  const {original,vigente}=promesasEfectivas(pedido,d);
  const entregas=d.recepciones.map(r=>({fecha:f10(r.fecha),cajas:totalCajas(r.lineas)})).filter(e=>e.cajas>0);
  return otifDoble({partes:partesDe(original)},{partes:partesDe(vigente)},entregas);
}

// ---------- finanzas ----------
const precios=pedido=>new Map(pedido.lineas.map(l=>[l.id_producto,{precio_unitario:Number(l.precio_unitario),descuento_pct:Number(l.descuento_pct||0)}]));
const valorizar=(pedido,lineas)=>{const p=precios(pedido);return lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas,...p.get(l.id_producto)}));};

// R3: solo se factura lo ya entregado y aún no facturado. Cada factura nace de una entrega real.
// Una factura de anticipo no certifica cajas entregadas. La aplicación sin factura adicional
// queda registrada con las líneas físicas en un evento inmutable.
const lineasCubiertas=d=>sumarLineas([...d.facturas,...d.bitacora.filter(e=>e.detalle?.tipo==='ANTICIPO_APLICADO'&&!e.detalle.id_factura).map(e=>({lineas:e.detalle.lineas||[]}))]);
const totalFacturado=d=>soles(d.facturas.reduce((s,f)=>s+centimos(f.total),0));
const importeEntregado=(pedido,d)=>{const e=sumarLineas(d.recepciones);return e.length?montoDocumento(valorizar(pedido,e)):null;};
const aplicarEvento=async(repo,pedido,d,hoy,detalle)=>anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:'Agente de Finanzas (automático)',accion:'Aplicó el anticipo a la entrega registrada',detalle:{tipo:'ANTICIPO_APLICADO',...detalle}});
export async function registrarAnticipo(repo,a){
 const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),fin=estadoAnticipo(pedido,d);
 const ref=regla(()=>referenciaPago(a.referencia)),monto=Number(a.monto);
 if(!Number.isFinite(monto)||monto<=0||Math.abs(monto-soles(centimos(monto)))>1e-8)falla('El abono debe ser positivo y tener como máximo dos decimales.');
 const anterior=fin.anticipos.find(x=>x.referencia===ref);
 if(anterior){
  if(centimos(anterior.monto)!==centimos(monto))falla('La referencia ya está registrada con otro importe.');
  return {factura:d.facturas.find(f=>f.id===anterior.id_factura),cuenta_por_cobrar:d.cxc.find(c=>c.id_factura===anterior.id_factura),duplicado:true};
 }
 if(d.bitacora.some(e=>e.detalle?.referencia===ref))falla('Esta referencia de pago ya está registrada.');
 if(pedido.forma_pago!=='ANTICIPO'||!ESTADOS_PEDIDO_APROBADO.includes(pedido.estado))falla('El pedido no tiene una condición de anticipo pendiente.');
 if(guiasSalidas(d).length||d.recepciones.length)falla('Ya hubo salida: registra el cobro de la factura correspondiente; no un anticipo.');
 if(centimos(monto)>centimos(fin.pendiente))falla('El abono supera el adelanto acordado pendiente.');
 // El abono se valida en Finanzas (demo). Los documentos y el abono se guardan en la misma transacción.
 const fecha=hoy,numero='FAC-'+rellenar(d.facturas.length+1);
 const base=soles(Math.round(centimos(monto)/1.18)),igv=soles(centimos(monto)-centimos(base));
 const factura=await repo.insertar('facturas',{id_pedido:pedido.id_pedido,numero,fecha,lineas:[],subtotal:base,igv,total:monto,estado:'EMITIDA'});
 d.facturas.push(factura);
 const cxc=await repo.insertar('cuentas_por_cobrar',{id_pedido:pedido.id_pedido,id_factura:factura.id,monto,vencimiento:fecha,saldo:0,estado:'COBRADA'});
 d.cxc.push(cxc);
 const cobro=await repo.insertar('cobros',{id_pedido:pedido.id_pedido,id_cxc:cxc.id,monto,fecha,medio:'SIMULADO:'+ref});d.cobros.push(cobro);
 await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Tesorería (demo)',actor:'Finanzas (demo)',accion:'Validó abono '+ref+' y emitió '+numero+' por S/ '+monto.toFixed(2),detalle:{tipo:'ANTICIPO_VALIDADO',referencia:ref,monto,id_factura:factura.id,id_cobro:cobro.id,fecha}});
 return {factura,cuenta_por_cobrar:cxc,cobro,duplicado:false};
}

export async function facturar(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  const entregado=sumarLineas(d.recepciones),facturado=lineasCubiertas(d);
  const pendiente=pendientePorFacturar(entregado,facturado);
  if(!pendiente.length)falla('No hay cajas entregadas pendientes de facturar.');
  regla(()=>validarFactura({entregado,facturado,solicitud:pendiente}));
  let monto=regla(()=>montoDocumento(valorizar(pedido,pendiente)));
  const fin=estadoAnticipo(pedido,d),conAnticipo=fin.validado>0;
  const valorAcum=conAnticipo?importeEntregado(pedido,d):null;
  const previo=totalFacturado(d);
  const aplicadoPrev=d.bitacora.filter(e=>e.detalle?.tipo==='ANTICIPO_APLICADO').reduce((t,e)=>t+centimos(e.detalle.aplicado),0);
  const aplicado=conAnticipo?soles(Math.max(0,Math.min(centimos(fin.validado),centimos(valorAcum.total))-aplicadoPrev)):0;
  const bruto=monto.total;
  if(conAnticipo){
    const neto=Math.max(0,centimos(valorAcum.total)-centimos(previo));
    if(neto>0){const basePrev=d.facturas.reduce((t,f)=>t+centimos(f.subtotal),0);const base=Math.max(0,Math.min(neto,centimos(valorAcum.subtotal)-basePrev));monto={...monto,total:soles(neto),subtotal:soles(base),igv:soles(neto-base)};}
    else monto={...monto,total:0,subtotal:0,igv:0};
  }
  const fecha=a.fecha?f10(a.fecha):d.recepciones.map(r=>f10(r.fecha)).sort().at(-1)||hoy;
  if(!fechaValida(fecha))falla('Fecha de factura inválida.');
  const ultimaRecepcion=d.recepciones.map(r=>f10(r.fecha)).sort().at(-1);
  if(ultimaRecepcion)fechaNoAnterior(fecha,ultimaRecepcion,'factura','la última entrega recibida');
  if(conAnticipo&&monto.total===0){
    await aplicarEvento(repo,pedido,d,hoy,{lineas:pendiente,aplicado,bruto,id_factura:null,anticipos:fin.anticipos.map(e=>e.id_factura)});
    if(totalCajas(lineasCubiertas(d))>=totalCajas(pedido.lineas))await estadoPedidoTras(repo,pedido,d.cxc.every(c=>Number(c.saldo)===0)?'COBRADO':'FACTURADO');
    return {factura:null,cuenta_por_cobrar:null,anticipo_aplicado:aplicado};
  }
  const numero='FAC-'+rellenar(d.facturas.length+1);
  const factura=await repo.insertar('facturas',{id_pedido:pedido.id_pedido,numero,fecha,lineas:monto.lineas,subtotal:monto.subtotal,igv:monto.igv,total:monto.total,estado:'EMITIDA'});
  d.facturas.push(factura);
  const vencimiento=pedido.forma_pago==='CREDITO'?sumarDias(fecha,Number(pedido.plazo_credito_dias||30)):fecha;
  const cxc=await repo.insertar('cuentas_por_cobrar',{id_pedido:pedido.id_pedido,id_factura:factura.id,monto:monto.total,vencimiento,saldo:monto.total,estado:'PENDIENTE'});
  d.cxc.push(cxc);
  // Abono del excedente de crédito (pagado antes de confirmar): se aplica a la cuenta por cobrar. No toca la deuda de crédito.
  const abonoTotal=centimos(pedido.abono_excedente||0),abonoUsado=d.cobros.filter(c=>String(c.medio||'').startsWith('ABONO_EXCEDENTE')).reduce((t,c)=>t+centimos(c.monto),0);
  const abonoAplicar=Math.min(Math.max(0,abonoTotal-abonoUsado),centimos(cxc.saldo));
  if(abonoAplicar>0){
    const cobro=await repo.insertar('cobros',{id_pedido:pedido.id_pedido,id_cxc:cxc.id,monto:soles(abonoAplicar),fecha,medio:'ABONO_EXCEDENTE'});d.cobros.push(cobro);
    const saldo=soles(centimos(cxc.saldo)-abonoAplicar);
    Object.assign(cxc,await repo.actualizar('cuentas_por_cobrar',cxc.id,{saldo,estado:saldo===0?'COBRADA':'PARCIAL'}));
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:'Agente de Finanzas (automático)',accion:`Aplicó el abono previo de S/ ${soles(abonoAplicar).toFixed(2)} a ${numero}; saldo S/ ${saldo.toFixed(2)}`,detalle:{tipo:'ABONO_APLICADO',id_cxc:cxc.id,monto:soles(abonoAplicar),saldo}});
  }
  if(conAnticipo)await aplicarEvento(repo,pedido,d,hoy,{lineas:pendiente,aplicado,bruto,id_factura:factura.id,anticipos:fin.anticipos.map(e=>e.id_factura)});
  if(totalCajas(lineasCubiertas(d))>=totalCajas(pedido.lineas))await estadoPedidoTras(repo,pedido,'FACTURADO');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:a.actor||'Finanzas (demo)',accion:`Emitió la factura ${numero} por S/ ${monto.total.toFixed(2)} (${totalCajas(pendiente)} cajas entregadas)`,detalle:{tipo:'FACTURA_EMITIDA',ahora_sim:ahoraTMS(a).slice(0,19),id_factura:factura.id,id_pedido:pedido.id_pedido,numero,total:monto.total,subtotal:monto.subtotal,igv:monto.igv,vencimiento,recepciones:d.recepciones.filter(r=>!d.bitacora.some(e=>e.detalle?.tipo==='FACTURA_EMITIDA'&&e.detalle.recepciones?.some(p=>p.id_recepcion===r.id))).map(r=>({id_recepcion:r.id,id_guia:r.id_guia,guia:d.guias.find(g=>g.id===r.id_guia)?.numero,fecha:r.fecha}))}});
  return {factura,cuenta_por_cobrar:cxc,anticipo_aplicado:aplicado};
}

export async function proyectarCobro(repo,a){
 const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),c=d.cxc.find(x=>x.id===a.id_cxc);
 if(!c||Number(c.saldo)<=0)falla('No hay saldo pendiente en esta cuenta.');
 const fecha=f10(a.fecha||'');if(!fechaValida(fecha)||fecha<hoy)falla('Indica una fecha prevista válida, igual o posterior a hoy.');
 const ev=await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:'Responsable de Finanzas (demo)',accion:'Actualizó previsión de caja sin registrar un cobro',detalle:{tipo:'PROYECCION_COBRO',id_cxc:c.id,fecha_prevista:fecha,saldo:Number(c.saldo)}});
 return {fecha_prevista:fecha,id_evento:ev.id,saldo:Number(c.saldo)};
}
export async function registrarCobro(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  const cxc=d.cxc.find(c=>c.id===a.id_cxc);
  if(!cxc)falla('Cuenta por cobrar no encontrada.',404);
  if(!Number.isFinite(Number(a.monto))||Math.abs(Number(a.monto)-dinero(a.monto))>1e-8)falla('El monto debe tener como máximo dos decimales.');
  const monto=dinero(a.monto);
  const ref=a.referencia==null?null:regla(()=>referenciaPago(a.referencia));
  if(ref){const previo=d.bitacora.find(e=>e.detalle?.referencia===ref);if(previo){if(previo.detalle.tipo==='COBRO_VALIDADO'&&previo.detalle.id_cxc===cxc.id&&centimos(previo.detalle.monto)===centimos(monto))return {cobro:d.cobros.find(x=>x.id===previo.detalle.id_cobro),cuenta_por_cobrar:cxc,duplicado:true};falla('La referencia ya corresponde a otra operación.');}}
  if(!Number.isFinite(monto)||monto<=0)falla('El monto del cobro debe ser mayor que cero.');
  if(monto>dinero(cxc.saldo)+1e-9)falla(`El cobro (S/ ${monto.toFixed(2)}) supera el saldo pendiente (S/ ${dinero(cxc.saldo).toFixed(2)}).`);
  const fechaFactura=f10(d.facturas.find(x=>x.id===cxc.id_factura)?.fecha||hoy);
  const fecha=a.fecha?f10(a.fecha):(hoy<fechaFactura?fechaFactura:hoy); // sin fecha: hoy, o el día de la factura si ésta es posterior
  if(!fechaValida(fecha))falla('Fecha de cobro inválida.');
  fechaNoAnterior(fecha,fechaFactura,'cobro','la factura');
  const cobro=await repo.insertar('cobros',{id_pedido:pedido.id_pedido,id_cxc:cxc.id,monto,fecha,medio:ref?'SIMULADO:'+ref:a.medio||'SIMULADO'});
  d.cobros.push(cobro);
  const saldo=dinero(Number(cxc.saldo)-monto);
  Object.assign(cxc,await repo.actualizar('cuentas_por_cobrar',cxc.id,{saldo,estado:saldo===0?'COBRADA':'PARCIAL'}));
  // Efecto en saldos: lo cobrado a crédito libera la deuda vigente del cliente (se había comprometido al confirmar el pedido).
  if(pedido.forma_pago==='CREDITO')await repo.ajustarDeuda?.(pedido.id_cliente,-monto);
  if(d.cxc.every(c=>dinero(c.saldo)===0)&&totalCajas(lineasCubiertas(d))>=totalCajas(pedido.lineas))await estadoPedidoTras(repo,pedido,'COBRADO');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:a.actor||'Finanzas (demo)',accion:`Registró un cobro de S/ ${monto.toFixed(2)}; saldo S/ ${saldo.toFixed(2)}`,detalle:{tipo:'COBRO_VALIDADO',monto,saldo,referencia:ref,id_cxc:cxc.id,id_cobro:cobro.id}});
  return {cobro,cuenta_por_cobrar:cxc};
}

// API financiera: referencia obligatoria y evidencia persistente del rechazo.
// No lanzar después de escribir: conRepo revertiría también la bitácora.
export async function validarAbonoConEvidencia(repo,a){
 const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
 const cxc=d.cxc.find(c=>c.id===a.id_cxc);
 if(!cxc)falla('Cuenta por cobrar no encontrada.',404);
 let ref;
 try{ref=referenciaPago(a.referencia);}catch(e){
   const detalle={tipo:'COBRO_RECHAZADO',motivo:'REFERENCIA_INVALIDA',id_cxc:cxc.id,monto:Number.isFinite(Number(a.monto))?Number(a.monto):null,requiere_persona:true};
   const evento=await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Tesorería (demo)',actor:'Finanzas (demo)',accion:'Abono bloqueado: falta una referencia válida. No se modificó la cuenta por cobrar.',detalle});
   return {bloqueado:true,mensaje:'Abono bloqueado: indica una referencia de operación válida. El saldo permanece intacto.',id_evento:evento.id,cuenta_por_cobrar:cxc};
 }
 // El registro de un abono válido y el saldo se actualizan atómicamente.
 return registrarCobro(repo,{...a,referencia:ref});
}

// R4: conciliación pedido–guía–factura. Lo aún por entregar solo se tolera si una persona aprobó la promesa vigente.
function pendienteAutorizado(pedido,d){
  const {vigente}=promesasEfectivas(pedido,d);
  const ultima=d.recepciones.map(r=>f10(r.fecha)).sort().at(-1)||null;
  const programado=sumarLineas([{lineas:(vigente.lineas||[]).filter(l=>!ultima||f10(l.fecha)>ultima)}]);
  const falta=porProducto(restar(pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas})),sumarLineas(d.recepciones)));
  return programado.map(l=>({id_producto:l.id_producto,cajas:Math.min(l.cajas,falta.get(l.id_producto)||0)})).filter(l=>l.cajas>0);
}
function calcularConciliacion(pedido,d){
  const pend=pendienteAutorizado(pedido,d);
  const pedidoLineas=pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas}));
  let montoPendiente=pend.length?montoDocumento(valorizar(pedido,pend)).total:0;
  const fin=estadoAnticipo(pedido,d);
  if(fin.validado>0){const valor=importeEntregado(pedido,d)?.total||0;montoPendiente=soles(Math.max(0,centimos(montoPendiente)-Math.max(0,centimos(fin.validado)-centimos(valor))));}
  return conciliar({
    pedido:pedidoLineas,guias:sumarLineas(guiasSalidas(d)),entregas:sumarLineas(d.recepciones),facturas:lineasCubiertas(d),pendienteAutorizado:pend,
    montos:{pedido:montoDocumento(valorizar(pedido,pedidoLineas)).total,facturado:dinero(d.facturas.reduce((t,f)=>t+Number(f.total),0)),pendiente_autorizado:montoPendiente,n_facturas:d.facturas.length}
  });
}
export async function conciliarPedido(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!d.facturas.length)return {estado:'SIN_FACTURAS',mensaje:'Aún no hay facturas que conciliar.',lineas:[],discrepancias:[],requiere_persona:false};
  if(estadoAnticipo(pedido,d).validado>0&&!d.recepciones.length)return {estado:'ANTICIPO_PENDIENTE_APLICAR',mensaje:'Anticipo registrado; aún falta entrega física. No hay discrepancia.',lineas:[],discrepancias:[],requiere_persona:false};
  const r=regla(()=>calcularConciliacion(pedido,d));
  const fila=await repo.insertar('conciliaciones',{id_pedido:pedido.id_pedido,estado:r.estado,detalle:r});
  d.conciliaciones.push(fila);
  if(r.estado==='CONCILIADO')await estadoPedidoTras(repo,pedido,'CONCILIADO');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:a.actor||'Finanzas (demo)',
    accion:r.requiere_persona?'Conciliación con discrepancia: requiere decisión de una persona':`Conciliación pedido–guía–factura: ${r.estado}`,detalle:{estado:r.estado,discrepancias:r.discrepancias}});
  return {...r,id:fila.id};
}

// ---------- seguimiento (lo que ve la pantalla) ----------
export async function seguimiento(repo,id_pedido,a={}){
  const {pedido,d}=await cargar(repo,id_pedido);
  const {original,vigente}=promesasEfectivas(pedido,d);
  const pedidoLineas=pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:l.cajas}));
  const tPedido=totalCajas(pedidoLineas),tPrep=totalCajas(preparadoActual(d)),tDesp=totalCajas(sumarLineas(guiasSalidas(d))),tEnt=totalCajas(sumarLineas(d.recepciones)),tFac=totalCajas(lineasCubiertas(d));
  const sol=d.solicitudes.at(-1)||null;
  const tramo=objetivoTramo(pedido,d,reloj(a));
  const parcialPactada=partesDe(vigente).length>1&&(coincideTramo(pedido,d,preparadoActual(d),reloj(a))||tPrep===tDesp&&tDesp>0);
  const estadoCambio=!sol?(parcialPactada?{estado:'NO_APLICA',detalle:'Entrega parcial ya acordada por el cliente; no requiere una nueva aprobación.'}:d.preparaciones.length&&tPrep<tPedido?{estado:'PENDIENTE',detalle:'Se requiere una entrega parcial: la propone el agente y la aprueba Jefatura Comercial.'}:{estado:'NO_APLICA',detalle:'Sin cambios de entrega.'})
    :sol.estado==='APLICADA'?{estado:'COMPLETADO',detalle:'Aceptado por el cliente y aprobado por Jefatura Comercial.'}
    :sol.estado==='PENDIENTE_JEFATURA'?{estado:'EN_PROCESO',detalle:sol.aceptada_cliente?'El cliente aceptó. Falta la aprobación de Jefatura Comercial.':'Pendiente de Jefatura Comercial y de la aceptación del cliente.'}
    :sol.estado==='APROBADA_JEFATURA'?{estado:'EN_PROCESO',detalle:'Aprobado por Jefatura Comercial. Falta la aceptación del cliente.'}
    :{estado:'BLOQUEADO',detalle:sol.estado==='RECHAZADA_CLIENTE'?'El cliente rechazó la nueva entrega.':'Jefatura Comercial rechazó el cambio.'};
  const conc=d.conciliaciones.at(-1)||null;
  const saldo=dinero(d.cxc.reduce((t,c)=>t+Number(c.saldo),0));
  const avance=(hecho,total)=>hecho<=0?'PENDIENTE':hecho>=total?'COMPLETADO':'EN_PROCESO';
  const pasos=[
    {clave:'pedido',titulo:'Pedido aprobado',responsable:AGENTES.comercial,estado:'COMPLETADO',detalle:`${tPedido} cajas`},
    {clave:'preparacion',titulo:'Preparación en almacén',responsable:AGENTES.almacen,estado:avance(d.preparaciones.length?tPrep:0,tPedido),
      detalle:d.preparaciones.length?`${tPrep} de ${tPedido} cajas preparadas`:'Sin preparar',alerta:d.preparaciones.length&&tPrep<tPedido?`${tPrep} de ${tPedido} cajas preparadas`:null},
    {clave:'cambio_entrega',titulo:'Aprobación del cambio de entrega',responsable:AGENTES.jefatura,...estadoCambio},
    {clave:'despacho',titulo:'Despacho con guía de remisión',responsable:AGENTES.transporte,estado:avance(tDesp,tPedido),detalle:guiasSalidas(d).map(g=>`${g.numero}: ${totalCajas(g.lineas)} cajas el ${f10(g.fecha)}`).join(' · ')||'Sin despachar'},
    {clave:'entrega',titulo:'Entrega al cliente (transporte)',responsable:'Transporte y cliente',estado:avance(tEnt,tPedido),detalle:`${tEnt} de ${tPedido} cajas recibidas`},
    {clave:'factura',titulo:'Factura',responsable:AGENTES.finanzas,estado:avance(tFac,tPedido),detalle:d.facturas.map(f=>`${f.numero}: S/ ${Number(f.total).toFixed(2)}`).join(' · ')||'Sin facturar'},
    {clave:'cobro',titulo:'Cuenta por cobrar y cobro',responsable:AGENTES.finanzas,estado:!d.cxc.length?'PENDIENTE':saldo===0&&tFac>=tPedido?'COMPLETADO':'EN_PROCESO',detalle:d.cxc.length?`Saldo por cobrar S/ ${saldo.toFixed(2)}`:'Sin cuentas por cobrar'},
    {clave:'conciliacion',titulo:'Conciliación pedido–guía–factura',responsable:AGENTES.finanzas,estado:!conc?'PENDIENTE':conc.estado==='CONCILIADO'?'COMPLETADO':conc.estado==='DISCREPANCIA'?'BLOQUEADO':'EN_PROCESO',detalle:conc?conc.estado:'Sin conciliar'}
  ];
  // Detalle por producto para las pantallas (lo pedido, preparado, despachado, entregado y facturado de cada leche).
  const mp=lineas=>porProducto(sumarLineas([{lineas}])),mPrep=mp(preparadoActual(d)),mDesp=mp(sumarLineas(guiasSalidas(d))),mEnt=mp(sumarLineas(d.recepciones)),mFac=mp(lineasCubiertas(d));
  const lineas=pedido.lineas.map(l=>({id_producto:l.id_producto,pedido:l.cajas,precio_unitario:l.precio_unitario,descuento_pct:l.descuento_pct,
    preparado:mPrep.get(l.id_producto)||0,despachado:mDesp.get(l.id_producto)||0,entregado:mEnt.get(l.id_producto)||0,facturado:mFac.get(l.id_producto)||0}));
  // Carga que el almacén dejó lista y Transporte aún no despacha (peso, volumen y vehículo sugerido), y lotes asignados para el picking.
  const listas=restar(preparadoActual(d),sumarLineas(guiasSalidas(d)));
  const cargaPendiente=listas.length?{lineas:listas,...cargaDe(listas),vehiculo_sugerido:vehiculoSugerido(cargaDe(listas))?.id||null}:null;
  const lotes=repo.lotesReservados?await repo.lotesReservados(pedido.id_pedido,reloj(a)):[];
  const produccion=(await repo.produccionAsignada(pedido.id_pedido)).map(p=>({id_asignacion:p.id_asignacion,id_plan:p.id_plan,id_producto:p.id_producto,cajas:Number(p.cajas),estado:p.estado,fecha_disponibilidad:f10(p.fecha_disponibilidad),fecha_liberacion:p.estado==='LIBERADA'?fechaProduccionLiberada(p,d):null}));
  const resultado = {
    hoy:reloj(a),tramo_picking:tramo,parcial_pactada:parcialPactada,cliente:pedido.cliente||null,flota:FLOTA,ventanas:VENTANAS,carga_pendiente:cargaPendiente,lotes,pedido:{id_pedido:pedido.id_pedido,estado:pedido.estado,total:Number(pedido.total),forma_pago:pedido.forma_pago,cajas:tPedido},lineas,produccion,
    cifras:{pedido:tPedido,preparado:tPrep,despachado:tDesp,entregado:tEnt,facturado:tFac,saldo_por_cobrar:saldo},
    promesa_original:{version:original.version,partes:partesDe(original)},promesa_vigente:{version:vigente.version,tipo:vigente.tipo,partes:partesDe(vigente)},
    embalaje:embalajeActual(d)?.detalle||null,guia_pendiente:guiaPendiente(d)||null,
    otif:calcularOtif(pedido,d),pasos,solicitud:sol,guias:d.guias,recepciones:d.recepciones,facturas:d.facturas,cuentas_por_cobrar:d.cxc,cobros:d.cobros,
    conciliacion:conc?{...conc.detalle,id:conc.id}:null,bitacora:d.bitacora
  };
  resultado.decision_factura=decisionFactura(pedido,d,reloj(a));
  resultado.decision_factura.hora_consulta=ahoraTMS(a).slice(0,16);
  resultado.decision_factura.impacto=impactoFactura(pedido,d,reloj(a));
  // TMS interactivo: flota, tripulación y rutas mientras la carga embalada espera planificación.
  try{resultado.tms_plan=datosTMS(pedido,d,reloj(a));}catch{resultado.tms_plan=null;}
  resultado.consultado_en=new Date().toISOString();
  resultado.liberaciones=d.liberaciones||[];
  resultado.incorporacion_pendiente=!!repo.incorporarProduccion&&produccion.some(p=>p.estado==='LIBERADA'&&p.fecha_liberacion<=resultado.hoy);
  resultado.inventario=repo.lotesInventario?(await repo.lotesInventario(pedido.id_pedido)).map(l=>({...l,ubicacion_demo:l.posicion||ubicacionDemo(l.id_lote)})):null;
  resultado.lotes=resultado.lotes.map(l=>({...l,ubicacion_demo:l.posicion||ubicacionDemo(l.id_lote)}));
  resultado.incidencias_picking=incidenciasPicking(resultado.bitacora);
  resultado.incidencias_pod=rechazosPOD(d);
  resultado.version_agente=typeof process!=='undefined'?process.env.VERCEL_GIT_COMMIT_SHA||null:null;
  const fin=estadoAnticipo(pedido,d);
  resultado.finanzas={...fin,anticipos:fin.anticipos.map(x=>({id_factura:x.id_factura,monto:x.monto,fecha:x.fecha})),facturado:totalFacturado(d),cobrado:soles(d.cobros.reduce((t,c)=>t+centimos(c.monto),0)),por_facturar:soles(Math.max(0,centimos(pedido.total)-centimos(totalFacturado(d)))),aplicaciones:d.bitacora.filter(e=>e.detalle?.tipo==='ANTICIPO_APLICADO').map(e=>e.detalle)};
  resultado.finanzas.proyeccion_cobros=d.cxc.filter(c=>Number(c.saldo)>0).map(c=>({id_cxc:c.id,saldo:Number(c.saldo),fecha_prevista:d.bitacora.findLast(e=>e.detalle?.tipo==='PROYECCION_COBRO'&&e.detalle.id_cxc===c.id)?.detalle.fecha_prevista||c.vencimiento}));
  resultado.finanzas.abonos_bloqueados=d.bitacora.filter(e=>e.detalle?.tipo==='COBRO_RECHAZADO').map(e=>({id:e.id,fecha:e.fecha_sim,monto:e.detalle.monto,id_cxc:e.detalle.id_cxc,motivo:e.detalle.motivo,resuelto:d.bitacora.some(v=>v.detalle?.tipo==='COBRO_VALIDADO'&&v.detalle.id_cxc===e.detalle.id_cxc&&d.bitacora.indexOf(v)>d.bitacora.indexOf(e))}));
  resultado.reloj_simulado=!!fechaSimuladaActiva();
  resultado.picking_borrador=borradorPicking(resultado);
  resultado.picking_guia=guiaPicking(resultado,resultado.picking_borrador);
  return {...resultado,orquestacion:decidirSiguiente(resultado)};
}

 
// Chat de almacén: lectura de datos y registro transaccional del avance. Solo el cierre confirmado libera preparación.
export async function chatAlmacen(repo,a){
  const rec=await seguimiento(repo,a.id_pedido,a);
  const m=String(a.mensaje||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  if(/^(?:confirmar preparacion y embalaje|ya termine de recoger y embalar|ya termine el picking y embalaje|ya embale todo)[.!]?$/.test(m))return finalizarAlmacen(repo,a);
  const ids=rec.lineas.map(l=>l.id_producto), t=interpretarAlmacen(a.mensaje,ids,a.producto_contexto||rec.picking_guia.producto||(ids.length===1?ids[0]:null));
  const nombre=id=>nombresAlmacen[id]||id;
  const contestar=(mensaje,extra={})=>({mensaje,producto_contexto:t.producto||rec.picking_guia.producto||null,...extra});
  const borrador=borradorPicking(rec);
  const objetivo=id=>rec.tramo_picking.lineas.find(l=>l.id_producto===id)?.cajas??rec.lineas.find(l=>l.id_producto===id).pedido;
  const tramoListo=b=>b.every(l=>l.reportado&&l.cajas===objetivo(l.id_producto))&&b.some(l=>l.cajas>rec.lineas.find(x=>x.id_producto===l.id_producto).despachado);
  const resumen=()=>borrador.map(l=>nombre(l.id_producto)+': '+l.cajas+'/'+rec.lineas.find(x=>x.id_producto===l.id_producto).pedido+' cajas'+(l.reportado?' (reportadas)':' (por verificar)')).join('\n');
  if(t.tipo==='consulta_cierre_parcial'){
    const faltantes=borrador.reduce((total,l)=>total+Math.max(0,rec.lineas.find(x=>x.id_producto===l.id_producto).pedido-l.cajas),0);
    if(faltantes===0)return contestar('El avance reportado ya cubre el pedido. Verifica físicamente todas las cajas antes de confirmar preparación y embalaje.');
    return contestar('No puedo cerrar el picking como completo: faltan '+faltantes+' cajas según lo reportado. Puedes seguir buscando y actualizar el total físico. Si ya verificaste el faltante y deseas cerrar solo lo encontrado, escribe «Confirmar picking parcial». Eso registra la preparación parcial y genera una propuesta para Comercial/Jefatura; el cambio de entrega aún requiere su aprobación.',{producto_contexto:t.producto||rec.picking_guia.producto});
  }
  if(t.tipo==='consulta_incidencias'){
    const lista=rec.incidencias_picking.filter(i=>!t.producto||i.producto===t.producto);
    return contestar(lista.length?lista.map(i=>nombre(i.producto)+' · '+i.estado+' · '+i.descripcion).join('\n'):'No hay incidencias registradas para esa consulta. No cambié el pedido.');
  }
  if(t.tipo==='ayuda')return contestar(t.mensaje);
  if(t.tipo==='sin_adicional'){
    const actual=borrador.find(l=>l.id_producto===t.producto);
    return contestar('Entendido: no encontraste cajas adicionales de '+nombre(t.producto)+'. Mantengo el total ya reportado ('+actual.cajas+' de '+rec.lineas.find(l=>l.id_producto===t.producto).pedido+'); no lo cambiaré a cero. Si esa cifra no es el total físico, indica el total acumulado correcto.',{producto_contexto:t.producto});
  }
  if(t.tipo==='incidencia'){
    if(!ESTADOS_PEDIDO_APROBADO.includes(rec.pedido.estado))return contestar('Este pedido no está habilitado para registrar incidencias de picking.');
    if(rec.guia_pendiente||rec.cifras.despachado>=rec.cifras.pedido)return contestar('El picking ya tiene guía emitida o terminó su despacho. Coordina una incidencia posterior con Transporte o el supervisor.');
    const descripcion=t.descripcion||'Incidencia de almacén reportada por el operario.';
    const duplicada=rec.incidencias_picking.find(i=>i.producto===t.producto&&i.descripcion===descripcion&&i.estado==='PENDIENTE');
    if(duplicada)return contestar('La misma incidencia ya está pendiente de revisión. No la duplicaré.');
    await repo.insertar('bitacora_eventos',{id_pedido:a.id_pedido,agente:AGENTES.almacen,rol:'Almacén',actor:'Operario (demo)',accion:'Registró incidencia de picking para '+nombre(t.producto),detalle:{tipo:'PICKING_INCIDENCIA',producto:t.producto,descripcion},fecha_sim:rec.hoy});
    return contestar('Incidencia registrada en la bitácora para '+nombre(t.producto)+'. No cambié las cantidades reportadas ni tomaré stock de otro pedido. El orquestador asignó la revisión al supervisor de Almacén/Calidad. Puedes seguir verificando cantidades; antes de cerrar, el supervisor debe registrar su revisión.',{producto_contexto:t.producto});
  }
  if(t.tipo==='ubicacion'){
    const lotes=rec.lotes.filter(l=>(!t.producto||l.id_producto===t.producto)&&l.calidad==='LIBERADO'&&l.fecha_vencimiento>rec.hoy);
    const datos=lotes.map(l=>nombre(l.id_producto)+' · '+(l.ubicacion_demo||'sin posición simulada')+' · '+l.id_lote+' · '+l.cajas+' cajas reservadas · vence '+l.fecha_vencimiento);
    const produccion=rec.produccion.filter(p=>(!t.producto||p.id_producto===t.producto)&&p.estado==='LIBERADA');
    for(const p of produccion)datos.push(nombre(p.id_producto)+' · '+p.id_plan+' · '+p.cajas+' cajas de producción liberada; '+(p.fecha_liberacion<=rec.hoy?'incorporación/ubicación pendiente':'disponible desde '+dmy(p.fecha_liberacion)));
    return contestar(datos.length?'Lotes reservados vigentes, en orden FEFO por producto:\n'+datos.join('\n'):'No hay lotes reservados liberados y vigentes para esa consulta. Revisa Calidad o producción asignada.');
  }
  if(t.tipo==='alternativas'){
    const lotes=repo.lotesAlternativos?await repo.lotesAlternativos(a.id_pedido,t.producto,rec.hoy):[];
    return contestar(lotes.length?'Encontré alternativas libres, ordenadas por vencimiento:\n'+lotes.map(l=>l.id_lote+' · '+(l.posicion||ubicacionDemo(l.id_lote)||'sin posición simulada')+' · '+l.libres+' cajas libres · vence '+l.fecha_vencimiento).join('\n')+'\nLa consulta no cambia reservas. Solicita reasignación al supervisor antes de recoger.':'No encontré otro lote libre, liberado y vigente. No tomaré stock de otro pedido; revisa producción o reporta el faltante al cierre.');
  }
  if(t.tipo==='resumen')return contestar('Pedido de '+rec.cifras.pedido+' cajas.\n'+resumen()+'\n'+rec.picking_guia.texto+(t.cierre?'\nCuando hayas recogido y embalado todo, pulsa «Confirmar preparación y embalaje» o escribe «Ya terminé de recoger y embalar». Si hay faltantes, avisa antes.':''),{producto_contexto:rec.picking_guia.producto});
  if(!ESTADOS_PEDIDO_APROBADO.includes(rec.pedido.estado))return contestar('Este pedido no está habilitado para una nueva preparación.');
  const ultimo=[...(rec.bitacora||[])].reverse().find(e=>e.detalle?.tipo==='PICKING_BORRADOR'||e.detalle?.tipo==='PICKING_CERRADO'||Array.isArray(e.detalle?.preparado));
  const activo=ultimo?.detalle?.tipo==='PICKING_BORRADOR';
  if(['cantidad','cantidades','restantes'].includes(t.tipo)){
    if(rec.carga_pendiente)return contestar('Ya hay una preparación confirmada pendiente de despacho. Coordina con el supervisor antes de cambiarla.');
    if(rec.cifras.despachado>=rec.cifras.pedido)return contestar('Este pedido ya fue despachado por completo. No registraré cajas adicionales.');
    let items=t.items||[{producto:t.producto,cajas:t.cajas,cero_explicito:/\btotal\b/.test(m)}];
    let contextoTramo=false;
    if(t.tipo==='cantidad'&&!/\b(?:total|acumulad[oa]s?|incluy\w*|ya despachad\w*)\b/.test(m)){
      const i=items[0],l=rec.lineas.find(x=>x.id_producto===i.producto),pendiente=objetivo(i.producto)-l.despachado;
      const explicito=/\b(?:este tramo|esta entrega|segundo tramo|segunda entrega|tramo actual|entrega actual|hoy)\b/.test(m);
      if(l.despachado>0&&pendiente>0&&i.cajas>0&&(i.cajas<=pendiente||explicito)){
        if(i.cajas>pendiente)return contestar('Este tramo admite '+pendiente+' cajas nuevas. No cambié el registro.',{producto_contexto:i.producto});
        if(i.cajas>=l.despachado&&!explicito)return contestar('¿Son '+i.cajas+' cajas de este tramo o el total acumulado? Ya despachaste '+l.despachado+'. Escribe «'+i.cajas+' cajas de '+nombre(i.producto)+' de este tramo» o «total '+i.cajas+' cajas de '+nombre(i.producto)+'». No cambié el registro.',{producto_contexto:i.producto});
        items=[{...i,cajas:l.despachado+i.cajas}];contextoTramo=true;
      }
    }
    if(t.tipo!=='restantes'){
      const ambiguo=items.find(i=>i.cajas===0&&!i.cero_explicito&&borrador.find(l=>l.id_producto===i.producto).cajas>0);
      if(ambiguo){
        const actual=borrador.find(l=>l.id_producto===ambiguo.producto);
        return contestar('Ya tengo '+actual.cajas+' cajas reportadas de '+nombre(ambiguo.producto)+'. ¿Confirmas que 0 es el total físico acumulado, o que no encontraste adicionales? Responde «total 0 cajas de '+nombre(ambiguo.producto)+'» o «0 adicionales». No cambié el registro. Si reportaste varios productos, vuelve a indicar sus totales después de aclarar.',{producto_contexto:ambiguo.producto});
      }
    }
    if(t.tipo==='restantes'){
      const actual=borrador.find(l=>l.id_producto===t.producto);
      const pedido=rec.lineas.find(l=>l.id_producto===t.producto).pedido;
      if(actual.cajas===pedido)return contestar('Ese producto ya está completo: '+pedido+' cajas registradas. '+rec.picking_guia.texto,{producto_contexto:rec.picking_guia.producto});
      const meta=objetivo(t.producto);
      if(actual.cajas===meta&&actual.reportado)return contestar('El tramo actual ya está reportado. No sumé cajas otra vez. '+rec.picking_guia.texto);
      if((!actual.reportado&&actual.cajas!==rec.lineas.find(l=>l.id_producto===t.producto).despachado)||t.cajas!==meta-actual.cajas||t.cajas<=0)return contestar('Tengo '+actual.cajas+' cajas reportadas. ¿Cuál es el total físico que tienes ahora?');
      items=[{producto:t.producto,cajas:meta}];
    }
    for(const item of items){
      const linea=rec.lineas.find(l=>l.id_producto===item.producto),cap=capacidadPicking(rec,item.producto);
      if(item.cajas<linea.despachado||item.cajas>cap)return contestar('No registré ningún cambio: '+nombre(item.producto)+' admite entre '+linea.despachado+' y '+cap+' cajas acumuladas según reservas vigentes y Calidad.');
    }
    const nuevas=borrador.map(l=>{const i=items.find(x=>x.producto===l.id_producto);return i?{...l,cajas:i.cajas,reportado:true}:l;});
    const detalle=items.map(i=>{const l=rec.lineas.find(x=>x.id_producto===i.producto);return nombre(i.producto)+': '+i.cajas+' de '+l.pedido+' cajas acumuladas'+(l.despachado>0?' ('+(i.cajas-l.despachado)+' de este tramo; '+l.despachado+' ya despachadas)':'');}).join('; ');
    await repo.insertar('bitacora_eventos',{id_pedido:a.id_pedido,agente:AGENTES.almacen,rol:'Almacén',actor:'Operario (demo)',accion:'Reportó '+detalle+' (picking en curso)',detalle:{tipo:'PICKING_BORRADOR',lineas:nuevas,producto:items.at(-1).producto,modo_reporte:contextoTramo?'TRAMO_ACTUAL':'ACUMULADO'},fecha_sim:rec.hoy});
    const guia=guiaPicking(rec,nuevas);
    if(tramoListo(nuevas))return contestar('Registrado: '+detalle+'. El tramo acordado para '+dmy(rec.tramo_picking.fecha)+' está completo. '+(nuevas.reduce((n,l)=>n+l.cajas,0)<rec.cifras.pedido?'El resto corresponde a entregas posteriores ya pactadas. ':'')+'Confirma preparación y embalaje.',{producto_contexto:guia.producto});
    const faltantes=items.filter(i=>i.cajas<objetivo(i.producto));
    let aviso='';
    if(faltantes.length){
      for(const f of faltantes){
        const alternativos=repo.lotesAlternativos?await repo.lotesAlternativos(a.id_pedido,f.producto,rec.hoy):[];
        const cantidad=objetivo(f.producto)-f.cajas;
        const cap=capacidadPicking(rec,f.producto);
        const propias=Math.max(0,cap-f.cajas);
        aviso+='\nFaltan por recoger '+cantidad+' cajas de '+nombre(f.producto)+'. '+(propias>0?'Hay '+Math.min(propias,cantidad)+' cajas adicionales asignadas al pedido. '+guia.texto:alternativos.length?'Encontré '+alternativos.map(l=>l.id_lote+' ('+l.libres+' libres)').join(', ')+'. Requiere reasignación antes de recoger.':'No hay otro lote libre, liberado y vigente. Verifica el lote asignado o reporta la incidencia.');
      }
    }
    const foco=faltantes[0]?.producto||guia.producto;
    return contestar('Registrado: '+detalle+'.'+aviso+'\n'+(faltantes.length?'Puedes indicar las cajas restantes o continuar con otro producto.':guia.texto),{producto_contexto:foco});
  }
  if(t.tipo==='cerrar'){
    if(rec.incidencias_picking.some(i=>i.estado==='PENDIENTE'))return contestar('Hay incidencias pendientes de revisión. El supervisor debe revisarlas en el panel de Almacén antes de cerrar el picking. No se modificó la preparación.');
    if(!activo)return contestar('No hay un picking en curso para cerrar. Registra primero las cantidades físicas por producto.');
    if(borrador.some(l=>!l.reportado))return contestar('Todavía faltan productos por verificar:\n'+resumen()+'\nSi no encontraste cajas, registra 0 (o el acumulado ya despachado).');
    if(!t.parcial&&!tramoListo(borrador)&&borrador.some(l=>l.cajas<rec.lineas.find(x=>x.id_producto===l.id_producto).pedido))return contestar('Aún faltan cajas. No cerraré el picking completo ni generaré una propuesta de cambio por error.\n'+resumen()+'\nSi verificaste el faltante y deseas escalar una entrega parcial, escribe «Confirmar picking parcial».');
    if(borrador.some(l=>l.cajas>capacidadPicking(rec,l.id_producto)))return contestar('Cambió la disponibilidad de un lote o de Calidad. Revisa las cantidades antes de cerrar.');
    if(!borrador.some(l=>l.cajas>rec.lineas.find(x=>x.id_producto===l.id_producto).despachado))return contestar('No hay cajas nuevas para despacho. Reporta la incidencia al supervisor; no se genera una guía.');
    const resultado=await prepararPedido(repo,{id_pedido:a.id_pedido,hoy:rec.hoy,lineas:borrador.map(l=>({id_producto:l.id_producto,cajas:l.cajas})),auto_proponer:true,actor:'Operario (demo)'});
    await repo.insertar('bitacora_eventos',{id_pedido:a.id_pedido,agente:AGENTES.almacen,rol:'Almacén',actor:'Operario (demo)',accion:'Confirmó cierre del picking',detalle:{tipo:'PICKING_CERRADO',completo:resultado.completo},fecha_sim:rec.hoy});
    return contestar(resultado.tramo_acordado&&!resultado.completo?'Picking del tramo acordado confirmado. No hace falta renegociar; verifica el embalaje y continúa con la guía.':resultado.completo?'Picking confirmado. Sebastián, revisa el embalaje y utiliza la acción principal «Confirmar preparación y embalaje» para continuar.':'Picking parcial confirmado: faltan '+resultado.faltante_total+' cajas. '+(resultado.solicitud?'Se registró una propuesta de cambio para Comercial y Jefatura.':'Revisa la promesa de entrega vigente.')+' No se da por autorizado un cambio de entrega.');
  }
  return contestar('No entendí la operación.');
}


// Fase EF3: embalaje, planificación, guía previa a salida y seguimiento. Datos académicos.
export async function confirmarEmbalaje(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!ESTADOS_PEDIDO_APROBADO.includes(pedido.estado))falla('Pedido no habilitado para embalaje.');
  const lineas=restar(preparadoActual(d),sumarLineas(guiasSalidas(d)));
  if(!lineas.length)falla('Primero confirma el picking de cajas pendientes.');
  const existente=embalajeActual(d);if(existente)return existente.detalle;
  if(a.conforme!==true)falla('Confirma la revisión física del embalaje.');
  const detalle={tipo:'EMBALAJE_CONFIRMADO',id_preparacion:d.preparaciones.at(-1).id,lineas,cajas:totalCajas(lineas),operario:'Sebastián (demo)'};
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Sebastián (demo)',accion:'Confirmó embalaje y revisión física de '+detalle.cajas+' cajas',detalle});
  return detalle;
}
// Cantidades acumuladas del siguiente tramo pactado, por producto.
// No confundir las cajas de una segunda entrega aprobada con un faltante imprevisto.
function objetivoTramo(pedido,d,hoy){
 const desp=sumarLineas(guiasSalidas(d)),{vigente}=promesasEfectivas(pedido,d);
 const fecha=fechaPendiente(partesDe(vigente),totalCajas(desp))||hoy;
 const prevista=fecha<hoy?hoy:fecha;
 const hasta=porProducto(sumarLineas([{lineas:vigente.lineas.filter(l=>f10(l.fecha)<=prevista)}]));
 const salidas=porProducto(desp);
 return {fecha:prevista,lineas:pedido.lineas.map(l=>({id_producto:l.id_producto,cajas:Math.max(salidas.get(l.id_producto)||0,Math.min(Number(l.cajas),hasta.get(l.id_producto)||0))}))};
}
function coincideTramo(pedido,d,prep,hoy){
 const obj=objetivoTramo(pedido,d,hoy),p=porProducto(prep);
 return obj.lineas.every(l=>(p.get(l.id_producto)||0)===l.cajas)&&totalCajas(prep)>totalCajas(sumarLineas(guiasSalidas(d)));
}
function fechaProduccionLiberada(p,d){
 const fechas=(d.liberaciones||[]).filter(l=>l.id_plan===p.id_plan&&l.id_producto===p.id_producto).map(l=>f10(l.fecha));
 return [f10(p.fecha_disponibilidad),...fechas].sort().at(-1);
}
function validarTramo(pedido,d,lineas,fecha){
  if(d.solicitudes.some(abierta))falla('Hay una propuesta de entrega pendiente de aprobación y aceptación.');
  const {vigente}=promesasEfectivas(pedido,d);
  const salidas=porProducto(sumarLineas(guiasSalidas(d)));
  const pendientes=restar(pedido.lineas,sumarLineas(guiasSalidas(d)));
  const falta=porProducto(pendientes);
  // Solo cantidades previstas hasta la fecha seleccionada, sin adelantar unilateralmente una entrega.
  const previstas=porProducto(sumarLineas([{lineas:vigente.lineas.filter(l=>f10(l.fecha)<=fecha)}]));
  for(const l of lineas){
    if(l.cajas>(falta.get(l.id_producto)||0)||l.cajas>Math.max(0,(previstas.get(l.id_producto)||0)-(salidas.get(l.id_producto)||0)))falla('La carga no coincide con la programación vigente del pedido. Coordina el cambio con Comercial.');
  }
  // Cada salida cubre exactamente las cantidades vencidas/programadas para esa fecha.
  for(const [id,cajas] of falta){
    const previsto=Math.min(cajas,Math.max(0,(previstas.get(id)||0)-(salidas.get(id)||0)));
    if((porProducto(lineas).get(id)||0)!==previsto)falla('La carga incompleta no coincide con la entrega acordada. Se requiere autorización comercial.');
  }
}

// ======================= TMS (venta normal): flota multi-camión, ruta óptima, incidentes y descarga =======================
const ahoraTMS=a=>relojActual()?.ahora||`${reloj(a)}T${ahoraLima().slice(11)}`;
const docTMS=(pref,id,i,n)=>generarCodigoDoc(pref,id)+(n>1?'-'+(i+1):'');
async function planificarTMS(repo,a,{pedido,d,lineas,fecha,hoy}){
  if(a.plan)return guiaPlanificada(repo,a,{pedido,d,lineas,fecha,hoy});
  const camiones=asignarFlota(lineas);
  if(!camiones)falla('El pedido excede la capacidad de toda la flota disponible: programa varias salidas.');
  const {ventana,delCliente}=ventanaDelViaje(pedido,a.ventana);
  const destino=[pedido.cliente?.direccion,pedido.cliente?.distrito].filter(Boolean).join(', ');
  if(!destino)falla('Falta la dirección de entrega confirmada.');
  const dest=pedido.cliente?.lat?{lat:Number(pedido.cliente.lat),lng:Number(pedido.cliente.lng)}:{lat:-12.0464,lng:-77.0428};
  const ahora=ahoraTMS(a),grupo=`T-${pedido.id_pedido.slice(0,8)}-${d.guias.length+1}`,ocupados=new Set(),guias=[];
  // Lotes FEFO reservados al pedido, repartidos por camión (trazabilidad pallet por pallet en la descarga).
  const reservas=(repo.lotesReservados?await repo.lotesReservados(pedido.id_pedido,hoy):[]).map(l=>({...l,resto:Number(l.cajas)}));
  const lotesDe=ls=>ls.flatMap(l=>{let c=Number(l.cajas);const r=[];for(const x of reservas.filter(x=>x.id_producto===l.id_producto&&x.resto>0)){if(c<=0)break;const n=Math.min(c,x.resto);x.resto-=n;c-=n;r.push({id_lote:x.id_lote,id_producto:l.id_producto,cajas:n});}if(c>0)r.push({id_lote:'Producción liberada',id_producto:l.id_producto,cajas:c});return r;});
  for(const [i,c] of camiones.entries()){
    c.consolidado=consolidado(c,pedido.id_pedido+i,dest);
    const trip=tripulacion(c,{mayorista:true,ocupados});ocupados.add(trip.conductor.id);
    const prov=rutaProvisional(PLANTA,dest),h=horarioRuta(ventana,prov.min);
    const transporte={tms:true,grupo,camion:i+1,camiones:camiones.length,vehiculo:c.vehiculo,vehiculo_tipo:c.tipo,placa:c.placa,modo:c.modo,
      conductor:trip.conductor.nombre,conductor_id:trip.conductor.id,ayudante:trip.ayudante,ventana,ventana_cliente:delCliente,
      cajas:c.cajas,peso_kg:c.peso_kg,volumen_m3:c.volumen_m3,pallets:c.pallets,consolidado:c.consolidado,
      temperatura_objetivo:c.modo==='seco'?'Ambiente':c.modo==='bitemp'?'2.0–6.0 °C (delantero) / ambiente (trasero)':'2.0–6.0 °C',
      ruta:{...prov,provisional:true,origen:PLANTA.nombre,destino,dest},hora_salida:h.hora_salida,eta_prevista:h.eta_prevista,eta_actual:h.eta_prevista,riesgo_ventana:false,
      lotes:lotesDe(c.lineas),incidentes:[],retraso_min:0,docs:{OT:docTMS('OT',pedido.id_pedido,i,camiones.length),MC:docTMS('MC',pedido.id_pedido,i,camiones.length)},planificado_sim:ahora};
    const numero='GR-'+rellenar(d.guias.length+guias.length+1);
    const guia=await repo.insertar('guias_remision',{id_pedido:pedido.id_pedido,numero,fecha,lineas:c.lineas,estado:'EMITIDA',transporte});
    guias.push(guia);
  }
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Fernando Ruiz (OP-TMS-01)',accion:`Planificó ${guias.length} camión(es): ${guias.map(g=>g.transporte.vehiculo+' '+g.transporte.placa+' · '+g.transporte.cajas+' cajas').join(' + ')}. Emitió ${guias.map(g=>g.transporte.docs.OT).join(', ')} y ${guias.map(g=>g.transporte.docs.MC).join(', ')}`,detalle:{tipo:'TRANSPORTE_PLANIFICADO',tms:true,grupo,camiones:guias.map(g=>({numero:g.numero,...g.transporte,ruta:undefined})),fecha}});
  for(const g of guias)await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Agente de Almacén',accion:'Emitió '+g.numero+' para '+g.transporte.vehiculo+' (no descuenta stock hasta la salida)',detalle:{tipo:'GUIA_EMITIDA',id_guia:g.id,numero:g.numero,fecha}});
  return guias[0];
}
function guiaTMS(d,id){const g=d.guias.find(x=>x.id===id);if(!g)falla('Guía no encontrada.',404);if(!g.transporte?.tms)falla('Esta guía no usa el TMS en vivo.');return g;}
// Ruta óptima: el navegador consulta Google (rutas con tráfico) y el servidor calcula costos, ventana y elige.
export async function rutaTMS(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=guiaTMS(d,a.id_guia),t=g.transporte;
  if(g.estado!=='EMITIDA')return g;
  const alts=(Array.isArray(a.alternativas)?a.alternativas:[]).slice(0,4).map((x,i)=>({id:'R'+(i+1),via:String(x.via||'Ruta '+(i+1)).slice(0,80),km:Number(x.km),min:Number(x.min),min_sin_trafico:Number(x.min_sin_trafico||x.min),peajes:Number(x.peajes||0),poli:String(x.poli||'').slice(0,60000)}))
    .filter(x=>x.km>0&&x.min>0&&x.poli);
  if(!alts.length)falla('Google no devolvió rutas válidas.');
  const r=elegirRuta(alts,t.ventana,t.vehiculo),e=r.alternativas.find(x=>x.id===r.elegida)||r.alternativas.slice().sort((x,y)=>x.costo-y.costo)[0];
  const ruta={real:true,elegida:r.elegida,coordinar_ventana:r.coordinar_ventana,alternativas:r.alternativas,id:e.id,via:e.via,km:e.km,min:e.min,peajes:e.peajes,poli:e.poli,costo:e.costo,origen:PLANTA.nombre,destino:t.ruta?.destino,dest:t.ruta?.dest,
    tramo_consolidado:a.leg2&&Number(a.leg2.km)>0?{km:Number(a.leg2.km),min:Number(a.leg2.min),poli:String(a.leg2.poli||'').slice(0,60000)}:null};
  const nuevo={...t,ruta,hora_salida:e.hora_salida,eta_prevista:e.eta_prevista,eta_actual:e.eta_prevista,riesgo_ventana:r.coordinar_ventana};
  const guia=await repo.actualizar('guias_remision',g.id,{transporte:nuevo});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Fernando Ruiz (OP-TMS-01)',accion:r.coordinar_ventana?`Ninguna ruta de Google llega dentro de la ventana ${t.ventana}: hay que coordinar otro horario con el cliente`:`Ruta óptima ${e.id} · ${e.via} · ${e.km} km · ${e.min} min con tráfico · S/ ${e.costo} (salida ${e.hora_salida}, ETA ${e.eta_prevista})`,detalle:{tipo:'RUTA_OPTIMA',id_guia:g.id,ruta:{...ruta,poli:undefined,alternativas:ruta.alternativas.map(x=>({...x,poli:undefined}))}}});
  return guia;
}
export async function incidenteTMS(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=guiaTMS(d,a.id_guia),t=g.transporte;
  if(g.estado!=='DESPACHADA')falla('Los incidentes se simulan con el camión en ruta (después de «Confirmar salida»).');
  if(!INCIDENTES[a.tipo])falla('Tipo de incidente no reconocido.');
  const ahora=ahoraTMS(a),antes=telemetria(t,ahora,{cajasPedido:t.cajas});
  if(antes.llegada)falla('El camión ya llegó al cliente.');
  const inc={tipo:a.tipo,inicio:ahora,km:antes.km};
  if(a.tipo==='ACCIDENTE'){const alt=(t.ruta?.alternativas||[]).find(x=>x.id!==t.ruta?.id);inc.ruta_alterna=alt?.id||null;inc.factor_desvio=alt?Math.min(1,t.ruta.km/alt.km):0.85;inc.pendiente_aprobacion=true;}
  const nuevo={...t,incidentes:[...(t.incidentes||[]),inc]};
  const tel=telemetria(nuevo,ahora,{cajasPedido:t.cajas}),fin=(leerVentana(t.ventana)?.hasta)||'23:59';
  nuevo.eta_actual=String(tel.eta||'').slice(11,16);nuevo.riesgo_ventana=a.tipo==='ACCIDENTE'||nuevo.eta_actual>fin;
  const guia=await repo.actualizar('guias_remision',g.id,{transporte:nuevo});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Torre de Control',actor:'Fernando Ruiz (OP-TMS-01)',accion:`${INCIDENTES[a.tipo].icono} ${INCIDENTES[a.tipo].nombre} en el km ${antes.km} de ${g.numero}. ETA ${nuevo.eta_actual}${nuevo.riesgo_ventana?` · RIESGO para la ventana ${t.ventana}: Comercial alertado; Fernando Ruiz debe aprobar ${a.tipo==='ACCIDENTE'?'el desvío':'el desvío o reprogramar'}`:''}`,detalle:{tipo:nuevo.riesgo_ventana?'ALERTA_ETA':'INCIDENTE_TRANSPORTE',id_guia:g.id,incidente:inc,eta:nuevo.eta_actual,riesgo:nuevo.riesgo_ventana}});
  return guia;
}
export async function aprobarDesvioTMS(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=guiaTMS(d,a.id_guia),t=g.transporte,ahora=ahoraTMS(a);
  const inc=(t.incidentes||[]).findLast(i=>i.pendiente_aprobacion||(!i.aprobado&&t.riesgo_ventana));
  if(!inc)falla('No hay un desvío o reprogramación pendiente de aprobación.');
  const nuevo={...t,incidentes:t.incidentes.map(i=>i===inc?{...i,pendiente_aprobacion:false,aprobado:ahora,aprobado_por:'Fernando Ruiz (OP-TMS-01)'}:i)};
  const tel=telemetria(nuevo,ahora,{cajasPedido:t.cajas});nuevo.eta_actual=String(tel.eta||'').slice(11,16);nuevo.riesgo_ventana=nuevo.eta_actual>((leerVentana(t.ventana)?.hasta)||'23:59');
  const guia=await repo.actualizar('guias_remision',g.id,{transporte:nuevo});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Torre de Control',actor:'Fernando Ruiz (OP-TMS-01)',accion:inc.tipo==='ACCIDENTE'?`Aprobó el desvío por ${inc.ruta_alterna||'ruta alterna'}. Nueva ETA ${nuevo.eta_actual}`:`Aprobó continuar con la nueva ETA ${nuevo.eta_actual}`,detalle:{tipo:'DESVIO_APROBADO',id_guia:g.id,eta:nuevo.eta_actual,riesgo:nuevo.riesgo_ventana}});
  return guia;
}
export async function pagoContraEntregaTMS(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=guiaTMS(d,a.id_guia);
  if(pedido.forma_pago!=='CONTADO')falla('Este pedido no es pago contra entrega.');
  if(d.bitacora.some(b=>b.detalle?.tipo==='PAGO_CONTRA_ENTREGA'&&b.detalle.id_guia===g.id))return {ya_confirmado:true};
  const tel=telemetria(g.transporte,ahoraTMS(a),{cajasPedido:g.transporte.cajas});
  if(!tel.llegada)falla('El pago contra entrega se confirma al llegar al cliente.');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Conductor',actor:g.transporte.conductor+' ('+g.transporte.conductor_id+')',accion:'Confirmó pago contra entrega recibido (transferencia o voucher) en '+g.numero,detalle:{tipo:'PAGO_CONTRA_ENTREGA',id_guia:g.id}});
  return {confirmado:true};
}
// Antes del POD: el camión llegó y terminó la descarga; si es contra entrega, el pago está confirmado.
function validarCierreTMS(pedido,d,g,a){
  if(!g.transporte?.tms)return;
  const tel=telemetria(g.transporte,ahoraTMS(a),{cajasPedido:g.transporte.cajas});
  if(g.transporte.paradas){if(!tel.llegada)falla(`El camión aún no llega a ${pedido.cliente?.razon_social||'tu cliente'} (${tel.pct_pedido} % del tramo, ETA ${String(tel.eta||'').slice(11,16)}). Adelanta el reloj simulado hasta esa hora para registrar la entrega.`,409);return;}
  if(!tel.llegada)falla(`El camión aún no llega al cliente (${tel.pct} % del recorrido, ETA ${String(tel.eta||'').slice(11,16)}). Adelanta el reloj simulado hasta esa hora para registrar la entrega.`,409);
  if(!tel.descarga?.completa)falla(`La descarga aún no termina (${tel.descarga?.pct||0} %, fin ${String(tel.descarga?.fin||'').slice(11,16)}).`,409);
  // En la venta del examen el pago al contado lo confirma Finanzas al autorizar la factura (después de la POD).
  if(!a.tms&&pedido.forma_pago==='CONTADO'&&!d.bitacora.some(b=>b.detalle?.tipo==='PAGO_CONTRA_ENTREGA'&&b.detalle.id_guia===g.id))falla('Pago contra entrega: el conductor debe confirmar el pago recibido antes de cerrar la entrega.',409);
}

export async function planificarTransporte(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  const previa=guiaPendiente(d);if(previa)return previa;
  if(incidenciasPicking(d.bitacora).some(i=>i.estado==='PENDIENTE'))falla('Hay incidencias de picking pendientes de revisión del supervisor.');
  if(!embalajeActual(d))falla('Almacén debe confirmar el embalaje antes de planificar.');
  const lineas=restar(preparadoActual(d),sumarLineas(guiasSalidas(d)));
  if(!lineas.length)falla('No hay carga lista para planificación.');
  regla(()=>validarDespacho({estadoPedido:pedido.estado,preparado:preparadoActual(d),despachado:sumarLineas(guiasSalidas(d)),solicitud:lineas}));
  await asegurarPromesa(repo,pedido,d,hoy);
  const {vigente}=promesasEfectivas(pedido,d);
  const prometida=fechaPendiente(partesDe(vigente),totalCajas(sumarLineas(guiasSalidas(d))))||hoy;
  const fecha=a.fecha?f10(a.fecha):prometida<hoy?hoy:prometida;
  if(!fechaValida(fecha))falla('Fecha de traslado inválida.');
  fechaNoPasada(fecha,hoy,'traslado');
  validarTramo(pedido,d,lineas,fecha);
  const stock=porProducto(await repo.reservadoStock(pedido.id_pedido,fecha));
  const prod=await repo.produccionAsignada(pedido.id_pedido);
  for(const l of lineas){
    const cap=(stock.get(l.id_producto)||0)+prod.filter(p=>p.id_producto===l.id_producto&&p.estado==='LIBERADA'&&fechaProduccionLiberada(p,d)<=fecha).reduce((t,p)=>t+p.cajas,0);
    if(l.cajas>cap)falla('No hay cobertura vigente y liberada para '+l.id_producto+' en la fecha del traslado.');
  }
  if(a.tms)return planificarTMS(repo,a,{pedido,d,lineas,fecha,hoy});
  const carga=cargaDe(lineas),vehiculo=a.vehiculo?FLOTA.find(v=>v.id===a.vehiculo):vehiculoSugerido(carga);
  regla(()=>validarCarga(carga,vehiculo));
  const {ventana,delCliente}=ventanaDelViaje(pedido,a.ventana);
  const destino=[pedido.cliente?.direccion,pedido.cliente?.distrito].filter(Boolean).join(', ');
  if(!destino)falla('Falta la dirección de entrega confirmada.');
  const {ruta,horario}=regla(()=>elegirRutaDemo(destino,ventana,a.hora_salida,delCliente));
  const transporte={vehiculo:vehiculo.id,vehiculo_tipo:vehiculo.tipo,conductor:vehiculo.conductor,ventana,...carga,ruta,...horario,estiba:estibaDemo(lineas),refrigeracion:'Refrigeración disponible (supuesto demo)',retraso_min:0};
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Planificador (demo)',accion:'Validó vehículo, capacidad y ventana de recepción',detalle:{tipo:'TRANSPORTE_PLANIFICADO',transporte,fecha}});
  // El resultado de la planificación activa la emisión por Almacén, dentro de la misma transacción.
  const numero='GR-'+rellenar(d.guias.length+1);
  const guia=await repo.insertar('guias_remision',{id_pedido:pedido.id_pedido,numero,fecha,lineas,estado:'EMITIDA',transporte});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Agente de Almacén',accion:'Emitió '+numero+' y la puso a disposición de Transporte',detalle:{tipo:'GUIA_EMITIDA',id_guia:guia.id,numero,fecha,lineas}});
  return guia;
}
export async function salirConGuia(repo,a){
  const {pedido,d}=await cargar(repo,a.id_pedido),g=d.guias.find(x=>x.id===a.id_guia);
  if(!g)falla('Guía no encontrada.',404);
  if(g.estado==='DESPACHADA'||g.estado==='ENTREGADA')return g;
  if(g.estado!=='EMITIDA'||!embalajeActual(d))falla('Primero confirma embalaje y guía de remisión.');
  if(!estadoAnticipo(pedido,d).liberado)falla('Finanzas debe validar el adelanto acordado antes de la salida.');
  if(repo.incorporarProduccion&&f10(g.fecha)>reloj(a))falla('Avanza la fecha de simulación al '+dmy(g.fecha)+' antes de confirmar la salida física.');
  const t=g.transporte||{};
  if(t.paradas&&!t.carga_confirmada_sim)falla('Primero Almacén debe confirmar que todo el pedido subió al camión.');
  if(t.tms&&t.ruta?.coordinar_ventana)falla('Ninguna ruta llega dentro de la ventana del cliente: coordina otro horario antes de salir.');
  // Multi-camión: el tramo se valida con todas las guías emitidas del mismo grupo (cada camión lleva una parte).
  validarTramo(pedido,d,t.grupo?sumarLineas(d.guias.filter(x=>x.transporte?.grupo===t.grupo&&x.estado==='EMITIDA')):g.lineas,f10(g.fecha));
  const resultado=await despachar(repo,{id_pedido:a.id_pedido,hoy:reloj(a),id_guia:g.id,lineas:g.lineas,fecha:f10(g.fecha),vehiculo:t.vehiculo,ventana:t.ventana,actor:t.tms?t.conductor+' ('+t.conductor_id+')':'Conductor (demo)',transporte_tms:t.tms?t:null,omitir_tramo:!!t.grupo});
  return resultado;
}
export async function reportarRetraso(repo,a){
  const {pedido,d}=await cargar(repo,a.id_pedido);
  const g=d.guias.find(x=>x.id===a.id_guia);
  if(!g||g.estado!=='DESPACHADA')falla('Solo se reportan incidencias en un traslado iniciado.');
  const n=Number(a.minutos);
  if(!Number.isInteger(n)||n<0||n>720)falla('Indica una demora total entre 0 y 720 minutos.');
  if(!g.transporte?.hora_salida)falla('Este despacho anterior no tiene horario planificado.');
  const t={...g.transporte,retraso_min:n};
  const inicio=t.hora_salida.split(':').map(Number),eta=inicio[0]*60+inicio[1]+t.ruta.tiempo_min+n;
  t.eta_actual=String(Math.floor(eta/60)%24).padStart(2,'0')+':'+String(eta%60).padStart(2,'0')+(eta>=1440?' (+1 día)':'');
  const fin=t.ventana.split('–')[1].split(':').map(Number);
  t.riesgo_ventana=eta>fin[0]*60+fin[1];
  if(g.transporte.retraso_min===n)return g;
  const res=await repo.actualizar('guias_remision',g.id,{transporte:t});
  await anotar(repo,pedido,d,reloj(a),{agente:AGENTES.transporte,rol:'Transporte',actor:'Conductor (demo)',accion:'Registró demora total de '+n+' min; ETA '+t.eta_actual,detalle:{tipo:'INCIDENCIA_TRANSPORTE',id_guia:g.id,minutos:n,eta:t.eta_actual,riesgo_ventana:t.riesgo_ventana}});
  if(t.riesgo_ventana)await anotar(repo,pedido,d,reloj(a),{agente:AGENTES.comercial,rol:'Comercial',actor:'Orquestador',accion:'Alerta: coordinar actualización de la ventana de entrega',detalle:{tipo:'ALERTA_ETA',id_guia:g.id,eta:t.eta_actual}});
  return res;
}
export async function chatTransporte(repo,a){
  const rec=await seguimiento(repo,a.id_pedido,a);
  const g=rec.guias.find(x=>x.id===a.id_guia)||rec.guia_pendiente||rec.guias.findLast(x=>x.estado==='DESPACHADA')||rec.guias.at(-1);
  const m=String(a.mensaje||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const responder=mensaje=>({mensaje});
  if(!g)return responder(rec.embalaje?'La carga está embalada. Valida el vehículo, el horario y la estiba en el panel. Almacén emitirá la guía automáticamente.':'Esperamos la confirmación del embalaje por Almacén.');
  const t=g.transporte||{};
  if(t.tms){
    const tel=telemetria(t,ahoraTMS(a),{cajasPedido:t.cajas}),hhmm=x=>String(x||'').slice(11,16);
    if(/\b(?:ubicacion|donde|posicion|gps|velocidad|eta)\b/.test(m))return responder(g.estado==='EMITIDA'?`${g.numero} aún no sale. Salida programada ${t.hora_salida}, ETA prevista ${t.eta_prevista}.`:
      t.paradas?ubicacionParadas(t,tel,hhmm):`${t.vehiculo} ${t.placa} · ${tel.estado.replaceAll('_',' ').toLowerCase()} · ${tel.km} de ${tel.km_total} km (${tel.pct} %) · ${tel.vel} km/h · ETA ${hhmm(tel.eta)}${tel.descarga?` · descarga ${tel.descarga.pct} %`:''} · ${tel.galones} gal · ${String(tel.temp_c).replace('.',',')} °C.`);
    const tipo=/accidente|pista cerrada/.test(m)?'ACCIDENTE':/marcha|paro\b/.test(m)?'MARCHA':/lluvia|pista mojada/.test(m)?'LLUVIA':/trafico pesado|congestion/.test(m)?'TRAFICO':null;
    if(tipo&&!/[?¿]/.test(m)){const r=await incidenteTMS(repo,{...a,id_guia:g.id,tipo});return responder(`Incidente registrado. Nueva ETA ${r.transporte.eta_actual}.`+(r.transporte.riesgo_ventana?' La ventana está en riesgo: Comercial fue alertado y Fernando Ruiz debe aprobar el desvío o la reprogramación («Aprobar desvío»).':''));}
    if(/^(?:aprobar|apruebo) (?:el )?desvio/.test(m)){const r=await aprobarDesvioTMS(repo,{...a,id_guia:g.id});return responder(`Fernando Ruiz aprobó. Nueva ETA ${r.transporte.eta_actual}.`);}
    if(/pago contra entrega/.test(m)&&/confirm/.test(m)){const r=await pagoContraEntregaTMS(repo,{...a,id_guia:g.id});return responder(r.ya_confirmado?'El pago contra entrega ya estaba confirmado.':'Pago contra entrega confirmado. Puedes registrar la entrega cuando termine la descarga.');}
  }
  if(/\b(?:ubicacion|donde|posicion|gps)\b/.test(m)){
    const p=posicionDemo(g);return responder('Monitoreo simulado, no GPS real. '+p.estado+(p.porcentaje===null?'':' · avance estimado '+p.porcentaje+' %')+'. ETA '+(t.eta_actual||t.eta_prevista||'no calculada')+'.');
  }
  if(/^(?:ya sali|estoy saliendo|confirmar salida|confirmo salida|inicio traslado|iniciar traslado)[.!]?$/.test(m)){
    const salida=await salirConGuia(repo,{...a,id_guia:g.id});
    return responder(salida.estado==='ENTREGADA'?'Este traslado ya fue entregado.':'Salida registrada con '+g.numero+'. ETA prevista: '+(t.eta_actual||t.eta_prevista||'consulta el horario')+'.');
  }
  // Respuesta afirmativa corta («sí», «ok», «confirmo»): el chat pregunta si confirma la salida, así que se entiende como tal.
  if(/^(?:si+|ok|okay|dale|listo|claro|correcto|de acuerdo|confirmo|confirmado|confirmar)[.!]?$/.test(m)){
    if(g.estado==='ENTREGADA')return responder('Este traslado ya fue entregado.');
    if(g.estado==='DESPACHADA')return responder('La salida de '+g.numero+' ya está registrada. ETA '+(t.eta_actual||t.eta_prevista||'—')+'. Cuando llegues escribe «Entregado a Nombre a las HH:MM», o reporta una demora total en minutos.');
    const salida=await salirConGuia(repo,{...a,id_guia:g.id});
    return responder('Salida registrada con '+g.numero+'. ETA prevista: '+(t.eta_actual||t.eta_prevista||'consulta el horario')+'.');
  }
  const retraso=m.match(/\b(\d+)\s*(?:minutos|min)\b/);
  if(retraso&&/\b(?:retraso|demora|demorar|trafico|atraso)\b/.test(m)&&!/[?¿]/.test(m)&&!/\b(?:no|quizas|creo|podria)\b/.test(m)){
    const res=await reportarRetraso(repo,{...a,id_guia:g.id,minutos:Number(retraso[1])});
    return responder('Demora total registrada. Nueva ETA: '+res.transporte.eta_actual+'. '+(res.transporte.riesgo_ventana?'La ventana acordada está en riesgo. Comercial recibió una alerta.':'La ETA permanece dentro de la ventana acordada.'));
  }
  const textoPOD=String(a.mensaje||'').trim().replace(/^(?:ya\s+)?entregu[eé]\s+(?:el pedido|la mercader[ií]a)[,.;]\s*(?:recibi[oó])\s+/iu,'Entregado a ');
  const pod=textoPOD.match(/^(?:entregu[eé]|entregado|entrega confirmada)[.!]?\s*(?:a\s+|recibi[oó]\s+)?([\p{L}][\p{L} .'-]{2,79}?)\s+(?:a las?\s+)?((?:[01]\d|2[0-3]):[0-5]\d)[.!]?$/iu);
  if(pod&&!/[?¿]/.test(m)){const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:pod[1].trim(),hora:pod[2]});return responder(r.bloqueado?r.mensaje:'Entrega registrada. '+(r.decision?r.decision.motivo+' '+r.decision.recomendacion:r.factura?'Finanzas emitió '+r.factura.numero+' por S/ '+Number(r.factura.total).toFixed(2)+' y creó la cuenta por cobrar.':r.anticipo_aplicado?'La entrega quedó cubierta por el anticipo; no se duplicó la factura.':'La entrega y su facturación ya estaban registradas.'));}
  if(g.estado==='DESPACHADA'&&!/[?¿]/.test(m)&&/^(?:ya entregue|entregue|entregado|entrega confirmada|confirmar entrega|confirmo entrega)(?:[.!]?\s*$|\s+(?:a las?\s+)?\d{1,2}:\d{2}[.!]?$|\s+sin\b)/.test(m)){const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:'',hora:''});return responder(r.mensaje);}
  if(/\b(?:llegue|entregue|entregado|recepcion|pod|recibio)\b/.test(m))return responder('Dime quién recibió y a qué hora, por ejemplo: «Entregado a Juan Pérez a las 10:30». Registraré la constancia y Finanzas revisará la facturación que corresponda.');
  return responder('Servicio '+g.numero+' · '+g.estado+'. Vehículo '+(t.vehiculo||'—')+' · '+(t.conductor||'—')+'. Destino: '+(t.ruta?.destino||'—')+'. Ventana '+(t.ventana||'—')+'. ETA '+(t.eta_actual||t.eta_prevista||'—')+(g.estado==='EMITIDA'?'. Escribe «Confirmo salida» para registrar la salida, o reporta una demora total en minutos.':g.estado==='DESPACHADA'?'. Cuando llegues escribe «Entregado a Nombre a las HH:MM», o reporta una demora total en minutos.':'.'));
}


// Única confirmación humana de preparación y embalaje. El sistema valida todo lo demás.
export async function finalizarAlmacen(repo,a){
 let rec=await seguimiento(repo,a.id_pedido,a);
 const responder=(mensaje,extra={})=>({mensaje,producto_contexto:null,...extra});
 if(rec.incidencias_picking.some(i=>i.estado==='PENDIENTE'))return responder('Hay incidencias pendientes. El supervisor debe registrar su revisión en el panel de Almacén antes de confirmar la preparación.');
 if(rec.guia_pendiente)return responder('La guía '+rec.guia_pendiente.numero+' ya está emitida. Transporte tiene el servicio asignado.',{siguiente:'ag_transporte'});
 if(rec.cifras.despachado>=rec.cifras.pedido)return responder('Este pedido ya salió del almacén.',{siguiente:'ag_transporte'});
 if(!rec.carga_pendiente){
  if(rec.picking_borrador.some(l=>!l.reportado||l.cajas!==rec.tramo_picking.lineas.find(x=>x.id_producto===l.id_producto).cajas))return responder('Aún faltan cantidades por verificar. '+rec.picking_guia.texto);
  const cierre=await chatAlmacen(repo,{...a,mensaje:'Confirmar picking'});
  rec=await seguimiento(repo,a.id_pedido,a);
  if(!rec.carga_pendiente)return cierre;
 }
 await confirmarEmbalaje(repo,{...a,conforme:true});
 if(a.tms)return responder('¡Listo, Sebastián! Preparación y embalaje confirmados. Ahora Transporte elige el camión, la tripulación y la ruta; cuando lo confirme, vuelves aquí para el plan de carga y la guía.',{siguiente:'ag_transporte',ir_tms:true});
 // El caso ordinario usa la promesa, el menor vehículo suficiente y la ventana disponible.
 // Una excepción de negocio mantiene el embalaje registrado y permite revisión manual.
 let g;
 try{g=await planificarTransporte(repo,{...a,vehiculo:undefined,ventana:undefined,fecha:undefined,hora_salida:undefined});}
 catch(e){if(e.status!==400)throw e;return responder('Preparación y embalaje confirmados. La planificación necesita revisión: '+e.message,{siguiente:'ag_transporte'});}
 return responder('¡Listo, Sebastián! Preparación y embalaje confirmados. Almacén emitió '+g.numero+' y Transporte recibió el servicio con '+g.transporte.vehiculo+'. ETA '+g.transporte.eta_actual+'. El conductor solo debe confirmar la salida.',{siguiente:'ag_transporte'});
}

// Una recepción aceptada genera la factura y CxC en la misma transacción de API.
// Idempotencia: si la guía ya fue recibida, no se crea otro POD ni otra factura.
export async function recibirYFacturar(repo,a){
 const {pedido,d}=await cargar(repo,a.id_pedido),g=d.guias.find(x=>x.id===a.id_guia);
 if(!g)falla('Guía de remisión no encontrada.',404);
 if(g.estado==='DESPACHADA')validarCierreTMS(pedido,d,g,a);
 if(g.estado==='DESPACHADA'){const error=errorConstancia(a);if(error)return bloquearPOD(repo,pedido,d,a,g,error);}
 const recepcion=g.estado==='ENTREGADA'?d.recepciones.filter(x=>x.id_guia===g.id).at(-1):await confirmarRecepcion(repo,a);
 if(g.transporte?.paradas&&!g.transporte.pod_sim)await repo.actualizar('guias_remision',g.id,{transporte:{...g.transporte,pod_sim:ahoraTMS(a)}});
 const nuevo=await cargar(repo,a.id_pedido),pendiente=pendientePorFacturar(sumarLineas(nuevo.d.recepciones),lineasCubiertas(nuevo.d));
 if(a.requiere_autorizacion){
  const decision=decisionFactura(nuevo.pedido,nuevo.d,reloj(a));
  if(pendiente.length&&!nuevo.d.bitacora.some(e=>e.detalle?.tipo==='FACTURA_RECOMENDADA'&&e.detalle.decision?.ids_recepcion?.includes(recepcion?.id)))await registrarDecisionFactura(repo,nuevo.pedido,nuevo.d,reloj(a),decision,'FACTURA_RECOMENDADA','Agente de Finanzas (reglas)');
  return {recepcion,decision,factura:null,cuenta_por_cobrar:null,pendiente_autorizacion:decision.estado==='PUEDE_FACTURARSE'};
 }
 const f=pendiente.length?await facturar(repo,{id_pedido:a.id_pedido,hoy:reloj(a),actor:'Agente de Finanzas (automático)'}):null;
 return {recepcion,factura:f?.factura||null,cuenta_por_cobrar:f?.cuenta_por_cobrar||null,anticipo_aplicado:f?.anticipo_aplicado||0};
}


// Revisión humana simulada: no libera stock ni autoriza una entrega diferente.
export async function revisarIncidenciaPicking(repo,a){
 const {pedido,d}=await cargar(repo,a.id_pedido);
 const i=incidenciasPicking(d.bitacora).find(x=>x.id===a.id_incidencia);
 if(!i)falla('Incidencia no encontrada para este pedido.',404);
 if(i.estado==='REVISADA')return {id:i.id,estado:'REVISADA',ya_revisada:true};
 const comentario=String(a.comentario||'').trim();
 if(comentario.length<5||comentario.length>500)falla('Registra el resultado de la revisión (5 a 500 caracteres).');
 await anotar(repo,pedido,d,reloj(a),{agente:AGENTES.almacen,rol:'Supervisor de Almacén (demo)',actor:'Supervisor (demo)',accion:'Revisó incidencia de '+(nombresAlmacen[i.producto]||i.producto),detalle:{tipo:'PICKING_INCIDENCIA_REVISADA',id_incidencia:i.id,producto:i.producto,comentario}});
 return {id:i.id,estado:'REVISADA'};
}

// ======================= TMS interactivo: flota → tripulación → ruta → (Almacén) carga → salida =======================
// Cada decisión queda en la bitácora (inmutable y con hora simulada): el modo histórico la muestra tal como estaba.
function planTMS(d){
  const emb=embalajeActual(d);if(!emb)return null;
  const desde=d.bitacora.indexOf(emb),ev=d.bitacora.slice(desde+1);
  const ult=t=>ev.findLast(b=>b.detalle?.tipo===t)?.detalle||null;
  const v=ult('TMS_VEHICULO'),tr=ult('TMS_TRIPULACION'),rs=ult('TMS_RUTAS'),rc=ult('TMS_RUTA_CONFIRMADA');
  const vale=x=>x&&v&&x.vehiculo===v.vehiculo;
  return {vehiculo:v?.vehiculo||null,tripulacion:vale(tr)?tr:null,rutas:vale(rs)?rs.alternativas:null,ruta:vale(rc)?rc.ruta_id:null,etapa:!v?1:!vale(tr)?2:!vale(rc)?3:4};
}
function contextoTMS(pedido,d,hoy){
  const lineas=restar(preparadoActual(d),sumarLineas(guiasSalidas(d)));if(!lineas.length)return null;
  const {vigente}=promesasEfectivas(pedido,d);
  const prometida=fechaPendiente(partesDe(vigente),totalCajas(sumarLineas(guiasSalidas(d))))||hoy,fecha=prometida<hoy?hoy:prometida;
  let ventana;try{ventana=ventanaDelViaje(pedido,null).ventana;}catch{ventana=VENTANAS[0];}
  const destino=pedido.cliente?.lat?{lat:Number(pedido.cliente.lat),lng:Number(pedido.cliente.lng)}:{lat:-12.0464,lng:-77.0428};
  const carga={...cargaDe(lineas),lineas};
  return {lineas,fecha,ventana,destino,carga,propio:{id:pedido.id_pedido,cliente:pedido.cliente?.razon_social||'Cliente',distrito:pedido.cliente?.distrito||'',lat:destino.lat,lng:destino.lng,cajas:carga.cajas}};
}
export function datosTMS(pedido,d,hoy){
  if(!embalajeActual(d)||guiaPendiente(d))return null;
  const c=contextoTMS(pedido,d,hoy);if(!c)return null;
  const plan=planTMS(d),op=opcionesVehiculo(c.carga,c.fecha,{ventana:c.ventana,destino:c.destino});
  const trip=plan.vehiculo?opcionesTripulacion(plan.vehiculo,c.carga,c.fecha):null;
  return {...plan,fecha:c.fecha,ventana:c.ventana,carga:op.carga,flota:op.flota,recomendado:op.recomendado,tripulacion_opciones:trip,
    paradas:plan.tripulacion?paradasCamion(plan.vehiculo,c.fecha,c.propio):null,destino:c.destino};
}
export async function tmsElegirVehiculo(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),x=datosTMS(pedido,d,hoy);
  if(!x)falla('No hay carga embalada pendiente de planificar.');
  const v=x.flota.find(f=>f.id===a.vehiculo);if(!v)falla('Vehículo no encontrado.');
  if(!v.habilitado)falla(`${v.id} no se puede elegir: ${v.motivo}.`);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Fernando Ruiz (OP-TMS-01)',accion:`Vehículo confirmado: ${v.id} ${v.placa} (${v.tipo}) · conductor ${v.conductor.nombre} · ocupación final ${v.ocupacion_final_pct} % con ${v.paradas} parada(s)`,detalle:{tipo:'TMS_VEHICULO',vehiculo:v.id}});
  return {mensaje:`Vehículo confirmado: ${v.id} (placa ${v.placa}) con ${v.conductor.nombre}. Lleva ${v.pedidos.length} pedido(s) más; con el tuyo queda al ${v.ocupacion_final_pct} %.`};
}
export async function tmsTripulacion(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),x=datosTMS(pedido,d,hoy);
  if(!x?.vehiculo)falla('Primero confirma el vehículo.');
  const o=x.tripulacion_opciones,ids=[...new Set([...(Array.isArray(a.ayudantes)?a.ayudantes:[]),...(a.ayudante?[a.ayudante]:[])])];
  const sel=ids.map(id=>o.ayudantes.find(y=>y.id===id));
  if(sel.some(y=>!y||!y.habilitado))falla('Uno de los ayudantes elegidos no está disponible.');
  const ay=sel[0]||null,nombres=sel.map(y=>y.nombre);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Fernando Ruiz (OP-TMS-01)',accion:`Tripulación confirmada: ${o.conductor.nombre} (${o.conductor.edad} años, ${o.conductor.experiencia} de experiencia, ${o.conductor.horas_hoy} h hoy, ${o.conductor.estado_fisico})${nombres.length?` + ayudante(s) ${nombres.join(', ')}`:' sin ayudante'}`,
    detalle:{tipo:'TMS_TRIPULACION',vehiculo:x.vehiculo,conductor:{id:o.conductor.id,nombre:o.conductor.nombre},ayudante:ay?{id:ay.id,nombre:ay.nombre}:null,ayudantes:sel.map(y=>({id:y.id,nombre:y.nombre}))}});
  return {mensaje:`Tripulación confirmada: ${o.conductor.nombre}${nombres.length?` con ${nombres.join(' y ')} como ayudante${nombres.length>1?'s':''}`:' sin ayudante'}.`};
}
// El navegador calcula las rutas (Google Maps con tráfico o estimadas) y el servidor arma tiempos, combustible y costo.
export async function tmsRutas(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),x=datosTMS(pedido,d,hoy);
  if(!x?.tripulacion)falla('Primero confirma la tripulación.');
  const ids=new Set(x.paradas.map(p=>p.id));
  const alts=(Array.isArray(a.alternativas)?a.alternativas:[]).slice(0,4).map((r,i)=>{
    const orden=(r.orden||[]).map(id=>x.paradas.find(p=>p.id===id)).filter(Boolean);
    if(orden.length!==ids.size||!Array.isArray(r.legs)||r.legs.length!==orden.length)falla('Ruta incompleta: debe pasar por todas las paradas.');
    const legs=r.legs.map(l=>({km:Number(l.km),min:Number(l.min)}));if(legs.some(l=>!(l.km>0)||!(l.min>0)))falla('Tramos inválidos.');
    return armarRuta({id:r.id||'R'+(i+1),via:String(r.via||'').slice(0,90),fuente:r.fuente==='conductor'?'conductor':'sistema',orden,legs,peajes:Number(r.peajes||0),poli:r.poli?String(r.poli).slice(0,60000):null,pts:Array.isArray(r.pts)?r.pts.slice(0,400):null,veh:x.vehiculo,ventana:x.ventana,fecha:x.fecha});
  });
  if(!alts.length)falla('No llegaron rutas.');
  const mejor=[...alts].filter(r=>r.llega).sort((p,q)=>p.costo-q.costo)[0]||alts[0];
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'TMS (Google Maps)',accion:`Calculó ${alts.length} ruta(s) para ${x.paradas.length} paradas. Óptima del sistema: ${mejor.id} · ${mejor.km} km · S/ ${mejor.costo}`,detalle:{tipo:'TMS_RUTAS',vehiculo:x.vehiculo,alternativas:alts,recomendada:mejor.id}});
  return {mensaje:'Rutas calculadas.',alternativas:alts};
}
export async function tmsConfirmarRuta(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),x=datosTMS(pedido,d,hoy);
  if(!x?.rutas)falla('Primero calcula las rutas.');
  const r=x.rutas.find(z=>z.id===a.ruta);if(!r)falla('Ruta no encontrada.');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.transporte,rol:'Transporte',actor:'Fernando Ruiz (OP-TMS-01)',accion:`Ruta confirmada ${r.id} (${r.fuente==='conductor'?'recomendada por el conductor':'óptima del sistema'}) · ${r.km} km · salida ${r.hora_salida} · llegada a ${pedido.cliente?.razon_social||'tu cliente'} ${r.eta_propio}`,detalle:{tipo:'TMS_RUTA_CONFIRMADA',vehiculo:x.vehiculo,ruta_id:r.id}});
  const g=await planificarTransporte(repo,{...a,plan:{x,ruta:r}});
  return {mensaje:`Ruta confirmada. Almacén emitió el plan de carga ${g.transporte?.docs?.PC||''} y la guía ${g.numero}: revísalos y confírmalos para empezar la carga.`,guia:g};
}
async function guiaPlanificada(repo,a,{pedido,d,lineas,fecha,hoy}){
  const {x,ruta}=a.plan,v=x.flota.find(f=>f.id===x.vehiculo),tr=x.tripulacion,ahora=ahoraTMS(a);
  const reservas=(repo.lotesReservados?await repo.lotesReservados(pedido.id_pedido,hoy):[]).map(l=>({...l,resto:Number(l.cajas)}));
  const lotes=lineas.flatMap(l=>{let c=Number(l.cajas);const r=[];for(const y of reservas.filter(y=>y.id_producto===l.id_producto&&y.resto>0)){if(c<=0)break;const n=Math.min(c,y.resto);y.resto-=n;c-=n;r.push({id_lote:y.id_lote,id_producto:l.id_producto,cajas:n});}if(c>0)r.push({id_lote:'Producción liberada',id_producto:l.id_producto,cajas:c});return r;});
  const carga=cargaDe(lineas),cargaMin=Math.min(30,15+Math.round(carga.cajas/40));
  const transporte={tms:true,grupo:`T-${pedido.id_pedido.slice(0,8)}-${d.guias.length+1}`,camion:1,camiones:1,vehiculo:v.id,vehiculo_tipo:v.tipo,placa:v.placa,modo:v.frio&&!v.seco?'frio':v.seco&&!v.frio?'seco':x.carga.fresca?'frio':'seco',
    conductor:tr.conductor.nombre,conductor_id:tr.conductor.id,ayudante:tr.ayudante,ayudantes:tr.ayudantes||(tr.ayudante?[tr.ayudante]:[]),ventana:x.ventana,ventana_cliente:true,cajas:carga.cajas,peso_kg:carga.peso_kg,volumen_m3:carga.volumen_m3,pallets:carga.pallets,
    otros_pedidos:v.pedidos,ocupacion_inicial_pct:v.ocupacion_pct,ocupacion_final_pct:v.ocupacion_final_pct,
    temperatura_objetivo:v.frio&&!v.seco?'2.0–6.0 °C':v.seco&&!v.frio?'Ambiente':'Según compartimento',
    ruta:{real:!!ruta.poli,id:ruta.id,via:ruta.via,fuente:ruta.fuente,km:ruta.km,min:ruta.min,peajes:ruta.peajes,poli:ruta.poli,pts:ruta.pts,costo:ruta.costo,galones:ruta.galones,origen:PLANTA.nombre,destino:x.paradas.find(p=>p.propio)?.cliente,dest:x.destino,elegida:ruta.id,alternativas:x.rutas.map(z=>({id:z.id,via:z.via,fuente:z.fuente,km:z.km,costo:z.costo}))},
    paradas:ruta.paradas,hora_salida:ruta.hora_salida,eta_prevista:ruta.eta_propio,eta_actual:ruta.eta_propio,riesgo_ventana:!ruta.llega,
    lotes,incidentes:[],retraso_min:0,docs:{OT:docTMS('OT',pedido.id_pedido,0,1),MC:docTMS('MC',pedido.id_pedido,0,1),PC:generarCodigoDoc('PC',pedido.id_pedido)+(d.guias.length?'-'+(d.guias.length+1):'')},
    carga:{inicio:ahora,min:cargaMin},planificado_sim:ahora};
  const numero='GR-'+rellenar(d.guias.length+1);
  const guia=await repo.insertar('guias_remision',{id_pedido:pedido.id_pedido,numero,fecha,lineas,estado:'EMITIDA',transporte});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Pedro Salazar (OP-WMS-DES)',accion:`Emitió el plan de carga ${transporte.docs.PC} y la guía ${numero} para ${v.id} ${v.placa} (${tr.conductor.nombre}). Carga estimada: ${cargaMin} min`,detalle:{tipo:'GUIA_EMITIDA',id_guia:guia.id,numero,fecha}});
  return guia;
}
// Almacén revisa y confirma el plan de carga (PC) y la guía (GRE): recién ahí empieza la carga al camión.
export async function tmsConfirmarDocs(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=a.id_guia?guiaTMS(d,a.id_guia):d.guias.find(x=>x.estado==='EMITIDA'&&x.transporte?.paradas);
  if(!g)falla('No hay plan de carga ni guía por confirmar.');
  const t=g.transporte,ahora=ahoraTMS(a);
  if(t.docs_confirmados_sim)return {mensaje:'El plan de carga y la guía ya estaban confirmados.',guia:g};
  const obs=String(a.observacion||'').trim().slice(0,300);
  // La carga se programa para terminar a la hora de salida planificada (así el camión llega dentro de la ventana);
  // si los documentos se confirman tarde, empieza en ese momento.
  const salidaPlan=t.hora_salida&&/^\d{2}:\d{2}$/.test(t.hora_salida)?aMinTMS(`${f10(g.fecha)}T${t.hora_salida}`):null;
  const inicioCarga=salidaPlan&&salidaPlan-(Number(t.carga?.min)||20)>aMinTMS(ahora)?deMinTMS(salidaPlan-(Number(t.carga?.min)||20)):ahora;
  await repo.actualizar('guias_remision',g.id,{transporte:{...t,docs_confirmados_sim:ahora,carga:{...t.carga,inicio:inicioCarga},observacion_docs:obs||null}});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Pedro Salazar (OP-WMS-DES)',accion:`Confirmó el plan de carga ${t.docs?.PC||''} y la guía ${g.numero}${obs?` (observación: ${obs})`:''}. Empieza la carga a ${t.vehiculo} ${t.placa}`,detalle:{tipo:'DOCS_CONFIRMADOS',id_guia:g.id}});
  return {mensaje:`Plan de carga ${t.docs?.PC||''} y guía ${g.numero} confirmados. Empezamos a cargar ${t.cajas} cajas en ${t.vehiculo} (placa ${t.placa}).`,guia:g};
}
// Observación sobre el PC o la guía antes de confirmarlos: queda en la bitácora.
export async function tmsObservarDocs(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=d.guias.find(x=>x.estado==='EMITIDA'&&x.transporte?.paradas);
  if(!g)falla('No hay documentos por revisar.');
  const obs=String(a.observacion||'').trim().slice(0,300);if(!obs)falla('Indica el cambio.');
  const lista=[...(g.transporte.observaciones_docs||[]),{texto:obs,ahora:ahoraTMS(a)}];
  await repo.actualizar('guias_remision',g.id,{transporte:{...g.transporte,observaciones_docs:lista}});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Pedro Salazar (OP-WMS-DES)',accion:`Anotó un cambio en el PC/guía ${g.numero}: ${obs}`,detalle:{tipo:'DOCS_OBSERVACION',id_guia:g.id}});
  return {mensaje:`Anoté el cambio en el plan de carga y la guía ${g.numero}: «${obs}». Cuando esté conforme, confirma el PC y la guía.`};
}
// Almacén confirma que todo el pedido subió al camión: el camión sale de inmediato (empieza el tránsito).
export async function tmsConfirmarCarga(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido),g=guiaTMS(d,a.id_guia),t=g.transporte,ahora=ahoraTMS(a);
  if(g.estado!=='EMITIDA')falla('La guía ya salió.');
  if(t.paradas&&!t.docs_confirmados_sim)falla('Primero confirma el plan de carga y la guía de remisión.');
  // No se puede confirmar una carga que todavía no termina: el camión saldría antes de su hora y llegaría fuera de la ventana.
  if(!t.carga_confirmada_sim&&t.carga?.inicio){const fin=aMinTMS(t.carga.inicio)+(Number(t.carga.min)||0);
    if(aMinTMS(ahora)<fin)falla(`La carga de ${t.vehiculo} termina a las ${deMinTMS(fin).slice(11,16)} (salida programada ${t.hora_salida||'—'}). Confirma «Carga terminada» cuando termine; ⏭ Siguiente acción adelanta el reloj.`);}
  if(!t.carga_confirmada_sim){
    await repo.actualizar('guias_remision',g.id,{transporte:{...t,carga_confirmada_sim:ahora}});
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.almacen,rol:'Almacén',actor:'Pedro Salazar (OP-WMS-DES)',accion:`Confirmó que las ${t.cajas} cajas subieron a ${t.vehiculo} ${t.placa} (${t.conductor})`,detalle:{tipo:'CARGA_CONFIRMADA',id_guia:g.id}});
  }
  if(a.salir===false)return {mensaje:`Carga confirmada en ${t.vehiculo} (placa ${t.placa}).`};
  const s=await salirConGuia(repo,{...a,id_guia:g.id});
  return {mensaje:`Carga confirmada: las ${t.cajas} cajas están en ${t.vehiculo} (placa ${t.placa}). ${t.conductor} salió a las ${ahora.slice(11,16)} con la guía ${g.numero}.`,salida:s};
}
const aMinTMS=iso=>Date.parse(String(iso).slice(0,16)+':00Z')/60000,deMinTMS=m=>new Date(m*60000).toISOString().slice(0,19);
// Pago al contado: Finanzas registra el monto exacto; se emite la factura y se registra el cobro en la misma operación.
// Excepción 2 del caso S13 (R3): el TMS registró la entrega aceptada, pero el ERP no recibió la confirmación.
// Simula la caída de la integración: el POD queda en el TMS y el ERP vuelve al estado de despacho. El agente debe detectar
// la diferencia y NO recomendar la factura; Sistemas restablece la integración y el ERP vuelve a leer las constancias.
export async function simularFallaIntegracion(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!d.recepciones.length)falla('Primero debe haber una entrega aceptada (POD) en el TMS.');
  const aceptadas=totalCajas(sumarLineas(d.recepciones)),facturadas=totalCajas(sumarLineas(d.facturas.flatMap(f=>f.lineas||[])));
  if(aceptadas<=facturadas)falla('No hay entregas aceptadas pendientes de facturar: la falla no tendría efecto en Finanzas.');
  if(!['ENTREGADO','ENTREGADO_PARCIAL'].includes(pedido.estado))falla(`El ERP ya muestra ${pedido.estado}: no hay confirmación que perder.`);
  const antes=pedido.estado,erp=antes==='ENTREGADO'?'DESPACHADO':'DESPACHO_PARCIAL';
  await estadoPedidoTras(repo,pedido,erp);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Integración',actor:'Integración TMS → ERP (simulación)',accion:`Falla de integración: el TMS tiene ${aceptadas} cajas aceptadas, pero el ERP quedó en ${erp} en lugar de ${antes}`,detalle:{tipo:'INTEGRACION_FALLIDA',estado_erp:erp,estado_esperado:antes,cajas_tms:aceptadas,ahora_sim:ahoraTMS(a).slice(0,19)}});
  return {mensaje:`Se simuló la falla TMS → ERP: el ERP muestra ${erp} aunque el cliente aceptó ${aceptadas} cajas. Finanzas debe detectar la inconsistencia (R3) y no facturar.`};
}
export async function restablecerIntegracion(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(!d.recepciones.length)falla('No hay constancias de entrega que sincronizar.');
  const total=totalCajas(sumarLineas(d.recepciones)),correcto=total>=totalCajas(pedido.lineas)?'ENTREGADO':'ENTREGADO_PARCIAL';
  if(!['DESPACHADO','DESPACHO_PARCIAL'].includes(pedido.estado))falla(`El ERP muestra ${pedido.estado}: no hay nada que sincronizar.`);
  await estadoPedidoTras(repo,pedido,correcto);
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.reglas,rol:'Sistemas',actor:a.actor||'Sistemas (demo)',accion:`Integración restablecida: el ERP leyó las constancias del TMS y quedó en ${correcto}`,detalle:{tipo:'INTEGRACION_RESTABLECIDA',estado_erp:correcto,ahora_sim:ahoraTMS(a).slice(0,19)}});
  return {mensaje:`Integración restablecida: el ERP quedó en ${correcto}. Finanzas vuelve a evaluar la factura.`};
}
export async function pagoContado(repo,a){
  const hoy=reloj(a),{pedido,d}=await cargar(repo,a.id_pedido);
  if(pedido.forma_pago!=='CONTADO')falla('Este pedido no es al contado.');
  if(!d.recepciones.length)falla('Primero el conductor debe confirmar la entrega.');
  const monto=Number(a.monto);if(!(monto>0))falla('Indica el monto pagado.');
  let f=d.facturas.at(-1),cxc=f&&d.cxc.find(c=>c.id_factura===f.id&&Number(c.saldo)>0);
  if(!cxc){const r=await intentarFacturar(repo,{...a,autoriza:true,requiere_autorizacion:true});if(r.bloqueado)falla(r.mensaje);f=r.factura;cxc=r.cuenta_por_cobrar;
    if(!cxc){const n=await cargar(repo,a.id_pedido);cxc=n.d.cxc.find(c=>c.id_factura===f?.id);}}
  if(!cxc)falla('No hay saldo por cobrar.');
  if(Math.abs(Number(cxc.saldo)-monto)>0.009)falla(`El monto no coincide con el total a pagar: S/ ${Number(cxc.saldo).toFixed(2)}.`);
  await validarAbonoConEvidencia(repo,{...a,id_cxc:cxc.id,monto,referencia:'CONTADO-'+(f?.numero||'PED').replace(/[^A-Z0-9-]/gi,''),fecha:hoy});
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Tesorería',actor:'C.P.C. Roberto Chávez (OP-FIN-02)',accion:`Confirmó el pago al contado de S/ ${monto.toFixed(2)} y emitió ${f?.numero||'la factura'}`,detalle:{tipo:'PAGO_CONTRA_ENTREGA',id_guia:d.guias.at(-1)?.id,monto}});
  return {mensaje:`Pago confirmado: S/ ${monto.toFixed(2)}. Factura ${f?.numero||''} emitida.`,factura:f};
}

// Entrega en la parada del cliente (TMS): POD, factura electrónica automática y, si es al contado, el pago de esa entrega.
export async function entregaTMS(repo,a){
  const {pedido,d}=await cargar(repo,a.id_pedido),g=a.id_guia?d.guias.find(x=>x.id===a.id_guia):d.guias.find(x=>x.estado==='DESPACHADA'&&x.transporte?.paradas);
  if(!g)falla('No hay un camión en la parada del cliente.');
  // Venta del examen: la constancia la firma quien recibe (nombre escrito, no inventado) y la factura NO se emite aquí.
  // El agente de Finanzas evalúa la entrega y recomienda; una persona de Finanzas autoriza la factura (y, al contado, confirma el pago).
  if(a.tms){
    const nombre=String(a.recibido_por||'').trim(),hora=String(a.hora||ahoraTMS(a).slice(11,16));
    if(!nombre)falla('Escribe el nombre de quien recibe la entrega: la constancia (POD) no se puede firmar a nombre de otro.');
    const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:nombre,hora});
    if(r.bloqueado)return r;
    const est=r.decision?.estado,contado=pedido.forma_pago==='CONTADO';
    return {...r,mensaje:`Entrega registrada: recibió ${nombre} a las ${hora}. `+(est==='PUEDE_FACTURARSE'?`El agente de Finanzas recomienda facturar; una persona de Finanzas debe autorizar la factura${contado?' y confirmar el pago al contado cobrado en la entrega':''}.`:`Decisión de facturación: ${String(est||'').replaceAll('_',' ')}. ${r.decision?.motivo||''}`)};
  }
  const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:a.recibido_por||pedido.cliente?.contacto||'Encargado de recepción',hora:a.hora||ahoraTMS(a).slice(11,16)});
  if(r.bloqueado)return r;
  // Factura electrónica de lo entregado (automática en el flujo TMS: el pago depende de ella).
  if(!r.factura){const n=await cargar(repo,a.id_pedido);if(pendientePorFacturar(sumarLineas(n.d.recepciones),lineasCubiertas(n.d)).length){const x=await facturar(repo,{id_pedido:a.id_pedido,hoy:reloj(a),actor:'Agente de Finanzas (automático)'});r.factura=x.factura;r.cuenta_por_cobrar=x.cuenta_por_cobrar;}}
  let pago=null;
  if(pedido.forma_pago==='CONTADO'){
    const n=await cargar(repo,a.id_pedido),f=r.factura||n.d.facturas.at(-1),cxc=f&&n.d.cxc.find(c=>c.id_factura===f.id&&Number(c.saldo)>0);
    if(cxc){const monto=Number(cxc.saldo);await validarAbonoConEvidencia(repo,{...a,id_cxc:cxc.id,monto,referencia:'CONTADO-'+String(f.numero).replace(/[^A-Z0-9-]/gi,''),fecha:reloj(a)});
      await anotar(repo,n.pedido,n.d,reloj(a),{agente:AGENTES.finanzas,rol:'Tesorería',actor:'C.P.C. Roberto Chávez (OP-FIN-02)',accion:`Registró el pago al contado de S/ ${monto.toFixed(2)} de esta entrega (${f.numero})`,detalle:{tipo:'PAGO_CONTRA_ENTREGA',id_guia:g.id,monto}});
      pago={monto,factura:f.numero};}
  }
  return {...r,pago,mensaje:pago?`Entrega y pago registrados: S/ ${pago.monto.toFixed(2)} (factura ${pago.factura}).`:`Entrega registrada${r.factura?`; factura ${r.factura.numero} emitida`:''}.`};
}
// Cobro de un pedido a crédito por abonos: cada llamada aplica UN abono del cliente a la factura abierta más antigua
// (50 % del importe facturado; el último abono cancela el saldo). Cada abono lleva su referencia bancaria propia.
export const ABONO_CREDITO_PCT=50;
export async function cobroCredito(repo,a){
  const {pedido,d}=await cargar(repo,a.id_pedido);
  if(pedido.forma_pago!=='CREDITO')falla('Este pedido no es a crédito.');
  const abiertas=d.cxc.filter(c=>Number(c.saldo)>0).sort((x,y)=>String(x.vencimiento).localeCompare(String(y.vencimiento)));
  if(!abiertas.length)return {mensaje:'El pedido ya está pagado.'};
  const c=abiertas[0],f=d.facturas.find(x=>x.id===c.id_factura),previos=d.cobros.filter(x=>x.id_cxc===c.id).length;
  const cuota=Math.round(Number(c.monto)*ABONO_CREDITO_PCT)/100,saldo=Number(c.saldo),monto=Math.round(Math.min(saldo,cuota)*100)/100;
  const ultimo=!!a.saldar||saldo-monto<0.01,ref='ABONO-'+String(f?.numero||c.id).replace(/[^A-Z0-9-]/gi,'')+'-'+(previos+1);
  const r=await validarAbonoConEvidencia(repo,{...a,id_cxc:c.id,monto:ultimo?saldo:monto,referencia:ref,fecha:reloj(a)});
  if(r.bloqueado)return r;
  const quedan=d.cxc.filter(x=>x.id!==c.id&&Number(x.saldo)>0).reduce((s,x)=>s+Number(x.saldo),0)+(ultimo?0:saldo-monto);
  return {mensaje:`Abono ${previos+1} del cliente: S/ ${(ultimo?saldo:monto).toFixed(2)} a ${f?.numero||'la factura'} (ref. ${ref}). `+(quedan>0.009?`Saldo por cobrar del pedido: S/ ${quedan.toFixed(2)}.`:'El pedido queda cobrado por completo.'),monto:ultimo?saldo:monto,referencia:ref,saldo_pedido:Math.round(quedan*100)/100};
}

// Autorización de la factura por una persona de Finanzas (venta del examen). Al contado, la misma persona confirma
// el pago que el chofer cobró en la entrega: la factura queda emitida y pagada. A crédito nace la cuenta por cobrar.
export async function autorizarFactura(repo,a){
  if(!a.requiere_autorizacion)return intentarFacturar(repo,a);
  const r=await intentarFacturar(repo,{...a,autoriza:a.autoriza===true});
  if(r.bloqueado||!r.factura)return r;
  const {pedido,d}=await cargar(repo,a.id_pedido);
  if(pedido.forma_pago!=='CONTADO')return {...r,mensaje:`Factura ${r.factura.numero} emitida por S/ ${Number(r.factura.total).toFixed(2)}. Nace la cuenta por cobrar a ${pedido.cliente?.plazo_credito_dias||30} días.`};
  const cxc=d.cxc.find(c=>c.id_factura===r.factura.id&&Number(c.saldo)>0);
  if(cxc){const hoy=reloj(a),monto=Number(cxc.saldo);
    await validarAbonoConEvidencia(repo,{...a,id_cxc:cxc.id,monto,referencia:'CONTADO-'+String(r.factura.numero).replace(/[^A-Z0-9-]/gi,''),fecha:hoy});
    await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Tesorería',actor:'Responsable de Finanzas (demo)',accion:`Confirmó el pago al contado de S/ ${monto.toFixed(2)} cobrado en la entrega (${r.factura.numero})`,detalle:{tipo:'PAGO_CONTRA_ENTREGA',id_factura:r.factura.id,monto}});
    return {...r,pagado:monto,mensaje:`Factura ${r.factura.numero} emitida y pagada al contado: S/ ${monto.toFixed(2)}.`};}
  return r;
}

// Respuesta natural de «¿Dónde estás?» con varias paradas: dónde va, a qué velocidad, consumo y la próxima parada.
function ubicacionParadas(t,tel,hhmm){
  const px=tel.proxima,prop=tel.paradas.find(p=>p.propio),hechas=tel.paradas.filter(p=>p.estado==='ENTREGADA').length;
  const donde=tel.estado==='EN_CLIENTE'?`Estoy en ${prop.cliente}, esperando confirmar la entrega`:tel.estado==='EN_DESCARGA_PARADA'?`Estoy descargando en ${px?.cliente||'una parada'}`:tel.estado==='EN_DESCARGA'?`Estoy descargando tu pedido en ${prop.cliente} (${tel.descarga?.pct||0} %)`:tel.estado==='RUTA_COMPLETA'?'Terminé todas las entregas de la ruta':`Voy en camino por ${t.ruta?.via||'la ruta elegida'}${px?`, próximo a ${px.distrito||px.cliente}`:''}`;
  return `${donde}. Camión ${t.vehiculo} (placa ${t.placa}) con ${t.conductor}.\n• Recorrido: ${tel.km} de ${tel.km_total} km (${tel.pct} %) · tu pedido: ${tel.pct_pedido} % del tramo\n• Velocidad ${tel.vel} km/h · combustible usado ${tel.galones} gal\n• Paradas: ${hechas} de ${tel.paradas.length} entregadas${px?`\n• Próxima parada: ${px.orden}. ${px.cliente}${px.distrito?` (${px.distrito})`:''} · a ${px.km_restante} km · llegada ${hhmm(px.eta)}${px.propio?' (es tu pedido)':''}`:''}`;
}
