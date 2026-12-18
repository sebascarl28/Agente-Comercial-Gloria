// Conciliación bancaria (funciones puras). La demo no tiene un banco real: el extracto es sintético y determinista (sin escribir nada: depende solo de
// los movimientos del ERP, de las cuentas por cobrar abiertas y del reloj simulado). Sale de los cobros y pagos del ERP con fallas sembradas por un hash
// del identificador —duplicado, importe distinto, fecha fuera de plazo, sin línea— más movimientos que el ERP no conoce: una comisión mensual y abonos sin identificar.
const r2=n=>Math.round((Number(n)||0)*100)/100;
const h=s=>[...String(s)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
const dia=f=>String(f).slice(0,10);
const sumarDias=(f,n)=>new Date(Date.parse(dia(f)+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const diasEntre=(a,b)=>Math.round((Date.parse(dia(a)+'T12:00:00Z')-Date.parse(dia(b)+'T12:00:00Z'))/864e5);
export const ESTADOS_BANCO={CONCILIADO:'Conciliado',SOLO_ERP:'Solo en el ERP',SOLO_BANCO:'Solo en el banco',DUPLICADO_BANCO:'Duplicado en el banco',IMPORTE_DISTINTO:'Importe distinto',FECHA_FUERA:'Fecha fuera de plazo'};
const idLinea=(tipo,ref,fecha,importe,n=0)=>'BAN-'+h(`${tipo}|${ref}|${dia(fecha)}|${importe}|${n}`).toString(36).toUpperCase().padStart(6,'0').slice(-6);

// movs: [{id,tipo:'ABONO'|'CARGO',ref,fecha,importe}] del ERP (cobros = ABONO, pagos = CARGO). cxc: cuentas por cobrar abiertas [{id,fecha_factura,saldo}].
export function generarExtracto({movs=[],cxc=[],ahora,inicio=null,tolerancia_dias=3}){
  const hoy=dia(ahora),lineas=[];
  const push=(tipo,ref,fecha,importe,extra={})=>{if(dia(fecha)>hoy||!(importe>0))return;const n=lineas.filter(l=>l.tipo===tipo&&l.referencia===ref&&l.fecha===dia(fecha)).length;
    lineas.push({id:idLinea(tipo,ref,fecha,importe,n),tipo,referencia:ref,fecha:dia(fecha),importe:r2(importe),...extra});};
  for(const m of movs){
    const k=h(m.id)%9,desc=m.tipo==='ABONO'?'Abono de cliente':'Cargo a proveedor';
    if(k===3)continue;                                                              // el banco aún no lo muestra (partida en tránsito)
    if(k===1){push(m.tipo,m.ref,m.fecha,m.importe-Math.max(0.01,r2(m.importe*0.02)),{descripcion:desc});continue;}   // importe distinto
    if(k===2){push(m.tipo,m.ref,sumarDias(m.fecha,tolerancia_dias+3),m.importe,{descripcion:desc});continue;}        // fecha fuera de plazo
    push(m.tipo,m.ref,sumarDias(m.fecha,k%3===0?1:0),m.importe,{descripcion:desc});
    if(k===0)push(m.tipo,m.ref,sumarDias(m.fecha,1),m.importe,{descripcion:desc+' (repetido)'});                      // duplicado
  }
  // Movimientos que el ERP no conoce: abonos sin identificar de facturas abiertas y la comisión mensual.
  for(const c of cxc)if(c.saldo>0&&h('TRF'+c.id)%3===0)push('ABONO','TRF-'+String(h('TRF'+c.id)%9000+1000),sumarDias(c.fecha_factura,1),c.saldo,{descripcion:'Transferencia interbancaria · ordenante no identificado',sin_identificar:true});
  if(inicio){
    push('ABONO','TRF-8841',sumarDias(inicio,2),1330,{descripcion:'Transferencia interbancaria · ordenante no identificado',sin_identificar:true});
    for(let m=0;m<12;m++){const f=sumarDias(inicio,3+30*m);push('CARGO','COM-'+f.slice(0,7).replace('-',''),f,35.4,{descripcion:'Comisión de mantenimiento y portes'});}
  }
  return lineas.sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.id.localeCompare(b.id));
}

// erp: [{id,tipo,ref,fecha,importe,detalle?}]. banco: líneas del extracto. Cruza por tipo y referencia; lo que no se cruza queda como partida por revisar.
export function conciliarBanco({erp=[],banco=[],tolerancia_dias=3,ajuste_max=1,partidas={}}){
  const usadas=new Set(),filas=[];
  for(const m of erp){
    const cand=banco.filter(b=>!usadas.has(b.id)&&b.tipo===m.tipo&&b.referencia===m.ref);
    if(!cand.length){filas.push({estado:'SOLO_ERP',tipo:m.tipo,ref:m.ref,erp:m,banco:null,diferencia:0,detalle:'El banco aún no muestra este movimiento (partida en tránsito).'});continue;}
    const [b,...extra]=cand;usadas.add(b.id);
    const dif=r2(b.importe-m.importe),dd=Math.abs(diasEntre(b.fecha,m.fecha));
    const estado=Math.abs(dif)>ajuste_max+1e-9?'IMPORTE_DISTINTO':dd>tolerancia_dias?'FECHA_FUERA':'CONCILIADO';
    filas.push({estado,tipo:m.tipo,ref:m.ref,erp:m,banco:b,diferencia:dif,
      detalle:estado==='IMPORTE_DISTINTO'?`El banco registró S/ ${Math.abs(dif).toFixed(2)} ${dif<0?'menos':'más'} que el ERP.`:estado==='FECHA_FUERA'?`El banco lo acreditó ${dd} día(s) después; el máximo es ${tolerancia_dias}.`:dif?`Diferencia de S/ ${Math.abs(dif).toFixed(2)} dentro del ajuste permitido.`:'Coinciden importe, referencia y fecha.'});
    for(const x of extra){usadas.add(x.id);filas.push({estado:'DUPLICADO_BANCO',tipo:m.tipo,ref:m.ref,erp:null,banco:x,diferencia:x.importe,detalle:'El banco repite una línea ya conciliada: reclamar la devolución.'});}
  }
  for(const b of banco)if(!usadas.has(b.id)){const p=partidas[b.id];
    filas.push({estado:'SOLO_BANCO',tipo:b.tipo,ref:b.referencia,erp:null,banco:b,diferencia:b.importe,sin_identificar:!!b.sin_identificar,escalada:p?.estado==='ESCALADO'?p:null,
      detalle:b.sin_identificar?'Abono sin identificar: no se aplica a ninguna factura hasta que una persona lo identifique.':'Movimiento del banco que el ERP no registró.'});}
  const ERP=t=>r2(erp.filter(m=>m.tipo===t).reduce((s,m)=>s+m.importe,0)),BAN=t=>r2(banco.filter(b=>b.tipo===t).reduce((s,b)=>s+b.importe,0));
  const puente=t=>{const fs=filas.filter(x=>x.tipo===t),
    soloERP=r2(fs.filter(x=>x.estado==='SOLO_ERP').reduce((s,x)=>s+x.erp.importe,0)),
    soloBanco=r2(fs.filter(x=>x.estado==='SOLO_BANCO').reduce((s,x)=>s+x.banco.importe,0)),
    duplicados=r2(fs.filter(x=>x.estado==='DUPLICADO_BANCO').reduce((s,x)=>s+x.banco.importe,0)),
    comunes=r2(fs.filter(x=>x.banco&&x.erp).reduce((s,x)=>s+x.diferencia,0)),
    erpT=ERP(t),banT=BAN(t),brecha=r2(banT-erpT);
    return {erp:erpT,banco:banT,brecha,solo_erp:soloERP,solo_banco:soloBanco,duplicados,diferencias_comunes:comunes,control:r2(brecha-(soloBanco+duplicados+comunes-soloERP))};};
  const conteo=t=>Object.fromEntries(Object.keys(ESTADOS_BANCO).map(e=>[e,filas.filter(x=>x.tipo===t&&x.estado===e).length]));
  const ing=puente('ABONO'),egr=puente('CARGO');
  return {filas:filas.sort((a,b)=>(a.estado==='CONCILIADO')-(b.estado==='CONCILIADO')||String((b.banco||b.erp).fecha).localeCompare(String((a.banco||a.erp).fecha))),
    ingresos:ing,egresos:egr,conteo:{ABONO:conteo('ABONO'),CARGO:conteo('CARGO')},
    por_revisar:filas.filter(x=>x.estado!=='CONCILIADO').length,sin_identificar:filas.filter(x=>x.sin_identificar),
    neto_banco_menos_erp:r2(ing.brecha-egr.brecha),cuadra:Math.abs(ing.control)<0.005&&Math.abs(egr.control)<0.005,tolerancia_dias,ajuste_max};
}
