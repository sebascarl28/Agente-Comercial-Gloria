// Finanzas Operativas y Gerenciales: consolida Comercial, Abastecimiento, Producción/Mantenimiento, WMS y TMS.
// Lee cada pedido con su seguimiento (que ya respeta el modo histórico), arma el P&L, la caja, CxC/CxP y el
// presupuesto; y atiende el chat SIE de Finanzas (Patricia Delgado – FP&A; Roberto Chávez – Crédito y Tesorería).
import {consulta} from './db.js';
import {falla} from './http.js';
import {conRepo} from './recorrido-db.js';
import {conWMS} from './wms.js';
import {redactarNatural,esConfirmacion,esCancelacion} from './ia-chat.js';
import {seguimiento,registrarAnticipo,intentarFacturar,validarAbonoConEvidencia} from './recorrido.js';
import {prepararAbas,sincronizarAbas,leerAbas,accionAbas} from './abastecimiento.js';
import {registrarCaja,parametrosFin} from './cxp.js';
import {prepararConta,contabilizar,contabilizarTodo,leerConta,contabilizarEnSesion} from './contabilidad.js';
import {armarBanco,partidasBanco,guardarPartida} from './banco.js';
import {dsoCobranza,conciliarProveedores,margenPorProducto} from '../public/fin-indicadores.js';
import {INSUMOS} from '../public/abas-modelo.js';
import {economiaPedido,finanzasGenerales,flujoPedido,PERSONAL_FIN,MARGEN_MINIMO,costoEstandar,NOMBRE_PRD,periodo,FIJOS,GASTO_FINANCIERO_MES,BASE} from '../public/fin-modelo.js';
import {proyectarCaja} from '../public/conta-modelo.js';

const r2=n=>Math.round((Number(n)||0)*100)/100;
const S=n=>'S/ '+r2(n).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const corto=id=>String(id||'').slice(0,8).toUpperCase();

