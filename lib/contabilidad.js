// Contabilidad: módulo de Finanzas (no es un agente). Cada movimiento económico deja un asiento de partida doble, con cuentas PCGE a
// 2 dígitos, la hora simulada del hecho y la referencia a su documento de origen. Los asientos son de solo altas (un error se corrige
// con un contra-asiento) y son idempotentes: cada evento tiene una clave única, así que contabilizar dos veces no duplica nada.
// Fase 1: ventas, cobros, compras de insumos, liquidaciones de leche y pagos a proveedores. Costo de ventas, producción, logística y
// cierres mensuales llegan en las fases siguientes.
import {BASE,CAJA_INICIAL,FIJOS,GASTO_FINANCIERO_MES,IR,costoEstandar,periodo,mantenimientosEjecutados} from '../public/fin-modelo.js';

import {INSUMOS,ENVASES,kardex,totalCent,totalOC,estadoCisterna} from '../public/abas-modelo.js';
import {PLAN,asientoAjusteInventario,validarAsiento,asientoVenta,asientoCobro,asientoAbonoExcedente,asientoCompra,asientoLiquidacionLeche,asientoPagoProveedor,asientoApertura,balanceComprobacion,asientoProduccion,asientoCostoVenta,asientoMerma,asientoServicio,asientoVariacionInsumos,puenteFlujoOperativo,reverso,estadosFinancieros} from '../public/conta-modelo.js';
import {conWMS} from './wms.js';
import {conciliarKardex25} from '../public/fin-indicadores.js';

export {PLAN};
const cent=n=>Math.round(Number(n||0)*100);
const FECHA_APERTURA='0000-01-01T00:00:00';
const preparados=new Set();

export async function prepararConta(q,sc){
  if(preparados.has(sc))return;
  // Tablas, función y triggers se crean una sola vez por esquema. Rehacerlos en cada petición chocaba entre peticiones
  // concurrentes («tuple concurrently updated»): se comprueba primero y, si falta algo, se crea bajo un candado por esquema.
  const listos=async()=>Number((await q(`SELECT COUNT(*)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
    WHERE c.relnamespace=current_schema()::regnamespace AND t.tgname IN ('conta_asiento_solo_altas','conta_linea_solo_altas')`))[0]?.n)===2;
  if(await listos()){preparados.add(sc);return;}
  await q(`SELECT pg_advisory_xact_lock(hashtext('conta_ddl|'||current_schema()))`);
  if(await listos()){preparados.add(sc);return;}
  await q(`CREATE TABLE IF NOT EXISTS conta_asiento(id text PRIMARY KEY,evento text NOT NULL UNIQUE,tipo text NOT NULL,fecha_sim text NOT NULL,glosa text NOT NULL,doc text,creado_en timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS conta_linea(id bigserial PRIMARY KEY,id_asiento text NOT NULL REFERENCES conta_asiento(id),cuenta text NOT NULL,
    debe_cent bigint NOT NULL DEFAULT 0 CHECK(debe_cent>=0),haber_cent bigint NOT NULL DEFAULT 0 CHECK(haber_cent>=0),nota text,CHECK((debe_cent>0)<>(haber_cent>0)))`);
  // Solo altas: ni una línea ni un asiento se modifican o se borran.
  await q(`CREATE OR REPLACE FUNCTION conta_solo_altas() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'La contabilidad solo admite altas: corrige con un contra-asiento.'; END $f$`);
  for(const t of ['conta_asiento','conta_linea']){
    await q(`DROP TRIGGER IF EXISTS ${t}_solo_altas ON ${t}`);
    await q(`CREATE TRIGGER ${t}_solo_altas BEFORE UPDATE OR DELETE ON ${t} FOR EACH ROW EXECUTE FUNCTION conta_solo_altas()`);
  }
  preparados.add(sc);
}

