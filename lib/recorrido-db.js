// Repositorio PostgreSQL del recorrido posterior al pedido (las tablas se crean con sql/06). Capa delgada: sin reglas de negocio.
// Las fechas se leen como texto (::text) para que no cambien de día por la zona horaria; los numeric se devuelven como Number.
import {loteDeProduccion} from './lotes-produccion.js';
import {db} from './db.js';
import {falla} from './http.js';
import {liberarLoteTx} from './wms.js';
import {doc} from '../public/wms-modelo.js';
import {ahoraLima} from '../public/produccion-plan.js';
import {relojActual} from './reloj-ctx.js';
// Tablas del recorrido que guardan la hora simulada de cada registro (para ver el pasado sin lo posterior).
export const TABLAS_SIM=['promesas_entrega','preparaciones','solicitudes_cambio_entrega','guias_remision','recepciones','facturas','cuentas_por_cobrar','cobros','conciliaciones','bitacora_eventos','liberaciones_calidad'];

const COLS={
  promesas_entrega:'id,id_pedido,version,tipo,lineas,vigente,motivo,creado_en',
  preparaciones:'id,id_pedido,lineas,registrada_por,creado_en',
  solicitudes_cambio_entrega:'id,id_pedido,propuesta,motivo,estado,aceptada_cliente,comentario,responsable,creado_en,decidido_en',
  guias_remision:'id,id_pedido,numero,fecha::text AS fecha,lineas,estado,transporte,creado_en',
  recepciones:'id,id_pedido,id_guia,fecha::text AS fecha,lineas,constancia,creado_en',
  facturas:'id,id_pedido,numero,fecha::text AS fecha,lineas,subtotal,igv,total,estado,creado_en',
  cuentas_por_cobrar:'id,id_pedido,id_factura,monto,vencimiento::text AS vencimiento,saldo,estado,creado_en',
  cobros:'id,id_pedido,id_cxc,monto,fecha::text AS fecha,medio,creado_en',
  conciliaciones:'id,id_pedido,estado,detalle,creado_en',
  bitacora_eventos:'id,id_pedido,agente,rol,actor,accion,detalle,fecha_sim::text AS fecha_sim,creado_en',
  liberaciones_calidad:'id,id_pedido,id_plan,id_producto,cajas,fecha::text AS fecha,responsable,creado_en'
};
const NUMERICAS=['subtotal','igv','total','monto','saldo'];
const COLUMNA=/^[a-z_]+$/;
const tabla=t=>{if(!Object.hasOwn(COLS,t))throw new Error('Tabla no permitida.');return t;};
const esJson=v=>v!==null&&typeof v==='object'&&!(v instanceof Date);
function normalizar(fila){
  if(!fila)return fila;
  const f={...fila};
  for(const k of NUMERICAS)if(f[k]!==undefined&&f[k]!==null)f[k]=Number(f[k]);
  for(const k of Object.keys(f))if(f[k] instanceof Date)f[k]=f[k].toISOString();
  return f;
}

