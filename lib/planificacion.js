// Planificación de la disponibilidad para el Agente Comercial (venta normal).
// Prioridad de abastecimiento: 1) stock liberado, 2) stock en cuarentena (inspección de Calidad),
// 3) órdenes de producción (OP) programadas, de la más próxima a la más lejana, y 4) una OP nueva de emergencia.
// Todo es relativo a «hoy»: las pruebas dan el mismo resultado cualquier día.
// Las reglas deciden; la IA no calcula nada de esto.
import {sumarDias,siguienteLaborable,fechaPrimeraEntrega} from './rules.js';
import {LINEAS_OP as LINEAS,HORIZONTE_DIAS,horarioEnDia,tiemposOP} from '../public/produccion-plan.js';

// Parámetros de líneas, OP, mantenimiento y Calidad: public/produccion-plan.js (compartido con la interfaz).
export {LINEAS_OP,HORIZONTE_DIAS} from '../public/produccion-plan.js';
export const PREFIJO_CUARENTENA='INSP-';
// Una OP nueva o adelantada no puede empezar antes de mañana (materiales y programación).
export const DIAS_MINIMOS_OP=1;
// Al priorizar, la OP se adelanta 2 días (a cualquier horario compatible de ese día).
export const DIAS_ADELANTO=2;
const f10=v=>typeof v==='string'?v.slice(0,10):new Date(v).toISOString().slice(0,10);
const n=v=>Number(v)||0;
export const esCuarentena=p=>String(p?.id_plan||'').startsWith(PREFIJO_CUARENTENA);
// La entrega se ofrece un día después de que el producto queda disponible, en día hábil.
export const entregaDesde=disponible=>siguienteLaborable(sumarDias(f10(disponible),1));
// Disponible estimado de una OP: hora exacta (fin + recepción WMS + Calidad) o, si no tiene horario, su fecha.
export const disponibleDe=p=>p?.disponible_estimado||`${f10(p.fecha_disponibilidad)}T00:00:00`;
// Tamaño de una OP nueva: estándar si el faltante es menor; el faltante si cabe en la máxima; si no, OP máxima.
export function tamanoOP(producto,faltante){const c=LINEAS_OP_[producto];return faltante<=c.std?c.std:Math.min(faltante,c.max);}
const LINEAS_OP_=LINEAS;
// Horario de una OP a partir de un día, sin pasar de `hasta` (exclusivo). Busca días siguientes si ese no tiene hueco.
function horarioDesde(producto,cajas,dia,ops,hasta,excluir=null){
  for(let d=dia;!hasta||d<hasta;d=sumarDias(d,1)){
    const h=horarioEnDia(producto,cajas,d,ops,{excluir});if(h)return h;
    if(d>sumarDias(dia,30))return null;
  }
  return null;
}
const conEntrega=t=>({...t,fecha_produccion:t.fecha||t.inicio.slice(0,10),fecha_disponibilidad:t.disponible.slice(0,10),entrega:entregaDesde(t.disponible)});