// Registra un asiento si su evento aún no existe. Devuelve {id,nuevo}.
export async function registrarAsiento(q,{evento,tipo,fecha_sim,glosa,doc=null,lineas}){
  validarAsiento(lineas);
  const [ya]=await q('SELECT id FROM conta_asiento WHERE evento=$1',[evento]);if(ya)return {id:ya.id,nuevo:false};
  const id='AS-'+String((await q('SELECT COUNT(*)::int AS n FROM conta_asiento'))[0].n+1).padStart(5,'0');
  await q('INSERT INTO conta_asiento(id,evento,tipo,fecha_sim,glosa,doc) VALUES($1,$2,$3,$4,$5,$6)',[id,evento,tipo,fecha_sim,String(glosa).slice(0,200),doc]);
  for(const l of lineas)await q('INSERT INTO conta_linea(id_asiento,cuenta,debe_cent,haber_cent,nota) VALUES($1,$2,$3,$4,$5)',[id,l.cuenta,l.debe_cent||0,l.haber_cent||0,l.nota||null]);
  return {id,nuevo:true};
}
const existe=async(q,t)=>!!(await q('SELECT to_regclass($1) AS t',[t]))[0].t;

// Contabiliza todo hecho económico que aún no tenga asiento. Idempotente; se llama tras cada acción y en cada lectura de Finanzas.
export async function contabilizar(q,ahora){
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':conta'))`);
  let n=0;const reg=async a=>{if((await registrarAsiento(q,a)).nuevo)n++;};
  // Apertura: el portafolio del resto de la planta entra con los saldos base de Finanzas (supuestos de la demo).
  await reg({evento:'APERTURA',tipo:'APERTURA',fecha_sim:FECHA_APERTURA,glosa:'Asiento de apertura (saldos base de la demo)',lineas:asientoApertura({caja:cent(CAJA_INICIAL),cxc:cent(BASE.cxc_corp),inventario:cent(BASE.inventario_corp),deuda:cent(BASE.deuda_cp),cxp:cent(BASE.cxp_corp),patrimonio:cent(BASE.patrimonio)})});
  // Clientes: facturas emitidas, cobros y abonos excedentes (el cobro «ABONO_EXCEDENTE» solo aplica un saldo ya cobrado: no mueve caja).
  if(await existe(q,'facturas')){
    for(const f of await q(`SELECT id,numero,fecha::text AS fecha,subtotal,igv,total FROM facturas WHERE estado<>'ANULADA' ORDER BY creado_en`))
      await reg({evento:'VENTA:'+f.id,tipo:'VENTA',fecha_sim:f.fecha+'T00:00:00',glosa:`Factura de venta ${f.numero}`,doc:f.numero,lineas:asientoVenta({subtotal:cent(f.subtotal),igv:cent(f.igv),total:cent(f.total)})});
    for(const c of await q(`SELECT c.id,c.monto,c.fecha::text AS fecha,c.medio,f.numero FROM cobros c JOIN cuentas_por_cobrar x ON x.id=c.id_cxc JOIN facturas f ON f.id=x.id_factura WHERE c.medio NOT LIKE 'ABONO_EXCEDENTE%' ORDER BY c.creado_en`))
      await reg({evento:'COBRO:'+c.id,tipo:'COBRO',fecha_sim:c.fecha+'T00:00:00',glosa:`Cobro de la factura ${c.numero}`,doc:c.numero,lineas:asientoCobro({monto:cent(c.monto)})});
    if(await existe(q,'pagos'))for(const p of await q(`SELECT id_pago,monto,fecha_vencimiento::text AS fecha FROM pagos WHERE tipo='ABONO_EXCEDENTE' AND estado='PAGADO' AND monto>0`))
      await reg({evento:'ABONO-EXC:'+p.id_pago,tipo:'COBRO',fecha_sim:(p.fecha||String(ahora).slice(0,10))+'T00:00:00',glosa:'Abono excedente recibido del cliente (saldo a favor)',lineas:asientoAbonoExcedente({monto:cent(p.monto)})});
  }
  // Abastecimiento: compra al cotejo aprobado (nace la cuenta por pagar), liquidación de leche y pagos a proveedores.
  if(await existe(q,'abas_oc')){
    const ocs=await q('SELECT * FROM abas_oc ORDER BY id_oc');
    for(const o of ocs.filter(o=>o.factura&&o.factura_sim)){
      const i=INSUMOS[o.insumo],total=totalOC(o,o.conformes),base=i.igv===false?total:Math.round(total/1.18);
      await reg({evento:'COMPRA:'+o.id_oc,tipo:'COMPRA',fecha_sim:o.factura_sim,glosa:`Compra ${o.id_oc}: ${o.conformes} ${i.unidad} de ${i.corto} (factura ${o.factura})`,doc:o.factura,
        lineas:asientoCompra({cuenta_inventario:o.insumo==='INS-LECHE'?'24':'25',base,igv:total-base,total})});
    }
    const cis=await q('SELECT * FROM abas_cisterna ORDER BY despacho_sim,id');
    for(const c of cis){const e=estadoCisterna(c,ahora);
      if(e?.estado==='RECIBIDA'&&e.fin)await reg({evento:'LECHE:'+c.id,tipo:'COMPRA',fecha_sim:e.fin,glosa:`Liquidación de ${Number(c.litros).toLocaleString('es-PE')} L de leche (${c.id})`,doc:c.id,lineas:asientoLiquidacionLeche({total:totalCent('INS-LECHE',c.litros)})});}
    for(const r of [...ocs.map(o=>({...o,doc:o.id_oc})),...cis.map(c=>({...c,doc:c.id}))])
      for(const a of r.abonos||[])await reg({evento:'PAGO:'+a.referencia,tipo:'PAGO',fecha_sim:a.fecha,glosa:`Pago a proveedor (${a.referencia}) · ${r.doc}`,doc:r.doc,lineas:asientoPagoProveedor({monto:Number(a.monto_cent)})});
  }
  // Producción: cada OP terminada (con lote) ingresa producto terminado a costo estándar. El stock inicial/cuarentena no es producción del periodo.
  // Kardex de insumos: el consumo de cada OP sale al costo promedio de lo comprado; la diferencia contra el estándar se ajusta en un asiento aparte.
  const kd=await kardexLibro(q,ahora);
  if(await existe(q,'plan_produccion'))
    for(const op of await q(`SELECT id_plan,id_producto,cajas,to_jsonb(p)->>'lote' AS lote,to_jsonb(p)->>'fin' AS fin FROM plan_produccion p
      WHERE id_plan NOT LIKE 'INSP-%' AND to_jsonb(p)->>'lote' IS NOT NULL AND to_jsonb(p)->>'fin' IS NOT NULL AND to_jsonb(p)->>'fin'<=$1 AND cajas>0 ORDER BY to_jsonb(p)->>'fin'`,[ahora])){
      const c=costoEstandar(op.id_producto);if(!c)continue;const cajas=Number(op.cajas);
      const leche=cent(c.md_detalle[0].importe*cajas),otros=cent(c.md*cajas)-leche;
      await reg({evento:'PROD:'+op.id_plan,tipo:'PRODUCCION',fecha_sim:op.fin,glosa:`Producción terminada ${op.id_plan}: ${cajas} cajas de ${op.id_producto} (lote ${op.lote})`,doc:op.lote,
        lineas:asientoProduccion({md_leche:leche,md_otros:otros,mod:cent(c.mod*cajas),cif:cent(c.cif*cajas)})});
      if(kd){
        const monto=Math.round(ENVASES.reduce((t,k)=>t+kd[k].movimientos.filter(m=>m.tipo==='SALIDA'&&m.ref===op.id_plan).reduce((u,m)=>u+(m.valor-INSUMOS[k].precio*m.cant),0),0)*100);
        if(monto)await reg({evento:'VARC:'+op.id_plan,tipo:'PRODUCCION',fecha_sim:op.fin,glosa:`Variación de precio de insumos ${op.id_plan} (costo del kardex contra estándar)`,doc:op.lote,lineas:asientoVariacionInsumos({monto})});
      }
    }
  // Ajustes de inventario (merma, conteo, devolución): a costo promedio del kardex; pérdida Dr 65 / Cr 25, ganancia Dr 25 / Cr 65.
  if(kd)for(const k of ENVASES)for(const m of kd[k].movimientos.filter(m=>m.tipo==='AJUSTE')){const monto=Math.round(m.valor*100);
    if(monto)await reg({evento:'AJ:'+m.ref,tipo:'AJUSTE_INVENTARIO',fecha_sim:m.fecha,glosa:`Ajuste de inventario ${m.ref} · ${INSUMOS[k].corto}: ${m.detalle}`,doc:m.ref,lineas:asientoAjusteInventario({monto})});}
  // Mantenimiento: cada OT preventiva ejecutada (fin técnico ≤ ahora) devenga su costo en el costo de ventas, como el P&L de Finanzas.
  for(const m of mantenimientosEjecutados(periodo(ahora),ahora))
    await reg({evento:'MTTO:'+m.id,tipo:'MANTENIMIENTO',fecha_sim:m.fin_tecnico,glosa:`Mantenimiento ${m.id} · ${m.equipo} (${m.frecuencia})`,doc:m.id,
      lineas:asientoServicio({monto:cent(m.costo),gasto:'69'})});
  // Baja de producto: un lote producido en la simulación que Calidad bloquea (no conforme) deja de ser inventario y pasa a pérdida (65 / 21) a costo estándar.
  if(await existe(q,'stock_lotes'))
    for(const l of await q(`SELECT id_lote,id_producto,cajas,documentos FROM stock_lotes WHERE calidad='BLOQUEADO'`)){
      const nc=(l.documentos||[]).find(d=>d.tipo==='NC');if(!nc||!(nc.fecha<=ahora))continue;
      if(!(await q(`SELECT 1 FROM conta_asiento WHERE evento LIKE 'PROD:%' AND doc=$1 LIMIT 1`,[l.id_lote])).length)continue;
      const c=costoEstandar(l.id_producto);if(!c||!Number(l.cajas))continue;
      await reg({evento:'BAJA:'+l.id_lote,tipo:'MERMA',fecha_sim:nc.fecha,glosa:`Baja del lote ${l.id_lote} bloqueado por Calidad (${Number(l.cajas)} cajas a costo estándar)`,doc:l.id_lote,lineas:asientoMerma({monto:cent(c.total*Number(l.cajas))})});
    }
  return n;
}

// Devengos por pedido (costo de ventas, merma, almacén y transporte): se ajustan por diferencia con lo ya contabilizado. Si el devengado sube se
// agrega un asiento; si baja, un contra-asiento. Así el libro siempre refleja el modelo de Finanzas sin editar nada y sin duplicar.
async function ajustar(q,{prefijo,cuenta,objetivo,construir,tipo,glosa,doc,fecha_sim,naturaleza='D'}){
  const [{neto}]=await q(`SELECT COALESCE(SUM(${naturaleza==='H'?'l.haber_cent-l.debe_cent':'l.debe_cent-l.haber_cent'}),0)::float8 AS neto FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento WHERE a.evento LIKE $1 AND l.cuenta=$2`,[prefijo+':%',cuenta]);
  const delta=objetivo-neto;if(!delta)return 0;
  const [{n}]=await q('SELECT COUNT(*)::int AS n FROM conta_asiento WHERE evento LIKE $1',[prefijo+':%']);
  const l=construir(Math.abs(delta));
  return (await registrarAsiento(q,{evento:`${prefijo}:${n+1}`,tipo,fecha_sim,glosa:delta<0?glosa+' (ajuste a la baja)':glosa,doc,lineas:delta<0?reverso(l):l})).nuevo?1:0;
}
// ---------- Devengos del periodo (mes): resto del portafolio, gastos fijos, depreciación, intereses e impuesto a la renta ----------
// Se prorratean con el reloj simulado igual que el P&L de Finanzas (fracción del mes transcurrida) y se ajustan por diferencia. Al cambiar de mes,
// el mes anterior se cierra completo (fracción 1). Los gastos fijos y los intereses se pagan al devengarse (salen de caja, como en la caja de Finanzas).
const finDeMes=ym=>{const d=new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7),0)).getUTCDate();return `${ym}-${String(d).padStart(2,'0')}T23:59:59`;};
const CUENTA_FIJO={ADM:'62',VTA:'62',SRV:'63'};
async function devengosMes(q,{ym,f,fecha_sim,inicio,fin}){
  let n=0;const b={fecha_sim},pre=c=>`PER:${ym}:${c}`;
  const v=cent(BASE.ventas_mes*f);
  n+=await ajustar(q,{...b,prefijo:pre('PORT'),cuenta:'70',naturaleza:'H',objetivo:v,tipo:'PORTAFOLIO',glosa:`Resto del portafolio ${ym} (ventas y costos base de la demo)`,
    construir:m=>{const leche=Math.round(m*BASE.leche_pct),cogs=Math.round(m*(1-BASE.margen_bruto)),log=Math.round(m*BASE.logistica);
      return [{cuenta:'10',debe_cent:m+leche-cogs-log,haber_cent:0,nota:'Flujo neto de caja del portafolio'},{cuenta:'69',debe_cent:cogs,haber_cent:0,nota:'Costo de ventas base'},{cuenta:'63',debe_cent:log,haber_cent:0,nota:'Logística base'},
        {cuenta:'70',debe_cent:0,haber_cent:m,nota:'Ventas base'},{cuenta:'42',debe_cent:0,haber_cent:leche,nota:'Leche del portafolio por liquidar al proveedor (no pasa por el inventario simulado)'}].filter(l=>l.debe_cent||l.haber_cent);}});
  for(const x of FIJOS)n+=await ajustar(q,{...b,prefijo:pre('FIJO-'+x.id),cuenta:CUENTA_FIJO[x.id]||'63',objetivo:cent(x.mes*f),tipo:'GASTO_FIJO',glosa:`${x.nombre} (${ym})`,
    construir:m=>[{cuenta:CUENTA_FIJO[x.id]||'63',debe_cent:m,haber_cent:0,nota:x.nombre},{cuenta:'10',debe_cent:0,haber_cent:m,nota:'Pagado en el periodo'}]});
  n+=await ajustar(q,{...b,prefijo:pre('DEP'),cuenta:'68',objetivo:cent(BASE.depreciacion_mes*f),tipo:'DEPRECIACION',glosa:`Depreciación de activos corporativos (${ym})`,
    construir:m=>[{cuenta:'68',debe_cent:m,haber_cent:0},{cuenta:'39',debe_cent:0,haber_cent:m}]});
  n+=await ajustar(q,{...b,prefijo:pre('FIN'),cuenta:'67',objetivo:cent(GASTO_FINANCIERO_MES*f),tipo:'FINANCIERO',glosa:`Intereses de capital de trabajo (${ym})`,
    construir:m=>[{cuenta:'67',debe_cent:m,haber_cent:0},{cuenta:'10',debe_cent:0,haber_cent:m,nota:'Intereses pagados'}]});
  // Impuesto a la renta provisional: 29,5 % de la utilidad antes de impuestos del libro en el periodo (0 si hay pérdida); se reajusta con cada hecho.
  const [{uai}]=await q(`SELECT COALESCE(SUM(l.haber_cent-l.debe_cent),0)::float8 AS uai FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento
    WHERE l.cuenta IN ('62','63','65','67','68','69','70','79') AND a.fecha_sim>=$1 AND a.fecha_sim<=$2`,[inicio,fin]);
  n+=await ajustar(q,{...b,prefijo:pre('IR'),cuenta:'88',objetivo:uai>0?Math.round(uai*IR):0,tipo:'IMPUESTO',glosa:`Impuesto a la renta del periodo ${ym} (29,5 %)`,
    construir:m=>[{cuenta:'88',debe_cent:m,haber_cent:0},{cuenta:'40',debe_cent:0,haber_cent:m,nota:'Renta por pagar'}]});
  return n;
}
export async function contabilizarPeriodo(q,ahora){
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':conta'))`);
  const per=periodo(ahora),ym=String(ahora).slice(0,7);let n=0;
  // Meses anteriores con devengos abiertos: se completan al 100 %.
  const previos=(await q(`SELECT DISTINCT substring(evento from 5 for 7) AS ym FROM conta_asiento WHERE evento LIKE 'PER:%'`)).map(r=>r.ym).filter(m=>m<ym).sort();
  for(const m of previos)n+=await devengosMes(q,{ym:m,f:1,fecha_sim:finDeMes(m),inicio:m+'-01T00:00:00',fin:finDeMes(m)});
  if(per.fraccion>0)n+=await devengosMes(q,{ym,f:per.fraccion,fecha_sim:String(ahora).slice(0,19),inicio:per.inicio,fin:String(ahora).slice(0,19)});
  return n;
}
// Pago de lo devengado por la operación (mano de obra, costos indirectos, almacén, transporte y mantenimiento): se liquida al devengarse, como la planilla,
// y sale de caja. Las cuentas por pagar a proveedores (compras y leche) NO entran: esas se pagan por el flujo de Cuentas por Pagar.
async function liquidarDevengos(q,ahora){
  let n=0;
  for(const cta of ['41','42']){
    const [{dev}]=await q(`SELECT COALESCE(SUM(l.haber_cent-l.debe_cent),0)::float8 AS dev FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento
      WHERE l.cuenta=$1 AND (a.evento LIKE 'PROD:%' OR a.evento LIKE 'PED:%' OR a.evento LIKE 'MTTO:%')`,[cta]);
    n+=await ajustar(q,{prefijo:'LIQ'+cta,cuenta:cta,objetivo:Math.round(dev),tipo:'PAGO_DEVENGADO',fecha_sim:String(ahora).slice(0,19),glosa:`Pago de costos operativos devengados (${cta})`,
      construir:m=>[{cuenta:cta,debe_cent:m,haber_cent:0},{cuenta:'10',debe_cent:0,haber_cent:m,nota:'Pagado al devengarse'}]});
  }
  return n;
}
// Kardex de insumos con las mismas OC y órdenes de producción que usa el libro (null si faltan las tablas o la simulación no tiene inicio).
async function kardexLibro(q,ahora){
  if(!(await existe(q,'abas_oc')&&await existe(q,'abas_config')&&await existe(q,'plan_produccion')))return null;
  const [cfg]=await q('SELECT inicio FROM abas_config WHERE id=1');
  if(!cfg?.inicio)return null;
  const ops=(await q(`SELECT id_plan,id_producto,cajas,to_jsonb(p)->>'inicio' AS inicio FROM plan_produccion p WHERE to_jsonb(p)->>'inicio' IS NOT NULL`)).map(o=>({...o,cajas:Number(o.cajas)}));
  const ajustes=(await q('SELECT ajustes FROM abas_config WHERE id=1'))[0]?.ajustes||[];
  const ocsK=(await q('SELECT * FROM abas_oc ORDER BY id_oc')).map(o=>({...o,cantidad:Number(o.cantidad),precio_cent:Number(o.precio_cent)}));
  return kardex({inicio:cfg.inicio,ops,ocs:ocsK,ajustes},ahora);
}
// Todo lo contable en una sola pasada y en orden: hechos, costos por pedido y devengos del periodo.
export async function contabilizarTodo(q,ahora,pedidos=[]){
  let n=await contabilizar(q,ahora);
  for(const p of pedidos)n+=await contabilizarPedido(q,{...p,ahora});
  n+=await liquidarDevengos(q,ahora);
  return n+await contabilizarPeriodo(q,ahora);
}

