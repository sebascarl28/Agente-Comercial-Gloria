// Motor financiero (Finanzas Operativas y Gerenciales). Funciones puras: las usan el servidor (P&L de la empresa)
// y el navegador (radiografía del pedido). Montos en soles; los precios de venta y costos son sin IGV.
// Separación NIIF / PCGE: COSTOS de producción (inventariables → Costo de Ventas) vs. GASTOS operativos (OPEX).
import {INSUMOS,BOM_ABAS,CONSUMO_PLANTA_L_H} from './abas-modelo.js?v=5';
import {mantenimientos} from './produccion-plan.js?v=6';
import {costoRuta,FLOTA_TMS,DIESEL_GALON,COSTO_HORA_TRIPULACION} from './tms-modelo.js?v=2';

export const IGV=0.18,IR=0.295,MARGEN_MINIMO=0.18;
// Precio lista mayorista / canal moderno de referencia FP&A (por caja, sin IGV).
export const PRECIO_LISTA={'PRD-003':46.80,'PRD-001':49.20,'PRD-002':158.40};
export const NOMBRE_PRD={'PRD-003':'Leche Fresca 12×1 L','PRD-001':'Leche Entera UHT 12×1 L','PRD-002':'Leche Evaporada 48×410 g'};
// Receta financiera por caja (BOM) y conversión: MOD + CIF por línea de producción.
export const RECETA={
  'PRD-003':{litros:BOM_ABAS['PRD-003']['INS-LECHE'],envase:'INS-HDPE',unidades:BOM_ABAS['PRD-003']['INS-HDPE'],linea:'LP-01',mod:1.80,cif:2.40,cif_txt:'energía de frío, pasteurización, CIP y depreciación LP-01'},
  'PRD-001':{litros:BOM_ABAS['PRD-001']['INS-LECHE'],envase:'INS-TETRA',unidades:BOM_ABAS['PRD-001']['INS-TETRA'],linea:'LP-02',mod:2.10,cif:3.10,cif_txt:'esterilización UHT, peróxido y depreciación LP-02'},
  'PRD-002':{litros:BOM_ABAS['PRD-002']['INS-LECHE'],envase:'INS-LATA',unidades:BOM_ABAS['PRD-002']['INS-LATA'],linea:'LP-03',mod:3.50,cif:6.80,cif_txt:'vapor de calderos, evaporador, autoclaves y depreciación LP-03'}
};
// Costo del mantenimiento (PM): paquete semanal y mensual, repartido por minutos de cada OT del plan de Producción.
export const MTTO_SEMANAL=1450,MTTO_MENSUAL=4800;
export const WMS_CAJA={frio:1.45,seco:0.95};
export const CAMARA=p=>p==='PRD-003'?'frio':'seco';
// Gastos fijos corporativos (mensuales, prorrateados con el reloj simulado).
export const FIJOS=[
  {id:'ADM',nombre:'Planilla administrativa y gerencial',mes:185000,tipo:'ADMIN'},
  {id:'VTA',nombre:'Fuerza de ventas y marketing corporativo',mes:140000,tipo:'VENTAS'},
  {id:'SRV',nombre:'Alquileres, seguros, TI/SAP y servicios generales',mes:95000,tipo:'ADMIN'}
];
export const GASTO_FINANCIERO_MES=28000,PRESUPUESTO_MES=1250000,CAJA_INICIAL=450000;
// Supuestos corporativos de la demo (el resto del portafolio de Gloria, fuera de los 3 productos modelados).
// El resto del portafolio se deriva de la leche que la planta procesa (Abastecimiento: CONSUMO_PLANTA_L_H, 24 h):
// así ventas, costo de leche y silos cuentan la misma historia. Ingreso medio S/ 3.20 por litro procesado.
export const INGRESO_LITRO=3.20,LITROS_MES=CONSUMO_PLANTA_L_H*24*30;
export const BASE={ventas_mes:Math.round(LITROS_MES*INGRESO_LITRO),margen_bruto:0.24,leche_pct:INSUMOS['INS-LECHE'].precio/INGRESO_LITRO,logistica:0.08,depreciacion_mes:180000,patrimonio:45000000,deuda_cp:6000000,tasa_mensual:0.0156,compras_insumos_mes:210000,cxc_corp:9000000,inventario_corp:5000000,cxp_corp:4500000};
export const PERSONAL_FIN=[
  {id:'OP-FIN-01',nombre:'Mg. Patricia Delgado',cargo:'Gerente de Finanzas y Control de Gestión (FP&A)'},
  {id:'OP-FIN-02',nombre:'C.P.C. Roberto Chávez',cargo:'Jefe de Crédito, Cobranzas y Tesorería'}
];
const r2=n=>Math.round((Number(n)||0)*100)/100;
export const pct=(a,b)=>b?Math.round(1000*a/b)/10:0;