// Fuentes de abastecimiento de un producto, en orden de prioridad.
// d = {disponibles, planes:[{id_plan,cajas,libres,fecha_produccion,fecha_disponibilidad,inicio,fin,disponible_estimado}]}
export function fuentesProducto(producto,cantidad,d,hoy){
  const fuentes=[];
  const manana=sumarDias(hoy,DIAS_MINIMOS_OP),fin=sumarDias(hoy,HORIZONTE_DIAS);
  const stock=n(d?.disponibles);
  if(stock>0)fuentes.push({tipo:'STOCK',id_producto:producto,cajas:stock,entrega:fechaPrimeraEntrega(hoy)});
  const planes=(d?.planes||[]).map(p=>({...p,id_producto:p.id_producto||producto}));
  for(const p of planes.filter(esCuarentena).sort((a,b)=>disponibleDe(a).localeCompare(disponibleDe(b))))
    if(n(p.libres)>0)fuentes.push({tipo:'CUARENTENA',id_producto:producto,id_plan:p.id_plan,cajas:n(p.libres),disponible:disponibleDe(p),entrega:entregaDesde(disponibleDe(p))});
  const ops=planes.filter(p=>!esCuarentena(p)).sort((a,b)=>disponibleDe(a).localeCompare(disponibleDe(b)));
  for(const p of ops){
    if(n(p.libres)<=0)continue;
    const fuente={tipo:'OP',id_producto:producto,id_plan:p.id_plan,referencia:p.referencia_pp_pi||p.id_plan,cajas:n(p.libres),
      produccion:p.inicio||f10(p.fecha_produccion),disponible:disponibleDe(p),entrega:entregaDesde(disponibleDe(p))};
    // Priorización: solo una OP no reservada para otros pedidos se adelanta 2 días (así no afecta a otros clientes).
    if(n(p.libres)===n(p.cajas)&&p.inicio){
      const orig=f10(p.inicio),dia=[sumarDias(orig,-DIAS_ADELANTO),manana].sort().at(-1);
      if(dia<orig){const h=horarioDesde(producto,p.cajas,dia,planes,orig,p.id_plan);if(h)fuente.adelanto=conEntrega(h);}
    }
    fuentes.push(fuente);
  }
  // Faltante: OP nueva el día siguiente a la última OP del producto. Si la última ya es del último día del horizonte,
  // esa misma OP aumenta su cantidad (al priorizar, se adelanta 2 días).
  let faltante=Math.max(0,n(cantidad)-fuentes.reduce((a,x)=>a+x.cajas,0));
  const programadas=[...planes];let ultima=ops.filter(p=>p.inicio).sort((a,b)=>String(a.inicio).localeCompare(String(b.inicio))).at(-1)||null;
  let dia=ultima?sumarDias(f10(ultima.inicio),1):manana;if(dia<manana)dia=manana;
  let k=0;
  while(faltante>0&&k++<20){
    if(ultima&&dia>fin){
      // Se amplía la última OP del producto con todo lo que falta.
      const total=n(ultima.cajas)+faltante,t=tiemposOP(producto,total,ultima.inicio),orig=f10(ultima.inicio);
      const fuente={tipo:'OP_AMPLIADA',id_producto:producto,id_plan:ultima.id_plan,referencia:ultima.referencia_pp_pi||ultima.id_plan,cajas:faltante,
        produccion:t.inicio,disponible:t.disponible,entrega:entregaDesde(t.disponible),ampliacion:{id_plan:ultima.id_plan,cajas_totales:total,...conEntrega({...t,fecha:orig})}};
      const da=[sumarDias(orig,-DIAS_ADELANTO),manana].sort().at(-1);
      if(da<orig){const h=horarioDesde(producto,total,da,programadas,orig,ultima.id_plan);if(h)fuente.adelanto=conEntrega(h);}
      fuentes.push(fuente);faltante=0;break;
    }
    const tam=tamanoOP(producto,faltante);
    const h=horarioDesde(producto,tam,dia,programadas,ultima?sumarDias(fin,1):null);
    if(!h){dia=sumarDias(fin,1);if(!ultima)break;continue;}
    const usa=Math.min(faltante,tam),clave=`NUEVA-${producto}-${h.inicio}`;
    const fuente={tipo:'OP_NUEVA',id_producto:producto,cajas:usa,produccion:h.inicio,disponible:h.disponible,entrega:entregaDesde(h.disponible),
      op_nueva:{clave,cajas:tam,...conEntrega(h)}};
    const da=[sumarDias(h.fecha,-DIAS_ADELANTO),manana].sort().at(-1);
    if(da<h.fecha){const a=horarioDesde(producto,tam,da,programadas,h.fecha);if(a)fuente.adelanto=conEntrega(a);}
    fuentes.push(fuente);
    const nueva={id_plan:clave,id_producto:producto,cajas:tam,inicio:h.inicio,fin:h.fin,fecha_produccion:h.fecha};
    programadas.push(nueva);ultima=nueva;faltante-=usa;dia=sumarDias(h.fecha,1);
  }
  return fuentes;
}

const entregaDe=(f,adelantar)=>adelantar&&f.adelanto?f.adelanto.entrega:f.entrega;

// Reparte una cantidad entre las fuentes por prioridad. Devuelve piezas con su fecha mínima de entrega.
export function asignarPorPrioridad(fuentes,cantidad,{adelantar=false}={}){
  let resto=n(cantidad);const piezas=[];
  for(const f of fuentes){
    if(resto<=0)break;
    const c=Math.min(resto,f.cajas);if(c<=0)continue;
    piezas.push({...f,cajas:c,entrega:entregaDe(f,adelantar),usa_adelanto:!!(adelantar&&f.adelanto)});resto-=c;
  }
  return {piezas,sin_cobertura:resto};
}

// Asigna una parte (cantidad en una fecha) a las fuentes que llegan a tiempo, en orden de prioridad.
// `restantes` se consume entre partes. Devuelve las piezas con origen ERP o lanza el faltante.
export function asignarParte(restantes,producto,cajas,fecha){
  let resto=n(cajas);const piezas=[];
  for(const f of restantes){
    if(resto<=0)break;
    if(f.id_producto!==producto||f.cajas<=0)continue;
    let usaAdelanto=false;
    if(f.entrega>fecha){
      if(f.adelanto&&f.adelanto.entrega<=fecha)usaAdelanto=true;else continue;
    }
    const c=Math.min(resto,f.cajas);
    const pieza={cajas:c,fecha,origen:f.tipo==='STOCK'?'STOCK':'PRODUCCION'};
    if(f.tipo!=='STOCK'){pieza.condicional=true;pieza.fuente=f.tipo;}
    if(f.id_plan)pieza.id_plan=f.id_plan;
    if(f.tipo==='OP_NUEVA')pieza.op_nueva=f.op_nueva;
    if(f.tipo==='OP_AMPLIADA')pieza.ampliacion={id_plan:f.ampliacion.id_plan,cajas:c};
    if(usaAdelanto)pieza.adelanto={fecha_produccion:f.adelanto.fecha_produccion,inicio:f.adelanto.inicio,fin:f.adelanto.fin,recepcion_fin:f.adelanto.recepcion_fin,disponible:f.adelanto.disponible,fecha_disponibilidad:f.adelanto.fecha_disponibilidad};
    piezas.push(pieza);f.cajas-=c;resto-=c;
  }
  return {piezas,faltan:resto};
}

