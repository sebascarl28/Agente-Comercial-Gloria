// Lo que sabe el Orquestador: el pedido completo POR ENTREGA y el estado general de Gloria (finanzas y contabilidad,
// producción, abastecimiento, almacén). Devuelve datos (para DeepSeek) y textos de reglas (respaldo sin IA).
import {resumenEntregas} from '../public/pedido-entregas.js';
import {INSUMOS} from '../public/abas-modelo.js';

const S=n=>'S/ '+(Number(n)||0).toLocaleString('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const C=c=>S((Number(c)||0)/100);
const hm=iso=>{const s=String(iso||'');return s?`${s.slice(8,10)}/${s.slice(5,7)} ${s.slice(11,16)}`:'—';};
const corto=id=>String(id||'').slice(0,8).toUpperCase();
const NOM={'PRD-001':'Leche entera UHT','PRD-002':'Leche evaporada','PRD-003':'Leche fresca'};

export function saberPedido(rec,ahora,{wms=null}={}){
  const R=resumenEntregas(rec,ahora,{wms}),f=R.fase;
  const lotesPend=(rec.produccion||[]).filter(p=>p.estado!=='LIBERADA').map(p=>({producto:NOM[p.id_producto]||p.id_producto,cajas:p.cajas,desde:p.fecha_disponibilidad}));
  const facts=(rec.facturas||[]).map(x=>{const c=(rec.cuentas_por_cobrar||[]).find(y=>y.id_factura===x.id);return {numero:x.numero,total:Number(x.total),saldo:c?Number(c.saldo):Number(x.total),vence:c?.vencimiento||null};});
  return {id:corto(rec.pedido.id_pedido),cliente:rec.cliente?.razon_social||'',forma_pago:rec.pedido.forma_pago==='CONTADO'?'al contado':`a crédito (${rec.cliente?.plazo_credito_dias||30} días)`,
    productos:(rec.lineas||[]).map(l=>({producto:NOM[l.id_producto]||l.id_producto,cajas:l.pedido,precio:Number(l.precio_unitario),entregado:l.entregado})),
    cifras:rec.cifras,
    ahora:f?{entrega:f.entrega,de:f.total,paso:f.t,que_hacer:f.texto,espera:f.espera?.texto||null}:null,
    entregas:R.lista.map(x=>({n:x.n,fecha:x.fecha,cajas:x.cajas,estado:x.estado,paso_actual:x.fase?.t||null,camion:x.vehiculo,chofer:x.conductor,ayudantes:x.ayudantes,salida:x.salida,entregada:x.llegada,recibio:x.recibio,factura:x.factura,documentos:x.docs.map(d=>d.codigo)})),
    lotes_por_liberar:lotesPend,facturas:facts,saldo_por_cobrar:facts.reduce((s,x)=>s+x.saldo,0),cobrado:facts.reduce((s,x)=>s+(x.total-x.saldo),0)};
}
export function textoPedido(k){
  const l=[`Pedido #${k.id} · ${k.cliente} · ${k.forma_pago}`,`• Pidió: ${k.productos.map(p=>`${p.cajas} cajas de ${p.producto}`).join(', ')}`];
  if(k.ahora)l.push(`• Ahora: entrega ${k.ahora.entrega} de ${k.ahora.de} · ${k.ahora.paso}. ${k.ahora.que_hacer}${k.ahora.espera?` (${k.ahora.espera})`:''}`);
  for(const e of k.entregas)l.push(`• Entrega ${e.n} (${e.fecha}, ${e.cajas} cajas): ${e.estado==='HECHA'?`entregada ${hm(e.entregada)}${e.recibio?` a ${e.recibio}`:''}${e.camion?` · ${e.camion}`:''}`:e.estado==='ACTUAL'?`en curso · ${e.paso_actual}${e.camion?` · ${e.camion} con ${e.chofer}`:''}`:'programada'}${e.factura?` · ${e.factura.numero} ${S(e.factura.total)} ${e.factura.saldo>0?`(saldo ${S(e.factura.saldo)})`:'(pagada)'}`:''}`);
  if(k.lotes_por_liberar.length)l.push(`• Lotes de producción por liberar (Calidad): ${k.lotes_por_liberar.map(x=>`${x.cajas} cajas de ${x.producto}`).join(', ')}`);
  l.push(`• Pago: cobrado ${S(k.cobrado)} · pendiente ${S(k.saldo_por_cobrar)}`);
  return l.join('\n');
}
export function saberGeneral(t,ahora){
  const fin=t._fin||{},abas=t._abas||{},ops=t._ops||[],wms=t._wms||null,conta=fin.conta||{},est=conta.estados||{},g=fin.general||{};
  const res=est.resultados||{},bal=est.balance||{};
  const opsAct=ops.filter(o=>o.inicio<=ahora&&ahora<o.fin),opsProx=ops.filter(o=>o.inicio>ahora).sort((a,b)=>a.inicio.localeCompare(b.inicio)).slice(0,5),opsHechas=ops.filter(o=>o.fin&&o.fin<=ahora).slice(-5);
  const inv=abas.inventario||{};
  const lotes=wms?.lotes||[];
  return {
    finanzas:{periodo:conta.periodo?.nombre,resultados:{ventas:(res.ventas||0)/100,utilidad_bruta:(res.ub||0)/100,ebitda:(res.ebitda||0)/100,utilidad_neta:(res.neta||0)/100},
      balance:{activo:(bal.total_activo||0)/100,pasivo:(bal.total_pasivo||0)/100,patrimonio:(bal.total_patrimonio||0)/100,cuadra:bal.cuadra},
      caja:g.caja?.saldo,cxc:{pendiente:g.cxc?.pendiente,vencido:g.cxc?.vencido,cuentas:(fin.cxc||[]).filter(c=>c.saldo>0).map(c=>({factura:c.factura,cliente:c.cliente,saldo:c.saldo,vence:c.vencimiento}))},
      cxp:{pendiente:g.cxp?.pendiente,cuentas:(fin.cxp||[]).filter(c=>c.saldo>0).slice(0,8).map(c=>({id:c.id,saldo:c.saldo,vence:c.vencimiento}))},
      asientos:{total:conta.total_asientos||0,ultimos:(conta.diario||[]).slice(0,6).map(a=>({fecha:a.fecha_sim,glosa:a.glosa}))}},
    produccion:{en_curso:opsAct.map(o=>({op:o.referencia_pp_pi||o.id_plan,producto:NOM[o.id_producto]||o.id_producto,cajas:o.cajas,linea:o.linea,fin:o.fin})),
      proximas:opsProx.map(o=>({op:o.referencia_pp_pi||o.id_plan,producto:NOM[o.id_producto]||o.id_producto,cajas:o.cajas,inicio:o.inicio})),terminadas:opsHechas.map(o=>({op:o.referencia_pp_pi||o.id_plan,producto:NOM[o.id_producto]||o.id_producto,cajas:o.cajas}))},
    abastecimiento:{modo:abas.simulacion?'simulación (manual)':'automático',inventario:Object.fromEntries(Object.keys(INSUMOS).filter(k=>inv[k]).map(k=>[INSUMOS[k].corto||INSUMOS[k].nombre,{stock:inv[k].stock,unidad:INSUMOS[k].unidad,bajo:inv[k].bajo}])),
      cisternas:(abas.cisternas||[]).filter(c=>!['RECIBIDA','PROGRAMADA','RECHAZADA','SUSPENDIDA'].includes(c.estado)&&(!abas.simulacion||(abas.sim_ids||[]).includes(c.id))).map(c=>({id:c.id,estado:c.texto,litros:c.litros})),
      ocs:(abas.ocs||[]).filter(o=>!['PAGADA','RECHAZADA'].includes(o.estado)).slice(0,10).map(o=>({id:o.id_oc,insumo:INSUMOS[o.insumo]?.corto,cantidad:o.cantidad,estado:o.texto,origen:o.origen}))},
    almacen:{lotes_en_calidad:lotes.filter(l=>l.estado_wms==='EN_INSPECCION').length,lotes_liberados:lotes.filter(l=>l.estado_wms==='LIBERADO').length,bloqueados:lotes.filter(l=>l.estado_wms==='BLOQUEADO').length}};
}
const TEMAS={finanzas:/financ|resultado|balance|patrimonio|activo|pasivo|utilidad|ebitda|caja|liquidez|cxc|cxp|cuentas? por (cobrar|pagar)|asiento|contab|diario|deud|cobranza/,
  produccion:/produc|op\b|orden(es)? de produccion|linea|fabric|planta/,abastecimiento:/abastec|leche cruda|silo|cisterna|insumo|oc\b|oc-|orden(es)? de compra|proveedor|envase|lata|simulac/,
  almacen:/almacen|lote|calidad|stock|inventario de producto/};
export function textoGeneral(gs,m){
  const temas=Object.keys(TEMAS).filter(k=>TEMAS[k].test(m));const out=[];
  if(temas.includes('finanzas')){const f=gs.finanzas;
    out.push(`Finanzas (${f.periodo||'periodo actual'}):\n• Estado de resultados: ventas ${S(f.resultados.ventas)} · utilidad bruta ${S(f.resultados.utilidad_bruta)} · EBITDA ${S(f.resultados.ebitda)} · utilidad neta ${S(f.resultados.utilidad_neta)}\n• Balance: activo ${S(f.balance.activo)} = pasivo ${S(f.balance.pasivo)} + patrimonio ${S(f.balance.patrimonio)}${f.balance.cuadra?' (cuadra)':''}\n• Caja ${S(f.caja)}\n• CxC pendiente ${S(f.cxc.pendiente)}${f.cxc.vencido?` (vencido ${S(f.cxc.vencido)})`:''}: ${f.cxc.cuentas.map(c=>`${c.factura} ${c.cliente} ${S(c.saldo)}`).join('; ')||'sin saldos'}\n• CxP pendiente ${S(f.cxp.pendiente)}: ${f.cxp.cuentas.map(c=>`${c.id} ${S(c.saldo)}`).join('; ')||'sin saldos'}\n• Asientos contables: ${f.asientos.total}; últimos: ${f.asientos.ultimos.map(a=>`${hm(a.fecha)} ${a.glosa}`).join(' | ')}`);}
  if(temas.includes('produccion')){const p=gs.produccion;out.push(`Producción:\n• En curso: ${p.en_curso.map(o=>`${o.op} ${o.cajas} cajas de ${o.producto} (${o.linea}, termina ${hm(o.fin)})`).join('; ')||'ninguna OP ahora'}\n• Próximas: ${p.proximas.map(o=>`${o.op} ${o.cajas} de ${o.producto} ${hm(o.inicio)}`).join('; ')||'—'}\n• Terminadas recientes: ${p.terminadas.map(o=>`${o.op} ${o.cajas} de ${o.producto}`).join('; ')||'—'}`);}
  if(temas.includes('abastecimiento')){const a=gs.abastecimiento;out.push(`Abastecimiento (modo ${a.modo}):\n• Inventario: ${Object.entries(a.inventario).map(([k,v])=>`${k} ${Number(v.stock).toLocaleString('es-PE')} ${v.unidad}${v.bajo?' ⚠️ bajo':''}`).join(' · ')}\n• Cisternas en curso: ${a.cisternas.map(c=>`${c.id} ${c.estado}`).join('; ')||'ninguna'}\n• Órdenes de compra abiertas: ${a.ocs.map(o=>`${o.id} ${o.cantidad} ${o.insumo} · ${o.estado}`).join('; ')||'ninguna'}`);}
  if(temas.includes('almacen')){const w=gs.almacen;out.push(`Almacén: ${w.lotes_liberados} lotes liberados, ${w.lotes_en_calidad} en análisis de Calidad, ${w.bloqueados} bloqueados. Los lotes de otros pedidos se liberan solos; los de tu pedido los liberas tú.`);}
  return out;
}
