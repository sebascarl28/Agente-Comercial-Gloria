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
  return {pedido,d};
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
    ...sumarLineas(guiasSalidas(d)),...await repo.reservadoStock(pedido.id_pedido,hoy),...produccion.filter(p=>p.estado==='LIBERADA'&&(!fechaSimuladaActiva()||fechaProduccionLiberada(p,d)<=hoy))])}]));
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
  const pendientes=(await repo.produccionAsignada(pedido.id_pedido)).filter(p=>p.estado!=='LIBERADA'&&p.cajas>0);
  if(!pendientes.length)falla('No hay producción pendiente de liberación para este pedido.');
  const disponible=pendientes.map(p=>f10(p.fecha_disponibilidad)).sort().at(-1);
  const fecha=a.fecha?f10(a.fecha):(disponible<hoy?hoy:disponible); // sin fecha: el día en que queda disponible (o hoy, si ya pasó)
  if(!fechaValida(fecha))falla('Fecha de liberación inválida.');
  fechaNoPasada(fecha,hoy,'liberación');
  if(fechaSimuladaActiva()&&fecha>hoy)falla('Avanza la fecha de simulación al '+dmy(fecha)+' antes de registrar la liberación de Calidad.');
  for(const p of pendientes)if(fecha<f10(p.fecha_disponibilidad))falla(`La producción de ${p.id_producto} estará disponible el ${f10(p.fecha_disponibilidad)}; Calidad no puede liberarla antes.`);
  const actor=a.actor||'Calidad (demo)';
  await repo.liberarProduccion(pedido.id_pedido,pendientes.map(p=>p.id_asignacion));
  const filas=[];
  for(const p of pendientes)filas.push(await repo.insertar('liberaciones_calidad',{id_pedido:pedido.id_pedido,id_plan:p.id_plan,id_producto:p.id_producto,cajas:p.cajas,fecha,responsable:actor}));
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.calidad,rol:'Calidad',actor,accion:`Liberó ${totalCajas(pendientes)} cajas de producción el ${fecha}`,detalle:{liberaciones:filas.map(f=>({id_producto:f.id_producto,cajas:f.cajas,id_plan:f.id_plan,fecha}))}});
  return {liberadas:filas,fecha};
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
  const vehiculo=a.vehiculo?FLOTA.find(v=>v.id===a.vehiculo):vehiculoSugerido(carga);
  if(!vehiculo)falla(a.vehiculo?'Vehículo no encontrado en la flota.':'La carga excede la capacidad de toda la flota: despacha en varias salidas.');
  regla(()=>validarCarga(carga,vehiculo));
  const {ventana,delCliente}=ventanaDelViaje(pedido,a.ventana);
  const destino=[pedido.cliente?.direccion,pedido.cliente?.distrito].filter(Boolean).join(', ');
  const transporte={vehiculo:vehiculo.id,vehiculo_tipo:vehiculo.tipo,conductor:vehiculo.conductor,ventana,...carga,ruta:rutaPara(destino)};
  const pendiente=guiaPendiente(d);
  if(pendiente&&a.id_guia!==pendiente.id)falla('Confirma la salida de la guía emitida.');
  const numero=pendiente?pendiente.numero:'GR-'+rellenar(d.guias.length+1);
  const guia=pendiente?await repo.actualizar('guias_remision',pendiente.id,{estado:'DESPACHADA',transporte:{...pendiente.transporte,...transporte,salida_registrada:true}}):await repo.insertar('guias_remision',{id_pedido:pedido.id_pedido,numero,fecha,lineas,estado:'DESPACHADA',transporte});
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
export async function intentarFacturar(repo,a){
 const {pedido,d}=await cargar(repo,a.id_pedido);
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
  if(conAnticipo)await aplicarEvento(repo,pedido,d,hoy,{lineas:pendiente,aplicado,bruto,id_factura:factura.id,anticipos:fin.anticipos.map(e=>e.id_factura)});
  if(totalCajas(lineasCubiertas(d))>=totalCajas(pedido.lineas))await estadoPedidoTras(repo,pedido,'FACTURADO');
  await anotar(repo,pedido,d,hoy,{agente:AGENTES.finanzas,rol:'Finanzas',actor:a.actor||'Finanzas (demo)',accion:`Emitió la factura ${numero} por S/ ${monto.total.toFixed(2)} (${totalCajas(pendiente)} cajas entregadas)`,detalle:{tipo:'FACTURA_EMITIDA',id_factura:factura.id,id_pedido:pedido.id_pedido,numero,total:monto.total,subtotal:monto.subtotal,igv:monto.igv,vencimiento,recepciones:d.recepciones.filter(r=>!d.bitacora.some(e=>e.detalle?.tipo==='FACTURA_EMITIDA'&&e.detalle.recepciones?.some(p=>p.id_recepcion===r.id))).map(r=>({id_recepcion:r.id,id_guia:r.id_guia,guia:d.guias.find(g=>g.id===r.id_guia)?.numero,fecha:r.fecha}))}});
  return {factura,cuenta_por_cobrar:cxc,anticipo_aplicado:aplicado};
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
  resultado.lotes=resultado.lotes.map(l=>({...l,ubicacion_demo:ubicacionDemo(l.id_lote)}));
  resultado.incidencias_picking=incidenciasPicking(resultado.bitacora);
  resultado.incidencias_pod=rechazosPOD(d);
  resultado.version_agente=typeof process!=='undefined'?process.env.VERCEL_GIT_COMMIT_SHA||null:null;
  const fin=estadoAnticipo(pedido,d);
  resultado.finanzas={...fin,anticipos:fin.anticipos.map(x=>({id_factura:x.id_factura,monto:x.monto,fecha:x.fecha})),facturado:totalFacturado(d),cobrado:soles(d.cobros.reduce((t,c)=>t+centimos(c.monto),0)),por_facturar:soles(Math.max(0,centimos(pedido.total)-centimos(totalFacturado(d)))),aplicaciones:d.bitacora.filter(e=>e.detalle?.tipo==='ANTICIPO_APLICADO').map(e=>e.detalle)};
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
    return contestar(datos.length?'Lotes reservados vigentes, en orden FEFO por producto:\n'+datos.join('\n'):'No hay lotes reservados liberados y vigentes para esa consulta. Revisa Calidad o producción asignada.');
  }
  if(t.tipo==='alternativas'){
    const lotes=repo.lotesAlternativos?await repo.lotesAlternativos(a.id_pedido,t.producto,rec.hoy):[];
    return contestar(lotes.length?'Encontré alternativas libres, ordenadas por vencimiento:\n'+lotes.map(l=>l.id_lote+' · '+(ubicacionDemo(l.id_lote)||'sin posición simulada')+' · '+l.libres+' cajas libres · vence '+l.fecha_vencimiento).join('\n')+'\nLa consulta no cambia reservas. Solicita reasignación al supervisor antes de recoger.':'No encontré otro lote libre, liberado y vigente. No tomaré stock de otro pedido; revisa producción o reporta el faltante al cierre.');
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
        aviso+='\nFaltan '+cantidad+' cajas de '+nombre(f.producto)+'. '+(alternativos.length?'Encontré '+alternativos.map(l=>l.id_lote+' ('+l.libres+' libres)').join(', ')+'. Requiere reasignación antes de recoger.':'No hay otro lote libre, liberado y vigente. Verifica el lote asignado o reporta la incidencia.');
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
  const carga=cargaDe(lineas),vehiculo=a.vehiculo?FLOTA.find(v=>v.id===a.vehiculo):vehiculoSugerido(carga);
  regla(()=>validarCarga(carga,vehiculo));
  const {ventana,delCliente}=ventanaDelViaje(pedido,a.ventana);
  const destino=[pedido.cliente?.direccion,pedido.cliente?.distrito].filter(Boolean).join(', ');
  if(!destino)falla('Falta la dirección de entrega confirmada.');
  const ruta=rutaPara(destino),horario=regla(()=>planHorario(ventana,a.hora_salida,ruta.tiempo_min,{delCliente}));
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
  validarTramo(pedido,d,g.lineas,f10(g.fecha));
  const resultado=await despachar(repo,{id_pedido:a.id_pedido,hoy:reloj(a),id_guia:g.id,lineas:g.lineas,fecha:f10(g.fecha),vehiculo:g.transporte.vehiculo,ventana:g.transporte.ventana,actor:'Conductor (demo)'});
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
  if(/^(?:ya sali|estoy saliendo|confirmar salida|confirmo salida|inicio traslado|iniciar traslado)[.!]?$/.test(m)){
    const salida=await salirConGuia(repo,{...a,id_guia:g.id});
    return responder(salida.estado==='ENTREGADA'?'Este traslado ya fue entregado.':'Salida registrada con '+g.numero+'. ETA prevista: '+(t.eta_actual||t.eta_prevista||'consulta el horario')+'.');
  }
  const retraso=m.match(/\b(\d+)\s*(?:minutos|min)\b/);
  if(retraso&&/\b(?:retraso|demora|demorar|trafico|atraso)\b/.test(m)&&!/[?¿]/.test(m)&&!/\b(?:no|quizas|creo|podria)\b/.test(m)){
    const res=await reportarRetraso(repo,{...a,id_guia:g.id,minutos:Number(retraso[1])});
    return responder('Demora total registrada. Nueva ETA: '+res.transporte.eta_actual+'. '+(res.transporte.riesgo_ventana?'La ventana acordada está en riesgo. Comercial recibió una alerta.':'La ETA permanece dentro de la ventana acordada.'));
  }
  const textoPOD=String(a.mensaje||'').trim().replace(/^(?:ya\s+)?entregu[eé]\s+(?:el pedido|la mercader[ií]a)[,.;]\s*(?:recibi[oó])\s+/iu,'Entregado a ');
  const pod=textoPOD.match(/^(?:entregu[eé]|entregado|entrega confirmada)[.!]?\s*(?:a\s+|recibi[oó]\s+)?([\p{L}][\p{L} .'-]{2,79}?)\s+(?:a las?\s+)?((?:[01]\d|2[0-3]):[0-5]\d)[.!]?$/iu);
  if(pod&&!/[?¿]/.test(m)){const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:pod[1].trim(),hora:pod[2]});return responder(r.bloqueado?r.mensaje:'Entrega registrada. '+(r.factura?'Finanzas emitió '+r.factura.numero+' por S/ '+Number(r.factura.total).toFixed(2)+' y creó la cuenta por cobrar.':r.anticipo_aplicado?'La entrega quedó cubierta por el anticipo; no se duplicó la factura.':'La entrega y su facturación ya estaban registradas.'));}
  if(g.estado==='DESPACHADA'&&!/[?¿]/.test(m)&&/^(?:ya entregue|entregue|entregado|entrega confirmada|confirmar entrega|confirmo entrega)(?:[.!]?\s*$|\s+(?:a las?\s+)?\d{1,2}:\d{2}[.!]?$|\s+sin\b)/.test(m)){const r=await recibirYFacturar(repo,{...a,id_guia:g.id,recibido_por:'',hora:''});return responder(r.mensaje);}
  if(/\b(?:llegue|entregue|entregado|recepcion|pod|recibio)\b/.test(m))return responder('Dime quién recibió y a qué hora, por ejemplo: «Entregado a Juan Pérez a las 10:30». Registraré la constancia y Finanzas facturará solo lo que corresponda.');
  return responder('Servicio '+g.numero+' · '+g.estado+'. Vehículo '+(t.vehiculo||'—')+' · '+(t.conductor||'—')+'. Destino: '+(t.ruta?.destino||'—')+'. Ventana '+(t.ventana||'—')+'. ETA '+(t.eta_actual||t.eta_prevista||'—')+'. Puedes confirmar la salida o reportar una demora total en minutos.');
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
 if(g.estado==='DESPACHADA'){const error=errorConstancia(a);if(error)return bloquearPOD(repo,pedido,d,a,g,error);}
 const recepcion=g.estado==='ENTREGADA'?d.recepciones.filter(x=>x.id_guia===g.id).at(-1):await confirmarRecepcion(repo,a);
 const nuevo=await cargar(repo,a.id_pedido),pendiente=pendientePorFacturar(sumarLineas(nuevo.d.recepciones),lineasCubiertas(nuevo.d));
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
