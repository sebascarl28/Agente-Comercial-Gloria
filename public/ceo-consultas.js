import {posicionDemo} from './seguimiento-demo.js?v=2';
// Lectura exclusiva de datos obtenidos de /api/recorrido; no ejecuta operaciones ni inventa información.
const norm=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function areaCEO(pregunta,r){const m=norm(pregunta);if(/factur|cobro|cobrar|pago|saldo|credito|finanza|concili/.test(m))return 'ag_finanzas';if(/transport|despach|camion|conductor|ubicacion|ruta|eta|guia|entreg/.test(m))return 'ag_transporte';if(/picking|almacen|prepara|embala|lote|stock|calidad|produccion/.test(m))return 'ag_almacen';return ({Finanzas:'ag_finanzas',Transporte:'ag_transporte',Almacén:'ag_almacen',Calidad:'ag_almacen',Comercial:'ag_comercial'})[r?.orquestacion?.agente]||'ag_comercial';}
const money=x=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(x||0));
const qty=x=>Number(x||0);
const fmt=x=>x?String(x).slice(0,10).split('-').reverse().join('/'):'sin fecha registrada';
export function responderCEO(pregunta,r,productos=[]){
 if(!r?.pedido||!r.cifras)return 'No hay un pedido válido para consultar.';
 const m=norm(pregunta),c=r.cifras,fin=r.finanzas||{},o=r.orquestacion||{};
 const nombre=id=>productos.find(p=>p.id_producto===id)?.nombre||id;
 const fuente={ag_finanzas:'ERP / Finanzas',ag_transporte:'TMS / guías y constancias',ag_almacen:'WMS / reservas y preparación',ag_comercial:'ERP / pedidos y promesa'}[areaCEO(pregunta)];
 const head='Pedido '+r.pedido.id_pedido+' · '+(r.cliente?.razon_social||'Cliente')+'\nFuente: '+fuente+' · Fecha de negocio: '+fmt(r.hoy)+(r.consultado_en?' · Consulta: '+new Date(r.consultado_en).toLocaleString('es-PE',{timeZone:'America/Lima'}):'')+'\n';
 const picking=()=>{const b=r.picking_borrador||[];const lineas=(r.lineas||[]).map(l=>nombre(l.id_producto)+': '+qty(l.preparado)+' de '+qty(l.pedido)+' cajas preparadas').join('\n');return 'Preparación confirmada: '+qty(c.preparado)+' de '+qty(c.pedido)+' cajas. '+(r.embalaje?'Embalaje registrado.':'Embalaje aún no registrado.')+'\n'+lineas+(r.picking_guia?.texto?'\nSiguiente instrucción de picking: '+r.picking_guia.texto:'')+(b.length?'\nAvance reportado: '+b.map(l=>nombre(l.id_producto)+': '+qty(l.cajas)+' cajas').join('; '):'');};
 const transporte=()=>{const g=(r.guias||[]).at(-1),t=g?.transporte||{},pos=g?posicionDemo(g):null;return 'Despachadas: '+qty(c.despachado)+'; entregadas: '+qty(c.entregado)+' de '+qty(c.pedido)+' cajas. '+(g?'Última guía: '+g.numero+' · '+g.estado+' · '+fmt(g.fecha)+'. Vehículo: '+(t.vehiculo||t.vehiculo_tipo||'no asignado')+'. '+(t.ruta?.id?'Ruta elegida: '+t.ruta.id+'. ':'')+(t.eta_actual?'ETA registrada: '+t.eta_actual+'. ':'')+(pos?'Ubicación simulada: '+pos.estado+(pos.porcentaje===null?'':' · '+pos.porcentaje+' %')+'. ':''):'Todavía no hay guía. ')+((r.recepciones||[]).length?'Hay constancia de entrega registrada.':'No hay constancia de entrega registrada.')+' No hay GPS en vivo conectado.';};
 const finanzas=()=> (r.decision_factura?'Decisión de facturación: '+r.decision_factura.estado.replaceAll('_',' ')+'. '+r.decision_factura.motivo+' '+r.decision_factura.recomendacion+'\n':'')+'Total del pedido: '+money(r.pedido.total)+'. Facturado: '+money(fin.facturado)+'. Cobrado: '+money(fin.cobrado)+'. Saldo por cobrar: '+money(c.saldo_por_cobrar)+'. Por facturar: '+money(fin.por_facturar)+'. Conciliación: '+(r.conciliacion?.estado||'pendiente')+'.\n'+((r.facturas||[]).map(f=>f.numero+': '+money(f.total)+' ('+fmt(f.fecha)+')').join('\n')||'Sin facturas registradas.')+'\n'+((r.cuentas_por_cobrar||[]).map(x=>'Cuenta '+x.id+': saldo '+money(x.saldo)+', vence '+fmt(x.vencimiento)).join('\n')||'Sin cuentas por cobrar registradas.');
 const comercial=()=> 'Estado: '+r.pedido.estado+'. Modalidad: '+r.pedido.forma_pago+'. Total: '+money(r.pedido.total)+'. Entregas acordadas: '+((r.promesa_vigente?.partes||[]).map(p=>p.cajas+' cajas el '+fmt(p.fecha)).join('; ')||'sin fechas registradas')+'. Ventana: '+(r.cliente?.ventana_desde&&r.cliente?.ventana_hasta?r.cliente.ventana_desde+'–'+r.cliente.ventana_hasta:'no registrada')+'.';
 const calidad=()=> (r.produccion||[]).length?(r.produccion||[]).map(p=>nombre(p.id_producto)+': '+p.cajas+' cajas, disponibilidad prevista '+fmt(p.fecha_disponibilidad)+', estado '+p.estado).join('\n'):'No hay producción asignada pendiente de consultar para este pedido.';
 const siguiente=()=> 'Siguiente tarea: '+(o.accion||'sin tarea registrada')+'. Responsable: '+(o.agente||'no determinado')+'. '+(o.regla||'')+' '+(o.requiere_persona?'Requiere intervención humana.':'Puede resolverse mediante reglas del sistema.');
 const bloques=[];
 if(/picking|almacen|prepara|embala|recog|lote|stock/.test(m))bloques.push(picking());
 if(/transport|despach|camion|conductor|ubicacion|ruta|eta|guia|entreg|pod/.test(m))bloques.push(transporte());
 if(/finanza|factur|pago|cobro|cobrar|saldo|anticipo|concili|deuda|vence|credito/.test(m))bloques.push(finanzas());
 if(/comercial|cotiza|promesa|fecha|horario|descuento|cliente/.test(m))bloques.push(comercial());
 if(/calidad|produccion|libera|mantenimiento/.test(m))bloques.push(calidad());
 if(/inciden|bloque|alerta|excepcion|responsable|siguiente|falta|pendiente/.test(m))bloques.push(siguiente());
 if(/bitacora|evidencia|historial|eventos/.test(m))bloques.push((r.bitacora||[]).slice(-10).map(e=>(e.fecha_sim||'')+' · '+e.agente+' · '+e.accion).join('\n')||'Aún no hay eventos registrados.');
 if(!bloques.length)bloques.push(comercial(),picking(),transporte(),finanzas(),calidad(),siguiente());
 return head+bloques.join('\n\n');
}