// ---------- costo estándar por caja ----------
export function costoEstandar(prod){
  const r=RECETA[prod];if(!r)return null;
  const md=[
    {insumo:'INS-LECHE',concepto:'Leche cruda',cant:r.litros,unidad:'L',precio:INSUMOS['INS-LECHE'].precio},
    {insumo:r.envase,concepto:INSUMOS[r.envase].corto,cant:r.unidades,unidad:'unid',precio:INSUMOS[r.envase].precio},
    {insumo:'INS-CAJA',concepto:'Caja corrugada y etiqueta',cant:1,unidad:'unid',precio:INSUMOS['INS-CAJA'].precio},
    {insumo:'INS-ADIT',concepto:'Aditivos y químicos',cant:1,unidad:'kit',precio:INSUMOS['INS-ADIT'].precio}
  ].map(x=>({...x,importe:r2(x.cant*x.precio)}));
  const totalMD=r2(md.reduce((s,x)=>s+x.importe,0));
  return {md:totalMD,md_detalle:md,mod:r.mod,cif:r.cif,conversion:r2(r.mod+r.cif),total:r2(totalMD+r.mod+r.cif),linea:r.linea,cif_txt:r.cif_txt};
}

// ---------- costo de distribución (TMS) de una guía ----------
export function costoGuiaTMS(g){
  const t=g.transporte||{},ru=t.ruta,veh=FLOTA_TMS.find(v=>v.id===(t.vehiculo?.id||t.vehiculo))||FLOTA_TMS[0];
  if(!ru||!ru.km)return null;
  const plan=Number(ru.costo)||costoRuta(ru.km,ru.min,ru.peajes,veh.km_gal);
  const comb=r2(ru.km/veh.km_gal*DIESEL_GALON),trip=r2(ru.min/60*COSTO_HORA_TRIPULACION),peajes=r2(ru.peajes||0);
  // Sobrecosto real: desvío aprobado por accidente, minutos perdidos por tráfico/marchas y retrasos reportados.
  let sobre=0;const notas=[];
  for(const i of t.incidentes||[]){
    if(i.tipo==='ACCIDENTE'&&i.aprobado){const alt=(ru.alternativas||[]).find(a=>a.id===i.ruta_alterna);const d=alt?Math.max(0,Number(alt.costo)-plan):r2(plan*0.15);sobre+=d;notas.push(`Desvío por accidente S/ ${d.toFixed(2)}`);}
    else if(i.tipo==='TRAFICO'||i.tipo==='MARCHA'){const m=i.tipo==='TRAFICO'?25:20,d=r2(m/60*COSTO_HORA_TRIPULACION+m/60*25/veh.km_gal*DIESEL_GALON*(i.tipo==='TRAFICO'?0.25:0.1));sobre+=d;notas.push(`${i.tipo==='TRAFICO'?'Tráfico':'Marcha'} S/ ${d.toFixed(2)}`);}
    else if(i.tipo==='LLUVIA'){const d=r2(comb*0.05);sobre+=d;notas.push(`Lluvia S/ ${d.toFixed(2)}`);}
  }
  if(Number(t.retraso_min)>0){const d=r2(t.retraso_min/60*COSTO_HORA_TRIPULACION);sobre+=d;notas.push(`Retraso ${t.retraso_min} min S/ ${d.toFixed(2)}`);}
  const salio=['DESPACHADA','ENTREGADA','RECIBIDA'].includes(g.estado)||!!t.salida_sim;
  return {guia:g.numero,vehiculo:veh.id,placa:veh.placa,km:ru.km,min:ru.min,combustible:comb,galones:r2(ru.km/veh.km_gal),peajes,tripulacion:trip,plan:r2(plan),sobrecosto:r2(sobre),total:r2(plan+sobre),notas,real:salio,google:!!ru.real};
}

