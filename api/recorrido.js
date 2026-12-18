import {proyectarCobro} from '../lib/recorrido.js';
import {interpretarOperativo} from '../lib/ia-operativa.js';
import {enSimulacion,consulta} from '../lib/db.js';
import {respuesta,errorJson,metodo,falla} from '../lib/http.js';
import {conRepo} from '../lib/recorrido-db.js';
import {ahoraWMS,conWMS,sincronizarWMS,leerWMS,liberarLoteTx,rechazarLoteTx,ID_LOTE} from '../lib/wms.js';
import {TABLAS_SIM} from '../lib/recorrido-db.js';
import {contabilizarEnSesion} from '../lib/contabilidad.js';
import {economiaPedido} from '../public/fin-modelo.js';
import {prepararAbas,sincronizarAbas,leerAbas,accionAbas,chatAbas,anotarBotonAbas} from '../lib/abastecimiento.js';
import {relojActual} from '../lib/reloj-ctx.js';
import {leerFinanzas,chatFinanzas,anotarBotonFin,accionBanco} from '../lib/finanzas.js';
import {redactarNatural} from '../lib/ia-chat.js';
import {leerPendientes} from '../lib/pendientes.js';
import {estadoCuenta} from '../lib/cuenta-cliente.js';
import {leerTorre} from '../lib/torre-control.js';
import {chatTorre} from '../lib/torre-chat.js';
import {modoHistorico} from '../lib/reloj-ctx.js';
// Hora simulada de cada registro del recorrido (una vez por simulación y por instancia).
const conHoraSim=new Set();
async function prepararRelojTablas(sesion){
  if(conHoraSim.has(sesion))return;
  for(const t of TABLAS_SIM)await consulta(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ahora_sim text`);
  await consulta(`ALTER TABLE guias_remision ADD COLUMN IF NOT EXISTS estados_sim jsonb`);
  conHoraSim.add(sesion);
}
import {iniciarCasoS15} from '../lib/caso-s15.js';
import {iniciarCasoPC4} from '../lib/caso-pc4.js';
import {prepararPedido,proponerCambioEntrega,responderClienteCambio,decidirCambioEntrega,despachar,confirmarRecepcion,facturar,registrarCobro,conciliarPedido,liberarProduccion,seguimiento,chatAlmacen,confirmarEmbalaje,planificarTransporte,salirConGuia,reportarRetraso,chatTransporte,finalizarAlmacen,recibirYFacturar,rutaTMS,incidenteTMS,aprobarDesvioTMS,pagoContraEntregaTMS,tmsElegirVehiculo,tmsTripulacion,tmsRutas,tmsConfirmarRuta,tmsConfirmarCarga,tmsConfirmarDocs,tmsObservarDocs,entregaTMS,cobroCredito,simularFallaIntegracion,restablecerIntegracion,autorizarFactura,pagoContado,revisarIncidenciaPicking,registrarAnticipo,validarAbonoConEvidencia,intentarFacturar} from '../lib/recorrido.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const id=(v,nombre)=>{if(typeof v!=='string'||!UUID.test(v))falla(`${nombre} inválido.`);return v;};
// Solo se aceptan datos de negocio. El actor y el reloj los fija el servidor, no el navegador.
const comunes=x=>({id_pedido:id(x.id_pedido,'Pedido')});
const acciones={
  proyectar_cobro:x=>({...comunes(x),id_cxc:id(x.id_cxc,'Cuenta por cobrar'),fecha:x.fecha}),
  registrar_anticipo:x=>({...comunes(x),monto:x.monto,referencia:x.referencia}),
  revisar_incidencia:x=>({...comunes(x),id_incidencia:id(x.id_incidencia,'Incidencia'),comentario:x.comentario}),
  finalizar_almacen:x=>comunes(x),
  embalar:x=>({...comunes(x),conforme:x.conforme===true}),
  planificar_transporte:x=>({...comunes(x),vehiculo:x.vehiculo,ventana:x.ventana,fecha:x.fecha,hora_salida:x.hora_salida}),
  salida_guia:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía')}),
  retraso:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía'),minutos:x.minutos}),
  chat_transporte:x=>{if(typeof x.mensaje!=='string'||!x.mensaje.trim()||x.mensaje.length>500)falla('Mensaje inválido.');return {...comunes(x),mensaje:x.mensaje,id_guia:x.id_guia?id(x.id_guia,'Guía'):undefined};},
  chat_almacen:x=>{if(typeof x.mensaje!=='string'||!x.mensaje.trim()||x.mensaje.length>500)falla('Mensaje inválido (máximo 500 caracteres).');return {...comunes(x),mensaje:x.mensaje,producto_contexto:x.producto_contexto};},
  preparar:x=>({...comunes(x),lineas:x.lineas,auto_proponer:true}),
  liberar_calidad:x=>({...comunes(x),fecha:x.fecha}),
  proponer_cambio_entrega:x=>({...comunes(x),lineas:x.lineas,motivo:x.motivo}),
  responder_cambio_entrega:x=>({...comunes(x),id_solicitud:id(x.id_solicitud,'Solicitud'),aceptar:!!x.aceptar}),
  decidir_cambio_entrega:x=>({...comunes(x),id_solicitud:id(x.id_solicitud,'Solicitud'),decision:x.decision,comentario:x.comentario}),
  despachar:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía')}),
  confirmar_recepcion:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía'),lineas:x.lineas,fecha:x.fecha,recibido_por:x.recibido_por,hora:x.hora}),
  facturar:x=>({...comunes(x),fecha:x.fecha,autoriza:x.autoriza===true}),
  registrar_cobro:x=>({...comunes(x),id_cxc:id(x.id_cxc,'Cuenta por cobrar'),monto:x.monto,fecha:x.fecha,referencia:x.referencia}),
  conciliar:x=>comunes(x),
  tms_ruta:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía'),alternativas:Array.isArray(x.alternativas)?x.alternativas:[],leg2:x.leg2&&typeof x.leg2==='object'?x.leg2:null}),
  tms_incidente:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía'),tipo:String(x.tipo||'')}),
  tms_aprobar_desvio:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía')}),
  tms_pago_contra_entrega:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía')}),
  tms_vehiculo:x=>({...comunes(x),vehiculo:String(x.vehiculo||'').slice(0,10)}),
  tms_tripulacion:x=>({...comunes(x),ayudante:x.ayudante?String(x.ayudante).slice(0,20):null,ayudantes:Array.isArray(x.ayudantes)?x.ayudantes.slice(0,4).map(y=>String(y).slice(0,20)):[]}),
  tms_confirmar_docs:x=>({...comunes(x),id_guia:x.id_guia?id(x.id_guia,'Guía'):null,observacion:String(x.observacion||'').slice(0,300)}),
  tms_observar_docs:x=>({...comunes(x),observacion:String(x.observacion||'').slice(0,300)}),
  tms_entrega:x=>({...comunes(x),id_guia:x.id_guia?id(x.id_guia,'Guía'):null,recibido_por:x.recibido_por,hora:x.hora}),
  cobro_credito:x=>({...comunes(x),saldar:x.saldar===true}),
  falla_integracion:x=>({...comunes(x)}),
  restablecer_integracion:x=>({...comunes(x)}),
  tms_rutas:x=>({...comunes(x),alternativas:Array.isArray(x.alternativas)?x.alternativas:[]}),
  tms_confirmar_ruta:x=>({...comunes(x),ruta:String(x.ruta||'').slice(0,10)}),
  tms_confirmar_carga:x=>({...comunes(x),id_guia:id(x.id_guia,'Guía'),salir:x.salir!==false}),
  pago_contado:x=>({...comunes(x),monto:Number(x.monto)})
};
const funciones={
  proyectar_cobro:proyectarCobro,
  registrar_anticipo:registrarAnticipo,
  revisar_incidencia:revisarIncidenciaPicking,
  finalizar_almacen:finalizarAlmacen,
  embalar:confirmarEmbalaje,planificar_transporte:planificarTransporte,salida_guia:salirConGuia,retraso:reportarRetraso,chat_transporte:chatTransporte,
  chat_almacen:chatAlmacen,
  preparar:prepararPedido,proponer_cambio_entrega:proponerCambioEntrega,responder_cambio_entrega:responderClienteCambio,liberar_calidad:liberarProduccion,
  decidir_cambio_entrega:decidirCambioEntrega,despachar:salirConGuia,confirmar_recepcion:recibirYFacturar,facturar:autorizarFactura,registrar_cobro:validarAbonoConEvidencia,conciliar:conciliarPedido,
  tms_vehiculo:tmsElegirVehiculo,tms_tripulacion:tmsTripulacion,tms_rutas:tmsRutas,tms_confirmar_ruta:tmsConfirmarRuta,tms_confirmar_carga:tmsConfirmarCarga,pago_contado:pagoContado,tms_confirmar_docs:tmsConfirmarDocs,tms_observar_docs:tmsObservarDocs,tms_entrega:entregaTMS,falla_integracion:simularFallaIntegracion,restablecer_integracion:restablecerIntegracion,cobro_credito:cobroCredito,
  tms_ruta:rutaTMS,tms_incidente:incidenteTMS,tms_aprobar_desvio:aprobarDesvioTMS,tms_pago_contra_entrega:pagoContraEntregaTMS
};

async function atender(req,res){
  try{
    metodo(req,['GET','POST']);
    // Las tablas del recorrido se crean la primera vez que la simulación las usa (también en simulaciones ya abiertas).
    await consulta('SELECT public.demo_pc4_configurar($1::uuid)',[req.headers['x-demo-session']]);
    await prepararRelojTablas(String(req.headers['x-demo-session']));
    const ahora=ahoraWMS(req.headers['x-demo-ahora']);
    if(req.method==='GET'){
      // Almacén (WMS): sincroniza los lotes que llegaron de Producción (TRP) y devuelve inventario, ocupación y eventos.
      if(req.query?.wms==='1')return respuesta(res,200,{ok:true,wms:await conWMS(async q=>{if(!modoHistorico())await sincronizarWMS(q,ahora);return leerWMS(q,ahora);})});
      // Abastecimiento (MRP, acopio, compras): sincroniza solo en el presente y devuelve el estado a la hora consultada.
      if(req.query?.abas==='1')return respuesta(res,200,{ok:true,abas:await conWMS(async q=>{await prepararAbas(q,req.headers['x-demo-session']);if(!modoHistorico())await sincronizarAbas(q,ahora);const r=relojActual();return leerAbas(q,ahora,{historico:modoHistorico(),frontera:r?.frontera});})});
      // Finanzas operativas y gerenciales: P&L, caja, CxC/CxP, presupuesto y radiografía de cada pedido.
      if(req.query?.torre==='1')return respuesta(res,200,{ok:true,torre:await leerTorre({ahora,historico:modoHistorico(),sesion:req.headers['x-demo-session'],id_pedido:UUID.test(req.query?.id_pedido||'')?req.query.id_pedido:null})});
      if(req.query?.cuenta==='1')return respuesta(res,200,{ok:true,cuenta:await estadoCuenta(String(req.query.id_cliente||'').slice(0,40),ahora)});
      if(req.query?.pendientes==='1')return respuesta(res,200,{ok:true,pendientes:await leerPendientes({ahora,historico:modoHistorico(),sesion:req.headers['x-demo-session'],id_pedido:UUID.test(req.query?.id_pedido||'')?req.query.id_pedido:null})});
      if(req.query?.fin==='1')return respuesta(res,200,{ok:true,finanzas:await leerFinanzas({ahora,historico:modoHistorico(),sesion:req.headers['x-demo-session'],id_pedido:UUID.test(req.query?.id_pedido||'')?req.query.id_pedido:null})});
      if(req.query?.listar==='1'){
        const pedidos=await consulta('SELECT p.id_pedido,p.id_cliente,p.estado,p.total,p.creado_en,c.razon_social FROM pedidos p JOIN clientes c ON c.id_cliente=p.id_cliente WHERE p.estado<>\'ANULADO\' ORDER BY p.creado_en DESC,p.id_pedido');
        return respuesta(res,200,{ok:true,pedidos});
      }
      const pedido=id(req.query?.id_pedido,'Pedido');
      // La posición real del lote (WMS) es la que lee el chat del operario.
      if(!modoHistorico()&&!['pc3','pc4','s15-normal','s15-excepcion'].includes(req.headers['x-demo-scenario']))await conWMS(q=>sincronizarWMS(q,ahora));
      return respuesta(res,200,{ok:true,frontera:relojActual()?.frontera||null,seguimiento:await conRepo(repo=>seguimiento(repo,pedido),{lectura:true})});
    }
    const accion=req.body?.accion;
    // Botón «Iniciar caso PC4»: deja listo el pedido de 360 cajas ya confirmado (idempotente).
    if(accion==='iniciar_caso_s15'){
      const modo=req.headers['x-demo-scenario'];if(!['s15-normal','s15-excepcion'].includes(modo))falla('Abre un ambiente S15 independiente.');
      const caso=await iniciarCasoS15(modo);
      return respuesta(res,200,{ok:true,resultado:caso,seguimiento:await conRepo(repo=>seguimiento(repo,caso.id_pedido),{lectura:true})});
    }
    if(accion==='iniciar_caso_pc4'){
      const caso=await iniciarCasoPC4();
      return respuesta(res,200,{ok:true,resultado:caso,seguimiento:await conRepo(repo=>seguimiento(repo,caso.id_pedido),{lectura:true})});
    }
    if(typeof accion==='string'&&(accion.startsWith('abas_')||accion==='chat_abastecimiento')){
      const r=await conWMS(async q=>{await prepararAbas(q,req.headers['x-demo-session']);await sincronizarAbas(q,ahora);
        let resultado;
        if(accion==='chat_abastecimiento')resultado=await chatAbas(q,req.body?.mensaje,ahora);
        else{resultado=await accionAbas(q,req.body||{},ahora);
          // Auditoría conversacional: el clic queda en el chat SIE con su resultado.
          const b=req.body||{},txt={abas_aprobar_oc:`[Botón] Aprobar ${b.id_oc}`,abas_rechazar_oc:`[Botón] Rechazar ${b.id_oc}`,abas_recibir_oc:`[Botón] Registrar recepción de ${b.id_oc}: ${b.conformes} conformes, ${b.danadas} dañadas/faltantes${b.incidente?' · '+b.incidente:''}`,
            abas_factura_proveedor:`[Proveedor] Envía la factura ${b.numero} de ${b.id_oc} (cotejo a 3 vías)`,abas_proponer_lote:'[Botón] Agente de Finanzas propone un lote de pago',abas_aplicar_pago_lote:`[Botón] Agente de Finanzas aplica el pago del lote ${b.id_lote}`,abas_decidir_caso:`[Jefatura de Finanzas] ${b.decision} el caso ${b.id_caso}`,abas_fijar_parametro:`[Jefatura de Finanzas] Fija ${b.clave} en ${b.valor}`,abas_dictamen:`[Botón] ${b.aprobar?'Aprobar calidad':'Rechazar'} cisterna ${b.id_cisterna}${b.aprobar?'':' por '+(b.motivo||'')}`,
            abas_programar_cisterna:`[Botón] Programar cisterna desde ${b.cal}`,abas_ajustar_inventario:`[Botón] Ajuste de inventario: ${b.cantidad} ${b.insumo} (${b.motivo})`,abas_nueva_oc:`[Botón] Nueva OC manual: ${b.cantidad} ${b.insumo}`,abas_aprobar_cisternas:'[Botón] Aprobar todas las cisternas listas',abas_ot_abrir:`[Mantenimiento] Abrir OT en ${b.cal} (${b.equipo})`,abas_ot_cerrar:`[Mantenimiento] Cerrar ${b.id}`,abas_ofrecer_producto:`[Proveedor] Fija su precio de ${b.insumo}`,abas_quitar_producto:`[Proveedor] Retira ${b.insumo} de su catálogo`,abas_aceptar_oc:`[Proveedor] Acepta la orden de compra ${b.id_oc}`,abas_alta_proveedor:`[Proveedores] Alta del proveedor ${b.razon_social}`,abas_cambiar_cuenta_proveedor:`[Proveedores] Cambio de cuenta de ${b.id_proveedor}`,abas_verificar_cuenta_proveedor:`[Finanzas] Verifica la cuenta de ${b.id_proveedor}`}[accion];
          if(txt)await anotarBotonAbas(q,txt,'✅ '+resultado.mensaje,ahora);
          if(accion==='abas_aplicar_pago_lote'||accion==='abas_decidir_caso')await anotarBotonFin(txt,'✅ '+resultado.mensaje,null,ahora).catch(()=>{});}
        return {resultado,abas:await leerAbas(q,ahora)};});
      return respuesta(res,200,{ok:true,...r});
    }
    if(accion==='banco_identificar'||accion==='banco_escalar'){
      const b=req.body||{},sesion=req.headers['x-demo-session'];
      const resultado=await accionBanco({accion,id_linea:/^BAN-[0-9A-Z]{6}$/.test(b.id_linea||'')?b.id_linea:falla('Línea del banco inválida.'),id_cxc:accion==='banco_identificar'?id(b.id_cxc,'Cuenta por cobrar'):undefined,nota:b.nota},{ahora,sesion});
      return respuesta(res,200,{ok:true,resultado,finanzas:await leerFinanzas({ahora,sesion})});
    }
    if(accion==='chat_orquestador')return respuesta(res,200,{ok:true,resultado:await chatTorre({mensaje:req.body?.mensaje,id_pedido:UUID.test(req.body?.id_pedido||'')?req.body.id_pedido:null,ahora,sesion:req.headers['x-demo-session']})});
    if(accion==='chat_finanzas'){
      const idp=req.body?.id_pedido&&UUID.test(req.body.id_pedido)?req.body.id_pedido:null;
      const resultado=await chatFinanzas({mensaje:req.body?.mensaje,id_pedido:idp,ahora,sesion:req.headers['x-demo-session'],requiere_autorizacion:!['pc3','pc4','s15-normal','s15-excepcion'].includes(req.headers['x-demo-scenario'])});
      return respuesta(res,200,{ok:true,resultado,finanzas:await leerFinanzas({ahora,sesion:req.headers['x-demo-session'],id_pedido:idp})});
    }
    // Calidad (OP-QM-01) decide sobre el lote completo: la persona pulsa el botón; el servidor fija actor y reloj.
    if(accion==='wms_liberar_lote'||accion==='wms_rechazar_lote'){
      const lote=String(req.body?.id_lote||'');if(!ID_LOTE.test(lote))falla('Lote inválido.');
      const r=await conWMS(async q=>{await sincronizarWMS(q,ahora);
        const resultado=accion==='wms_liberar_lote'?await liberarLoteTx(q,lote,ahora):await rechazarLoteTx(q,lote,req.body?.motivo,ahora);
        return {resultado,wms:await leerWMS(q,ahora)};});
      return respuesta(res,200,{ok:true,...r});
    }
    if(!Object.hasOwn(acciones,accion))falla('Acción no reconocida.');
    // Antes de cualquier acción del pedido, los lotes que ya llegaron de Producción existen en el almacén.
    if(!['pc3','pc4','s15-normal','s15-excepcion'].includes(req.headers['x-demo-scenario']))await conWMS(q=>sincronizarWMS(q,ahora));
    const args=acciones[accion](req.body||{});
    // Venta normal exige autorización de Finanzas; las rutas históricas conservan sus pruebas.
    args.requiere_autorizacion=!['pc3','pc4','s15-normal','s15-excepcion'].includes(req.headers['x-demo-scenario']);
    // Venta normal: Transporte usa el TMS en vivo (flota multi-camión, Google Maps, telemetría por reloj simulado).
    args.tms=args.requiere_autorizacion;
    // Consulta al proveedor fuera de la transacción de escritura; se revalidan todos los datos al ejecutar.
    let motor=null;
    if(accion==='chat_almacen'||accion==='chat_transporte'){
      const estado=await conRepo(repo=>seguimiento(repo,args.id_pedido),{lectura:true});
      const p=await interpretarOperativo(accion==='chat_almacen'?'almacen':'transporte',args.mensaje,estado,args.producto_contexto);
      args.mensaje=p.mensaje;motor=p.motor;
    }
    const resultado=await conRepo(async repo=>({resultado:{...await funciones[accion](repo,args),...(motor?{motor}:{})},seguimiento:await seguimiento(repo,args.id_pedido)}));
    // Almacén y Transporte: la respuesta de las reglas se redacta en lenguaje natural (sin cambiar cifras ni códigos).
    if((accion==='chat_almacen'||accion==='chat_transporte')&&resultado.resultado?.mensaje){const red=await redactarNatural({area:accion==='chat_almacen'?'almacen':'transporte',pregunta:req.body?.mensaje,respuesta:resultado.resultado.mensaje});if(red.motor!=='reglas'){resultado.resultado.mensaje=red.texto;resultado.resultado.motor=red.motor;}}
    // Acciones de Finanzas hechas con botón: quedan escritas en el chat de Finanzas con su resultado.
    const BOTON_FIN={registrar_cobro:b=>`[Botón] Registrar cobro de S/ ${Number(b.monto).toFixed(2)} (ref. ${b.referencia||'—'})`,registrar_anticipo:b=>`[Botón] Validar adelanto de S/ ${Number(b.monto).toFixed(2)} (ref. ${b.referencia||'—'})`,facturar:()=>'[Botón] Autorizar factura electrónica',conciliar:()=>'[Botón] Conciliar pedido – guía – factura',proyectar_cobro:b=>`[Botón] Actualizar previsión de cobro al ${b.fecha}`};
    if(BOTON_FIN[accion]){const r=resultado.resultado||{};const txt=r.bloqueado?'⛔ '+r.mensaje:r.factura?`✅ Factura ${r.factura.numero} por S/ ${Number(r.factura.total).toFixed(2)} registrada.`:r.duplicado?'Ese abono ya estaba registrado.':accion==='conciliar'?`✅ Conciliación: ${String(r.estado||'').replaceAll('_',' ').toLowerCase()}.`:'✅ Operación registrada.';
      await anotarBotonFin(BOTON_FIN[accion](req.body||{})+` · pedido #${String(args.id_pedido).slice(0,8).toUpperCase()}`,txt,args.id_pedido,ahora).catch(()=>{});}
    // Todo movimiento deja su asiento contable (si falla, la próxima lectura de Finanzas lo reintenta).
    if(!['pc3','pc4','s15-normal','s15-excepcion'].includes(req.headers['x-demo-scenario']))await contabilizarEnSesion(ahora,req.headers['x-demo-session'],{pedidos:resultado.seguimiento?.pedido?[{id_pedido:resultado.seguimiento.pedido.id_pedido,eco:economiaPedido(resultado.seguimiento)}]:[]});
    respuesta(res,200,{ok:true,...resultado});
  }catch(err){errorJson(res,err);}
}

// El recorrido posterior al pedido pertenece a la sesión de esta pestaña, igual que las demás operaciones.
export default async function handler(req,res){
  try{
    await enSimulacion(req,()=>atender(req,res));
  }catch(err){errorJson(res,err);}
}
