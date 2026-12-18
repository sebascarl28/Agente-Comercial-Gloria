// Flujo documental de Producción: OP → SEM → RFC → ICO → TRP. Cada documento nace en su acontecimiento
// (según el horario guardado de la OP y el reloj operativo) y solo muestra datos efectivos ya ocurridos.
// Los documentos se derivan de la misma programación que usan Comercial, Mantenimiento y Almacén: no hay copias.
import {LINEAS_OP,detalleMaquinas,aMin,deMin} from './produccion-plan.js?v=6';

// Receta maestra (BOM) por caja: [código, material, unidad, cantidad por caja, máquina donde se consume].
export const BOM={
  'PRD-001':{version:'BOM-UHT-01',materiales:[['MP-LECHE','Leche cruda','L',12.4,'UHT-01'],['ENV-ASE-1L','Envase aséptico de 1 L','und',12,'UHT-07'],['CAJ-12','Caja secundaria de 12 unidades','und',1,'UHT-09'],['ETQ-LOG','Etiqueta logística','und',1,'UHT-10']],
    nominal:c=>({cantidad:c*12,unidad:'L'})},
  'PRD-002':{version:'BOM-EVA-01',materiales:[['MP-LECHE','Leche cruda','L',40,'EVA-01'],['LATA-400','Lata de 400 g','und',48,'EVA-07'],['TAPA-LATA','Tapa de lata','und',48,'EVA-08'],['CAJ-48','Caja secundaria de 48 latas','und',1,'EVA-12'],['ETQ-LOG','Etiqueta logística','und',1,'EVA-13']],
    nominal:c=>({cantidad:Math.round(c*48*0.4*100)/100,unidad:'kg'})},
  'PRD-003':{version:'BOM-FRE-01',materiales:[['MP-LECHE','Leche cruda','L',12.4,'FRE-01'],['BOT-1L','Botella plástica de 1 L','und',12,'FRE-07'],['TAPA-BOT','Tapa y sello de botella','und',12,'FRE-08'],['CAJ-12','Caja secundaria de 12 unidades','und',1,'FRE-09'],['ETQ-LOG','Etiqueta logística','und',1,'FRE-10']],
    nominal:c=>({cantidad:c*12,unidad:'L'})}
};
// Controles en proceso por producto: [parámetro, máquina, criterio de aceptación].
const CONTROLES={
  'PRD-001':[['Tratamiento térmico UHT','UHT-04','Temperatura y tiempo de esterilización dentro de la especificación'],['Condición aséptica','UHT-06','Tanque aséptico presurizado y estéril'],['Llenado','UHT-07','Volumen nominal 1 L ± tolerancia'],['Sellado y codificación','UHT-08','Tapa íntegra y código de lote legible'],['Identificación','UHT-10','Etiqueta logística con lote y vencimiento']],
  'PRD-002':[['Concentración','EVA-03','Sólidos totales dentro de la especificación'],['Llenado','EVA-07','Peso neto 400 g ± tolerancia'],['Cierre hermético','EVA-08','Doble cierre sin defectos'],['Esterilización','EVA-09','Curva térmica del autoclave conforme'],['Integridad de latas','EVA-11','Sin abolladuras ni fugas']],
  'PRD-003':[['Composición','FRE-01','Grasa y sólidos según estándar'],['Pasteurización','FRE-04','Temperatura y tiempo HTST conformes'],['Enfriamiento','FRE-05','Producto ≤ 4 °C'],['Llenado','FRE-07','Volumen nominal 1 L ± tolerancia'],['Sellado','FRE-08','Sello íntegro y código legible']]
};
// Solicitud y entrega de materiales: minutos respecto al inicio de la OP.
const SEM_PASOS=[[-30,'SOLICITADA','Solicitud de materiales emitida'],[-28,'RESERVADA','Materiales reservados'],[-20,'EN PREPARACIÓN','Materiales preparados'],[-15,'EN TRASLADO','Materiales trasladados a Producción'],[-10,'RECIBIDA','Materiales recibidos por Producción']];
// Recepción y ubicación en almacén (minutos desde el fin de fabricación): registro, verificación, traslado, ubicación.
const TRP_PASOS={'PRD-003':[2,2,5,3],'PRD-001':[2,2,5,3],'PRD-002':[4,3,6,5]};