// ---------- radiografía financiera de un pedido (unit economics, costeo ABC por orden) ----------
// rec: seguimiento del pedido (líneas con pedido/entregado/facturado, guías con transporte, facturas, cobros, CxC).
export function economiaPedido(rec,{fijosMes=FIJOS.reduce((s,f)=>s+f.mes,0),ventasBaseMes=BASE.ventas_mes}={}){
  if(!rec?.lineas)return null;
  const ent=rec.cifras?.entregado||0,fac=rec.cifras?.facturado||0;
  const base=fac>0?'FACTURADO':ent>0?'ENTREGADO':'PROYECTADO';
  const lineas=rec.lineas.map(l=>{
    const cajas=base==='FACTURADO'?l.facturado:base==='ENTREGADO'?l.entregado:l.pedido,c=costoEstandar(l.id_producto)||{md:0,mod:0,cif:0,total:0,conversion:0};
    const bruta=r2(cajas*l.precio_unitario),desc=r2(bruta*(l.descuento_pct||0)/100),neta=r2(bruta-desc);
    const despachadas=l.despachado||0,rechazo=Math.max(0,(base==='PROYECTADO'?0:despachadas-l.entregado));
    const wms=r2((base==='PROYECTADO'?l.pedido:Math.max(despachadas,cajas))*WMS_CAJA[CAMARA(l.id_producto)]);
    return {id_producto:l.id_producto,nombre:NOMBRE_PRD[l.id_producto]||l.id_producto,cajas,precio:l.precio_unitario,precio_lista:PRECIO_LISTA[l.id_producto],descuento_pct:l.descuento_pct||0,bruta,descuento:desc,neta,
      costo_caja:c.total,md:r2(cajas*c.md),mod:r2(cajas*c.mod),cif:r2(cajas*c.cif),costo:r2(cajas*c.total),camara:CAMARA(l.id_producto),wms,merma:r2(rechazo*c.total),cajas_merma:rechazo,
      margen_unit:r2(l.precio_unitario*(1-(l.descuento_pct||0)/100)-c.total),bajo_costo:l.precio_unitario*(1-(l.descuento_pct||0)/100)<c.total};
  });
  const sum=k=>r2(lineas.reduce((s,l)=>s+l[k],0));
  const ventaBruta=sum('bruta'),descuento=sum('descuento'),ventaNeta=sum('neta');
  const facturas=rec.facturas||[],facturadoConIgv=r2(facturas.reduce((s,f)=>s+Number(f.total||0),0)),facturadoBase=r2(facturas.reduce((s,f)=>s+Number(f.subtotal||0),0));
  const cogs={md:sum('md'),mod:sum('mod'),cif:sum('cif')};cogs.total=r2(cogs.md+cogs.mod+cogs.cif);
  const utilidadBruta=r2(ventaNeta-cogs.total);
  const tms=(rec.guias||[]).map(costoGuiaTMS).filter(Boolean);
  const wms={operacion:sum('wms'),merma:sum('merma')};wms.total=r2(wms.operacion+wms.merma);
  const tmsTotal=r2(tms.reduce((s,x)=>s+x.total,0)),tmsSobre=r2(tms.reduce((s,x)=>s+x.sobrecosto,0));
  const contribucion=r2(utilidadBruta-wms.total-tmsTotal);
  // ABC: gastos de administración y ventas asignados en proporción a la venta (fijos / ventas del mes).
  const tasaFijos=fijosMes/ventasBaseMes,gastosAsignados=r2(ventaNeta*tasaFijos);
  const dias=rec.pedido?.forma_pago==='CREDITO'?Number(rec.cliente?.plazo_credito_dias||30)||30:0;
  const financiero=r2(ventaNeta*(1+IGV)*BASE.tasa_mensual*dias/30);
  const uai=r2(contribucion-gastosAsignados-financiero),ir=uai>0?r2(uai*IR):0,neta=r2(uai-ir);
  const cobrado=r2((rec.cobros||[]).reduce((s,c)=>s+Number(c.monto||0),0)),saldo=r2((rec.cuentas_por_cobrar||[]).reduce((s,c)=>s+Number(c.saldo||0),0));
  return {base,lineas,venta_bruta:ventaBruta,descuento,venta_neta:ventaNeta,igv:r2(ventaNeta*IGV),total_con_igv:r2(ventaNeta*(1+IGV)),facturado_con_igv:facturadoConIgv,facturado_base:facturadoBase,
    cogs,utilidad_bruta:utilidadBruta,margen_bruto_pct:pct(utilidadBruta,ventaNeta),wms,tms,tms_total:tmsTotal,tms_sobrecosto:tmsSobre,
    contribucion,margen_contribucion_pct:pct(contribucion,ventaNeta),cumple_umbral:ventaNeta>0&&contribucion/ventaNeta>=MARGEN_MINIMO,
    tasa_fijos_pct:pct(fijosMes,ventasBaseMes),gastos_asignados:gastosAsignados,financiero,dias_credito:dias,uai,ir,utilidad_neta:neta,margen_neto_pct:pct(neta,ventaNeta),
    cobrado,saldo,alertas:lineas.filter(l=>l.bajo_costo).map(l=>`${l.nombre}: precio neto S/ ${(l.precio*(1-l.descuento_pct/100)).toFixed(2)} por debajo del costo estándar S/ ${l.costo_caja.toFixed(2)} (precio lista FP&A S/ ${l.precio_lista.toFixed(2)}).`)};
}

