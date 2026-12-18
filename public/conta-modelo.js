// Modelo contable (módulo de Finanzas, no un agente): plan de cuentas PCGE a 2 dígitos, validación de partida doble,
// armado de asientos por tipo de evento y balance de comprobación. Módulo puro compartido por servidor y navegador:
// todos los importes son enteros en céntimos para que el debe y el haber cuadren exactamente.
export const PLAN=[
  {c:'10',n:'Efectivo y equivalentes de efectivo',t:'A',nat:'D'},
  {c:'12',n:'Cuentas por cobrar comerciales – terceros',t:'A',nat:'D'},
  {c:'21',n:'Productos terminados',t:'A',nat:'D'},
  {c:'24',n:'Materias primas',t:'A',nat:'D'},
  {c:'25',n:'Materiales auxiliares, suministros y repuestos',t:'A',nat:'D'},
  {c:'33',n:'Inmuebles, maquinaria y equipo (neto)',t:'A',nat:'D'},
  {c:'39',n:'Depreciación acumulada',t:'A',nat:'A'},
  {c:'40',n:'Tributos y aportes por pagar (IGV, renta)',t:'P',nat:'A'},
  {c:'41',n:'Remuneraciones y participaciones por pagar',t:'P',nat:'A'},
  {c:'42',n:'Cuentas por pagar comerciales – terceros',t:'P',nat:'A'},
  {c:'45',n:'Obligaciones financieras',t:'P',nat:'A'},
  {c:'50',n:'Capital',t:'PT',nat:'A'},
  {c:'59',n:'Resultados acumulados',t:'PT',nat:'A'},
  {c:'62',n:'Gastos de personal',t:'G',nat:'D'},
  {c:'63',n:'Gastos de servicios prestados por terceros',t:'G',nat:'D'},
  {c:'65',n:'Otros gastos de gestión',t:'G',nat:'D'},
  {c:'67',n:'Gastos financieros',t:'G',nat:'D'},
  {c:'68',n:'Valuación y deterioro de activos (depreciación)',t:'G',nat:'D'},
  {c:'69',n:'Costo de ventas',t:'G',nat:'D'},
  {c:'70',n:'Ventas',t:'I',nat:'A'},
  {c:'79',n:'Cargas imputables a cuentas de costos',t:'I',nat:'A'},
  {c:'88',n:'Impuesto a la renta',t:'G',nat:'D'}
];
export const CUENTA=Object.fromEntries(PLAN.map(p=>[p.c,p]));
const ent=n=>Number.isSafeInteger(n)&&n>=0;

// Partida doble: al menos dos líneas, cuentas del plan, cada línea solo al debe o solo al haber, y debe = haber.
export function validarAsiento(lineas){
  if(!Array.isArray(lineas)||lineas.length<2)throw new Error('Un asiento necesita al menos dos líneas.');
  let debe=0,haber=0;
  for(const l of lineas){
    if(!CUENTA[l.cuenta])throw new Error(`La cuenta ${l.cuenta} no existe en el plan de cuentas (2 dígitos).`);
    const d=l.debe_cent||0,h=l.haber_cent||0;
    if(!ent(d)||!ent(h))throw new Error('Los importes del asiento deben ser enteros en céntimos y no negativos.');
    if((d>0)===(h>0))throw new Error(`La línea de la cuenta ${l.cuenta} debe tener importe solo al debe o solo al haber.`);
    debe+=d;haber+=h;
  }
  if(debe!==haber)throw new Error(`El asiento no cuadra: debe ${debe} ≠ haber ${haber}.`);
  return {debe_cent:debe};
}
const D=(cuenta,c,nota)=>({cuenta,debe_cent:c,haber_cent:0,nota}),H=(cuenta,c,nota)=>({cuenta,debe_cent:0,haber_cent:c,nota});
const sin0=l=>l.filter(x=>(x.debe_cent||x.haber_cent)>0);

