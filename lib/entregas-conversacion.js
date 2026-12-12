import {fechaEscrita} from './ai.js';
import {normalizar} from './dialogo.js';
import {fechaValida,fechaSinAnio} from './rules.js';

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
    if(f&&ids.length===1)propuestas.push({id_producto:ids[0],fecha:f});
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


// Reprogramación de dos tramos de una sola línea. Las fechas y las cajas son
// tokens independientes; el texto del cliente prevalece sobre stock/IA.
export function repartoDosFechas(texto,q,hoy){
 if(!q||q.estado==='CONFIRMADA'||q.items?.length!==1)return null;
 const m=normalizar(texto);
 if(/\b(?:descuento|rebaja|credito|anticipo|adelanto|agreg\w*|sum\w*|quit\w*|elimin\w*|cambiar la cantidad)\b/.test(m))return null;
 const partes=m.split(/\s+y\s+|[;]|\s*,\s*/).map(x=>x.trim()).filter(Boolean);
 if(partes.length!==2)return null;
 const fechaRx=/\b(?:20\d\d-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]20\d\d)?|\d{1,2}\s+(?:de|del)\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|este mes)(?:\s+(?:de|del)\s+20\d\d)?|(?:el|para el|el dia)\s+\d{1,2}\b(?!\s*(?:cajas?|[/-]|de\b|del\b))|pasado manana|manana|(?:siguiente |proximo )?(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/g;
 const tokens=partes.map(p=>[...p.matchAll(fechaRx)]);
 if(tokens.some(x=>x.length!==1))return null;
 // Solo una petición de entrega/reparto; no alterar una consulta de inventario.
 const contexto=/\b(?:entreg\w*|recib\w*|despach\w*|primera|segunda|primero|despues|restantes?|resto|disponibles|cajas?)\b/.test(m);
 if(!contexto)return null;
 if(/[?¿]/.test(texto)&&!/\b(?:quiero|prefiero|solicito|necesito|cambia|cambiar|modifica)\b/.test(m))return {error:'¿Deseas cambiar las dos fechas o solo consultar disponibilidad? No modifiqué la propuesta.'};
 if(/\b(?:no|sin|quizas|tal vez|o bien)\b/.test(m))return {error:'Confirma las dos fechas y cantidades que deseas, sin alternativas ni negaciones. No modifiqué la propuesta.'};
 const fechas=tokens.map((x,i)=>{const raw=x[0][0],c=raw.match(/^(\d{1,2})[/-](\d{1,2})$/);return c?fechaSinAnio(c[1].padStart(2,'0'),c[2].padStart(2,'0'),hoy):fechaEscrita(raw,hoy);});
 if(fechas.some(f=>!f||!fechaValida(f)||f<hoy))return {error:'Las dos fechas deben ser válidas y no anteriores a hoy. No modifiqué la propuesta.'};
 if(fechas[0]>=fechas[1])return {error:'La segunda entrega debe ser posterior a la primera. No modifiqué la propuesta.'};
 const item=q.items[0],total=Number(item.cantidad),id=item.id_producto;
 if(partes.some(p=>Object.entries(etiquetas).some(([otro,rx])=>otro!==id&&rx.test(p))))return {error:'La cotización contiene otra variedad. Confirma las cantidades del producto cotizado.'};
 const cifras=partes.map((p,i)=>{
   const t=tokens[i][0],resto=p.slice(0,t.index)+p.slice(t.index+t[0].length);
   const n=[...resto.matchAll(/\b\d{1,5}\b/g)].map(x=>Number(x[0]));
   return n;
 });
 if(cifras.some(n=>n.length>1)||/%/.test(m))return {error:'Indica una cantidad de cajas por cada fecha. No modifiqué la propuesta.'};
 let [n1,n2]=cifras.map(n=>n[0]??null);
 if(n1===null&&n2===null){
   const grupos=new Map();
   for(const e of q.entregas||[])grupos.set(String(e.fecha).slice(0,10),(grupos.get(String(e.fecha).slice(0,10))||0)+Number(e.cajas));
   const cantidades=[...grupos.entries()].sort(([a],[b])=>a.localeCompare(b)).map(x=>x[1]);
   if(cantidades.length===2&&cantidades[0]+cantidades[1]===total)[n1,n2]=cantidades;
   else return {error:'Indica cuántas cajas deseas en cada fecha; mantendré las '+total+' cajas de la cotización.'};
 }else if(n1===null&&/\b(?:resto|restantes?)\b/.test(partes[0]))n1=total-n2;
 else if(n2===null&&/\b(?:resto|restantes?)\b/.test(partes[1]))n2=total-n1;
 if(!Number.isInteger(n1)||!Number.isInteger(n2)||n1<=0||n2<=0||n1+n2!==total)return {error:'Las cantidades de ambas entregas deben sumar '+total+' cajas. No modifiqué la cotización.'};
 return {partes:[{id_producto:id,cajas:n1,fecha:fechas[0]},{id_producto:id,cajas:n2,fecha:fechas[1]}]};
}
