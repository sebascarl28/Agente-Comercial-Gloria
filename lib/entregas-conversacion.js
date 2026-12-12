import {fechaEscrita} from './ai.js';
import {normalizar} from './dialogo.js';
import {fechaValida,fechaSinAnio,fechaCobertura,fechaPrimeraEntrega,sumarDias} from './rules.js';

const etiquetas={'PRD-001':/\b(?:uht|entera)\b/,'PRD-002':/\bevaporad\w*\b/,'PRD-003':/\bfresc\w*\b/};

// Las fechas pertenecen a cada producto, no al primer nombre de leche de la frase.
// Solo se devuelve un reparto si se puede asociar una fecha inequívoca a cada línea.
export function repartoPorProducto(texto,q,hoy){
  if(!q?.items?.length || q.items.length<2)return null;
  const m=normalizar(texto);
  if(!/\b(?:recib\w*|entreg\w*|despach\w*|fecha|separad\w*|por partes|para|den|dame|mand\w*)\b/.test(m))return null;
  const partes=m.split(/\s+(?:y|ademas|mientras que)\s+|[;,]/).map(x=>x.trim());
  const propuestas=[],sinNombre=[];
  for(const parte of partes){
    const ids=Object.entries(etiquetas).filter(([,exp])=>exp.test(parte)).map(([id])=>id);
    const f=fechaEscrita(parte,hoy);
    if(f&&ids.length===1){
      const qty=parte.match(/(?:^|\s)([+-]?\d+)\s*cajas?\b/);
      if(qty&&Number(qty[1])!==Number(q.items.find(x=>x.id_producto===ids[0])?.cantidad))return null;
      if(propuestas.some(x=>x.id_producto===ids[0]))return null;
      propuestas.push({id_producto:ids[0],fecha:f});
    }
    else if(f&&ids.length===0){
      const cajas=Number(parte.match(/\b(\d{1,5})\s*cajas?\b/)?.[1]);
      if(cajas>0)sinNombre.push({cajas,fecha:f});
    }
  }
  // Solo inferir «10 cajas de leche para mañana» si la otra variedad tiene
  // exactamente 10 cajas y las demás variedades ya están identificadas.
  if(sinNombre.length===1 && propuestas.length===q.items.length-1){
    const restantes=q.items.filter(x=>!propuestas.some(p=>p.id_producto===x.id_producto) && Number(x.cantidad)===sinNombre[0].cajas);
    if(restantes.length===1)propuestas.push({id_producto:restantes[0].id_producto,fecha:sinNombre[0].fecha});
  }
  if(new Set(propuestas.map(x=>x.id_producto)).size!==q.items.length)return null;
  if(!q.items.every(x=>propuestas.some(p=>p.id_producto===x.id_producto)))return null;
  return q.items.map(x=>({id_producto:x.id_producto,cajas:Number(x.cantidad),fecha:propuestas.find(p=>p.id_producto===x.id_producto).fecha}));
}

export function fechasParcialesPorProducto(texto,q,hoy){
  if(!q?.items?.length || q.items.length<2)return [];
  return normalizar(texto).split(/\s+(?:y|ademas|mientras que)\s+|[;,]/)
    .map(parte=>{
      const ids=Object.entries(etiquetas).filter(([,exp])=>exp.test(parte)).map(([id])=>id);
      const f=fechaEscrita(parte,hoy);
      return ids.length===1 && f && q.items.some(x=>x.id_producto===ids[0])?{id_producto:ids[0],fecha:f}:null;
    }).filter(Boolean);
}

