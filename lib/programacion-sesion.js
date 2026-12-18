// Programa las OP de una simulación nueva (venta normal) dentro del horizonte de 10 días:
// a las OP existentes les asigna su horario compatible, agrega las OP faltantes del calendario de producción
// y calcula el disponible estimado (fin + recepción WMS + Calidad) que lee el Agente Comercial.
// Se ejecuta una sola vez por simulación (solo si hay OP sin horario); no duplica OP al cambiar de vista.
import {LINEAS_OP,DIAS_OP,HORIZONTE_DIAS,horarioEnDia,horarioCerca,tiemposOP,sumarDiasISO,ahoraLima,aMin,deMin} from '../public/produccion-plan.js';

const f10=v=>v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
// OP de hoy, alrededor de la hora en que se abre la simulación: una ya cerrada, una en proceso y una programada.
// La evaporada (la más larga) queda en proceso. Cada una toma el horario compatible más cercano (sin mantenimiento).
export const OP_HOY=[['PRD-003',-90,'cerrada'],['PRD-002',-25,'en proceso'],['PRD-001',90,'programada']];
export function planHorizonte(hoy,filas,ahora=`${hoy}T12:00:00`,{lotes={}}={}){
  const ops=[],cambios=[];
  // 1) Cuarentena: el lote se fabricó días atrás y ya está en revisión de Calidad.
  for(const r of filas.filter(r=>String(r.id_plan).startsWith('INSP-')&&!r.inicio)){
    const c=LINEAS_OP[r.id_producto];if(!c)continue;
    const dias=Math.max(1,Math.round(c.calidad_h/24)-2),t=tiemposOP(r.id_producto,r.cajas,`${sumarDiasISO(hoy,-dias)}T13:00:00`);
    cambios.push({...r,...t,linea:c.linea,lote:String(r.id_plan).slice(5),nueva:false});
  }
  // 2) OP ya existentes: horario compatible en su día de producción (o el siguiente con hueco).
  const existentes=filas.filter(r=>!String(r.id_plan).startsWith('INSP-'));
  for(const r of existentes){
    if(r.inicio){ops.push(r);continue;}
    let d=f10(r.fecha_produccion),h=null;if(d<=hoy)d=sumarDiasISO(hoy,1);
    for(let i=0;i<10&&!h;i++,d=sumarDiasISO(d,1))h=horarioEnDia(r.id_producto,r.cajas,d,ops);
    if(!h)continue;
    const x={...r,...h,linea:LINEAS_OP[r.id_producto].linea,nueva:false};ops.push(x);cambios.push(x);
  }
  // Las OP nuevas de la simulación empiezan mañana (hoy + 1): hoy la planta ya trabaja con lo programado antes.
  // 3) OP del calendario de producción hasta hoy + 10 días (un producto no se fabrica todos los días).
  for(const [producto,dias] of Object.entries(DIAS_OP)){
    const c=LINEAS_OP[producto];
    for(const n of dias){
      const fecha=sumarDiasISO(hoy,n);
      if(ops.some(o=>o.id_producto===producto&&f10(o.inicio||o.fecha_produccion)===fecha))continue;
      const h=horarioEnDia(producto,c.std,fecha,ops);if(!h)continue;
      const x={id_plan:`PPPI-${c.cod}-D${String(n).padStart(2,'0')}`,id_producto:producto,cajas:c.std,...h,linea:c.linea,nueva:true};
      ops.push(x);cambios.push(x);
    }
  }
  // 4) Códigos en orden cronológico por producto, con UN solo formato en toda la simulación:
  //    plan PPPI-UHT-02, orden OP-UHT-001, lote LOT-UHT-03 (continúa la numeración del stock inicial).
  for(const producto of Object.keys(LINEAS_OP)){
    const c=LINEAS_OP[producto],num=re=>Math.max(0,...filas.map(r=>Number((String(r.id_plan).match(re)||[])[1]||0)));
    let nPlan=num(new RegExp(`^PPPI-${c.cod}-(\\d+)$`)),nLote=lotes[c.cod]||0;
    ops.filter(o=>o.id_producto===producto).sort((a,b)=>a.inicio.localeCompare(b.inicio)).forEach((o,i)=>{
      const x=cambios.find(y=>y.id_plan===o.id_plan);
      if(x?.nueva)x.id_plan=`PPPI-${c.cod}-${String(++nPlan).padStart(2,'0')}`;
      if(x&&!String(x.referencia_pp_pi||'').startsWith('OP nueva')){x.referencia_pp_pi=`OP-${c.cod}-${String(i+1).padStart(3,'0')}`;x.lote=`LOT-${c.cod}-${String(++nLote).padStart(2,'0')}`;}
    });
  }
  return cambios;
}

export async function programarSesion(consultaSimple,sc,hoy){
  const filas=(await consultaSimple(`SELECT id_plan,id_producto,cajas,fecha_produccion::text AS fecha_produccion,referencia_pp_pi,inicio,fin FROM "${sc}".plan_produccion WHERE estado='PROGRAMADO'`)).rows;
  if(!filas.some(r=>!r.inicio))return 0;
  // Emisión: Planeamiento programa la OP ahora (fecha de la simulación + hora de Lima).
  const emitida=`${hoy}T${ahoraLima().slice(11)}`;
  const lotes={};for(const r of (await consultaSimple(`SELECT id_lote FROM "${sc}".stock_lotes`)).rows){const m=String(r.id_lote).match(/^LOT-([A-Z]+)-(\d+)$/);if(m)lotes[m[1]]=Math.max(lotes[m[1]]||0,Number(m[2]));}
  const cambios=planHorizonte(hoy,filas,emitida,{lotes});
  for(const x of cambios){
    const vals=[x.id_plan,x.id_producto,x.cajas,x.inicio.slice(0,10),x.disponible.slice(0,10),x.referencia_pp_pi||null,x.inicio,x.fin,x.recepcion_fin,x.disponible,x.linea,x.lote||null,x.emitida||emitida];
    if(x.nueva)await consultaSimple(`INSERT INTO "${sc}".plan_produccion(id_plan,id_producto,cajas,fecha_produccion,fecha_disponibilidad,estado,referencia_pp_pi,requiere_liberacion_qm,inicio,fin,recepcion_fin,disponible_estimado,linea,lote,emitida)
      VALUES($1,$2,$3,$4,$5,'PROGRAMADO',$6,true,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id_plan) DO NOTHING`,vals);
    else await consultaSimple(`UPDATE "${sc}".plan_produccion SET fecha_produccion=$4,fecha_disponibilidad=$5,referencia_pp_pi=COALESCE($6,referencia_pp_pi),inicio=$7,fin=$8,recepcion_fin=$9,disponible_estimado=$10,linea=$11,lote=COALESCE($12,lote),emitida=COALESCE(emitida,$13)
      WHERE id_plan=$1 AND id_producto=$2 AND cajas=$3 AND inicio IS NULL`,vals);
  }
  return cambios.length;
}
