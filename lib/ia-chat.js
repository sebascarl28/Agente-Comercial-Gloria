// Capa común de lenguaje natural para los chats operativos (Abastecimiento, Finanzas, Almacén, Transporte).
// Las reglas deciden QUÉ pasó o qué se propone; DeepSeek (o Groq de respaldo) solo lo REDACTA de forma natural
// y ordenada. Si la redacción cambia una cifra, un código o una fecha, se descarta y queda el texto de las reglas.
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
const corta=m=>norm(m).replace(/^[✅✖]\s*/u,'').replace(/[.!¡]+$/,'').trim();
export const esConfirmacion=m=>/^(?:confirmar|confirmo|confirmado|si|si confirmo|ok|okay|ok dale|dale|adelante|procede|hazlo|de acuerdo|si, confirmo|ok, dale|si, dale)$/.test(corta(m));
export const esCancelacion=m=>/^(?:cancelar|cancela|cancelalo|no|mejor no|anular|descartar|no, cancelar)$/.test(corta(m));

// Tokens que deben mantenerse idénticos: números (con o sin separadores), códigos y referencias.
const tokens=t=>{const s=String(t).replace(/(\d)[,\s](\d{3})\b/g,'$1$2');return new Set([...s.matchAll(/\b[A-Z]{2,5}-[A-Z0-9-]+\b|\d+(?:\.\d+)?/g)].map(x=>x[0].replace(/\.0+$/,'')));};
export function redaccionFiel(original,redactado){
  if(typeof redactado!=='string'||!redactado.trim()||redactado.length>2000)return false;
  const o=tokens(original);
  for(const t of tokens(redactado))if(!o.has(t)&&!(/^[1-9]\d?$/.test(t)&&Number(t)<=10))return false; // admite ordinales cortos (1., 2., …)
  return true;
}
const AREAS={
  abastecimiento:'Abastecimiento de Planta Huachipa (Valeria Soto – Compras, Héctor Ramírez – almacén de materias primas, Ing. Raúl Medina – calidad de leche)',
  finanzas:'Finanzas de Gloria (Mg. Patricia Delgado – FP&A, C.P.C. Roberto Chávez – Crédito, Cobranzas y Tesorería)',
  almacen:'Almacén WMS de Gloria (operario Sebastián y supervisor de almacén)',
  transporte:'Transporte TMS de Gloria (conductor y torre de control de Fernando Ruiz)'
};
export async function redactarNatural({area,pregunta,respuesta,env=process.env,pedir=fetch}){
  const base={texto:respuesta,motor:'reglas'};
  if(!respuesta||respuesta.length<25)return base;
  const prov=[{n:'DeepSeek',url:'https://api.deepseek.com/chat/completions',k:env.DEEPSEEK_API_KEY,m:env.DEEPSEEK_MODEL||'deepseek-flash'},{n:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',k:env.GROQ_API_KEY,m:env.GROQ_MODEL_RESPALDO||'openai/gpt-oss-20b'}].filter(p=>p.k);
  if(/^groq$/i.test(env.IA_PROVEEDOR_PRIMERO||''))prov.reverse();
  const system=`Eres el asistente del área de ${AREAS[area]||area}. Reescribe la RESPUESTA en español natural, cordial y ordenado para que se entienda a la primera:
- Empieza con una frase directa que responda lo preguntado.
- Luego, si hay varios datos, usa viñetas cortas (•) o pasos numerados.
- Si la respuesta pide confirmar, validar o elegir, termina con una pregunta clara (por ejemplo "¿Confirmas?").
- Copia EXACTAMENTE todas las cifras, montos, fechas, horas, códigos (OC-, CIS-, CXP-, F001-, pedido #…) y nombres. No agregues datos nuevos, no quites hechos, no prometas nada.
- Máximo 12 líneas. Devuelve solo el texto final, sin comillas.`;
  for(const p of prov){
    try{
      const cuerpo={model:p.m,temperature:0.2,messages:[{role:'system',content:system},{role:'user',content:`PREGUNTA: ${String(pregunta).slice(0,400)}\nRESPUESTA: ${respuesta}`}]};
      if(p.n==='DeepSeek'){cuerpo.max_tokens=600;cuerpo.thinking={type:'disabled'};}else{cuerpo.max_completion_tokens=800;if(p.m.startsWith('openai/gpt-oss-'))cuerpo.reasoning_effort='low';}
      const r=await pedir(p.url,{method:'POST',signal:AbortSignal.timeout(7000),headers:{Authorization:'Bearer '+p.k,'Content-Type':'application/json'},body:JSON.stringify(cuerpo)});
      if(!r.ok)continue;
      const t=(await r.json()).choices?.[0]?.message?.content?.trim();
      if(redaccionFiel(respuesta,t))return {texto:t,motor:`${p.n} (redacción) + reglas`};
    }catch{}
  }
  return base;
}