export function pideReparto(texto){
  const m=normalizar(texto);
  return /\b(?:recib\w*|entreg\w*|despach\w*|fecha|separad\w*|por partes)\b/.test(m) ||
    (/\b(?:den|dame|mand\w*)\b/.test(m) && /\b(?:manana|semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(m)) ||
    (/(?:\bpara\s+(?:el\s+)?(?:manana|pasado manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b)/.test(m) && /\b(?:y|ademas)\b/.test(m));
}

// El cambio de cajas se interpreta por separado de las condiciones de entrega
// y del descuento. No aplicar automáticamente un cambio dudoso.
export function separarSolicitudMixta(texto,q){
  if(!q?.items?.length)return null;
  const m=normalizar(texto);
  if(!/\b(?:agreg\w*|sum\w*|aument\w*|anad\w*)\b/.test(m) || !/\b\d{1,5}\s*cajas?\b/.test(m))return null;
  const primer=String(texto).split(/\b(?:luego|despues|y\s+(?:para|quiero que|pedir|solicitar|un descuento|descuento))\b/i)[0];
  if(!/\b\d{1,5}\s*cajas?\b/i.test(primer))return null;
  return {cantidadTexto:primer,entregaTexto:/\b(?:entreg\w*|recib\w*|despach\w*|fecha)\b/.test(m)?texto:null};
}


// Reparto explícito de 2–4 tramos por producto. Si hay fechas múltiples no
// se permite que un intérprete secundario tome sus días como cantidades.
const RX_FECHAS=/\b(?:20\d\d-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]20\d\d)?|\d{1,2}\s+(?:de|del)\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|este mes)(?:\s+(?:de|del)\s+20\d\d)?|(?:el|para el|el dia)\s+\d{1,2}\b(?!\s*(?:cajas?|[/-]|de\b|del\b))|pasado manana|manana|(?:siguiente |proximo )?(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/g;
const err=mensaje=>({error:mensaje+' No modifiqué la propuesta.'});
const DIAS_SEMANA=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
function tokensFecha(m){
 const tokens=[...m.matchAll(RX_FECHAS)],salida=[];
 for(let i=0;i<tokens.length;i++){
   const a=tokens[i],b=tokens[i+1];
   const semana=DIAS_SEMANA.includes(a[0]);
   const relativa=/^(?:pasado )?manana$/.test(a[0]);
   if(b&&(semana&&/^(?:el\s+)?\d/.test(b[0])||relativa&&DIAS_SEMANA.includes(b[0]))&&/^\s*(?:el\s+)?$/.test(m.slice(a.index+a[0].length,b.index))){
     salida.push({0:m.slice(a.index,b.index+b[0].length),index:a.index});i++;
   }else salida.push(a);
 }
 return salida;
}
function fechaToken(raw,hoy){
 const conDia=raw.match(/^(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\s+(.*)$/);
 if(conDia&&!/^(?:siguiente|proximo)\b/.test(conDia[2])){
   const f=fechaToken(conDia[2],hoy);
   return f&&fechaValida(f)&&new Date(f+'T12:00:00Z').getUTCDay()===DIAS_SEMANA.indexOf(conDia[1])?f:null;
 }
 const relativa=raw.match(/^((?:pasado )?manana)\s+(domingo|lunes|martes|miercoles|jueves|viernes|sabado)$/);
 if(relativa){const f=fechaEscrita(relativa[1],hoy);return new Date(f+'T12:00:00Z').getUTCDay()===DIAS_SEMANA.indexOf(relativa[2])?f:null;}

 const c=raw.match(/^(\d{1,2})[/-](\d{1,2})$/);
 return c?fechaSinAnio(c[1].padStart(2,'0'),c[2].padStart(2,'0'),hoy):fechaEscrita(raw,hoy);
}
function agrupar(entregas){
 const grupos=new Map();for(const e of entregas||[]){const f=String(e.fecha).slice(0,10);grupos.set(f,(grupos.get(f)||0)+Number(e.cajas));}
 return [...grupos.entries()].sort(([a],[b])=>a.localeCompare(b));
}
export function repartoDosFechas(texto,q,hoy){
 if(!q||q.estado==='CONFIRMADA'||!q.items?.length)return null;
 const m=normalizar(texto),todos=tokensFecha(m);
 if(todos.length<2)return null;
 const contexto=/\b(?:entreg\w*|recib\w*|despach\w*|primera|segunda|tercera|cuarta|primero|despues|restantes?|resto|disponibles|cajas?)\b/.test(m);
 if(!contexto)return null;
 const consulta=/\b(?:quiero saber|quisiera saber|me gustaria saber|dime si|averigua|consulta|consultar|si hay|si tienen|si pueden|si se puede|si me pueden|que pasaria|podria|podriamos|seria posible|cuanto|cuantos|cuantas|hay stock)\b/.test(m);
 if(consulta||(/[?¿]/.test(texto)&&!/\b(?:quiero|prefiero|solicito|necesito|cambia|cambiar|modifica)\b/.test(m)))return err('¿Deseas cambiar las fechas o solo consultar disponibilidad?');
 if(/\b(?:no|sin|quizas|tal vez|o|siempre que|a condicion de|si me|si nos|si aceptan)\b/.test(m))return err('Confirma fechas y cantidades concretas, sin alternativas, negaciones ni condiciones.');
 if(/\b(?:descuento|rebaja|credito|anticipo|adelanto|agreg\w*|sum\w*|quit\w*|elimin\w*|cambiar la cantidad)\b/.test(m))return err('Para no mezclar condiciones, primero confirma el reparto de las cajas cotizadas y luego negociamos el pago, descuento o cambio de cantidad.');
 const multi=q.items.length>1,acepta=/^(?:si[,\s]+)?(?:acepto|confirmo|apruebo)\b/.test(m);
 // La aceptación agregada de un pedido de varias leches conserva el flujo PC3.
 // El backend verifica las cantidades y fechas de la propuesta vigente.
 if(multi&&acepta){if(/[+−-]\s*\d+\s*(?:cajas?|para el|el\b)/.test(m))return err('Las cajas deben ser números enteros positivos.');return null;}
 let partes=m.replace(/^(?:si|ok|bueno|listo)[,\s]+/,'').split(/\s+y\s+|[;\n]|\s*,\s*/).map(x=>x.trim()).filter(Boolean);
 // Conserva la frase introductoria de cortesía cuando no especifica ni cajas ni leche.
 if(multi&&partes.length>2&&partes.slice(1).every(x=>Object.values(etiquetas).some(rx=>rx.test(x)))&&!/\b\d+\s*cajas?\b/.test(partes[0])&&!Object.values(etiquetas).some(rx=>rx.test(partes[0])))partes=partes.slice(1);
 const tokens=partes.map(tokensFecha);
 if(partes.length<2||tokens.some(x=>x.length!==1))return err('Indica una fecha inequívoca por tramo, separando las entregas con «y» o punto y coma.');
 if(!multi&&partes.length>4||multi&&partes.length>q.items.length*4)return err('Se permiten hasta cuatro entregas por producto.');
 const fechas=tokens.map(x=>fechaToken(x[0][0],hoy));
 if(fechas.some(f=>!f||!fechaValida(f)||f<hoy))return err('Todas las fechas deben ser válidas y no anteriores a hoy.');
 const filas=[];
 for(let i=0;i<partes.length;i++){
  const p=partes[i],t=tokens[i][0];
  const ids=Object.entries(etiquetas).filter(([,rx])=>rx.test(p)).map(([id])=>id);
  if(ids.length>1||ids.some(id=>!q.items.some(x=>x.id_producto===id)))return err('Identifica únicamente un producto de la cotización por tramo.');
  // Retira la fecha completa y únicamente la unidad habitual de presentación.
  const resto=(p.slice(0,t.index)+' '+p.slice(t.index+t[0].length)).replace(/\b(?:410|400)\s*g\b|\b1\s*l\b/g,'');
  if(/[+−-]\s*\d|\d[.,]\d|%|\b\d{6,}\b/.test(resto))return err('Las cajas deben ser números enteros positivos.');
  const ns=[...resto.matchAll(/\b\d{1,5}\b/g)].map(x=>Number(x[0]));
  if(ns.length>1)return err('Indica una cantidad de cajas por cada fecha.');
  filas.push({id_producto:ids[0]||(!multi?q.items[0].id_producto:null),cajas:ns[0]??null,fecha:fechas[i],resto:/\b(?:resto|restantes?)\b/.test(p)});
 }
 if(!multi){
   const total=Number(q.items[0].cantidad);
   if(filas.some((f,i)=>i>0&&f.fecha<=filas[i-1].fecha))return err('Cada entrega debe tener una fecha posterior a la anterior.');
   if(filas.every(f=>f.cajas===null)){
     const prev=agrupar(q.entregas);
     if(prev.length!==filas.length||prev.reduce((n,x)=>n+x[1],0)!==total)return err('Indica cuántas cajas deseas en cada fecha; mantendré las '+total+' cajas de la cotización.');
     filas.forEach((f,i)=>f.cajas=prev[i][1]);
   }else{
     const faltan=filas.filter(f=>f.cajas===null);
     if(faltan.length===1&&faltan[0].resto)faltan[0].cajas=total-filas.reduce((n,f)=>n+(f.cajas??0),0);
   }
 }else{
   // Si falta el nombre, solo se infiere por coincidencia inequívoca con
   // una línea todavía no mencionada, nunca por orden del texto.
   for(const f of filas.filter(f=>!f.id_producto)){
     const opciones=q.items.filter(x=>!filas.some(y=>y.id_producto===x.id_producto)&&Number(x.cantidad)===f.cajas);
     if(opciones.length!==1)return err('Indica a qué leche pertenece cada cantidad y fecha.');
     f.id_producto=opciones[0].id_producto;
   }
   for(const item of q.items){
     const fs=filas.filter(f=>f.id_producto===item.id_producto);
     if(!fs.length||fs.length>4)return err('Especifica todos los productos cotizados, con hasta cuatro tramos por leche.');
     if(new Set(fs.map(f=>f.fecha)).size!==fs.length)return err('No repitas una fecha para la misma leche; reúne las cajas de ese día.');
     if(fs.length===1&&fs[0].cajas===null)fs[0].cajas=Number(item.cantidad);
     else {const faltan=fs.filter(f=>f.cajas===null);if(faltan.length===1&&faltan[0].resto)faltan[0].cajas=Number(item.cantidad)-fs.reduce((n,f)=>n+(f.cajas??0),0);}
   }
 }
 for(const item of q.items){
   const fs=filas.filter(f=>f.id_producto===item.id_producto),total=Number(item.cantidad);
   if(fs.some(f=>!Number.isInteger(f.cajas)||f.cajas<=0)||fs.reduce((n,f)=>n+f.cajas,0)!==total)return err('Las entregas de '+(item.producto_nombre||item.id_producto)+' deben sumar '+total+' cajas.');
 }
 const propuestas=filas.map(({id_producto,cajas,fecha})=>({id_producto,cajas,fecha}));
 if(acepta&&!multi){
   const anterior=agrupar(q.entregas),nuevo=agrupar(propuestas);
   if(JSON.stringify(anterior)===JSON.stringify(nuevo)&&anterior.length)return {partes:propuestas,aceptar:true};
 }
 return {partes:propuestas};
}


// Conserva la primera fecha solicitada para la cotización de una leche.
// Las preferencias no son promesas: el servicio valida stock y producción.
const claveReparto=q=>q?.items?.length===1?JSON.stringify([q.id_cotizacion,q.items[0].id_producto,Number(q.items[0].cantidad)]):null;
const consultaReparto=m=>/[?¿]/.test(m)||/\b(?:quiero saber|quisiera saber|dime si|si hay|si tienen|si pueden|podria|podriamos|seria posible|cuanto|cuantas|cuantos|no|pero|aunque|o|quizas|tal vez|siempre que|solo si|si me|si nos|si es posible|a condicion de)\b/.test(m);
export function fechaInicialReparto(texto,q,hoy){
 const clave=claveReparto(q);if(!clave)return null;
 const m=normalizar(texto),item=q.items[0],ts=tokensFecha(m);
 if(ts.length!==1||consultaReparto(m)||!/\b(?:quiero|necesito|deseo|quisiera|comprar|pedir|cotizar|dame)\b/.test(m)||!etiquetas[item.id_producto]?.test(m)||Object.entries(etiquetas).some(([id,rx])=>id!==item.id_producto&&rx.test(m)))return null;
 const cajas=m.match(/\b(\d{1,5})\s*cajas?\b/);
 if(!cajas||Number(cajas[1])!==Number(item.cantidad)||/[+−-]\s*\d+\s*cajas?\b/.test(m)||/\b(?:agreg\w*|sum\w*|quit\w*|elimin\w*|cambiar)\b/.test(m))return null;
 const f=fechaToken(ts[0][0],hoy);
 return fechaValida(f)&&f>=hoy?{clave,primera:f}:null;
}
export function recordarReparto(q,estado,historial=[]){
 const clave=claveReparto(q);if(!clave)return null;
 if(estado.preferencia_reparto?.clave===clave)return estado.preferencia_reparto;
 if(q.entregas?.length||!['ELEGIR_ENTREGA','ELEGIR_FECHA','PEDIR_FECHA_EXACTA'].includes(estado.esperando))return null;
 for(const x of historial.slice(-16).reverse()){
   if(x.rol==='agente'&&x.estado_chat?.esperando==='PEDIDO_CONFIRMADO')break;
   if(x.rol!=='cliente')continue;
   if(/\b(?:nueva cotizacion|otro pedido|cambiar cantidad|modificar cantidad)\b/.test(normalizar(x.texto)))break;
   const p=fechaInicialReparto(x.texto,q,estado.hoy);if(p)return p;
 }
 return null;
}
export function baseRepartoPendiente(q,estado){
 if(!claveReparto(q)||q.estado==='CONFIRMADA')return null;
 const item=q.items[0],d=item.disponibilidad||q.disponibilidad||{},total=Number(item.cantidad),primero=Math.min(total,Math.max(0,Number(d.disponibles||0))),resto=total-primero;
 if(!(primero>0&&resto>0&&Number(d.planificadas)>=resto))return null;
 const disponible=fechaCobertura(d.planes||[],resto);
 if(!fechaValida(disponible))return null;
 const minima=fechaPrimeraEntrega(estado.hoy),p=estado.preferencia_reparto?.clave===claveReparto(q)?estado.preferencia_reparto:null;
 const primera=p?.primera&&fechaValida(p.primera)&&p.primera>=minima?p.primera:minima;
 return {total,primero,resto,id:item.id_producto,primera,disponible,clave:claveReparto(q)};
}
export function decidirRepartoPendiente(texto,q,estado){
 const b=baseRepartoPendiente(q,estado);
 if(!b||!['ELEGIR_ENTREGA','ELEGIR_FECHA','PEDIR_FECHA_EXACTA','ACEPTAR_ENTREGA'].includes(estado.esperando)||q.entrega_aceptada)return null;
 const m=normalizar(texto),ts=tokensFecha(m);
 const segunda=/\b(?:otr[ao]s? cajas?|cajas? restantes?|restantes?|resto|segunda entrega|segundo tramo|faltantes?)\b/.test(m);
 const separada=/\b(?:separad[ao]s?|por separado|por partes|en partes|fraccionad[ao]s?|parcial(?:es)?|dos (?:entregas|partes))\b/.test(m);
 const junta=/\b(?:todo junto|todas juntas|una sola entrega|de una sola vez|entrega completa)\b/.test(m);
 if(!(separada||segunda||junta)||ts.length>1)return null;
 if(/\b(?:descuento|rebaja|credito|anticipo|adelanto|pagar|precio|vencimiento|agreg\w*|sum\w*|quit\w*|elimin\w*)\b/.test(m))return null;
 if(consultaReparto(m)||junta&&(segunda||separada))return {tipo:'aclarar',mensaje:'¿Prefieres recibir el pedido por partes o todo junto? Indica una sola opción y sus fechas; no he cambiado tu propuesta.'};
 if(segunda&&!ts.length&&!separada)return null;
 if(junta)return null;
 const restoTexto=ts.length?m.slice(0,ts[0].index)+' '+m.slice(ts[0].index+ts[0][0].length):m;
 const nums=[...restoTexto.matchAll(/\b\d+\b/g)].map(x=>Number(x[0]));
 if(/[+−-]\s*\d|\d[.,]\d|%/.test(restoTexto)||nums.length>1||nums.length===1&&(!segunda||nums[0]!==b.resto))
   return {tipo:'aclarar',mensaje:'El reparto mantiene '+b.primero+' cajas disponibles y '+b.resto+' restantes. Indica las fechas o solicita un reparto completo con cantidades explícitas.'};
 if(Object.entries(etiquetas).some(([id,rx])=>id!==b.id&&rx.test(m)))return {tipo:'aclarar',mensaje:'La cotización corresponde a otra leche. No he modificado la propuesta.'};
 const anterior=agrupar(q.entregas);
 const mismaModalidad=anterior.length===2&&anterior[0][1]===b.primero&&anterior[1][1]===b.resto;
 const primera=mismaModalidad?anterior[0][0]:b.primera;
 let f2=ts.length?fechaToken(ts[0][0],estado.hoy):mismaModalidad?anterior[1][0]:b.disponible;
 if(!ts.length&&f2<=primera)f2=sumarDias(primera,1);
 if(!fechaValida(f2)||f2<estado.hoy||f2<=primera||f2<b.disponible)return {tipo:'aclarar',mensaje:'Las '+b.resto+' cajas restantes tienen cobertura prevista desde '+b.disponible+', tras Calidad, y deben entregarse después del primer tramo ('+primera+'). Indica otra fecha; no he modificado la propuesta.'};
 if(ts.length&&!segunda)return {tipo:'aclarar',mensaje:'¿Esa fecha corresponde a la primera o a la segunda entrega? Indica, por ejemplo, «las restantes para el '+f2+'».'};
 const partes=[{id_producto:b.id,cajas:b.primero,fecha:primera},{id_producto:b.id,cajas:b.resto,fecha:f2}];
 const coincide=JSON.stringify(agrupar(partes))===JSON.stringify(anterior);
 const acepta=/^(?:si[,!\s]+)?(?:acepto|confirmo|de acuerdo con|estoy de acuerdo con)\b/.test(m);
 return {tipo:coincide&&acepta&&estado.esperando==='ACEPTAR_ENTREGA'?'aceptar':'proponer',partes,coincide};
}
