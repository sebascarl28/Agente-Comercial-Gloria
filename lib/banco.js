// Conciliación bancaria del Agente de Finanzas. El extracto es sintético y determinista (ver public/banco-modelo.js): no se guarda; solo se
// guardan las decisiones de una persona sobre los abonos sin identificar (escalar a la Jefatura). Identificar un abono lo aplica como un cobro
// común (misma validación y mismo asiento), y como el cobro lleva la referencia del banco, la conciliación lo cruza sola.
import {generarExtracto,conciliarBanco} from '../public/banco-modelo.js';

const dia=f=>String(f||'').slice(0,10);
export async function prepararBanco(q){
  await q(`CREATE TABLE IF NOT EXISTS fin_banco_partida(id_linea text PRIMARY KEY,estado text NOT NULL,nota text,actor text,ahora_sim text NOT NULL)`);
}
export async function partidasBanco(q,ahora){
  await prepararBanco(q);
  return Object.fromEntries((await q('SELECT id_linea,estado,nota,actor,ahora_sim FROM fin_banco_partida WHERE ahora_sim<=$1',[ahora])).map(p=>[p.id_linea,p]));
}
export async function guardarPartida(q,{id_linea,estado,nota,actor},ahora){
  await prepararBanco(q);
  const r=await q(`INSERT INTO fin_banco_partida(id_linea,estado,nota,actor,ahora_sim) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id_linea) DO NOTHING RETURNING id_linea`,[id_linea,estado,nota||null,actor,ahora]);
  return r.length>0;
}

// Movimientos del ERP que pasan por el banco: cobros a clientes (abonos) y pagos a proveedores de OC y de leche (cargos).
export function movimientosERP({pedidos=[],abas={}}){
  const cobros=pedidos.flatMap(({p,rec})=>(rec.cobros||[]).map(c=>({id:c.id,tipo:'ABONO',ref:String(c.medio||'').replace(/^SIMULADO:?/,'')||'SIN-REF-'+String(c.id).slice(0,6),fecha:dia(c.fecha),importe:Number(c.monto),detalle:`${p.razon_social}`})));
  const pagos=[...(abas.ocs||[]).map(o=>({doc:o.id_oc,abonos:o.abonos,prov:o.proveedor})),...(abas.cisternas||[]).map(c=>({doc:c.id,abonos:c.abonos,prov:c.origen}))]
    .flatMap(r=>(r.abonos||[]).map(a=>({id:a.referencia,tipo:'CARGO',ref:a.referencia,fecha:dia(a.fecha),importe:Number(a.monto_cent)/100,detalle:`${r.doc}`})));
  return [...cobros,...pagos].filter(m=>m.importe>0);
}
export function armarBanco({pedidos,abas,cxc,ahora,inicio,P={},partidas={}}){
  const tolerancia_dias=Number(P.banco_tolerancia_dias??3),ajuste_max=Number(P.ajuste_bancario_max??1);
  const erp=movimientosERP({pedidos,abas});
  const abiertas=(cxc||[]).filter(c=>c.saldo>0).map(c=>{const rec=pedidos.find(x=>x.p.id_pedido===c.id_pedido)?.rec,cx=(rec?.cuentas_por_cobrar||[]).find(x=>x.id===c.id),f=(rec?.facturas||[]).find(x=>x.id===cx?.id_factura);
    return {id:c.id,fecha_factura:dia(f?.fecha||ahora),saldo:c.saldo};});
  const banco=generarExtracto({movs:erp,cxc:abiertas,ahora,inicio,tolerancia_dias});
  return {...conciliarBanco({erp,banco,tolerancia_dias,ajuste_max,partidas}),n_erp:erp.length,n_banco:banco.length};
}
