// IA operativa: interpreta texto, nunca modifica datos. Las operaciones físicas críticas
// se confirman explícitamente mediante el backend. Sin claves, el flujo básico sigue disponible.
import {interpretarAlmacen} from './almacen-chat.js';
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
export function confirmacionDirecta(m){
 const s=norm(m);
 return /^(?:confirmar|confirmo) (?:el )?picking(?: parcial)?[.!]?$/.test(s)||/^(?:confirmar preparacion y embalaje|ya termine de recoger y embalar|ya termine el picking y embalaje|ya embale todo|ya sali|estoy saliendo|confirmar salida|confirmo salida)[.!]?$/.test(s)||/^(?:entregue|entregado|entrega confirmada)[.!]?\s*(?:a\s+)?(?:recibio\s+)?[^?]*\b(?:[01]\d|2[0-3]):[0-5]\d\b/.test(s);
}
export function validarNormalizacion(area,original,normalizado,contexto){
 if(typeof normalizado!=='string'||normalizado.length>180||!normalizado.trim())return false;
 const o=norm(original),n=norm(normalizado);
 if(area==='almacen'){
  const p=interpretarAlmacen(n,contexto.ids,contexto.producto);
  if(['ubicacion','alternativas','resumen'].includes(p.tipo))return !p.cierre;
  if(!['cantidad','cantidades','restantes'].includes(p.tipo))return false;
  if(/[?¿]/.test(o)||/\b(?:no|quizas|creo|podria|si encuentro|faltan|necesito|debo|quiero)\b/.test(o))return false;
  // Las cifras sugeridas deben aparecer en el mensaje; no convertir envases ni inventar cajas.
  const cifras=[...o.matchAll(/\b\d+\b/g)].map(x=>Number(x[0]));
  const items=p.items||[{producto:p.producto,cajas:p.cajas}];
  if(!items.every(x=>cifras.includes(x.cajas)))return false;
  const alias={'PRD-001':/\b(?:uht|entera)\b/,'PRD-002':/\b(?:evaporad[ao]|evap)\b/,'PRD-003':/\b(?:fresca)\b/};
  const nombrados=contexto.ids.filter(id=>alias[id]?.test(o));
  if(!items.every(x=>nombrados.length?nombrados.includes(x.producto):contexto.producto===x.producto))return false;
  if(items.length>1&&nombrados.length!==items.length)return false;
  if(!/\b(?:encontre|recogi|prepare|tengo|registre|recolecte|junte|saque|ubique|halle|retire|reuni|consegui|estan conmigo|ya estan|ya las tengo|ya los tengo)\b/.test(o))return false;
  if(/\b(?:unidades|gramos|litros|mililitros|botellas|latas)\b/.test(o))return false;
  if(p.tipo==='restantes'&&!/\b(?:restantes?|faltantes?|otras?|adicionales?|mas)\b/.test(o))return false;
  return true;
 }
 // En TMS se admiten consultas y demoras explícitas. Salida y POD son confirmaciones directas.
 if(/^(?:cual es mi ruta|cual es mi eta|como va el traslado|ver guia|quien es el conductor|ver carga)\??$/.test(n))return true;
 const demora=n.match(/^tengo un retraso de (\d+) minutos[.!]?$/);
 if(!demora||/[?¿]/.test(o)||/\b(?:no|quizas|creo|podria|si hay|si hubiera|hipotetico)\b/.test(o)||!/\b(?:retras\w*|demor\w*|atras\w*|trafico|tarde)\b/.test(o))return false;
 const explicita=o.match(/\b(\d+)\s*(?:minutos|min)\b/);
 return !!explicita&&Number(explicita[1])===Number(demora[1]);
}
export async function interpretarOperativo(area,mensaje,rec,producto,opts={}){
 const ids=rec.lineas.map(x=>x.id_producto),ctx={ids,producto:producto||rec.picking_guia?.producto||null};
 const base={mensaje,motor:'reglas_operativas'};
 if(area==='transporte'&&/\b(?:ubicacion|donde|posicion|gps)\b/.test(norm(mensaje)))return base;
 if(confirmacionDirecta(mensaje)||area==='transporte'&&/^(?:si+|ok|okay|dale|listo|claro|correcto|de acuerdo|confirmo|confirmado|confirmar)[.!]?$/.test(norm(mensaje))||area==='transporte'&&/^(?:ya entregue|entregue|entregado|entrega confirmada|confirmar entrega|confirmo entrega)\b/.test(norm(mensaje)))return base;
 // Mantener literalmente las incidencias y ceros: no reinterpretar consultas, negaciones ni un cero ambiguo como una orden de escritura.
 if(area==='almacen'&&(/\b(?:incidencias?|incidentes?)\b/.test(norm(mensaje))||/\b0\b/.test(norm(mensaje))||/\bno encontre mas\b/.test(norm(mensaje))))return base;
 const env=opts.env||process.env, pedir=opts.fetch||fetch;
 const ds={nombre:'DeepSeek',url:'https://api.deepseek.com/chat/completions',clave:env.DEEPSEEK_API_KEY,modelo:env.DEEPSEEK_MODEL||'deepseek-flash'};
 const gr={nombre:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',clave:env.GROQ_API_KEY,modelo:env.GROQ_MODEL_RESPALDO||'openai/gpt-oss-20b'};
 const candidatos=/^groq$/i.test(env.IA_PROVEEDOR_PRIMERO||'')?[gr,ds]:[ds,gr];
 const contexto={productos:rec.lineas.map(l=>({id:l.id_producto,pedido:l.pedido})),avance:rec.picking_borrador,producto_activo:ctx.producto,estado:rec.pedido.estado,guia:rec.guia_pendiente?.estado||rec.guias?.at(-1)?.estado};
 const system='Eres intérprete de un agente operativo de Gloria, área '+area+'. Devuelve un objeto JSON {"mensaje_normalizado":"..."} o {"mensaje_normalizado":null}. No inventes cantidades, stock, hechos ni autorizaciones. Para almacén convierte expresiones coloquiales inequívocas en "Encontré N cajas de evaporada", "Encontré N cajas de fresca", "Encontré N cajas de UHT", varios productos en una frase, "¿Dónde está la evaporada?", "¿Existe otro lote disponible?" o "¿Cómo va el avance?". Distingue total de restantes. No normalices una pregunta como registro, no confirmes picking ni embalaje, no conviertas unidades por envase en cajas. Para transporte normaliza consultas de ruta, ETA, guía, conductor, carga o estado; si el conductor reporta una demora concreta en minutos, normaliza a «Tengo un retraso de N minutos». No confirmes salida ni entrega ni inventes demoras. Si es ambiguo usa null. Estado de referencia: '+JSON.stringify(contexto).slice(0,1600);
 for(const p of candidatos.filter(x=>x.clave)){
  try{
   const cuerpo={model:p.modelo,temperature:0.1,response_format:{type:'json_object'},messages:[{role:'system',content:system},{role:'user',content:mensaje}]};
   if(p.nombre==='DeepSeek'){cuerpo.max_tokens=280;cuerpo.thinking={type:'disabled'};}else{cuerpo.max_completion_tokens=512;if(p.modelo.startsWith('openai/gpt-oss-')){cuerpo.reasoning_effort='low';cuerpo.include_reasoning=false;}}
   const res=await pedir(p.url,{method:'POST',signal:AbortSignal.timeout(p.nombre==='DeepSeek'?5000:4000),headers:{Authorization:'Bearer '+p.clave,'Content-Type':'application/json'},body:JSON.stringify(cuerpo)});
   if(!res.ok)continue;
   const data=await res.json(),obj=JSON.parse(data.choices?.[0]?.message?.content||'{}');
   const n=obj.mensaje_normalizado;
   if(area==='almacen'){
    // Un resultado inequívoco del intérprete local prevalece sobre una reinterpretación.
    const local=interpretarAlmacen(mensaje,ids,ctx.producto);
    if(local.tipo!=='ayuda')return {...base,motor:'reglas + '+p.nombre+' consultado'};
   }
   if(validarNormalizacion(area,mensaje,n,ctx))return {mensaje:n,motor:p.nombre};
   return {...base,motor:'reglas + '+p.nombre+' consultado'};
  }catch{}
 }
 return base;
}