// ---------- asientos por evento (importes en céntimos) ----------
export const asientoVenta=({subtotal,igv,total})=>sin0([D('12',total,'Por cobrar al cliente'),H('70',subtotal,'Venta neta'),H('40',igv,'IGV por pagar')]);
export const asientoCobro=({monto})=>[D('10',monto,'Ingreso a caja/banco'),H('12',monto,'Cancela cuenta por cobrar')];
export const asientoAbonoExcedente=({monto})=>[D('10',monto,'Ingreso a caja/banco'),H('12',monto,'Saldo a favor del cliente')];
// Compra facturada por el proveedor y aprobada en el cotejo a 3 vías: el inventario entra por lo recibido conforme.
export const asientoCompra=({cuenta_inventario,base,igv,total})=>sin0([D(cuenta_inventario,base,'Insumo recibido conforme'),D('40',igv,'IGV crédito fiscal'),H('42',total,'Cuenta por pagar al proveedor')]);
export const asientoLiquidacionLeche=({total})=>[D('24',total,'Leche cruda recibida (exonerada de IGV)'),H('42',total,'Liquidación por pagar al CAL')];
export const asientoPagoProveedor=({monto})=>[D('42',monto,'Cancela cuenta por pagar'),H('10',monto,'Salida de caja/banco')];
// ---------- Almacén, Producción, Transporte y Mantenimiento ----------
// Producción terminada a costo estándar: el producto terminado (21) entra con MD + MOD + CIF. Los materiales salen de 24/25; la mano de obra y los
// costos indirectos se devengan (41/42) en sus cuentas de gasto (62/63) y se absorben al costo con la 79, que neutraliza ese gasto en resultados.
export function asientoProduccion({md_leche,md_otros,mod,cif}){
  return sin0([D('21',md_leche+md_otros+mod+cif,'Producto terminado a costo estándar'),D('62',mod,'Mano de obra directa del lote'),D('63',cif,'Costos indirectos de fabricación del lote'),
    H('24',md_leche,'Leche cruda consumida'),H('25',md_otros,'Envases, cajas y aditivos consumidos'),H('41',mod,'Mano de obra devengada'),H('42',cif,'Costos indirectos devengados'),H('79',mod+cif,'Absorción de MOD y CIF al costo')]);
}
// Devengos (importes positivos) y sus reversos (cuando el devengado baja se corrige con un contra-asiento, nunca editando).
export const asientoCostoVenta=({monto})=>[D('69',monto,'Costo de ventas a costo estándar'),H('21',monto,'Salida de producto terminado')];
// monto firmado en centavos: negativo = pérdida (Dr 65 / Cr 25), positivo = sobrante (Dr 25 / Cr 65).
export const asientoAjusteInventario=({monto})=>monto<0?[D('65',-monto,'Merma o diferencia de inventario de insumos'),H('25',-monto,'Baja de materiales del almacén')]:[D('25',monto,'Sobrante de materiales del almacén'),H('65',monto,'Recuperación por diferencia de inventario')];
export const asientoMerma=({monto})=>[D('65',monto,'Merma de producto rechazado'),H('21',monto,'Baja de producto terminado')];
export const asientoServicio=({monto,gasto='63'})=>[D(gasto,monto,'Servicio devengado'),H('42',monto,'Por pagar a terceros')];
export const reverso=lineas=>lineas.map(l=>({...l,debe_cent:l.haber_cent,haber_cent:l.debe_cent}));
export function asientoApertura({caja,cxc,inventario,deuda,cxp,patrimonio}){
  const pasivo=deuda+cxp+patrimonio,activoCirc=caja+cxc+inventario,activoFijo=pasivo-activoCirc;
  if(activoFijo<0)throw new Error('Los saldos de apertura no cuadran: el activo fijo neto resultaría negativo.');
  return sin0([D('10',caja,'Caja inicial'),D('12',cxc,'Cuentas por cobrar del portafolio'),D('21',inventario,'Inventario del portafolio'),D('33',activoFijo,'Activo fijo neto (cifra de cierre del balance de apertura)'),
    H('42',cxp,'Cuentas por pagar del portafolio'),H('45',deuda,'Deuda de corto plazo'),H('50',patrimonio,'Patrimonio')]);
}

