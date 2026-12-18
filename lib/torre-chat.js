// Chat del CEO / Torre de Control: las reglas (responderCEO + pulso) son la fuente de verdad; DeepSeek redacta en
// lenguaje natural con el JSON consolidado, cita la fuente (ERP, MRP, MES, WMS, TMS, FIN) y no puede inventar cifras.
import {consulta} from './db.js';
import {falla} from './http.js';
import {leerTorre} from './torre-control.js';
import {responderCEO,areaCEO} from '../public/ceo-consultas.js';
import {redaccionFiel} from './ia-chat.js';
import {saberPedido,textoPedido,saberGeneral,textoGeneral} from './orquestador-saber.js';
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const FUENTE={ag_finanzas:'FIN',ag_transporte:'TMS',ag_almacen:'WMS',ag_comercial:'ERP',compras:'MRP',produccion:'MES',ag_mantenimiento:'MES'};
function textoPulso(t){
  return 'Estado global de Gloria:\n'+t.pulso.map(c=>`${c.icono} ${c.titulo} (${c.semaforo==='rojo'?'🔴':c.semaforo==='ambar'?'🟡':'🟢'}): ${c.metricas.join(' · ')}${c.alertas.length?`\n   Alertas: ${c.alertas.slice(0,4).map(a=>a.texto).join('; ')}`:''}`).join('\n');
}
export async function chatTorre({mensaje,id_pedido,ahora,sesion,env=process.env}){
  const texto=String(mensaje||'').trim();if(!texto||texto.length>500)falla('Mensaje inválido (máximo 500 caracteres).');
  const m=norm(texto),t=await leerTorre({ahora,sesion,id_pedido});
  const sel=(t._fin._pedidos||[]).find(x=>x.p.id_pedido===id_pedido);
  const k=sel?saberPedido({...sel.rec,cliente:{...(sel.rec.cliente||{}),razon_social:sel.p.razon_social}},ahora,{wms:t._wms}):null,gs=saberGeneral(t,ahora);
  const partes=[],generales=textoGeneral(gs,m);
  const delPedido=sel&&(!generales.length||/\b(pedido|cliente|entrega|entregar|factur|cobr|pag|rentab|margen|camion|lote|picking|packing|carga|ruta|donde|falta)\w*/.test(m));
  if(delPedido){partes.push(textoPedido(k));if(/rentab|margen|utilidad/.test(m)&&t.pedido?.eco)partes.push(`Rentabilidad del pedido [FIN]: venta neta S/ ${t.pedido.eco.venta_neta.toFixed(2)}, contribución S/ ${t.pedido.eco.contribucion.toFixed(2)} (${t.pedido.eco.margen_contribucion_pct} %), utilidad neta S/ ${t.pedido.eco.utilidad_neta.toFixed(2)}.`);}
  partes.push(...generales);
  if(!partes.length)partes.push(textoPulso(t));
  const reglas=partes.join('\n\n')||'No hay pedidos en esta sesión. Puedo informarte del estado global de Gloria.';
  const roja=t.pulso.find(c=>c.alertas.some(a=>a.nivel==='rojo'))?.vista;
  const area=sel&&delPedido?areaCEO(texto,sel.rec):/financ|balance|resultado|cxc|cxp|asiento|caja/.test(m)?'ag_finanzas':/abastec|cisterna|insumo|oc\b|silo/.test(m)?'compras':/produc/.test(m)?'produccion':(roja||'ag_orquestador');
  let respuesta=reglas,motor='reglas';
  if(env.DEEPSEEK_API_KEY){
    const ctx={hora:ahora,pedido:k,general:gs,pulso:t.pulso.map(c=>({tarjeta:c.titulo,semaforo:c.semaforo,metricas:c.metricas,alertas:c.alertas.map(a=>a.texto)}))};
    const system=`Eres el Orquestador de Gloria: conoces todo el pedido (por entrega) y toda la empresa (finanzas y contabilidad, producción, abastecimiento, almacén y transporte). Cuando hables del pedido, indica SIEMPRE de qué entrega se trata (Entrega 1 de 2, etc.).
Responde en español natural, claro y ordenado: una frase directa y luego viñetas (•). Cita la fuente de cada dato entre corchetes: [ERP] pedidos, [MRP] abastecimiento, [MES] producción y mantenimiento, [WMS] almacén y calidad, [TMS] transporte, [FIN] finanzas.
Usa SOLO las cifras del CONTEXTO y de la RESPUESTA BASE; si algo no está, dilo. Si hay algo que alguien debe aprobar, indica quién. Máximo 18 líneas.
RESPUESTA BASE (reglas): ${reglas.slice(0,3000)}
CONTEXTO: ${JSON.stringify(ctx).slice(0,14000)}`;
    try{const r=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.DEEPSEEK_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({model:env.DEEPSEEK_MODEL||'deepseek-flash',temperature:0.2,max_tokens:900,thinking:{type:'disabled'},messages:[{role:'system',content:system},{role:'user',content:texto}]})});
      if(r.ok){const out=(await r.json()).choices?.[0]?.message?.content?.trim();if(redaccionFiel(reglas+' '+JSON.stringify(ctx),out)){respuesta=out;motor='DeepSeek + reglas';}}}catch{}
  }
  return {mensaje:respuesta,area,fuente:FUENTE[area]||'ERP',motor,id_pedido:sel?id_pedido:null};
}