// ---------- Escalera de ofertas ----------
// items = [{id_producto,cantidad,fuentes}] ; F = fecha que pide el cliente.
function porFecha(piezas){
  const m=new Map();
  for(const p of piezas){const k=p.entrega;if(!m.has(k))m.set(k,[]);m.get(k).push(p);}
  return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
}
const partes=(piezas,fecha)=>{
  const m=new Map();
  for(const p of piezas)m.set(p.id_producto,(m.get(p.id_producto)||0)+p.cajas);
  return [...m.entries()].map(([id_producto,cajas])=>({id_producto,cajas,fecha}));
};
export function analizar(items,F,{adelantar=false}={}){
  const todas=[];let sinCobertura=0;
  for(const it of items){
    const r=asignarPorPrioridad(it.fuentes,it.cantidad,{adelantar});
    todas.push(...r.piezas.map(p=>({...p,id_producto:it.id_producto})));sinCobertura+=r.sin_cobertura;
  }
  const listas=todas.filter(p=>p.entrega<=F),resto=todas.filter(p=>p.entrega>F);
  const fechasResto=porFecha(resto).map(([f])=>f);
  return {listas,resto,todas,sin_cobertura:sinCobertura,ultima:fechasResto.at(-1)||null,fechas_resto:fechasResto};
}

// Niveles: 1) F + todo el resto junto (menos transporte); 2) igual, adelantando OP libres;
// 3) tres fechas: F + lo intermedio + el resto desde la última fecha (el cliente puede elegir otra posterior);
// 4) cada tramo en su propia fecha (casi nunca).
export function escalera(items,F,nivel=1){
  const base=analizar(items,F);
  if(base.sin_cobertura>0)return {nivel,sin_cobertura:base.sin_cobertura};
  const total=base.todas.reduce((a,p)=>a+p.cajas,0);
  const nListas=base.listas.reduce((a,p)=>a+p.cajas,0);
  if(!base.resto.length)return {nivel:0,completo:true,partes:partes(base.listas,F),fechas:[F],total,listas:nListas,piezas:base.todas,motivo:'todo disponible'};
  const adel=analizar(items,F,{adelantar:true});
  const mejora=adel.ultima&&adel.ultima<base.ultima;
  let n_=nivel;
  if(n_===2&&!mejora)n_=3;
  const cfg=n_===1?base:adel;
  if(n_<=2){
    const T=cfg.ultima;
    const opcion=nListas?[...partes(cfg.listas,F),...partes(cfg.resto,T)]:partes(cfg.todas,T);
    return {nivel:n_,partes:opcion,fechas:nListas?[F,T]:[T],F,T,total,listas:nListas,piezas:cfg.todas,adelanto:n_===2,
      alternativas:{solo_F:nListas?{cantidades:partes(cfg.listas,F),fecha:F}:null,todo:{fecha:T}}};
  }
  // Nivel 3 y 4 usan el plan con adelanto si mejora la fecha final.
  const fechas=cfg.fechas_resto;
  if(n_===3||fechas.length<=2){
    const Tmid=fechas[0],T=cfg.ultima;
    if(fechas.length<2){
      // Solo hay un tramo después de F: no existe una fecha intermedia.
      return {nivel:3,sin_intermedia:true,partes:[...partes(cfg.listas,F),...partes(cfg.resto,T)],fechas:[F,T].filter(Boolean),F,T,total,listas:nListas,piezas:cfg.todas,adelanto:mejora};
    }
    const mid=cfg.resto.filter(p=>p.entrega===Tmid),rest=cfg.resto.filter(p=>p.entrega!==Tmid);
    return {nivel:3,partes:[...partes(cfg.listas,F),...partes(mid,Tmid),...partes(rest,T)],fechas:[F,Tmid,T].filter((x,i)=>i||nListas),F,Tmid,T,total,listas:nListas,piezas:cfg.todas,adelanto:mejora,
      alternativas:{solo_dos:{cantidades:[...partes(cfg.listas,F),...partes(mid,Tmid)]},resto_desde:T}};
  }
  const grupos=porFecha(cfg.resto);
  return {nivel:4,partes:[...partes(cfg.listas,F),...grupos.flatMap(([f,ps])=>partes(ps,f))],fechas:[F,...grupos.map(([f])=>f)],F,total,listas:nListas,piezas:cfg.todas,adelanto:mejora};
}