// eco = economiaPedido(rec): solo cuando ya hay entrega o factura (base distinta de PROYECTADO).
export async function contabilizarPedido(q,{id_pedido,eco,ahora}){
  if(!eco||eco.base==='PROYECTADO')return 0;
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':conta'))`);
  const corto=String(id_pedido).slice(0,8).toUpperCase(),base={fecha_sim:ahora,doc:String(id_pedido)};let n=0;
  n+=await ajustar(q,{...base,prefijo:`PED:${id_pedido}:COGS`,cuenta:'69',objetivo:cent(eco.cogs.total),construir:monto=>asientoCostoVenta({monto}),tipo:'COSTO_VENTA',glosa:`Costo de ventas del pedido #${corto}`});
  n+=await ajustar(q,{...base,prefijo:`PED:${id_pedido}:MERMA`,cuenta:'65',objetivo:cent(eco.wms.merma),construir:monto=>asientoMerma({monto}),tipo:'MERMA',glosa:`Merma de producto rechazado del pedido #${corto}`});
  n+=await ajustar(q,{...base,prefijo:`PED:${id_pedido}:WMS`,cuenta:'63',objetivo:cent(eco.wms.operacion),construir:monto=>asientoServicio({monto}),tipo:'ALMACEN',glosa:`Operación de almacén (WMS) del pedido #${corto}`});
  n+=await ajustar(q,{...base,prefijo:`PED:${id_pedido}:TMS`,cuenta:'63',objetivo:cent(eco.tms_total),construir:monto=>asientoServicio({monto}),tipo:'TRANSPORTE',glosa:`Distribución (TMS) del pedido #${corto}`});
  return n;
}

