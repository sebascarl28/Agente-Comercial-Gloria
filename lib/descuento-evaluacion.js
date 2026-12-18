// Evaluación del descuento que se puede ofrecer a un cliente en una cotización (Ejecutivo y Jefatura Comercial).
// Base: el ejecutivo da hasta 5 %; Jefatura hasta 12 %. El tope real lo fijan el margen mínimo de cada leche y el
// perfil del cliente: volumen del pedido, historial de compras, comportamiento de pago (crédito) y antigüedad/fidelidad.
import {consulta} from './db.js';
import {MAX_DESCUENTO_AGENTE,MAX_DESCUENTO_JEFATURA} from './rules.js';
const r1=n=>Math.floor(n*10)/10;
export async function evaluarDescuento(id_cotizacion){
  const [q]=await consulta('SELECT id_cotizacion,id_cliente FROM cotizaciones WHERE id_cotizacion=$1',[id_cotizacion]);if(!q)return null;
  const lineas=await consulta(`SELECT d.cantidad,p.nombre,COALESCE(d.precio_unitario,p.precio) AS precio,p.costo,p.margen_minimo FROM cotizacion_detalle d JOIN productos p ON p.id_producto=d.id_producto WHERE d.id_cotizacion=$1`,[id_cotizacion]);
  const [c]=await consulta('SELECT razon_social,segmento,creado_en,linea_credito,deuda_vigente FROM clientes WHERE id_cliente=$1',[q.id_cliente]);
  const cajas=lineas.reduce((s,l)=>s+Number(l.cantidad),0);
  // Margen: d ≤ 1 − costo / ((1 − margen mínimo) × precio), por cada leche; manda la más ajustada.
  const margenes=lineas.map(l=>({nombre:l.nombre,max:r1(100*(1-Number(l.costo)/((1-Number(l.margen_minimo)/100)*Number(l.precio))))}));
  const capMargen=margenes.length?Math.max(0,Math.min(...margenes.map(m=>m.max))):0;
  let pedidos=0,vencidas=0,pagadasATiempo=0,pagadas=0;
  try{[{n:pedidos}]=await consulta(`SELECT count(*)::int n FROM pedidos WHERE id_cliente=$1 AND estado<>'ANULADO'`,[q.id_cliente]);}catch{}
  try{const hoy=new Date().toISOString().slice(0,10);
    const x=await consulta(`SELECT x.vencimiento::text v,x.saldo,(SELECT max(y.fecha)::text FROM cobros y WHERE y.id_cxc=x.id) ult FROM cuentas_por_cobrar x JOIN pedidos p ON p.id_pedido=x.id_pedido WHERE p.id_cliente=$1`,[q.id_cliente]);
    vencidas=x.filter(r=>Number(r.saldo)>0&&r.v<hoy).length;pagadas=x.filter(r=>Number(r.saldo)<=0).length;pagadasATiempo=x.filter(r=>Number(r.saldo)<=0&&(!r.ult||r.ult<=r.v)).length;}catch{}
  const meses=c?.creado_en?Math.max(0,Math.round((Date.now()-new Date(c.creado_en).getTime())/2.6e9)):0;
  const f=[];
  f.push(cajas>=500?{factor:'Volumen del pedido',efecto:+3,texto:`${cajas} cajas: volumen alto`}:cajas>=300?{factor:'Volumen del pedido',efecto:+2,texto:`${cajas} cajas: buen volumen`}:cajas>=150?{factor:'Volumen del pedido',efecto:+1,texto:`${cajas} cajas`}:{factor:'Volumen del pedido',efecto:0,texto:`${cajas} cajas: volumen bajo para un descuento especial`});
  f.push(pedidos>=6?{factor:'Historial de compras',efecto:+2,texto:`${pedidos} pedidos anteriores`}:pedidos>=3?{factor:'Historial de compras',efecto:+1,texto:`${pedidos} pedidos anteriores`}:{factor:'Historial de compras',efecto:0,texto:pedidos?`${pedidos} pedido(s) anterior(es)`:'cliente sin compras previas registradas'});
  f.push(vencidas?{factor:'Historial crediticio',efecto:-3,texto:`${vencidas} factura(s) vencida(s) sin pagar`}:pagadas?{factor:'Historial crediticio',efecto:pagadasATiempo===pagadas?+1:0,texto:`${pagadasATiempo} de ${pagadas} facturas pagadas a tiempo`}:{factor:'Historial crediticio',efecto:0,texto:'sin historial de pagos todavía'});
  f.push(meses>=12||c?.segmento==='MAYORISTA'?{factor:'Fidelidad',efecto:+1,texto:c?.segmento==='MAYORISTA'?'cliente mayorista de la red Gloria':`${meses} meses como cliente`}:{factor:'Fidelidad',efecto:0,texto:'cliente reciente'});
  const puntos=f.reduce((s,x)=>s+x.efecto,0);
  const perfil=Math.max(0,Math.min(MAX_DESCUENTO_JEFATURA,MAX_DESCUENTO_AGENTE+puntos));
  const tope=r1(Math.min(perfil,capMargen,MAX_DESCUENTO_JEFATURA));
  f.push({factor:'Margen mínimo',efecto:0,texto:margenes.map(m=>`${m.nombre}: hasta ${m.max} %`).join(' · ')});
  const limitante=tope===r1(capMargen)&&capMargen<perfil?'margen':tope===MAX_DESCUENTO_JEFATURA?'politica':'perfil';
  return {id_cotizacion,cliente:c?.razon_social,cajas,tope,tope_ejecutivo:Math.min(MAX_DESCUENTO_AGENTE,tope),perfil,cap_margen:r1(capMargen),limitante,factores:f};
}
// Explicación en lenguaje natural de por qué no se puede pasar del tope.
export function motivoTope(ev,pedido){
  const base=ev.limitante==='margen'?`con ese porcentaje el precio quedaría por debajo del margen mínimo (${ev.factores.at(-1).texto})`
    :ev.limitante==='politica'?`la política comercial permite como máximo ${ev.tope} % aun con Jefatura`
    :`tu perfil comercial hoy sustenta hasta ${ev.tope} %`;
  const det=ev.factores.filter(x=>x.factor!=='Margen mínimo').map(x=>`• ${x.factor}: ${x.texto}${x.efecto>0?' (suma)':x.efecto<0?' (resta)':''}`).join('\n');
  return `No puedo solicitar ${pedido} %: ${base}.\nLo que evaluamos:\n${det}\nLo máximo que puedo gestionar para este pedido es ${ev.tope} %${ev.tope>ev.tope_ejecutivo?` (hasta ${ev.tope_ejecutivo} % lo aplico yo; más arriba lo aprueba Jefatura Comercial)`:''}. Si te parece, dime «quiero el ${ev.tope} %» y lo gestiono.`;
}