// ---------- balance de comprobación (a partir de las líneas visibles a la hora consultada) ----------
export function balanceComprobacion(lineas){
  const m=new Map();
  for(const l of lineas){const a=m.get(l.cuenta)||{cuenta:l.cuenta,debe_cent:0,haber_cent:0};a.debe_cent+=Number(l.debe_cent||0);a.haber_cent+=Number(l.haber_cent||0);m.set(l.cuenta,a);}
  const filas=[...m.values()].sort((a,b)=>a.cuenta.localeCompare(b.cuenta)).map(a=>{const s=a.debe_cent-a.haber_cent;
    return {...a,nombre:CUENTA[a.cuenta]?.nombre||CUENTA[a.cuenta]?.n,tipo:CUENTA[a.cuenta]?.t,saldo_deudor_cent:s>0?s:0,saldo_acreedor_cent:s<0?-s:0};});
  const t=k=>filas.reduce((s,f)=>s+f[k],0);
  return {filas,total_debe_cent:t('debe_cent'),total_haber_cent:t('haber_cent'),total_deudor_cent:t('saldo_deudor_cent'),total_acreedor_cent:t('saldo_acreedor_cent'),
    cuadra:t('debe_cent')===t('haber_cent')&&t('saldo_deudor_cent')===t('saldo_acreedor_cent')};
}
export function libroMayor(lineas,cuenta){
  let saldo=0;
  return lineas.filter(l=>l.cuenta===cuenta).map(l=>{saldo+=Number(l.debe_cent||0)-Number(l.haber_cent||0);return {...l,saldo_cent:saldo};});
}