const clamp=x=>Math.max(0,Math.min(1,x));
export const sufijo=op=>(String(op.referencia_pp_pi||op.id_plan).match(/OP-([A-Z]+-\d+)/)||[])[1]||String(op.id_plan);
const ya=(t,iso)=>t>=aMin(iso);

export function materialesOP(op,ahora){
  const t=aMin(ahora),q=Number(op.cajas),c=LINEAS_OP[op.id_producto],inicio=aMin(op.inicio);
  const maq=Object.fromEntries(detalleMaquinas(op.id_producto,q,op.inicio).map(m=>[m.codigo,m]));
  const reservado=t>=inicio-28,entregado=t>=inicio-10;
  return BOM[op.id_producto].materiales.map(([codigo,nombre,unidad,porCaja,maquina])=>{
    const req=Math.round(q*porCaja*100)/100,m=maq[maquina],flujo=q/c.R;
    // Leche cruda: se consume al ingresar a la estandarizadora; el resto, al salir de su máquina (lo efectivamente usado).
    const frac=codigo==='MP-LECHE'?clamp((t-aMin(m.ingreso))/flujo):clamp((t-aMin(m.ingreso)-(aMin(m.primera_salida)-aMin(m.ingreso)))/flujo);
    const consumido=Math.round(req*frac*100)/100;
    return {codigo,nombre,unidad,por_caja:porCaja,requerido:req,reservado:reservado?req:0,entregado:entregado?req:0,pendiente:entregado?0:req,consumido,devuelto:0,rechazado:0,merma:0,
      maquina,maquina_nombre:m?.nombre,origen:codigo==='MP-LECHE'?'Silo de leche cruda (MP-05)':'Almacén de insumos',estado_sanitario:codigo==='MP-LECHE'?'Aceptada por Calidad en recepción':'Conforme'};
  });
}