// ---------- trazabilidad del dinero del pedido ----------
export function flujoPedido(rec){
  const p=rec.pedido||{},fin=rec.finanzas||{},g=rec.guias||[],fx=rec.facturas||[],cxc=rec.cuentas_por_cobrar||[];
  const saldo=cxc.reduce((s,c)=>s+Number(c.saldo||0),0),cred=p.forma_pago==='CREDITO',ant=p.forma_pago==='ANTICIPO'||fin.porcentaje>0;
  return [
    {clave:'credito',titulo:cred?'Línea de crédito comprometida':ant?'Adelanto acordado':'Pago contra entrega / contado',hecho:true,detalle:cred?`Crédito ${rec.cliente?.plazo_credito_dias||30} días · ${p.total?'S/ '+Number(p.total).toFixed(2):''}`:ant?`${fin.porcentaje||0} % = S/ ${Number(fin.requerido||0).toFixed(2)}`:'Sin línea de crédito comprometida'},
    {clave:'adelanto',titulo:'Adelanto validado',hecho:!ant||Number(fin.pendiente||0)<=0,na:!ant,detalle:ant?`Validado S/ ${Number(fin.validado||0).toFixed(2)} · pendiente S/ ${Number(fin.pendiente||0).toFixed(2)}`:'No aplica'},
    {clave:'guia',titulo:'Guía de remisión emitida',hecho:g.length>0,detalle:g.map(x=>x.numero).join(', ')||'Pendiente (Almacén)'},
    {clave:'pod',titulo:'POD recibido (constancia de entrega)',hecho:(rec.recepciones||[]).length>0,detalle:(rec.recepciones||[]).map(r=>r.constancia?.numero||r.id?.slice(0,8)).join(', ')||'Pendiente (Transporte)'},
    {clave:'factura',titulo:'Factura electrónica SUNAT',hecho:fx.length>0,detalle:fx.map(f=>f.numero).join(', ')||'Se emite solo tras el POD'},
    {clave:'cobro',titulo:'Cobro liquidado',hecho:fx.length>0&&saldo<=0.005,detalle:fx.length?`Cobrado S/ ${(rec.cobros||[]).reduce((s,c)=>s+Number(c.monto||0),0).toFixed(2)} · saldo S/ ${saldo.toFixed(2)}`:'Sin cuenta por cobrar todavía'}
  ];
}

// ---------- asiento contable del pedido (PCGE) ----------
export function asientoPedido(rec,eco=economiaPedido(rec)){
  if(!eco)return [];
  const fx=rec.facturas||[],asientos=[];
  for(const f of fx)asientos.push({glosa:`Venta según ${f.numero}`,fecha:f.fecha,lineas:[
    {cuenta:'1212',nombre:'12 Cuentas por cobrar comerciales – terceros (emitidas en cartera)',debe:Number(f.total),haber:0},
    {cuenta:'40111',nombre:'40 Tributos por pagar – IGV cuenta propia',debe:0,haber:Number(f.igv)},
    {cuenta:'70111',nombre:'70 Ventas – productos terminados',debe:0,haber:Number(f.subtotal)}]});
  if(eco.base!=='PROYECTADO'&&eco.cogs.total>0)asientos.push({glosa:'Costo de ventas de los lotes entregados',lineas:[
    {cuenta:'6921',nombre:'69 Costo de ventas – productos terminados',debe:eco.cogs.total,haber:0},
    {cuenta:'2111',nombre:'21 Productos terminados (lotes PT liberados por Calidad)',debe:0,haber:eco.cogs.total}]});
  const log=r2(eco.wms.total+eco.tms_total);
  if(log>0&&eco.base!=='PROYECTADO')asientos.push({glosa:'Gastos de almacenamiento (WMS) y distribución (TMS) – por naturaleza y destino',lineas:[
    {cuenta:'6343',nombre:'63 Gastos de servicios prestados por terceros – almacenaje y transporte',debe:log,haber:0},
    {cuenta:'4212',nombre:'42 Cuentas por pagar comerciales – terceros',debe:0,haber:log},
    {cuenta:'951',nombre:'95 Gastos de ventas (destino)',debe:log,haber:0},
    {cuenta:'791',nombre:'79 Cargas imputables a cuentas de costos y gastos',debe:0,haber:log}]});
  for(const c of rec.cobros||[])asientos.push({glosa:`Cobro ${c.medio||''}`.trim(),fecha:c.fecha,lineas:[
    {cuenta:'1041',nombre:'10 Efectivo – cuentas corrientes operativas',debe:Number(c.monto),haber:0},
    {cuenta:'1212',nombre:'12 Cuentas por cobrar comerciales – terceros',debe:0,haber:Number(c.monto)}]});
  return asientos;
}