// ================= Estados financieros derivados del libro =================
// lineas: [{cuenta,debe_cent,haber_cent,fecha_sim,tipo}] visibles a la hora consultada (la apertura está fechada antes de todo periodo).
// Los importes siguen en céntimos. El resultado del ejercicio es el del periodo (mes); lo de periodos anteriores pasa a resultados acumulados.
const CUENTAS_RESULTADO=['62','63','65','67','68','69','70','79','88'];
const sumaC=(ls,c,f)=>ls.filter(l=>l.cuenta===c).reduce((s,l)=>s+f(l),0);
const dh=l=>Number(l.debe_cent||0)-Number(l.haber_cent||0);   // saldo deudor
const hd=l=>Number(l.haber_cent||0)-Number(l.debe_cent||0);   // saldo acreedor
export function estadoResultados(lineas,{inicio,ahora}){
  const p=lineas.filter(l=>l.fecha_sim>=inicio&&l.fecha_sim<=ahora);
  const ventas=sumaC(p,'70',hd),costo=sumaC(p,'69',dh),ub=ventas-costo;
  const g62=sumaC(p,'62',dh),g63=sumaC(p,'63',dh),g65=sumaC(p,'65',dh),a79=sumaC(p,'79',hd),opex=g62+g63+g65-a79;
  const ebitda=ub-opex,dep=sumaC(p,'68',dh),fin=sumaC(p,'67',dh),uai=ebitda-dep-fin,ir=sumaC(p,'88',dh),neta=uai-ir;
  return {filas:[
    {k:'ventas',t:'(+) Ventas netas (sin IGV)',v:ventas,cuentas:'70'},{k:'costo',t:'(−) Costo de ventas',v:-costo,cuentas:'69'},{k:'ub',t:'(=) UTILIDAD BRUTA',v:ub,total:true},
    {k:'opex',t:'(−) Gastos operativos (personal, servicios y otros, netos de lo absorbido al costo)',v:-opex,cuentas:'62 + 63 + 65 − 79',det:[['62 Gastos de personal',-g62],['63 Servicios prestados por terceros',-g63],['65 Otros gastos de gestión',-g65],['79 Cargas imputables a costos (absorbido en inventario)',a79]]},
    {k:'ebitda',t:'(=) EBITDA',v:ebitda,total:true},{k:'dep',t:'(−) Depreciación',v:-dep,cuentas:'68'},{k:'fin',t:'(−) Gastos financieros',v:-fin,cuentas:'67'},
    {k:'uai',t:'(=) UTILIDAD ANTES DE IMPUESTOS',v:uai,total:true},{k:'ir',t:'(−) Impuesto a la renta',v:-ir,cuentas:'88'},{k:'neta',t:'(=) UTILIDAD NETA DEL PERIODO',v:neta,total:true,final:true}],
    ventas,ub,ebitda,uai,neta};
}
export function balanceGeneral(lineas,{inicio,ahora}){
  const ls=lineas.filter(l=>l.fecha_sim<=ahora);
  const saldo=c=>sumaC(ls,c,dh);
  const resPeriodo=estadoResultados(ls,{inicio,ahora}).neta;
  const resAnterior=-CUENTAS_RESULTADO.reduce((s,c)=>s+sumaC(ls.filter(l=>l.fecha_sim<inicio),c,dh),0);
  const act=[],pas=[],item=(c,s,nombre)=>({cuenta:c,nombre:nombre||CUENTA[c].n,v:Math.abs(s)});
  // Una cuenta se presenta según el signo real de su saldo (p. ej. IGV a favor o anticipos a proveedores van al activo; un sobregiro, al pasivo).
  for(const c of ['10','12','21','24','25','40','41','42','45']){
    const s=saldo(c);if(!s)continue;
    const delActivo=CUENTA[c].t==='A';
    if(s>0)act.push(item(c,s,delActivo?null:CUENTA[c].n+' (saldo a favor)'));else pas.push(item(c,s,delActivo?CUENTA[c].n+' (saldo acreedor)':null));
  }
  const fijo=saldo('33'),depAc=saldo('39');
  const corriente=act.reduce((s,x)=>s+x.v,0),pasivo=pas.reduce((s,x)=>s+x.v,0);
  const noCorr=[{cuenta:'33',nombre:CUENTA['33'].n,v:fijo},{cuenta:'39',nombre:CUENTA['39'].n,v:depAc}].filter(x=>x.v);
  const noCorrTotal=fijo+depAc;
  const capital=-saldo('50'),acum=-saldo('59')+resAnterior;
  const patr=[{cuenta:'50',nombre:CUENTA['50'].n,v:capital},{cuenta:'59',nombre:'Resultados acumulados (periodos anteriores)',v:acum},{cuenta:'89',nombre:'Resultado del periodo',v:resPeriodo}];
  const patrimonio=capital+acum+resPeriodo,activo=corriente+noCorrTotal;
  return {activo_corriente:act,activo_no_corriente:noCorr,pasivo_corriente:pas,patrimonio:patr,total_activo_corriente:corriente,total_activo_no_corriente:noCorrTotal,total_activo:activo,total_pasivo:pasivo,total_patrimonio:patrimonio,cuadra:activo===pasivo+patrimonio};
}
export function cambiosPatrimonio(lineas,{inicio,ahora}){
  const antes=lineas.filter(l=>l.fecha_sim<inicio),p=lineas.filter(l=>l.fecha_sim>=inicio&&l.fecha_sim<=ahora);
  const capIni=-sumaC(antes,'50',dh),acumIni=-sumaC(antes,'59',dh)-CUENTAS_RESULTADO.reduce((s,c)=>s+sumaC(antes,c,dh),0);
  const aportes=-sumaC(p,'50',dh),otros=-sumaC(p,'59',dh),res=estadoResultados(lineas,{inicio,ahora}).neta;
  const fila=(t,cap,acum,rp)=>({t,capital:cap,acumulados:acum,resultado:rp,total:cap+acum+rp});
  const ini=fila('Saldo al inicio del periodo',capIni,acumIni,0),mov=[fila('Aportes de capital',aportes,0,0),fila('Distribuciones y otros ajustes',0,otros,0),fila('Resultado del periodo',0,0,res)];
  const fin=fila('Saldo al cierre',capIni+aportes,acumIni+otros,res);
  return {filas:[ini,...mov,fin],total_inicial:ini.total,total_final:fin.total,
    cuadra:fin.total===balanceGeneral(lineas,{inicio,ahora}).total_patrimonio};
}
// Flujo de efectivo por el método directo: cada movimiento de la cuenta 10 se clasifica por el tipo de asiento que lo originó.
const CLASE_FLUJO={COBRO:['operacion','Cobros a clientes'],PAGO:['operacion','Pagos a proveedores'],PORTAFOLIO:['operacion','Resto del portafolio (cobros menos pagos operativos)'],
  GASTO_FIJO:['operacion','Planilla, ventas y gastos generales'],PAGO_DEVENGADO:['operacion','Mano de obra, servicios y mantenimiento de la operación'],FINANCIERO:['financiamiento','Intereses pagados']};