async function prepararChat(q){
  await q(`CREATE TABLE IF NOT EXISTS fin_chat(id serial PRIMARY KEY,rol text NOT NULL,texto text NOT NULL,id_pedido text,ahora_sim text NOT NULL)`);
  await q(`ALTER TABLE fin_chat ADD COLUMN IF NOT EXISTS pendiente jsonb, ADD COLUMN IF NOT EXISTS resuelto_sim text`);
}
async function pedidosSesion(){
  return consulta(`SELECT p.id_pedido,p.id_cliente,p.estado,p.forma_pago,p.total,c.razon_social,c.linea_credito,c.deuda_vigente,c.plazo_credito_dias
    FROM pedidos p JOIN clientes c ON c.id_cliente=p.id_cliente WHERE p.estado<>'ANULADO' ORDER BY p.creado_en DESC,p.id_pedido LIMIT 40`);
}
// Estado financiero completo de la empresa a la hora consultada.
// Indicadores del curso (S13): tiempo hasta la factura, entregas aceptadas sin factura, antigüedad de saldos y control de compras.
export function indicadoresFin({pedidos,cxc,cxp_prov,ocs=[],hoy,ahora}){
  const hPOD=(r)=>`${String(r.fecha).slice(0,10)}T${r.constancia?.hora||'00:00'}:00`;
  const horas=(a,b)=>Math.round((Date.parse(String(b).slice(0,19)+'Z')-Date.parse(String(a).slice(0,19)+'Z'))/36e5*10)/10;
  const tiempos=[],sinFactura=[];
  for(const {p,rec} of pedidos){
    const emit=(rec.bitacora||[]).filter(b=>b.detalle?.tipo==='FACTURA_EMITIDA');
    for(const r of rec.recepciones||[]){
      const ev=emit.find(b=>b.detalle.recepciones?.some(x=>x.id_recepcion===r.id));
      const tf=ev?.detalle?.ahora_sim||ev?.ahora_sim;if(ev&&tf)tiempos.push({pedido:corto(p.id_pedido),horas:Math.max(0,horas(hPOD(r),tf))});
      else if(!ev)sinFactura.push({id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,cajas:(r.lineas||[]).reduce((t,l)=>t+Number(l.cajas),0),pod:hPOD(r).slice(0,16),horas:Math.max(0,horas(hPOD(r),ahora)),decision:rec.decision_factura?.estado||null});
    }
  }
  const diasV=v=>Math.round((Date.parse(hoy+'T12:00:00Z')-Date.parse(String(v).slice(0,10)+'T12:00:00Z'))/864e5);
  const abiertas=cxc.filter(c=>c.saldo>0),tr=(a,b)=>r2(abiertas.filter(c=>{const d=diasV(c.vencimiento);return d>=a&&d<=b;}).reduce((t,c)=>t+c.saldo,0));
  const cp=cxp_prov||{},ocPor=new Map((ocs||[]).map(o=>[o.id_oc,o]));
  // Cotejo a tres vías: lo pedido (OC), lo recibido conforme y lo facturado por el proveedor (R6).
  const tres=f=>{const o=ocPor.get(f.id_oc)||{},c=f.cotejo||{};return {numero:f.numero,id_oc:f.id_oc,proveedor:f.id_proveedor,estado:f.estado,
    oc:Number(o.cantidad??0)||null,recibido:c.recibido??(o.conformes!=null?Number(o.conformes):null),facturado:Number(c.cantidad_facturada??f.cantidad),valida:c.cantidad_valida??null,
    diferencia:Number(c.importe_diferencia||0),detalle:(c.diferencias||[]).map(d=>d.detalle).join('; ')};};
  return {
    tiempo_factura:{promedio_h:tiempos.length?Math.round(tiempos.reduce((t,x)=>t+x.horas,0)/tiempos.length*10)/10:null,n:tiempos.length,detalle:tiempos.slice(-6)},
    sin_factura:sinFactura,
    antiguedad:{por_vencer:tr(-99999,0),d0_30:tr(1,30),d31_60:tr(31,60),d60:tr(61,99999),total:r2(abiertas.reduce((t,c)=>t+c.saldo,0))},
    cotejo:{facturas:(cp.facturas||[]).length,incidencias:(cp.facturas||[]).filter(f=>f.estado==='INCIDENCIA').map(f=>tres(f)),
      ultimas:(cp.facturas||[]).filter(f=>f.estado!=='INCIDENCIA').slice(-5).reverse().map(f=>tres(f)),
      casos_abiertos:(cp.casos||[]).filter(c=>c.estado==='ABIERTO').map(c=>({id:c.id,tipo:c.tipo,ref:c.ref,monto:Number(c.monto_cent||0)/100}))}
  };
}
export async function leerFinanzas({ahora,historico=false,sesion,id_pedido=null}){
  const lista=await pedidosSesion();
  const recs=lista.length?await conRepo(async repo=>{const r=[];for(const p of lista)r.push(await seguimiento(repo,p.id_pedido));return r;},{lectura:true}):[];
  // Contabilidad (módulo de Finanzas): contabiliza lo que falte y lee diario y balance de comprobación a la hora consultada.
  let conta=null;
  const abas=await conWMS(async q=>{await prepararAbas(q,sesion);if(!historico)await sincronizarAbas(q,ahora);const r=await leerAbas(q,ahora,{historico});await prepararConta(q,sesion);if(!historico)await contabilizar(q,ahora);conta=await leerConta(q,ahora);return r;});
  const {chat,pend,partidas}=await conWMS(async q=>{await prepararChat(q);const partidas=await partidasBanco(q,ahora);return {partidas,chat:(await q('SELECT rol,texto,id_pedido,ahora_sim FROM fin_chat WHERE ahora_sim<=$1 ORDER BY id DESC LIMIT 40',[ahora])).reverse(),pend:await pendienteFin(q,ahora)};});
  const hoy=String(ahora).slice(0,10);
  const pedidos=recs.map((rec,i)=>{const p=lista[i];rec.cliente={...(rec.cliente||{}),plazo_credito_dias:Number(p.plazo_credito_dias||0)};return {p,rec,eco:economiaPedido(rec)};});
  // Costo de ventas, merma, almacén y transporte de cada pedido dejan su asiento (por diferencia con lo ya contabilizado).
  if(!historico){await conWMS(async q=>{await prepararConta(q,sesion);await contabilizarTodo(q,ahora,pedidos.map(({p,eco})=>({id_pedido:p.id_pedido,eco})));});}
  conta=await conWMS(async q=>({...await leerConta(q,ahora),params:await parametrosFin(q)}));
  // CxC con saldo a la hora consultada (monto − cobros visibles).
  const cxc=pedidos.flatMap(({p,rec})=>(rec.cuentas_por_cobrar||[]).map(c=>{const cob=r2((rec.cobros||[]).filter(x=>x.id_cxc===c.id).reduce((s,x)=>s+Number(x.monto),0)),saldo=r2(Math.max(0,Number(c.monto)-cob));
    return {id:c.id,id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,condicion:p.forma_pago,factura:(rec.facturas||[]).find(f=>f.id===c.id_factura)?.numero||'—',monto:Number(c.monto),cobrado:cob,saldo,vencimiento:c.vencimiento,prevista:(rec.finanzas?.proyeccion_cobros||[]).find(x=>x.id_cxc===c.id)?.fecha_prevista||c.vencimiento,vencida:saldo>0&&c.vencimiento<hoy,
      linea:Number(p.linea_credito||0),deuda:Number(p.deuda_vigente||0)};}));
  const adelantos=pedidos.filter(({rec})=>Number(rec.finanzas?.pendiente||0)>0&&rec.pedido?.forma_pago==='ANTICIPO'&&!(rec.guias||[]).some(g=>g.estado!=='EMITIDA')).map(({p,rec})=>({id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,porcentaje:rec.finanzas.porcentaje,requerido:rec.finanzas.requerido,validado:rec.finanzas.validado,pendiente:rec.finanzas.pendiente}));
  const porFacturar=pedidos.filter(({rec})=>rec.decision_factura?.estado==='PUEDE_FACTURARSE').map(({p,rec})=>({id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,cajas:rec.decision_factura.aceptadas}));
  const cxp=(abas.cxp||[]).map(c=>({id:c.id,tipo:c.tipo,ref:c.ref,proveedor:c.proveedor,concepto:c.concepto,condicion:c.condicion,vencimiento:c.vencimiento,original:c.original_cent/100,descuento:(c.descuento_cent||0)/100,neto:c.neto_cent/100,pagado:c.pagado_cent/100,saldo:c.saldo_cent/100,estado:c.estado,vencida:c.saldo_cent>0&&c.vencimiento<hoy}));
  // Todo lo que salió de caja hacia proveedores: abonos de las OC (incluidos los adelantos aún sin cuenta por pagar) y pagos de leche (cisternas).
  const pagosCxP=r2((abas.ocs||[]).reduce((s,o)=>s+(o.pagado_cent||0),0)/100+cxp.filter(c=>c.tipo==='cis').reduce((s,c)=>s+c.pagado,0));
  const per=periodo(ahora);
  const comprasPeriodo=r2((abas.ocs||[]).filter(o=>o.factura_sim&&o.factura_sim>=per.inicio&&o.factura_sim<=ahora).reduce((s,o)=>s+(o.neto_cent||0)/100/1.18,0));
  const inventarioValor=r2(Object.keys(INSUMOS).reduce((s,k)=>s+(abas.inventario?.[k]?.stock||0)*INSUMOS[k].precio,0));
  const gen=finanzasGenerales({pedidos,cxc,cxp,pagosCxP,pagosOperacion:(conta?.pagos_devengados_cent||0)/100,comprasPeriodo,inventarioValor},ahora);
  if(conta){
    const P=conta.params||{},dm=per.dias_mes,cc=x=>Math.round(x*100);
    const saldoLibro=(conta.balance?.filas||[]).find(f=>f.cuenta==='10');const libro=saldoLibro?saldoLibro.debe_cent-saldoLibro.haber_cent:0;
    conta.caja_finanzas=gen.caja?.saldo??null;conta.caja_libro=libro/100;
    conta.proyeccion=proyectarCaja({saldo_cent:libro,hoy,horizonte:Number(P.caja_horizonte_dias)||30,caja_minima_cent:cc(Number(P.caja_minima)||0),
      cxc:cxc.map(c=>({id:c.id,ref:c.pedido,vencimiento:c.vencimiento,saldo_cent:cc(c.saldo)})),cxp:cxp.map(c=>({id:c.id,ref:c.ref,vencimiento:c.vencimiento,saldo_cent:cc(c.saldo)})),
      fijos_dia_cent:Math.round(cc(FIJOS.reduce((a,x)=>a+x.mes,0))/dm),intereses_dia_cent:Math.round(cc(GASTO_FINANCIERO_MES)/dm),
      portafolio_dia_cent:Math.round(cc(BASE.ventas_mes*(BASE.margen_bruto+BASE.leche_pct-BASE.logistica))/dm)});
  }
  // Controles gerenciales: cuenta 42 contra CxP y margen por producto.
  if(conta){
    conta.conc_proveedores=conciliarProveedores({ledger_cent:Math.round(conta.libro_proveedores_cent||0),cxp_saldo_cent:Math.round((abas.cxp||[]).reduce((s,c)=>s+(c.saldo_cent||0),0)),
      anticipos_cent:Math.round((abas.ocs||[]).filter(o=>!(o.factura&&o.factura_sim)).reduce((s,o)=>s+(o.pagado_cent||0),0))});
  }
  const margen=margenPorProducto(pedidos.flatMap(({eco})=>eco?.lineas||[]),{variacion_costo:(conta?.variacion_insumos_cent||0)/100});
  const resumen=pedidos.map(({p,rec,eco})=>({id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,forma_pago:p.forma_pago,estado:p.estado,base:eco?.base,venta_neta:eco?.venta_neta,contribucion:eco?.contribucion,margen_contribucion_pct:eco?.margen_contribucion_pct,utilidad_neta:eco?.utilidad_neta,cumple:eco?.cumple_umbral,flujo:flujoPedido(rec).filter(x=>x.hecho&&!x.na).length}));
  const indicadores=indicadoresFin({pedidos,cxc,cxp_prov:abas.cxp_prov,ocs:abas.ocs,hoy,ahora});
  indicadores.dso=dsoCobranza({facturas:pedidos.flatMap(({rec})=>rec.facturas||[]),cxc,ahora,inicio:abas.inicio});
  const banco=armarBanco({pedidos,abas,cxc,ahora,inicio:abas.inicio,P:conta?.params||{},partidas});
  // Alertas de control para la Jefatura: cualquier conciliación que deje de cuadrar se avisa, sin escribir nada (la lectura no abre casos).
  const alertas=[];
  const mS=c=>'S/ '+(Math.abs(c)/100).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
  if(conta?.conc_proveedores&&!conta.conc_proveedores.cuadra)alertas.push({control:'cuenta42',mensaje:`La cuenta 42 no coincide con la lista de cuentas por pagar: diferencia de ${mS(conta.conc_proveedores.diferencia_cent)}.`});
  if(conta?.kardex25&&!conta.kardex25.cuadra)alertas.push({control:'kardex25',mensaje:`El kardex de insumos no concilia con la cuenta 25: diferencia de ${mS(conta.kardex25.diferencia_cent)}.`});
  if(banco&&!banco.cuadra)alertas.push({control:'banco',mensaje:'El puente de la conciliación bancaria no cuadra (control distinto de cero).'});
  const out={ahora,historico,conta,alertas,general:gen,indicadores,banco,margen,cxc,cxp,adelantos,por_facturar:porFacturar,pedidos:resumen,personal:PERSONAL_FIN,costos:Object.fromEntries(Object.keys(NOMBRE_PRD).map(k=>[k,costoEstandar(k)])),chat};
  out.tareas=pedidos.map(({p,rec})=>({id_pedido:p.id_pedido,pedido:corto(p.id_pedido),cliente:p.razon_social,...(rec.orquestacion||{})}));
  Object.defineProperty(out,'_pedidos',{value:pedidos,enumerable:false});// para la Torre de Control (no se envía al navegador)
  out.pendiente_chat=pend?pend.pendiente:null;out.sugerencias=sugerenciasFin(out,pend,id_pedido);
  return out;
}