// Libro diario (últimos N asientos) y balance de comprobación a la hora consultada.
export async function leerConta(q,ahora,{limite=60}={}){
  const ases=await q('SELECT id,evento,tipo,fecha_sim,glosa,doc FROM conta_asiento WHERE fecha_sim<=$1 ORDER BY fecha_sim DESC,id DESC',[ahora]);
  const lineas=(await q(`SELECT l.id_asiento,l.cuenta,l.debe_cent::float8 AS debe_cent,l.haber_cent::float8 AS haber_cent,l.nota FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento WHERE a.fecha_sim<=$1 ORDER BY l.id`,[ahora]));
  const por=new Map();for(const l of lineas){(por.get(l.id_asiento)||por.set(l.id_asiento,[]).get(l.id_asiento)).push(l);}
  const todas=(await q(`SELECT l.cuenta,l.debe_cent::float8 AS debe_cent,l.haber_cent::float8 AS haber_cent,a.fecha_sim,a.tipo FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento WHERE a.fecha_sim<=$1`,[ahora]));
  const per=periodo(ahora),hasta=String(ahora).slice(0,19);
  // Mes anterior: del día 1 del mes previo hasta un segundo antes del inicio del periodo actual.
  const y=+per.inicio.slice(0,4),m=+per.inicio.slice(5,7),ant=new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,10)+'T00:00:00';
  const antFin=new Date(Date.parse(per.inicio+'Z')-1000).toISOString().slice(0,19);
  const [{prov}]=await q(`SELECT COALESCE(SUM(l.haber_cent-l.debe_cent),0)::float8 AS prov FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento
    WHERE l.cuenta='42' AND a.fecha_sim<=$1 AND (a.evento LIKE 'COMPRA:%' OR a.evento LIKE 'LECHE:%' OR a.evento LIKE 'PAGO:%')`,[ahora]);
  const [{vi}]=await q(`SELECT COALESCE(SUM(l.debe_cent-l.haber_cent),0)::float8 AS vi FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento
    WHERE l.cuenta='69' AND a.evento LIKE 'VARC:%' AND a.fecha_sim<=$1`,[ahora]);
  // Kardex contra cuenta 25: lo que el kardex ya movió y el libro aún no (OC recibida sin factura, OP en curso) se muestra como partida conciliatoria.
  let kardex25=null;
  const kd=await kardexLibro(q,ahora);
  if(kd){
    const con=new Set((await q(`SELECT evento FROM conta_asiento WHERE fecha_sim<=$1 AND (evento LIKE 'COMPRA:%' OR evento LIKE 'PROD:%')`,[ahora])).map(r=>r.evento));
    const movs=ENVASES.flatMap(k=>kd[k].movimientos.filter(m=>m.tipo!=='INICIAL').map(m=>({tipo:m.tipo,ref:m.ref,valor_cent:Math.round(m.valor*100)})));
    const rows=await q(`SELECT a.evento,COALESCE(SUM(l.debe_cent-l.haber_cent),0)::float8 AS n FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento
      WHERE l.cuenta='25' AND a.fecha_sim<=$1 AND (a.evento LIKE 'COMPRA:%' OR a.evento LIKE 'PROD:%' OR a.evento LIKE 'VARC:%' OR a.evento LIKE 'AJ:%') GROUP BY a.evento`,[ahora]);
    const refsK=new Set(movs.filter(m=>m.tipo==='ENTRADA').map(m=>m.ref));
    const previas=rows.filter(r=>r.evento.startsWith('COMPRA:')&&!refsK.has(r.evento.slice(7)));
    kardex25=conciliarKardex25({movs,facturadas:new Set([...con].filter(e=>e.startsWith('COMPRA:')).map(e=>e.slice(7))),producidas:new Set([...con].filter(e=>e.startsWith('PROD:')).map(e=>e.slice(5))),
      libro_cent:Math.round(rows.filter(r=>!previas.includes(r)).reduce((t,r)=>t+r.n,0)),compras_previas_cent:Math.round(previas.reduce((t,r)=>t+r.n,0)),compras_previas_n:previas.length});
  }
  const puente_flujo=puenteFlujoOperativo(todas,{anterior:{inicio:ant,ahora:antFin},actual:{inicio:per.inicio,ahora:hasta}});
  return {libro_proveedores_cent:prov,kardex25,variacion_insumos_cent:vi,puente_flujo,total_asientos:ases.length,diario:ases.slice(0,limite).map(a=>({...a,lineas:por.get(a.id)||[]})),balance:balanceComprobacion(lineas),plan:PLAN,
    pagos_devengados_cent:todas.filter(l=>l.tipo==='PAGO_DEVENGADO'&&l.cuenta==='10').reduce((t,l)=>t+l.haber_cent-l.debe_cent,0),estados:estadosFinancieros(todas,{inicio:per.inicio,ahora:String(ahora).slice(0,19)}),periodo:{inicio:per.inicio,nombre:per.nombre}};
}
// Contabiliza dentro de la sesión (para llamarse tras una acción sin que su fallo rompa la acción: la próxima lectura lo reintenta).
export async function contabilizarEnSesion(ahora,sesion,{pedidos=[]}={}){
  try{return await conWMS(async q=>{await prepararConta(q,sesion);return contabilizarTodo(q,ahora,pedidos);});}
  catch(e){console.error('[contabilidad] no se pudo contabilizar:',e.message);return null;}
}
