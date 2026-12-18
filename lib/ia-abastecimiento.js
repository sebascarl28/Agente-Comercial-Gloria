// DeepSeek para el chat de Abastecimiento: interpreta frases naturales de Valeria, Héctor o Raúl y las convierte en
// UN comando permitido (que luego validan las reglas) o en una respuesta informativa basada SOLO en el estado entregado.
// Nunca ejecuta nada por sí mismo ni inventa cantidades, códigos o autorizaciones. Sin clave, el chat sigue con reglas.
const COMANDOS=[
  /^¿cómo va el abastecimiento\?$/i,/^ver fórmulas$/i,/^consolidar compras$/i,
  /^aprobar OC-\d{4}-\d{3}$/i,/^rechazar OC-\d{4}-\d{3}$/i,/^aprobar cisterna CIS-(?:\d{4}-\d{4}|X\d{2}|\d{3})$/i,/^rechazar cisterna CIS-(?:\d{4}-\d{4}|X\d{2}|\d{3}) por .{4,120}$/i,/^aprobar cisternas listas$/i,
  /^recibir OC-\d{4}-\d{3}: \d+ conformes, \d+ dañadas(?: .{0,160})?$/i,/^facturar OC-\d{4}-\d{3} ref [A-Z]\d{3}-\d{1,8}$/i
];
// El comando sugerido debe ser uno de los permitidos y no puede traer cifras o códigos que el usuario no escribió.
export function comandoValido(comando,original){
  if(typeof comando!=='string'||comando.length>220||!COMANDOS.some(r=>r.test(comando.trim())))return false;
  const o=String(original).toUpperCase().replace(/[.,](?=\d{3}\b)/g,'');
  // Cantidades: toda cifra fuera de los códigos OC/CIS debe estar en lo que escribió el usuario.
  const sinCodigos=comando.replace(/\b(?:OC-\d{4}-\d{3}|CIS-(?:\d{4}-\d{4}|X\d{2}|\d{3})|[A-Z]\d{3}-\d{1,8})\b/gi,'');
  for(const n of sinCodigos.match(/\b\d+\b/g)||[])if(!new RegExp(`\\b${n}\\b`).test(o))return false;
  for(const c of comando.toUpperCase().match(/\b(?:OC-\d{4}-\d{3}|CIS-(?:\d{4}-\d{4}|X\d{2}|\d{3}))\b/g)||[]){const num=c.split('-').at(-1).replace(/^0+/,'');if(!o.includes(c)&&!new RegExp(`\\b0*${num}\\b`).test(o))return false;}
  // La referencia de factura nunca la inventa el modelo.
  for(const r of comando.toUpperCase().match(/\b[A-Z]\d{3}-\d{1,8}\b/g)||[])if(!o.includes(r))return false;
  return true;
}
export async function interpretarAbas(mensaje,estado,{env=process.env,pedir=fetch}={}){
  if(!env.DEEPSEEK_API_KEY)return {motor:'reglas'};
  const system=`Eres el asistente del área de Abastecimiento de Gloria (Planta Huachipa): MRP, acopio de leche cruda en cisternas y compras de insumos.
Hablan contigo Valeria Soto (Compras), Héctor Ramírez (almacén de materias primas) e Ing. Raúl Medina (calidad de materia prima).
Devuelve SOLO un JSON: {"comando": string|null, "respuesta": string|null}.
- Si el usuario pide una ACCIÓN, pon en "comando" exactamente uno de estos formatos (con los códigos y cantidades que ÉL escribió; no inventes):
  "¿Cómo va el abastecimiento?" | "Ver fórmulas" | "Consolidar compras" | "Aprobar OC-2026-NNN" | "Rechazar OC-2026-NNN" | "Aprobar cisterna CIS-MMDD-HHMM" | "Aprobar cisternas listas" | "Rechazar cisterna CIS-MMDD-HHMM por <motivo>" | "Recibir OC-2026-NNN: <n> conformes, <m> dañadas <observación>" | "Facturar OC-2026-NNN ref <SERIE-NUMERO>".
- Si pregunta algo, responde en "respuesta" en español claro y breve usando SOLO el ESTADO dado (no inventes cifras).
- Si pregunta por pedidos de clientes, cotizaciones o rutas de reparto, responde con amabilidad que eso lo ven Comercial o Transporte.
- Si falta un dato para una acción (por ejemplo la referencia de factura), pídelo en "respuesta" y deja "comando" en null.
ESTADO: ${JSON.stringify(estado).slice(0,3500)}`;
  try{
    const res=await pedir('https://api.deepseek.com/chat/completions',{method:'POST',signal:AbortSignal.timeout(9000),headers:{Authorization:'Bearer '+env.DEEPSEEK_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:env.DEEPSEEK_MODEL||'deepseek-flash',temperature:0.1,max_tokens:400,thinking:{type:'disabled'},response_format:{type:'json_object'},messages:[{role:'system',content:system},{role:'user',content:String(mensaje).slice(0,500)}]})});
    if(!res.ok)return {motor:'reglas (DeepSeek no respondió)'};
    const obj=JSON.parse((await res.json()).choices?.[0]?.message?.content||'{}');
    const comando=comandoValido(obj.comando,mensaje)?obj.comando.trim():null;
    const respuesta=typeof obj.respuesta==='string'&&obj.respuesta.trim()?obj.respuesta.trim().slice(0,900):null;
    return {comando,respuesta,motor:'DeepSeek + reglas'};
  }catch{return {motor:'reglas (DeepSeek no disponible)'};}
}