// ---------- periodo (mes en curso según el reloj simulado) ----------
export function periodo(ahora){
  const a=String(ahora),y=+a.slice(0,4),m=+a.slice(5,7),dias=new Date(Date.UTC(y,m,0)).getUTCDate();
  const ini=`${a.slice(0,7)}-01T00:00:00`,trans=(Date.parse(a.slice(0,19)+'Z')-Date.parse(ini+'Z'))/864e5;
  return {inicio:ini,dias_mes:dias,dias_transcurridos:Math.round(trans*100)/100,fraccion:Math.max(0,Math.min(1,trans/dias)),nombre:new Date(Date.UTC(y,m-1,15)).toLocaleDateString('es-PE',{month:'long',year:'numeric',timeZone:'UTC'})};
}
// Mantenimiento ejecutado en el periodo: un preventivo semanal cada 7 días y el mensual el día 1.
const MIN_SEM=MTTO_SEMANAL_MIN(),MIN_MEN=MTTO_MENSUAL_MIN();
function MTTO_SEMANAL_MIN(){let t=0;for(let f='2026-01-05';f<='2026-01-11';f=sig(f))t+=mantenimientos(f,f).filter(e=>!e.frecuencia.startsWith('Mensual')).reduce((s,e)=>s+e.mtto_min,0);return t||1;}
function MTTO_MENSUAL_MIN(){return mantenimientos('2026-02-01','2026-02-28').filter(e=>e.frecuencia==='Mensual').reduce((s,e)=>s+e.mtto_min,0)||1;}
function sig(f){const d=new Date(f+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);}
// OT preventivas del plan de Producción/Mantenimiento: programadas (ya debían iniciar) y ejecutadas (fin técnico ≤ ahora).
export function mantenimientoPeriodo(per,ahora=null){
  const hasta=ahora?String(ahora).slice(0,19):per.inicio,ev=mantenimientos(per.inicio.slice(0,10),hasta.slice(0,10));
  const costo=e=>r2(e.mtto_min*(e.frecuencia==='Mensual'?MTTO_MENSUAL/MIN_MEN:MTTO_SEMANAL/MIN_SEM));
  const prog=ev.filter(e=>e.inicio<=hasta),ejec=ev.filter(e=>e.fin_tecnico<=hasta);
  const sum=(l,f)=>r2(l.filter(f).reduce((s,e)=>s+costo(e),0));
  return {ots:ejec.length,programadas:prog.length,semanal:sum(ejec,e=>e.frecuencia!=='Mensual'),mensual:sum(ejec,e=>e.frecuencia==='Mensual'),total:sum(ejec,()=>true),plan:sum(prog,()=>true),
    detalle:ejec.slice(-6).map(e=>({id:e.id,equipo:e.equipo,frecuencia:e.frecuencia,costo:costo(e)}))};
}