// Estado de la OP y de sus cinco documentos al instante «ahora».
export function documentosOP(op,ahora){
  const t=aMin(ahora),c=LINEAS_OP[op.id_producto],suf=sufijo(op);
  const ini=aMin(op.inicio),fin=aMin(op.fin),emitida=op.emitida&&op.emitida<=op.inicio?op.emitida:deMin(ini-24*60);
  const pasosTRP=TRP_PASOS[op.id_producto],trp=[fin,fin+pasosTRP[0],fin+pasosTRP[0]+pasosTRP[1],fin+pasosTRP[0]+pasosTRP[1]+pasosTRP[2],fin+pasosTRP.reduce((a,x)=>a+x,0)];
  const cierre=trp[4];
  const estadoOP=t<ini-10?'PROGRAMADA':t<ini?'LIBERADA PARA PRODUCCIÓN':t<fin?'EN EJECUCIÓN':t<cierre?'FABRICADA':'CERRADA';
  const semIdx=SEM_PASOS.filter(([m])=>t>=ini+m).length;
  const doc=(clave,nombre,codigo,gen,fin_,actualiza)=>{
    const generado=t>=gen,concluido=fin_!=null&&t>=fin_;
    return {clave,nombre,codigo:generado?codigo:null,estado:!generado?'Pendiente de generación':concluido?'Completado':actualiza?'En actualización':'Generado',
      generado:generado?deMin(gen):null,concluido:concluido?deMin(fin_):null,visible:generado};
  };
  const docs=[
    // La OP queda «Generado» mientras solo está programada; se actualiza desde la liberación hasta su cierre.
    {...doc('OP','Orden de Producción',String(op.referencia_pp_pi||'').replace(/^OP nueva\s*/,'')||`OP-${suf}`,aMin(emitida),cierre,t>=ini-10),estado_documento:estadoOP},
    {...doc('SEM','Solicitud y entrega de materiales',`SEM-${suf}`,ini-30,ini-10,true),estado_documento:semIdx?SEM_PASOS[semIdx-1][1]:null},
    {...doc('RFC','Registro de fabricación y control',`RFC-${suf}`,ini,fin,true),estado_documento:t<ini?null:t<fin?'EN REGISTRO':'COMPLETADO'},
    {...doc('ICO','Informe de cierre y generación de lote',`ICO-${suf}`,fin,fin,false),estado_documento:t>=fin?'EMITIDO':null},
    {...doc('TRP','Transferencia y recepción de producto terminado',`TRP-${suf}`,fin,cierre,true),estado_documento:t<fin?null:t<trp[3]?'EN TRANSFERENCIA':t<cierre?'RECIBIDO':'UBICADO'}
  ];
  docs[0].actualizado=deMin(Math.min(t,[aMin(emitida),ini-10,ini,fin,cierre].filter(x=>x<=t).at(-1)??aMin(emitida)));
  const maquinas=detalleMaquinas(op.id_producto,op.cajas,op.inicio).map(m=>{
    const a=aMin(m.ingreso),b=aMin(m.ultima_salida),estado=t<a?'PENDIENTE':t<b?'EN EJECUCIÓN':'COMPLETADA';
    const flujo=Number(op.cajas)/c.R,salidas=clamp((t-aMin(m.primera_salida))/flujo);
    return {...m,estado,inicio_efectivo:t>=a?m.ingreso:null,fin_efectivo:t>=b?m.ultima_salida:null,transcurrido_min:t<a?0:Math.min(t,b)-a,restante_min:t<a?b-a:Math.max(0,b-t),
      procesadas:Math.floor(Number(op.cajas)*salidas),transito_min:aMin(m.primera_salida)-a};
  });
  const ultima=maquinas.at(-1),fabricadas=t>=fin?Number(op.cajas):ultima.procesadas;
  const controles=(CONTROLES[op.id_producto]||[]).map(([parametro,maq,criterio])=>{const m=maquinas.find(x=>x.codigo===maq);const hecho=t>=aMin(m.ultima_salida);
    return {parametro,maquina:maq,maquina_nombre:m.nombre,criterio,hora:hecho?m.ultima_salida:null,estado:hecho?'Conforme':'Pendiente',resultado:hecho?'Conforme en el escenario normal (sin medición instrumental registrada)':'—'};});
  // Historial cronológico (solo lo ya ocurrido, en orden causal).
  const ev=[[aMin(emitida),'Planeamiento','OP programada y emitida'],...SEM_PASOS.map(([m,,txt])=>[ini+m,'Producción · WMS',txt]),[ini-10,'Planeamiento','OP liberada para producción'],[ini,'Producción','Fabricación iniciada · RFC generado']];
  for(const m of maquinas){ev.push([aMin(m.ingreso),'Producción',`Ingreso del lote a ${m.nombre} (${m.codigo})`]);ev.push([aMin(m.ultima_salida),'Producción',`Fin de ${m.nombre} para el lote`]);}
  ev.push([fin,'Producción',`Fabricación finalizada · lote ${op.lote||''} generado · ICO emitido`],[fin,'Producción · WMS','Transferencia iniciada · TRP generado'],[trp[3],'WMS','Lote recibido en almacén'],[cierre,'WMS','Lote ubicado · OP cerrada · lote en cuarentena (Calidad)']);
  const historial=ev.map(([m,quien,texto],i)=>({hora:deMin(m),quien,texto,orden:i})).filter(e=>aMin(e.hora)<=t).sort((a,b)=>a.hora.localeCompare(b.hora)||a.orden-b.orden);
  const etapa=estadoOP==='PROGRAMADA'?(semIdx?'Preparación de materiales':'OP programada'):estadoOP==='LIBERADA PARA PRODUCCIÓN'?'Materiales recibidos · línea habilitada':estadoOP==='EN EJECUCIÓN'?`Fabricación: ${maquinas.filter(m=>m.estado==='EN EJECUCIÓN').map(m=>m.nombre).join(', ')}`:estadoOP==='FABRICADA'?'Transferencia a almacén':'Lote en almacén (cuarentena)';
  return {estadoOP,etapa,docs,maquinas,fabricadas,controles,historial,sem:{pasos:SEM_PASOS.map(([m,est,txt])=>({hora:deMin(ini+m),estado:est,texto:txt,hecho:t>=ini+m}))},
    trp:{pasos:[['Registro e identificación',trp[0],trp[1]],['Verificación de cantidades',trp[1],trp[2]],['Traslado con montacargas',trp[2],trp[3]],['Ubicación y confirmación',trp[3],trp[4]]].map(([txt,a,b])=>({texto:txt,inicio:deMin(a),fin:deMin(b),estado:t<a?'Pendiente':t<b?'En curso':'Hecho'})),recibido:t>=trp[3]?deMin(trp[3]):null,ubicado:t>=cierre?deMin(cierre):null,salida:t>=fin?deMin(fin):null},
    emitida,cierre:deMin(cierre)};
}