// ---------- Chat SIE de Finanzas ----------
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
const OPERATIVO=/\b(rack|pasillo|ubicacion|montacarga|picking|pallet|ruta|camion|conductor|gps|placa|cisterna|silo|lote|anden)\b/;
function elegirPedido(texto,fin,idActual){
  const t=String(texto).toUpperCase(),cands=fin.pedidos;
  for(const m of t.matchAll(/#?\b([0-9A-F]{4,8})\b/g)){const p=cands.find(x=>x.id_pedido.toUpperCase().startsWith(m[1]));if(p)return p;}
  return cands.find(x=>x.id_pedido===idActual)||cands[0]||null;
}
const ref=t=>{const m=String(t).toUpperCase().match(/\b(?:REF(?:ERENCIA)?|OP(?:ERACION)?)[:\s#]*([A-Z0-9][A-Z0-9._/-]{2,40})/);return m?m[1]:null;};
const monto=t=>{const m=String(t).replace(/(\d),(\d{3})\b/g,'$1$2').match(/(?:s\/\s*|por\s+|monto\s+)(\d+(?:\.\d{1,2})?)/i);return m?Number(m[1]):null;};

function resumenPedido(fin,p,rec,eco){
  if(!eco)return 'No tengo datos de ese pedido.';
  const est=eco.base==='PROYECTADO'?'(proyección con lo pedido; aún sin entrega)':eco.base==='ENTREGADO'?'(sobre lo entregado)':'(sobre lo facturado)';
  return `Pedido ${p.pedido} · ${p.cliente} ${est}\n• Venta neta ${S(eco.venta_neta)} (con IGV ${S(eco.total_con_igv)})\n• Costo de producción ${S(eco.cogs.total)} → Utilidad bruta ${S(eco.utilidad_bruta)} (${eco.margen_bruto_pct} %)\n• Logística WMS ${S(eco.wms.total)} + TMS ${S(eco.tms_total)}${eco.tms_sobrecosto?` (incluye sobrecosto ${S(eco.tms_sobrecosto)})`:''}\n• Margen de contribución ${S(eco.contribucion)} (${eco.margen_contribucion_pct} %) ${eco.cumple_umbral?'✅ sobre el umbral de 18 %':'⚠️ bajo el umbral de 18 %'}\n• Utilidad neta del pedido ${S(eco.utilidad_neta)} (${eco.margen_neto_pct} %) tras gastos asignados ${S(eco.gastos_asignados)} e IR 29.5 %\n• Cobranza: cobrado ${S(eco.cobrado)} · saldo ${S(eco.saldo)}${eco.alertas.length?'\n⚠️ '+eco.alertas.join('\n⚠️ '):''}\n— Mg. Patricia Delgado (OP-FIN-01)`;
}
function resumenGeneral(g,ind){
  const a=ind?.antiguedad,sf=ind?.sin_factura||[],tf=ind?.tiempo_factura;
  return `Resumen financiero de Gloria · ${g.periodo.nombre}\n• Caja disponible ${S(g.caja.saldo)} · por cobrar ${S(g.cxc.pendiente)} (vencido ${S(g.cxc.vencido)}) · por pagar ${S(g.cxp.pendiente)}`+
    (ind?`\n• Entregas aceptadas sin factura: ${sf.length}${sf.length?` (${sf.map(x=>'#'+x.pedido).join(', ')})`:''} · tiempo promedio hasta la factura: ${tf.promedio_h==null?'sin datos':tf.promedio_h+' h'}\n• Antigüedad: por vencer ${S(a.por_vencer)} · 0–30 d ${S(a.d0_30)} · 31–60 d ${S(a.d31_60)} · +60 d ${S(a.d60)}`+(ind.cotejo.incidencias.length?`\n• Compras: ${ind.cotejo.incidencias.length} factura(s) de proveedor con diferencias; no se pagan hasta resolverlas.`:''):'')+
    `\n— Agente de Finanzas (las decisiones las autoriza una persona)`;
}
function resumenPresupuesto(g){
  return `Presupuesto de ${g.periodo.nombre}: ${S(g.presupuesto.mensual)} al mes; prorrateado a hoy ${S(g.presupuesto.plan)}, ejecutado ${S(g.presupuesto.real)} (${g.presupuesto.ejecucion_pct} %).\n${g.presupuesto.partidas.map(x=>`• ${x.nombre}: real ${S(x.real)} vs. plan ${S(x.plan)} (${x.desv>=0?'+':''}${x.desv_pct} %)`).join('\n')}${g.alertas.length?'\nAlertas:\n⚠️ '+g.alertas.slice(0,5).join('\n⚠️ '):'\nSin desviaciones relevantes.'}\n— Mg. Patricia Delgado (OP-FIN-01)`;
}
// DeepSeek interpreta frases libres y las traduce a UN comando permitido; las reglas lo validan (sin inventar datos).
const COMANDOS=[/^resumen financiero$/i,/^¿cómo va la rentabilidad del pedido #[0-9A-F]{8}\?$/i,/^¿cómo va el presupuesto del mes\?$/i,/^validar adelanto pedido #[0-9A-F]{8}(?: ref [A-Z0-9._/-]{3,40})?$/i,
  /^ampliar crédito pedido #[0-9A-F]{8} por s\/ \d+(?:\.\d{1,2})?$/i,/^autorizar factura pedido #[0-9A-F]{8}$/i,/^registrar cobro pedido #[0-9A-F]{8}(?: por s\/ \d+(?:\.\d{1,2})?)? ref [A-Z0-9._/-]{3,40}$/i,
  /^pagar CXP-[A-Z0-9-]+(?: por s\/ \d+(?:\.\d{1,2})?)? ref [A-Z0-9._/-]{3,40}$/i,/^¿un descuento de \d+(?:\.\d+)? % mantiene el margen\?$/i];
export function comandoFinValido(comando,original,pedidos=[]){
  if(typeof comando!=='string'||comando.length>200||!COMANDOS.some(r=>r.test(comando.trim())))return false;
  const o=String(original).toUpperCase().replace(/(\d),(\d{3})\b/g,'$1$2');
  const sinCod=comando.toUpperCase().replace(/#[0-9A-F]{8}|CXP-[A-Z0-9-]+|\bREF [A-Z0-9._/-]+/g,'');
  for(const n of sinCod.match(/\d+(?:\.\d+)?/g)||[])if(!o.includes(n))return false;
  const r=comando.toUpperCase().match(/\bREF ([A-Z0-9._/-]+)/);if(r&&!o.includes(r[1]))return false;
  const c=comando.toUpperCase().match(/CXP-[A-Z0-9-]+/);if(c&&!o.includes(c[0].replace(/^CXP-/,'').split('-').at(-1)))return false;
  const ped=comando.toUpperCase().match(/#([0-9A-F]{8})/);if(ped&&!pedidos.some(p=>p.pedido===ped[1]))return false;
  return true;
}
async function interpretarFin(mensaje,estado,actual,env=process.env){
  if(!env.DEEPSEEK_API_KEY)return {};
  const system=`Eres el intérprete del chat de Finanzas de Gloria (Patricia Delgado – FP&A; Roberto Chávez – Crédito y Tesorería).
Devuelve SOLO JSON {"comando": string|null, "respuesta": string|null}.
- Si el usuario pide una ACCIÓN o una consulta conocida, pon en "comando" exactamente uno de estos formatos (usa el pedido actual #${actual||'XXXXXXXX'} si no nombra otro; nunca inventes montos ni referencias):
 "Resumen financiero" | "¿Cómo va la rentabilidad del pedido #XXXXXXXX?" | "¿Cómo va el presupuesto del mes?" | "Validar adelanto pedido #XXXXXXXX" | "Validar adelanto pedido #XXXXXXXX ref REF" | "Ampliar crédito pedido #XXXXXXXX por S/ N" | "Autorizar factura pedido #XXXXXXXX" | "Registrar cobro pedido #XXXXXXXX ref REF" | "Registrar cobro pedido #XXXXXXXX por S/ N ref REF" | "Pagar CXP-... ref REF" | "Pagar CXP-... por S/ N ref REF" | "¿Un descuento de N % mantiene el margen?"
- Si falta un dato obligatorio (referencia bancaria, monto), deja "comando" en null y pídelo en "respuesta".
- Si es otra pregunta, responde en "respuesta" en español natural, ordenado (viñetas si hay varios datos) y SOLO con el ESTADO (no inventes cifras).
- Racks, lotes, rutas o camiones: indica con amabilidad que eso lo ven Almacén (WMS) o Transporte (TMS).
ESTADO: ${JSON.stringify(estado).slice(0,5000)}`;
  try{
    const res=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',signal:AbortSignal.timeout(9000),headers:{Authorization:'Bearer '+env.DEEPSEEK_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:env.DEEPSEEK_MODEL||'deepseek-flash',temperature:0.1,max_tokens:600,thinking:{type:'disabled'},response_format:{type:'json_object'},messages:[{role:'system',content:system},{role:'user',content:String(mensaje).slice(0,500)}]})});
    if(!res.ok)return {};const o=JSON.parse((await res.json()).choices?.[0]?.message?.content||'{}');
    return {comando:comandoFinValido(o.comando,mensaje,estado.pedidos||[])?o.comando.trim():null,respuesta:typeof o.respuesta==='string'&&o.respuesta.trim()?o.respuesta.trim().slice(0,1200):null};
  }catch{return {};}
}
async function pendienteFin(q,ahora){const [p]=await q(`SELECT id,pendiente FROM fin_chat WHERE pendiente IS NOT NULL AND ahora_sim<=$1 AND (resuelto_sim IS NULL OR resuelto_sim>$1) ORDER BY id DESC LIMIT 1`,[ahora]);return p||null;}
// El pago a proveedores usa la caja que calcula esta misma Finanzas (sin sincronizar Abastecimiento: se pide desde su proceso de fondo).
registrarCaja(async(ahora,sesion)=>(await leerFinanzas({ahora,historico:true,sesion})).general.caja.saldo);
// Ejecuta una acción ya confirmada por la persona (desde el chat).
async function ejecutarPlan(x,{ahora,sesion,base}){
  if(x.tipo==='anticipo'){const out=await conRepo(repo=>registrarAnticipo(repo,{...base,id_pedido:x.id_pedido,monto:x.monto,referencia:x.referencia}));
    return `✅ C.P.C. Roberto Chávez (OP-FIN-02) validó el adelanto de ${S(x.monto)} del pedido ${x.pedido} (ref. ${x.referencia}). Factura de anticipo ${out.factura?.numero||''} emitida; Transporte ya puede confirmar la salida.`;}
  if(x.tipo==='credito'){const [c]=await consulta('UPDATE clientes SET linea_credito=linea_credito+$2 WHERE id_cliente=(SELECT id_cliente FROM pedidos WHERE id_pedido=$1) RETURNING razon_social,linea_credito,deuda_vigente',[x.id_pedido,x.monto]);
    await conRepo(repo=>repo.insertar('bitacora_eventos',{id_pedido:x.id_pedido,agente:'Agente de Finanzas',rol:'Crédito y Cobranzas',actor:'C.P.C. Roberto Chávez (OP-FIN-02)',accion:`Amplió la línea de crédito de ${c.razon_social} en ${S(x.monto)} (nueva línea ${S(c.linea_credito)})`,detalle:{tipo:'LINEA_CREDITO_AMPLIADA',monto:x.monto},fecha_sim:String(ahora).slice(0,10)}));
    return `✅ Línea de crédito de ${c.razon_social} ampliada en ${S(x.monto)}: nueva línea ${S(c.linea_credito)}, deuda vigente ${S(c.deuda_vigente)}, disponible ${S(Number(c.linea_credito)-Number(c.deuda_vigente))}.`;}
  if(x.tipo==='factura'){const out=await conRepo(repo=>intentarFacturar(repo,{...base,id_pedido:x.id_pedido,autoriza:true}));
    return out.bloqueado?`⛔ No se emitió la factura del pedido ${x.pedido}: ${out.mensaje}`:out.factura?`✅ Factura electrónica ${out.factura.numero} emitida por ${S(out.factura.total)} tras verificar el POD. Se creó la cuenta por cobrar.`:'La entrega ya estaba cubierta por el anticipo; no se emitió una factura duplicada.';}
  if(x.tipo==='cobro'){const out=await conRepo(repo=>validarAbonoConEvidencia(repo,{...base,id_pedido:x.id_pedido,id_cxc:x.id_cxc,monto:x.monto,referencia:x.referencia,fecha:String(ahora).slice(0,10)}));
    return out.bloqueado?`⛔ ${out.mensaje}`:`✅ Cobro de ${S(x.monto)} registrado en ${x.factura} (ref. ${x.referencia}). Saldo ${S(Math.max(0,x.saldo-x.monto))}. La caja sube en ${S(x.monto)}.`;}
  if(x.tipo==='pagar'){
    // El pago se autoriza por lote: el agente paga dentro de sus topes y lo que los excede queda para la Jefatura de Finanzas.
    const out=await conWMS(async q=>{await prepararAbas(q,sesion);const p=await accionAbas(q,{accion:'abas_proponer_lote',ids:[x.id_cxp]},ahora);
      return p.id_lote?{...await accionAbas(q,{accion:'abas_aplicar_pago_lote',id_lote:p.id_lote},ahora),propuesta:p.mensaje,pagado:true}:{mensaje:p.mensaje,pagado:false};});
    return out.pagado?`✅ ${out.mensaje} Egreso de caja ${S(x.monto)} a ${x.proveedor}${x.descuento?` (ya descontada la nota de reclamo NC-PROV de ${S(x.descuento)})`:''}.`:`⚠️ No se pagó: ${out.mensaje} Queda esperando a la Jefatura de Finanzas.`;}
  falla('Acción no reconocida.');
}
// Entiende el mensaje con reglas: devuelve una respuesta o un plan que espera confirmación.
async function entender(texto,{fin,p,ahora,recDe}){
  const m=norm(texto);
  if(OPERATIVO.test(m)&&!/(costo|gasto|margen|rentab|factur|cobr|pag)/.test(m))return {respuesta:'Esa consulta es operativa: la ubicación de racks, lotes y picking la ve el Agente de Almacén (WMS); rutas, camiones y conductores, el Agente de Transporte (TMS). Aquí vemos su impacto en costos, márgenes y caja.'};
  if(/validar (el )?adelanto/.test(m)){if(!p)return {respuesta:'No hay pedidos en esta simulación.'};
    const rec=await recDe(p.id_pedido),pend=Number(rec.finanzas?.pendiente||0);
    if(rec.pedido.forma_pago!=='ANTICIPO'||pend<=0)return {respuesta:`El pedido ${p.pedido} no tiene un adelanto pendiente.`};
    const r=ref(texto)||`ADEL-${p.pedido}-${String(ahora).slice(5,16).replace(/[-T:]/g,'')}`;
    return {plan:{tipo:'anticipo',id_pedido:p.id_pedido,pedido:p.pedido,monto:pend,referencia:r,desc:`Validar el adelanto de ${S(pend)} del pedido #${p.pedido} (${p.cliente}) con la referencia ${r}`}};}
  if(/ampliar (la )?(linea de )?credito/.test(m)){if(!p)return {respuesta:'No hay pedidos en esta simulación.'};const extra=monto(texto)||5000;
    return {plan:{tipo:'credito',id_pedido:p.id_pedido,monto:extra,desc:`Ampliar en ${S(extra)} la línea de crédito de ${p.cliente}`}};}
  if(/autorizar (la )?factura/.test(m)){if(!p)return {respuesta:'No hay pedidos en esta simulación.'};
    const pf=fin.por_facturar.find(x=>x.id_pedido===p.id_pedido);
    if(!pf){const rec=await recDe(p.id_pedido);return {respuesta:`Todavía no puedo facturar el pedido #${p.pedido}: ${rec.decision_factura?.motivo||'falta la entrega aceptada por el cliente (POD).'} La factura electrónica solo se emite después del POD.`};}
    return {plan:{tipo:'factura',id_pedido:p.id_pedido,pedido:p.pedido,desc:`Emitir la factura electrónica SUNAT del pedido #${p.pedido} por ${pf.cajas} cajas aceptadas en el POD`}};}
  if(/registrar (el )?(cobro|abono)/.test(m)){if(!p)return {respuesta:'No hay pedidos en esta simulación.'};
    const c=fin.cxc.find(x=>x.id_pedido===p.id_pedido&&x.saldo>0);if(!c)return {respuesta:`El pedido #${p.pedido} no tiene cuentas por cobrar con saldo.`};
    const r=ref(texto);if(!r)return {respuesta:`Para registrar el cobro de ${c.factura} (saldo ${S(c.saldo)}) necesito la referencia bancaria. Escribe por ejemplo: «Registrar cobro pedido #${p.pedido} ref OP-12345».`};
    const imp=Math.min(c.saldo,monto(texto)||c.saldo);
    return {plan:{tipo:'cobro',id_pedido:p.id_pedido,id_cxc:c.id,monto:imp,referencia:r,factura:c.factura,saldo:c.saldo,desc:`Registrar un cobro de ${S(imp)} en ${c.factura} del pedido #${p.pedido} con la referencia ${r}`}};}
  if(/pagar\s+cxp-/.test(m)||/\bpagar (la )?(cuenta|oc|cxp)/.test(m)){
    const id=(texto.toUpperCase().match(/CXP-(?:TRL-)?[A-Z0-9-]+/)||[])[0];const c=fin.cxp.find(x=>x.id===id)||fin.cxp.find(x=>id&&x.id.endsWith(id.replace(/^CXP-/,'')));
    if(!c)return {respuesta:'Indica la cuenta por pagar, por ejemplo: «Pagar CXP-OC-2026-004 ref TRF-123».'};
    if(c.saldo<=0)return {respuesta:`${c.id} ya está pagada.`};
    const r=ref(texto);if(!r)return {respuesta:`Para pagar ${c.id} (saldo ${S(c.saldo)}) necesito la referencia de la transferencia: «Pagar ${c.id} ref TRF-123».`};
    const imp=Math.min(c.saldo,monto(texto)||c.saldo);
    return {plan:{tipo:'pagar',id_cxp:c.id,monto:imp,referencia:r,proveedor:c.proveedor,descuento:c.descuento,desc:`Pagar ${S(imp)} de ${c.id} a ${c.proveedor} con la referencia ${r}`}};}
  if(/presupuesto/.test(m))return {respuesta:resumenPresupuesto(fin.general)};
  if(/descuento/.test(m)&&p&&/\d/.test(m)){const d=Number((m.match(/(\d+(?:\.\d+)?)\s*%/)||[])[1]);
    if(!Number.isFinite(d))return {respuesta:'Indica el porcentaje de descuento, por ejemplo: «¿Un descuento de 8 % mantiene el margen?».'};
    const rec=await recDe(p.id_pedido);const e=economiaPedido({...rec,lineas:rec.lineas.map(l=>({...l,descuento_pct:d}))});
    return {respuesta:`Con ${d} % de descuento, el pedido #${p.pedido} tendría un margen de contribución de ${S(e.contribucion)} (${e.margen_contribucion_pct} %). ${e.cumple_umbral?'✅ Se mantiene sobre el 18 %: Mg. Patricia Delgado puede aprobar la excepción comercial.':'⛔ Queda por debajo del 18 %: Mg. Patricia Delgado rechaza la excepción comercial.'}`};}
  if(/rentabilidad|margen|utilidad del pedido|resumen del pedido|como va el pedido/.test(m)&&p){const rec=await recDe(p.id_pedido);return {respuesta:resumenPedido(fin,p,rec,economiaPedido(rec))};}
  if(/resumen financiero|como va(n)? (la empresa|las finanzas)|estado de resultados|ebitda|caja/.test(m))return {respuesta:resumenGeneral(fin.general,fin.indicadores)};
  return {};
}
const AYUDA_FIN='Puedo ayudarte con el resumen financiero, la rentabilidad de un pedido, el presupuesto del mes, validar adelantos, ampliar crédito, autorizar facturas, registrar cobros, pagar a proveedores o evaluar si un descuento mantiene el margen. Toca una de las preguntas sugeridas debajo del chat.';
// Preguntas sugeridas: primero lo que espera confirmación; luego lo que el proceso necesita; al final consultas.
export function sugerenciasFin(fin,pend,idActual){
  const r=[],act=fin.pedidos.find(x=>x.id_pedido===idActual)||fin.pedidos[0];
  if(pend)r.push({texto:'✅ Confirmar',tipo:'confirmar',detalle:pend.pendiente.desc},{texto:'✖ Cancelar',tipo:'cancelar'});
  for(const a of fin.adelantos)if(r.length<5)r.push({texto:`Validar adelanto pedido #${a.pedido}`,tipo:'accion'});
  for(const a of fin.por_facturar)if(r.length<5)r.push({texto:`Autorizar factura pedido #${a.pedido}`,tipo:'accion'});
  const venc=fin.cxc.filter(c=>c.saldo>0).sort((a,b)=>String(a.vencimiento).localeCompare(String(b.vencimiento)))[0];
  if(venc&&r.length<6)r.push({texto:`Registrar cobro pedido #${venc.pedido} ref OP-`,tipo:'completar'});
  const cxp=fin.cxp.filter(c=>c.saldo>0).sort((a,b)=>String(a.vencimiento).localeCompare(String(b.vencimiento)))[0];
  if(cxp&&r.length<7)r.push({texto:`Pagar ${cxp.id} ref TRF-`,tipo:'completar'});
  r.push({texto:'Resumen financiero',tipo:'pregunta'});
  if(act)r.push({texto:`¿Cómo va la rentabilidad del pedido #${act.pedido}?`,tipo:'pregunta'});
  return r.slice(0,9);
}
export async function chatFinanzas({mensaje,id_pedido,ahora,sesion,requiere_autorizacion=true}){
  const texto=String(mensaje||'').trim();if(!texto||texto.length>500)falla('Mensaje inválido (máximo 500 caracteres).');
  const fin=await leerFinanzas({ahora,sesion});
  let p=elegirPedido(texto,fin,id_pedido);
  const recDe=async id=>conRepo(repo=>seguimiento(repo,id),{lectura:true});
  const base={requiere_autorizacion,tms:requiere_autorizacion};
  let respuesta,motor='reglas',accion=null,plan=null;
  const pend=await conWMS(async q=>{await prepararChat(q);return pendienteFin(q,ahora);});
  try{
    if(pend&&esCancelacion(texto)){await conWMS(q=>q('UPDATE fin_chat SET resuelto_sim=$2 WHERE id=$1',[pend.id,ahora]));respuesta=`Listo, no hice nada. Cancelé: ${pend.pendiente.desc}.`;}
    else if(pend&&esConfirmacion(texto)){
      await conWMS(q=>q('UPDATE fin_chat SET resuelto_sim=$2 WHERE id=$1',[pend.id,ahora]));
      respuesta=await ejecutarPlan(pend.pendiente,{ahora,sesion,base});accion=pend.pendiente.tipo;
      if(pend.pendiente.id_pedido)p=fin.pedidos.find(x=>x.id_pedido===pend.pendiente.id_pedido)||p;
    }else{
      let r=await entender(texto,{fin,p,ahora,recDe});
      if(!r.respuesta&&!r.plan){
        const ia=await interpretarFin(texto,{general:{...fin.general,pl:fin.general.pl.map(x=>[x.t,x.v])},pedidos:fin.pedidos.map(x=>({pedido:x.pedido,cliente:x.cliente,venta_neta:x.venta_neta,margen_contribucion_pct:x.margen_contribucion_pct})),cxc:fin.cxc.slice(0,8),cxp:fin.cxp.filter(x=>x.saldo>0).slice(0,8).map(x=>({id:x.id,proveedor:x.proveedor,saldo:x.saldo,vence:x.vencimiento})),adelantos:fin.adelantos,por_facturar:fin.por_facturar},p?.pedido);
        if(ia.comando){p=elegirPedido(ia.comando,fin,p?.id_pedido);r=await entender(ia.comando,{fin,p,ahora,recDe});motor='DeepSeek (intérprete) + reglas';}
        else if(ia.respuesta){r={respuesta:ia.respuesta};motor='DeepSeek + reglas';}
      }
      if(r.plan){plan=r.plan;respuesta=`Antes de registrarlo, confirma por favor:\n• ${plan.desc}\nPulsa «✅ Confirmar» o escribe «confirmar»; «✖ Cancelar» para no hacerlo.`;}
      else respuesta=r.respuesta||AYUDA_FIN;
    }
  }catch(e){respuesta='⛔ '+(e.message||'No se pudo completar la operación.');}
  if(!plan&&!/^⛔/.test(respuesta)){const red=await redactarNatural({area:'finanzas',pregunta:texto,respuesta});if(red.motor!=='reglas'){respuesta=red.texto;motor=red.motor;}}
  await conWMS(async q=>{await prepararChat(q);
    if(plan)await q('UPDATE fin_chat SET resuelto_sim=$1 WHERE pendiente IS NOT NULL AND resuelto_sim IS NULL',[ahora]);
    await q('INSERT INTO fin_chat(rol,texto,id_pedido,ahora_sim) VALUES($1,$2,$3,$4)',['usuario',texto,p?.id_pedido||null,ahora]);
    await q('INSERT INTO fin_chat(rol,texto,id_pedido,ahora_sim,pendiente) VALUES($1,$2,$3,$4,$5::jsonb)',['agente',respuesta,p?.id_pedido||null,ahora,plan?JSON.stringify(plan):null]);});
  if(p)await conRepo(repo=>repo.insertar('bitacora_eventos',{id_pedido:p.id_pedido,agente:'Agente de Finanzas',rol:'Chat SIE Finanzas',actor:'Finanzas (chat)',accion:`Chat: «${texto.slice(0,120)}» → ${respuesta.split('\n')[0].slice(0,160)}`,detalle:{tipo:'CHAT_FINANZAS',accion,motor,propuesta:!!plan},fecha_sim:String(ahora).slice(0,10)})).catch(()=>{});
  return {mensaje:respuesta,motor,accion};
}
// Acción hecha con un botón: queda escrita en el chat con su resultado y anula la propuesta pendiente.
export async function anotarBotonFin(texto,respuesta,id_pedido,ahora){
  await conWMS(async q=>{await prepararChat(q);
    await q('INSERT INTO fin_chat(rol,texto,id_pedido,ahora_sim) VALUES($1,$2,$3,$4),($5,$6,$3,$4)',['usuario',texto,id_pedido||null,ahora,'agente',respuesta]);
    await q('UPDATE fin_chat SET resuelto_sim=$1 WHERE pendiente IS NOT NULL AND resuelto_sim IS NULL',[ahora]);});
}

// ---------- Conciliación bancaria: abonos sin identificar ----------
// Una persona decide: escalar a la Jefatura (queda registrado) o identificar el abono y aplicarlo a una factura abierta. No hay aplicación automática.
export async function accionBanco({accion,id_linea,id_cxc,nota},{ahora,sesion}){
  const fin=await leerFinanzas({ahora,sesion});
  if(fin.historico)falla('El modo histórico es de solo lectura.');
  const f=(fin.banco?.filas||[]).find(x=>x.estado==='SOLO_BANCO'&&x.sin_identificar&&x.banco.id===id_linea);
  if(!f)falla('No encontré ese abono sin identificar: puede que ya esté aplicado.',404);
  const linea=f.banco,monto=Number(linea.importe);
  const anota=texto=>conWMS(async q=>{await prepararChat(q);await q('INSERT INTO fin_chat(rol,texto,id_pedido,ahora_sim) VALUES($1,$2,$3,$4)',['agente',texto,null,ahora]);});
  if(accion==='banco_escalar'){
    const ok=await conWMS(q=>guardarPartida(q,{id_linea,estado:'ESCALADO',nota:String(nota||'').slice(0,200),actor:'Agente de Finanzas'},ahora));
    if(!ok)falla('Este abono ya fue escalado a la Jefatura de Finanzas.');
    const m=`Abono sin identificar ${linea.referencia} por ${S(monto)} (banco, ${linea.fecha}) escalado a la Jefatura de Finanzas. No se aplicó a ninguna factura.`;
    await anota(m);return {mensaje:m};
  }
  const c=fin.cxc.find(x=>x.id===id_cxc&&x.saldo>0);
  if(!c)falla('Elige una factura abierta para aplicar el abono.');
  if(monto>c.saldo+0.001)falla(`El abono (${S(monto)}) supera el saldo de la factura ${c.factura} (${S(c.saldo)}): elige otra factura o escálalo.`);
  const pe=fin._pedidos.find(x=>x.p.id_pedido===c.id_pedido),cx=(pe?.rec.cuentas_por_cobrar||[]).find(x=>x.id===c.id),ff=(pe?.rec.facturas||[]).find(x=>x.id===cx?.id_factura);
  const fecha=ff?.fecha&&String(ff.fecha).slice(0,10)>linea.fecha?String(ff.fecha).slice(0,10):linea.fecha;
  const out=await conRepo(repo=>validarAbonoConEvidencia(repo,{requiere_autorizacion:true,id_pedido:c.id_pedido,id_cxc:c.id,monto,referencia:linea.referencia,fecha}));
  if(out.bloqueado)falla(out.mensaje);
  const m=`Abono ${linea.referencia} por ${S(monto)} identificado y aplicado a la factura ${c.factura} (${c.cliente}). Ahora cruza con el banco.`;
  await anota(m);await contabilizarEnSesion(ahora,sesion);return {mensaje:m};
}