// OT de mantenimiento ya ejecutadas en el periodo (una por evento) con su costo: base de sus asientos contables.
export function mantenimientosEjecutados(per,ahora){
  const hasta=String(ahora).slice(0,19);
  return mantenimientos(per.inicio.slice(0,10),hasta.slice(0,10)).filter(e=>e.fin_tecnico<=hasta)
    .map(e=>({id:e.id,equipo:e.equipo,frecuencia:e.frecuencia,fin_tecnico:e.fin_tecnico,costo:r2(e.mtto_min*(e.frecuencia==='Mensual'?MTTO_MENSUAL/MIN_MEN:MTTO_SEMANAL/MIN_SEM))}));
}
// ---------- Estado de Resultados Gerencial, caja, KPIs y presupuesto ----------
// pedidos: [{eco, rec}] del periodo; abas: {cxp, pagos_cxp, compras_periodo}; ahora.
export function finanzasGenerales({pedidos=[],cxc=[],cxp=[],pagosCxP=0,pagosOperacion=0,comprasPeriodo=0,inventarioValor=0},ahora){
  const per=periodo(ahora),f=per.fraccion,mt=mantenimientoPeriodo(per,ahora);
  const ecos=pedidos.map(p=>p.eco).filter(e=>e&&e.base!=='PROYECTADO');
  const s=k=>r2(ecos.reduce((t,e)=>t+(typeof k==='function'?k(e):e[k]),0));
  const ventasDemo=s('venta_neta'),cogsDemo={md:s(e=>e.cogs.md),mod:s(e=>e.cogs.mod),cif:s(e=>e.cogs.cif)};
  const ventasBase=r2(BASE.ventas_mes*f),cogsBase=r2(ventasBase*(1-BASE.margen_bruto));
  const ventas=r2(ventasDemo+ventasBase);
  const cogs=r2(cogsDemo.md+cogsDemo.mod+cogsDemo.cif+cogsBase+mt.total);
  const utilidadBruta=r2(ventas-cogs);
  const wms=s(e=>e.wms.total),tms=s('tms_total'),logBase=r2(ventasBase*BASE.logistica);
  const fijos=FIJOS.map(x=>({...x,periodo:r2(x.mes*f)}));
  const opex=r2(wms+tms+logBase+fijos.reduce((t,x)=>t+x.periodo,0));
  const ebitda=r2(utilidadBruta-opex),dep=r2(BASE.depreciacion_mes*f),finan=r2(GASTO_FINANCIERO_MES*f);
  const uai=r2(ebitda-dep-finan),ir=uai>0?r2(uai*IR):0,neta=r2(uai-ir);
  const pl=[
    {k:'ventas',t:'(+) Ventas netas (sin IGV)',v:ventas,det:[['Pedidos de la simulación (facturados/entregados)',ventasDemo],[`Resto del portafolio (leche procesada en planta: ${CONSUMO_PLANTA_L_H.toLocaleString('es-PE')} L/h × S/ ${INGRESO_LITRO.toFixed(2)})`,ventasBase]]},
    {k:'cogs',t:'(−) Costo de ventas (MD + MOD + CIF + Mantenimiento)',v:-cogs,det:[['Materiales directos (leche, envases, cajas, aditivos)',-cogsDemo.md],['Mano de obra directa (LP-01/02/03 y Calidad)',-cogsDemo.mod],['CIF (energía, vapor, CIP, depreciación de líneas)',-cogsDemo.cif],[`Mantenimiento PM ejecutado (${mt.ots} OT del plan de Producción: semanal S/ 1,450 y mensual S/ 4,800 repartidos por minutos)`,-mt.total],['Costo de ventas del resto del portafolio',-cogsBase]]},
    {k:'ub',t:'(=) UTILIDAD BRUTA',v:utilidadBruta,total:true,pct:pct(utilidadBruta,ventas)},
    {k:'opex',t:'(−) Gastos operativos (WMS + TMS + planilla admin/ventas)',v:-opex,det:[['Almacenamiento WMS (cámara fría/seca, picking, montacargas)',-wms],['Distribución TMS (combustible, peajes, tripulación, desvíos)',-tms],['Logística del resto del portafolio',-logBase],...fijos.map(x=>[x.nombre,-x.periodo])]},
    {k:'ebitda',t:'(=) EBITDA',v:ebitda,total:true,pct:pct(ebitda,ventas)},
    {k:'dep',t:'(−) Depreciación y gastos financieros',v:-r2(dep+finan),det:[['Depreciación de activos corporativos (edificios, flota, TI)',-dep],['Intereses de líneas de capital de trabajo',-finan]]},
    {k:'uai',t:'(=) UTILIDAD ANTES DE IMPUESTOS (UAI)',v:uai,total:true,pct:pct(uai,ventas)},
    {k:'ir',t:'(−) Impuesto a la Renta Perú (29.5 %)',v:-ir},
    {k:'neta',t:'(=) UTILIDAD NETA DEL EJERCICIO',v:neta,total:true,pct:pct(neta,ventas),final:true}
  ];
  // Caja: saldo inicial + cobros − pagos CxP − gastos fijos prorrateados + flujo neto del resto del portafolio.
  const cobros=r2(cxc.reduce((t,c)=>t+c.cobrado,0)),fijosCaja=r2(fijos.reduce((t,x)=>t+x.periodo,0)+finan+pagosOperacion),flujoBase=r2(ventasBase*(1-(1-BASE.margen_bruto-BASE.leche_pct)-BASE.logistica));
  const caja=r2(CAJA_INICIAL+cobros-pagosCxP-fijosCaja+flujoBase);
  const hoy=String(ahora).slice(0,10);
  const cxcPend=r2(cxc.reduce((t,c)=>t+c.saldo,0)),cxcVenc=r2(cxc.filter(c=>c.saldo>0&&c.vencimiento<hoy).reduce((t,c)=>t+c.saldo,0));
  const cxpPend=r2(cxp.reduce((t,c)=>t+c.saldo,0)),ncProv=r2(cxp.reduce((t,c)=>t+(c.descuento||0),0));
  const activoCorriente=r2(Math.max(0,caja)+cxcPend+inventarioValor+BASE.cxc_corp+BASE.inventario_corp),pasivoCorriente=r2(cxpPend+BASE.deuda_cp+BASE.cxp_corp);
  // Presupuesto (OPEX + compras de insumos) prorrateado vs. real ejecutado.
  const presup=r2(PRESUPUESTO_MES*f),real=r2(opex+mt.total+comprasPeriodo+finan);
  const partidas=[
    {nombre:'Planilla, ventas, alquileres y TI',plan:r2(420000*f),real:r2(fijos.reduce((t,x)=>t+x.periodo,0))},
    {nombre:'Logística WMS + TMS',plan:r2((BASE.ventas_mes*BASE.logistica+6000)*f),real:r2(wms+tms+logBase)},
    {nombre:'Mantenimiento (OT preventivas)',plan:mt.plan,real:mt.total},
    {nombre:'Compras de insumos (OC)',plan:r2(BASE.compras_insumos_mes*f),real:comprasPeriodo},
    {nombre:'Gastos financieros',plan:r2(GASTO_FINANCIERO_MES*f),real:finan}
  ].map(x=>({...x,desv:r2(x.real-x.plan),desv_pct:pct(x.real-x.plan,x.plan)}));
  const alertas=[];
  if(tms>0){const sob=s('tms_sobrecosto');if(sob>0)alertas.push(`Sobrecosto de distribución por incidentes/desvíos: S/ ${sob.toFixed(2)} (combustible y horas de tripulación).`);}
  for(const p of partidas)if(p.plan>0&&p.desv_pct>10)alertas.push(`${p.nombre}: ${p.desv_pct} % sobre el presupuesto prorrateado.`);
  for(const e of ecos)for(const a of e.alertas)alertas.push(a);
  const utilAnual=neta/Math.max(per.dias_transcurridos,0.04)*365;
  return {periodo:per,pl,ventas,ebitda,margen_ebitda_pct:pct(ebitda,ventas),utilidad_neta:neta,margen_operativo_pct:pct(ebitda-dep,ventas),
    caja:{saldo:caja,inicial:CAJA_INICIAL,cobros,pagos:r2(pagosCxP),fijos:fijosCaja,flujo_base:flujoBase},
    cxc:{pendiente:cxcPend,vencido:cxcVenc},cxp:{pendiente:cxpPend,nc_prov:ncProv},
    indicadores:{liquidez:pasivoCorriente?Math.round(100*activoCorriente/pasivoCorriente)/100:0,capital_trabajo:r2(activoCorriente-pasivoCorriente),roe_anual_pct:pct(utilAnual,BASE.patrimonio),activo_corriente:activoCorriente,pasivo_corriente:pasivoCorriente,inventario:inventarioValor},
    presupuesto:{plan:presup,real,ejecucion_pct:pct(real,presup),mensual:PRESUPUESTO_MES,partidas},alertas,mantenimiento:mt};
}