export function repoPg(cn,{bloquear=true}={}){
  const q=async(sql,vals=[])=>(await cn.query(sql,vals)).rows;
  const columnasSim=new Map();
  const tieneAhoraSim=async t=>{if(!columnasSim.has(t))columnasSim.set(t,(await q(`SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND column_name='ahora_sim'`,[t])).length>0);return columnasSim.get(t);};
  return {
    async pedido(id){
      const [p]=await q(`SELECT p.id_pedido,p.id_cotizacion,p.id_cliente,p.estado,p.total,p.entregas,p.forma_pago,c.plazo_credito_dias,z.porcentaje_anticipo,
        (SELECT SUM(monto) FROM pagos WHERE id_pedido=p.id_pedido AND tipo LIKE 'ANTICIPO_%') AS monto_anticipo,
        (SELECT SUM(monto) FROM pagos WHERE id_pedido=p.id_pedido AND tipo='ABONO_EXCEDENTE') AS abono_excedente
        FROM pedidos p JOIN clientes c ON c.id_cliente=p.id_cliente JOIN cotizaciones z ON z.id_cotizacion=p.id_cotizacion WHERE p.id_pedido=$1 ${bloquear?'FOR UPDATE OF p':''}`,[id]);
      if(!p)return null;
      const lineas=(await q(`SELECT d.id_producto,d.cantidad AS cajas,d.precio_unitario,d.descuento_pct FROM cotizacion_detalle d WHERE d.id_cotizacion=$1 ORDER BY d.id_detalle`,[p.id_cotizacion]))
        .map(l=>({id_producto:l.id_producto,cajas:Number(l.cajas),precio_unitario:Number(l.precio_unitario),descuento_pct:Number(l.descuento_pct)}));
      // Datos del cliente y de la dirección de entrega: salen en la guía de remisión y en la factura.
      const [cl]=await q(`SELECT c.razon_social,c.ruc,(SELECT k.nombre FROM contactos_cliente k WHERE k.id_cliente=c.id_cliente ORDER BY k.principal DESC NULLS LAST LIMIT 1) AS contacto,c.plazo_credito_dias,d.direccion,d.distrito,to_jsonb(d)->>'lat' AS lat,to_jsonb(d)->>'lng' AS lng,
        to_jsonb(z)->>'ventana_desde' AS ventana_desde,to_jsonb(z)->>'ventana_hasta' AS ventana_hasta FROM clientes c
        LEFT JOIN cotizaciones z ON z.id_cotizacion=$2 LEFT JOIN direcciones_entrega d ON d.id_direccion=z.id_direccion WHERE c.id_cliente=$1`,[p.id_cliente,p.id_cotizacion]);
      return {...p,total:Number(p.total),plazo_credito_dias:Number(p.plazo_credito_dias||0),entregas:p.entregas||[],lineas,cliente:cl||null};
    },
    async datos(id){
      // Modo histórico: se ocultan los registros con hora simulada posterior a la consultada; la guía vuelve a su estado de entonces.
      const r=relojActual(),corte=r?.historico?r.ahora:null;
      const leer=async t=>{
        let filas=(await q(`SELECT ${COLS[tabla(t)]},to_jsonb(${t})->>'ahora_sim' AS ahora_sim${t==='guias_remision'?`,to_jsonb(${t})->'estados_sim' AS estados_sim`:''} FROM ${t} WHERE id_pedido=$1 ORDER BY creado_en,id`,[id])).map(normalizar);
        if(corte){
          filas=filas.filter(f=>!f.ahora_sim||f.ahora_sim<=corte);
          if(t==='guias_remision')filas=filas.map(g=>{const h=Object.entries(g.estados_sim||{}).filter(([,a])=>a<=corte).sort((x,y)=>x[1].localeCompare(y[1]));return {...g,estado:h.length?h.at(-1)[0]:(g.estados_sim?'EMITIDA':g.estado)};});
        }
        return filas;
      };
      const [promesas,preparaciones,solicitudes,guias,recepciones,facturas,cxc,cobros,conciliaciones,bitacora,liberaciones]=await Promise.all([
        leer('promesas_entrega'),leer('preparaciones'),leer('solicitudes_cambio_entrega'),leer('guias_remision'),leer('recepciones'),
        leer('facturas'),leer('cuentas_por_cobrar'),leer('cobros'),leer('conciliaciones'),leer('bitacora_eventos'),leer('liberaciones_calidad')]);
      promesas.sort((a,b)=>a.version-b.version);
      return {promesas,preparaciones,solicitudes,guias,recepciones,facturas,cxc,cobros,conciliaciones,bitacora,liberaciones};
    },
    async insertar(t,fila){
      const rs=relojActual();
      if(rs?.ahora&&TABLAS_SIM.includes(t)&&!('ahora_sim' in fila)&&await tieneAhoraSim(t))fila={...fila,ahora_sim:rs.ahora};
      const cols=Object.keys(fila);
      if(!cols.every(c=>COLUMNA.test(c)))throw new Error('Columna no permitida.');
      const ph=cols.map((c,i)=>esJson(fila[c])?`$${i+1}::jsonb`:`$${i+1}`);
      const vals=cols.map(c=>esJson(fila[c])?JSON.stringify(fila[c]):fila[c]);
      const reloj=t==='bitacora_eventos'&&!cols.includes('creado_en');
      const [r]=await q(`INSERT INTO ${tabla(t)}(${cols.join(',')}${reloj?',creado_en':''}) VALUES (${ph.join(',')}${reloj?',clock_timestamp()':''}) RETURNING ${COLS[t]}`,vals);
      return normalizar(r);
    },
    async actualizar(t,id,cambios){
      const cols=Object.keys(cambios);
      if(!cols.length||!cols.every(c=>COLUMNA.test(c)))throw new Error('Columna no permitida.');
      const set=cols.map((c,i)=>esJson(cambios[c])?`${c}=$${i+1}::jsonb`:`${c}=$${i+1}`);
      const vals=cols.map(c=>esJson(cambios[c])?JSON.stringify(cambios[c]):cambios[c]);
      const rs=relojActual();
      // La guía recuerda a qué hora simulada cambió de estado (EMITIDA → DESPACHADA → ENTREGADA).
      if(t==='guias_remision'&&cambios.estado&&rs?.ahora&&await tieneAhoraSim(t)){
        set.push(`estados_sim=COALESCE(estados_sim,'{}'::jsonb)||jsonb_build_object($${cols.length+2}::text,$${cols.length+3}::text)`);
        const [r]=await q(`UPDATE ${tabla(t)} SET ${set.join(',')} WHERE id=$${cols.length+1} RETURNING ${COLS[t]}`,[...vals,id,cambios.estado,rs.ahora]);return normalizar(r);}
      const [r]=await q(`UPDATE ${tabla(t)} SET ${set.join(',')} WHERE id=$${cols.length+1} RETURNING ${COLS[t]}`,[...vals,id]);
      return normalizar(r);
    },
    async direccion(id){const [r]=await q(`SELECT direccion,distrito,to_jsonb(d)->>'lat' AS lat,to_jsonb(d)->>'lng' AS lng FROM direcciones_entrega d WHERE id_direccion=$1`,[id]);return r||null;},
    async setEstadoPedido(id,estado){await q('UPDATE pedidos SET estado=$2 WHERE id_pedido=$1',[id,estado]);},
    // Stock físico reservado al pedido que SIGUE liberado por Calidad y vigente a la fecha de la simulación (un lote bloqueado o vencido no cuenta).
    async reservadoStock(id,hoy){
      return (await q(`SELECT l.id_producto,SUM(r.cajas)::int AS cajas FROM reservas_stock r JOIN stock_lotes l ON l.id_lote=r.id_lote WHERE r.id_pedido=$1 AND l.calidad='LIBERADO' AND l.fecha_vencimiento>$2::date GROUP BY l.id_producto ORDER BY l.id_producto`,[id,hoy]))
        .map(r=>({id_producto:r.id_producto,cajas:Number(r.cajas)}));
    },
    // Lo despachado sale del inventario: primero del stock reservado al pedido (lote por lote) y, si hace falta, de la producción asignada.
    // Mismo criterio que reservadoStock: solo cuentan lotes que SIGUEN liberados por Calidad y vigentes en la fecha, y solo la producción
    // ya LIBERADA por Calidad. Si el inventario no alcanza se aborta (la transacción se revierte): nunca se descuenta lo que no existe.
    // La reserva se libera en la misma cantidad, así el stock libre de otros pedidos no cambia.
    async descontarStock(id,lineas,fecha){
      for(const l of lineas){
        let resto=Number(l.cajas);
        const reservas=await q(`SELECT r.id_reserva,r.id_lote,r.cajas FROM reservas_stock r JOIN stock_lotes s ON s.id_lote=r.id_lote
          WHERE r.id_pedido=$1 AND s.id_producto=$2 AND s.calidad='LIBERADO' AND s.fecha_vencimiento>$3::date ORDER BY s.fecha_vencimiento,r.id_reserva FOR UPDATE OF r,s`,[id,l.id_producto,fecha]);
        for(const r of reservas){
          if(resto<=0)break;
          const n=Math.min(resto,Number(r.cajas));
          // Salida: descuenta el lote y deja la GRE en su trazabilidad (lote agotado → DESPACHADO).
          await q(`UPDATE stock_lotes SET cajas=cajas-$2,actualizado_en=now(),documentos=COALESCE(documentos,'[]'::jsonb)||$3::jsonb,
            estado_wms=CASE WHEN estado_wms IS NULL THEN NULL WHEN cajas-$2<=0 THEN 'DESPACHADO' ELSE estado_wms END WHERE id_lote=$1`,
            [r.id_lote,n,JSON.stringify([doc('GRE',id,`${fecha}T${ahoraLima().slice(11)}`,'Pedro Salazar (OP-WMS-DES)',{cajas:n,salida:true})])]);
          if(n===Number(r.cajas))await q('DELETE FROM reservas_stock WHERE id_reserva=$1',[r.id_reserva]);
          else await q('UPDATE reservas_stock SET cajas=cajas-$2 WHERE id_reserva=$1',[r.id_reserva,n]);
          resto-=n;
        }
        if(resto>0){
          const asignadas=await q(`SELECT a.id_asignacion,a.id_plan,a.cajas FROM asignaciones_produccion a JOIN plan_produccion p ON p.id_plan=a.id_plan
            WHERE a.id_pedido=$1 AND p.id_producto=$2 AND a.estado='LIBERADA' ORDER BY a.id_asignacion FOR UPDATE OF a`,[id,l.id_producto]);
          for(const a of asignadas){
            if(resto<=0)break;
            const n=Math.min(resto,Number(a.cajas));
            await q('UPDATE plan_produccion SET cajas=cajas-$2 WHERE id_plan=$1',[a.id_plan,n]);
            if(n===Number(a.cajas))await q('DELETE FROM asignaciones_produccion WHERE id_asignacion=$1',[a.id_asignacion]);
            else await q('UPDATE asignaciones_produccion SET cajas=cajas-$2 WHERE id_asignacion=$1',[a.id_asignacion,n]);
            resto-=n;
          }
        }
        if(resto>0)falla(`Inventario insuficiente de ${l.id_producto}: faltan ${resto} cajas de stock liberado o de producción liberada por Calidad.`,409);
      }
    },
    // Deuda vigente del cliente (crédito comprometido): baja cuando se cobra.
    async ajustarDeuda(idCliente,monto){
      await q('UPDATE clientes SET deuda_vigente=GREATEST(0,deuda_vigente+$2) WHERE id_cliente=$1',[idCliente,monto]);
    },
    // Lotes de stock asignados al pedido (de dónde sale cada caja en el picking), con su almacén y estado de calidad.
    async lotesInventario(id){
      return (await q(`SELECT s.id_lote,s.id_producto,s.almacen,s.calidad,s.fecha_vencimiento::text AS fecha_vencimiento,s.cajas,to_jsonb(s)->>'posicion' AS posicion,
        COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=s.id_lote),0)::int AS reservadas,
        COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=s.id_lote AND r.id_pedido=$1),0)::int AS pedido_reservadas
        FROM stock_lotes s WHERE s.id_producto NOT LIKE 'PRD-OTR-%' ORDER BY s.id_producto,s.fecha_vencimiento,s.id_lote`,[id])).map(r=>({...r,cajas:Number(r.cajas),reservadas:Number(r.reservadas),pedido_reservadas:Number(r.pedido_reservadas)}));
    },
    async lotesReservados(id){
      return (await q(`SELECT s.id_lote,s.id_producto,s.almacen,s.calidad,s.fecha_vencimiento::text AS fecha_vencimiento,r.cajas,to_jsonb(s)->>'posicion' AS posicion FROM reservas_stock r
        JOIN stock_lotes s ON s.id_lote=r.id_lote WHERE r.id_pedido=$1 ORDER BY s.id_producto,s.fecha_vencimiento,s.id_lote`,[id]))
        .map(r=>({id_lote:r.id_lote,id_producto:r.id_producto,almacen:r.almacen,calidad:r.calidad,fecha_vencimiento:r.fecha_vencimiento,cajas:Number(r.cajas),posicion:r.posicion||null}));
    },
    // Alternativas de lectura: excluye lotes ya reservados al pedido y descuenta reservas de otros.
    async lotesAlternativos(id,producto,hoy){
      return (await q(`SELECT s.id_lote,s.almacen,s.fecha_vencimiento::text AS fecha_vencimiento,to_jsonb(s)->>'posicion' AS posicion,
          (s.cajas-COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=s.id_lote),0))::int AS libres
        FROM stock_lotes s WHERE s.id_producto=$2 AND s.calidad='LIBERADO' AND s.fecha_vencimiento>$3::date
        AND NOT EXISTS(SELECT 1 FROM reservas_stock r WHERE r.id_pedido=$1 AND r.id_lote=s.id_lote)
        ORDER BY s.fecha_vencimiento,s.id_lote`,[id,producto,hoy])).filter(l=>Number(l.libres)>0);
    },
    // Cajas que dependen de producción (orden asignada) y el día en que quedan disponibles.
    // estado: CONDICIONAL (pendiente de Calidad) o LIBERADA (Calidad la liberó y ya puede prepararse y despacharse).
    async produccionAsignada(id){
      return (await q(`SELECT a.id_asignacion,a.id_plan,pl.id_producto,a.cajas,a.estado,pl.fecha_disponibilidad::text AS fecha_disponibilidad
          FROM asignaciones_produccion a JOIN plan_produccion pl ON pl.id_plan=a.id_plan WHERE a.id_pedido=$1 ORDER BY a.id_asignacion`,[id]))
        .map(r=>({id_asignacion:r.id_asignacion,id_plan:r.id_plan,id_producto:r.id_producto,cajas:Number(r.cajas),estado:r.estado,fecha_disponibilidad:r.fecha_disponibilidad}));
    },
    // Calidad (QM) libera las asignaciones de producción indicadas; no cambia ninguna otra tabla comercial.
    // Tras la conformidad de Calidad, transforma la asignación en un lote físico reservado.
    // La cantidad pendiente del plan y su asignación desaparecen juntas: no se vuelve a ofrecer ni a contar.
    async incorporarProduccion(id,p,fecha){
      const [a]=await q(`SELECT a.id_asignacion,a.id_plan,a.cajas,a.estado,p.id_producto,p.cajas AS plan_cajas
        FROM asignaciones_produccion a JOIN plan_produccion p ON p.id_plan=a.id_plan
        WHERE a.id_pedido=$1 AND a.id_asignacion=$2 FOR UPDATE OF a,p`,[id,p.id_asignacion]);
      if(!a||a.estado!=='LIBERADA'||Number(a.plan_cajas)<Number(a.cajas))falla('La asignación no puede incorporarse; revisa Calidad e inventario.',409);
      // WMS: si la OP ya tiene su lote físico en almacén (TRP), Calidad libera ESE lote y la asignación se reserva en él.
      const [pl]=await q(`SELECT to_jsonb(p)->>'lote' AS lote FROM plan_produccion p WHERE id_plan=$1`,[a.id_plan]);
      const idWms=String(a.id_plan).startsWith('INSP-')?String(a.id_plan).slice(5):pl?.lote;
      const [wl]=idWms?await q(`SELECT id_lote,calidad,cajas,to_jsonb(s)->>'estado_wms' AS estado_wms,
        COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=s.id_lote),0)::int AS reservadas FROM stock_lotes s WHERE id_lote=$1`,[idWms]):[];
      if(wl&&wl.estado_wms){
        if(wl.calidad==='BLOQUEADO')falla(`El lote ${idWms} fue rechazado por Calidad; la producción asignada debe reprogramarse.`,409);
        if(wl.calidad==='EN_INSPECCION')await liberarLoteTx(q,idWms,`${fecha}T${ahoraLima().slice(11)}`,{actor:'Calidad (QM) · panel del pedido',forzar:true,excluirPedido:id});
        const cajas=Number(a.cajas);
        const [lib]=await q(`SELECT cajas-COALESCE((SELECT SUM(r.cajas) FROM reservas_stock r WHERE r.id_lote=$1),0) AS libres FROM stock_lotes WHERE id_lote=$1`,[idWms]);
        if(Number(lib.libres)<cajas)falla(`El lote ${idWms} no tiene ${cajas} cajas libres para reservar.`,409);
        await q('INSERT INTO reservas_stock(id_pedido,id_lote,cajas) VALUES($1,$2,$3)',[id,idWms,cajas]);
        await q(`UPDATE stock_lotes SET estado_wms='RESERVADO' WHERE id_lote=$1`,[idWms]);
        await q('DELETE FROM asignaciones_produccion WHERE id_asignacion=$1 AND id_pedido=$2',[a.id_asignacion,id]);
        return {id_lote:idWms,id_plan:a.id_plan,id_asignacion:a.id_asignacion,id_producto:a.id_producto,cajas,fecha};
      }
      const l=loteDeProduccion(a),cajas=Number(a.cajas);
      await q(`INSERT INTO stock_lotes(id_lote,id_producto,almacen,cajas,calidad,fecha_vencimiento)
        VALUES($1,$2,$3,$4,'LIBERADO',$5::date+$6::int)`,[l.id_lote,l.id_producto,l.almacen,cajas,fecha,l.vida_dias]);
      await q('INSERT INTO reservas_stock(id_pedido,id_lote,cajas) VALUES($1,$2,$3)',[id,l.id_lote,cajas]);
      await q('UPDATE plan_produccion SET cajas=cajas-$2 WHERE id_plan=$1',[a.id_plan,cajas]);
      // Lote en cuarentena (orden INSP-<lote>): las cajas liberadas salen del lote en inspección; no se duplican existencias.
      if(String(a.id_plan).startsWith('INSP-'))await q(`UPDATE stock_lotes SET cajas=GREATEST(0,cajas-$2),actualizado_en=now() WHERE id_lote=$1 AND calidad='EN_INSPECCION'`,[String(a.id_plan).slice(5),cajas]);
      await q('DELETE FROM asignaciones_produccion WHERE id_asignacion=$1 AND id_pedido=$2',[a.id_asignacion,id]);
      return {id_lote:l.id_lote,id_plan:a.id_plan,id_asignacion:a.id_asignacion,id_producto:l.id_producto,cajas,fecha};
    },
    async liberarProduccion(id,ids){
      await q(`UPDATE asignaciones_produccion SET estado='LIBERADA' WHERE id_pedido=$1 AND id_asignacion=ANY($2::bigint[])`,[id,ids]);
    }
  };
}

// Cada acción es una sola transacción: o se registra todo (documento, estado y bitácora) o nada.
export async function conRepo(funcion,{lectura=false}={}){
  const cn=await db().connect();
  try{
    await cn.query('BEGIN');
    const r=await funcion(repoPg(cn,{bloquear:!lectura}));
    await cn.query('COMMIT');
    return r;
  }catch(e){try{await cn.query('ROLLBACK');}catch{}throw e;}
  finally{cn.release();}
}