export function flujoEfectivo(lineas,{inicio,ahora}){
  const caja=ls=>sumaC(ls,'10',dh),ini=caja(lineas.filter(l=>l.fecha_sim<inicio));
  const mov=lineas.filter(l=>l.cuenta==='10'&&l.fecha_sim>=inicio&&l.fecha_sim<=ahora);
  const grupos={operacion:new Map(),inversion:new Map(),financiamiento:new Map()};
  for(const l of mov){const [g,t]=CLASE_FLUJO[l.tipo]||['operacion','Otros movimientos de caja'];grupos[g].set(t,(grupos[g].get(t)||0)+dh(l));}
  const lista=g=>[...grupos[g]].map(([t,v])=>({t,v}));
  const tot=g=>lista(g).reduce((s,x)=>s+x.v,0),ope=tot('operacion'),inv=tot('inversion'),fin=tot('financiamiento'),variacion=ope+inv+fin;
  const finalLibro=caja(lineas.filter(l=>l.fecha_sim<=ahora));
  return {operacion:lista('operacion'),inversion:lista('inversion'),financiamiento:lista('financiamiento'),total_operacion:ope,total_inversion:inv,total_financiamiento:fin,
    variacion,saldo_inicial:ini,saldo_final:ini+variacion,cuadra:ini+variacion===finalLibro};
}
// Puente de variación del flujo operativo entre dos periodos: qué líneas explican que el flujo de operación suba o baje (cobros, pagos a proveedores, otros).
// anterior = {inicio,ahora} del periodo previo, actual = {inicio,ahora} del periodo consultado.
export function puenteFlujoOperativo(lineas,{anterior,actual}){
  const a=flujoEfectivo(lineas,anterior),b=flujoEfectivo(lineas,actual);
  const mapa=l=>new Map(l.map(x=>[x.t,x.v])),ma=mapa(a.operacion),mb=mapa(b.operacion);
  const pasos=[...new Set([...ma.keys(),...mb.keys()])].map(t=>({t,anterior:ma.get(t)||0,actual:mb.get(t)||0,v:(mb.get(t)||0)-(ma.get(t)||0)})).filter(p=>p.v).sort((x,y)=>Math.abs(y.v)-Math.abs(x.v));
  const sinAnterior=!a.operacion.length;
  return {inicio:a.total_operacion,pasos,fin:b.total_operacion,variacion:b.total_operacion-a.total_operacion,sin_periodo_anterior:sinAnterior,cuadra:a.total_operacion+pasos.reduce((s,p)=>s+p.v,0)===b.total_operacion};
}
// Variación de precio de insumos: el consumo se valora al costo promedio del kardex y no al estándar. Si costó más (monto>0) se carga al costo de ventas (69)
// contra los materiales (25); si costó menos, al revés. Así el saldo de 25 y el margen reflejan el costo real de lo comprado.
export const asientoVariacionInsumos=({monto})=>monto>0?[D('69',monto,'Insumos consumidos por encima del costo estándar'),H('25',monto,'Ajuste de materiales al costo del kardex')]
  :[D('25',-monto,'Ajuste de materiales al costo del kardex'),H('69',-monto,'Insumos consumidos por debajo del costo estándar')];