// ---------- Hoja de costos de UN pedido (todos los agentes) ----------
// Volumen estándar mensual de cada línea (supuesto de la demo) para repartir el mantenimiento preventivo por caja.
export const VOLUMEN_MES_LINEA={'LP-01':45000,'LP-02':60000,'LP-03':20000};
const LINEA_DE={FRE:'LP-01',UHT:'LP-02',EVA:'LP-03'};
function mttoMesPorLinea(){
  const out={'LP-01':0,'LP-02':0,'LP-03':0};
  for(const e of mantenimientos('2026-02-01','2026-02-28')){
    const c=e.mtto_min*(e.frecuencia==='Mensual'?MTTO_MENSUAL/MIN_MEN:MTTO_SEMANAL/MIN_SEM),l=LINEA_DE[String(e.codigo).slice(0,3)];
    if(l)out[l]+=c;else for(const k in out)out[k]+=c/3;// silos compartidos: un tercio a cada línea
  }
  return out;
}
const MTTO_MES=mttoMesPorLinea();
export const MTTO_CAJA=Object.fromEntries(Object.keys(MTTO_MES).map(l=>[l,Math.round(MTTO_MES[l]/VOLUMEN_MES_LINEA[l]*1000)/1000]));

// Cada fila: qué agente origina el costo, el documento que lo respalda, si es costo o gasto, directo o indirecto,
// y cuándo sale el dinero. Todo sin IGV (el IGV de la factura no es ingreso de Gloria).
export function hojaCostosPedido(rec){
  const eco=economiaPedido(rec);if(!eco)return null;
  const filas=[],add=(grupo,agente,concepto,doc,importe,clase,cuando)=>{if(Number(importe)>0)filas.push({grupo,agente,concepto,doc,importe:r2(importe),clase,cuando});};
  const ops=[...new Set((rec.produccion||[]).map(p=>p.referencia_pp_pi||p.id_plan).filter(Boolean))];
  const lotes=[...new Set((rec.lotes||[]).map(l=>l.id_lote).filter(Boolean))];
  for(const l of eco.lineas){
    if(!l.cajas)continue;const c=costoEstandar(l.id_producto),r=RECETA[l.id_producto];
    for(const x of c.md_detalle)add('directo','Abastecimiento',`${x.concepto} · ${l.nombre} (${x.cant} ${x.unidad} × ${l.cajas} cajas)`,INSUMOS[x.insumo]?.proveedor||'Proveedor',x.importe*l.cajas,'Costo directo','Cuenta por pagar al proveedor: cotejo a 3 vías y lote de pago');
    add('directo','Producción',`Planilla de operarios (MOD) · ${r.linea} · ${l.cajas} cajas × S/ ${c.mod.toFixed(2)}`,ops.length?ops.join(', '):lotes.length?'Lotes '+lotes.join(', '):'Orden de producción',l.mod,'Costo directo','Planilla del mes');
    add('indirecto','Producción',`CIF · ${c.cif_txt}`,r.linea,l.cif,'Costo indirecto','Servicios y depreciación del mes');
    add('indirecto','Mantenimiento',`Preventivo de ${r.linea} asignado por caja (S/ ${MTTO_CAJA[r.linea].toFixed(3)} × ${l.cajas})`,`Plan PM ${r.linea} (OT semanales y mensuales)`,MTTO_CAJA[r.linea]*l.cajas,'Costo indirecto','Técnicos y repuestos del mes');
    add('directo','Almacén',`Almacenamiento y picking · ${l.camara==='frio'?'cámara fría ALM-FRIO':'cámara seca ALM-ATE'}`,'WMS',l.wms,'Gasto directo','Operación del almacén');
    if(l.merma)add('directo','Almacén',`Merma no recuperable (${l.cajas_merma} cajas)`,'WMS',l.merma,'Costo directo','Ya consumido');
  }
  for(const t of eco.tms){
    const g=(rec.guias||[]).find(x=>x.numero===t.guia),tr=g?.transporte||{},ay=(tr.ayudantes||[]).map(a=>a.nombre).filter(Boolean),cond=tr.conductor?.nombre||tr.conductor||'conductor';
    add('directo','Transporte',`Combustible ${t.galones} gal · ${t.vehiculo} ${t.placa} (${t.km} km)`,t.guia,t.combustible,'Gasto directo','Al cargar combustible');
    add('directo','Transporte','Peajes de la ruta',t.guia,t.peajes,'Gasto directo','En la ruta');
    add('directo','Transporte',`Tripulación ${t.min} min: ${cond}${ay.length?' + acompañante '+ay.join(', '):''}`,t.guia,t.tripulacion,'Gasto directo','Planilla de transporte');
    if(t.sobrecosto)add('directo','Transporte',`Sobrecosto del viaje (${t.notas.join('; ')})`,t.guia,t.sobrecosto,'Gasto directo','En la ruta');
  }
  add('general','Administración y ventas',`Gastos generales asignados (${eco.tasa_fijos_pct} % de la venta)`,'Asignación ABC',eco.gastos_asignados,'Gasto indirecto','Planilla administrativa y servicios del mes');
  if(eco.financiero)add('general','Finanzas',`Costo financiero del crédito (${eco.dias_credito} días)`,'Línea de crédito del cliente',eco.financiero,'Gasto financiero','Mientras el cliente no paga');
  const suma=g=>r2(filas.filter(f=>f.grupo===g).reduce((s,f)=>s+f.importe,0));
  const directos=suma('directo'),indirectos=suma('indirecto'),generales=suma('general');
  const margenDirecto=r2(eco.venta_neta-directos),margenOperativo=r2(margenDirecto-indirectos),resultado=r2(margenOperativo-generales);
  const porAgente=Object.entries(filas.reduce((m,f)=>(m[f.agente]=r2((m[f.agente]||0)+f.importe),m),{})).map(([agente,importe])=>({agente,importe,pct:pct(importe,directos+indirectos+generales)})).sort((a,b)=>b.importe-a.importe);
  return {base:eco.base,cajas:eco.lineas.reduce((s,l)=>s+l.cajas,0),venta_bruta:eco.venta_bruta,descuento:eco.descuento,venta_neta:eco.venta_neta,filas,por_agente:porAgente,
    directos,indirectos,generales,costo_total:r2(directos+indirectos+generales),margen_directo:margenDirecto,margen_directo_pct:pct(margenDirecto,eco.venta_neta),
    margen_operativo:margenOperativo,margen_operativo_pct:pct(margenOperativo,eco.venta_neta),resultado,resultado_pct:pct(resultado,eco.venta_neta),
    cumple_umbral:eco.venta_neta>0&&margenOperativo/eco.venta_neta>=MARGEN_MINIMO,cobrado:eco.cobrado,saldo:eco.saldo};
}