export const estadosFinancieros=(lineas,p)=>({resultados:estadoResultados(lineas,p),balance:balanceGeneral(lineas,p),patrimonio:cambiosPatrimonio(lineas,p),flujo:flujoEfectivo(lineas,p)});

// ================= Proyección de caja =================
// Parte de la caja del libro; suma los cobros de CxC (por vencimiento), resta las CxP (por vencimiento; lo vencido, el primer día) y aplica los flujos
// diarios recurrentes (gastos fijos, intereses y el flujo neto del resto del portafolio). Lo vencido por cobrar NO se proyecta (criterio conservador).
const sumarDiasIso=(f,n)=>new Date(Date.parse(f+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
export function proyectarCaja({saldo_cent,hoy,horizonte=30,caja_minima_cent=0,cxc=[],cxp=[],fijos_dia_cent=0,intereses_dia_cent=0,portafolio_dia_cent=0}){
  const fin=sumarDiasIso(hoy,horizonte),dias=[];let s=saldo_cent,vencidoCxC=0;
  for(let i=1;i<=horizonte;i++){
    const f=sumarDiasIso(hoy,i),ent=[],sal=[];
    for(const c of cxc){const v=String(c.vencimiento).slice(0,10);if(c.saldo_cent<=0)continue;if(v<=hoy){if(i===1)vencidoCxC+=c.saldo_cent;continue;}if(v===f)ent.push({t:`Cobro ${c.ref||c.id}`,v:c.saldo_cent});}
    if(portafolio_dia_cent)ent.push({t:'Flujo neto del resto del portafolio',v:portafolio_dia_cent});
    for(const c of cxp){const v=String(c.vencimiento).slice(0,10);if(c.saldo_cent<=0)continue;if(v===f||(i===1&&v<=hoy))sal.push({t:`Pago ${c.ref||c.id}`,v:c.saldo_cent});}
    if(fijos_dia_cent)sal.push({t:'Planilla, ventas y gastos generales',v:fijos_dia_cent});
    if(intereses_dia_cent)sal.push({t:'Intereses',v:intereses_dia_cent});
    const e=ent.reduce((a,x)=>a+x.v,0),o=sal.reduce((a,x)=>a+x.v,0);s+=e-o;
    dias.push({fecha:f,entradas_cent:e,salidas_cent:o,saldo_cent:s,bajo_minimo:s<caja_minima_cent,detalle:{entradas:ent,salidas:sal}});
  }
  const min=dias.reduce((m,d)=>d.saldo_cent<m.saldo_cent?d:m,dias[0]||{saldo_cent:saldo_cent,fecha:hoy});
  return {desde:hoy,hasta:fin,horizonte,saldo_inicial_cent:saldo_cent,dias,saldo_final_cent:s,minimo:{fecha:min.fecha,saldo_cent:min.saldo_cent},
    total_entradas_cent:dias.reduce((a,d)=>a+d.entradas_cent,0),total_salidas_cent:dias.reduce((a,d)=>a+d.salidas_cent,0),
    vencido_por_cobrar_cent:vencidoCxC,alerta:dias.some(d=>d.bajo_minimo),primer_dia_bajo_minimo:dias.find(d=>d.bajo_minimo)?.fecha||null};
}
