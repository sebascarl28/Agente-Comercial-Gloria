// Cuentas por pagar y proveedores sobre Abastecimiento. NO crea un segundo sistema de órdenes: las OC de insumos viven en abas_oc.
// Aquí viven: proveedores, facturas que EMITE el proveedor (con cotejo a tres vías), lotes de pago, casos de la Jefatura de Finanzas
// y parámetros FIN editables. Reglas puras en cxp-reglas.js. Cada registro guarda su hora simulada (*_sim): las lecturas
// filtran por el reloj de la simulación (modo histórico). Las tablas se crean al vuelo, como las de Abastecimiento: no hay SQL aparte.
import {falla} from './http.js';
import {INSUMOS,PROVEEDORES} from '../public/abas-modelo.js';
import {cotejarTresVias,armarLotePago,validarParametro,listarParametros,parametrosEfectivos,validarQuienDecide,rechazarDecisionIA,AGENTE_FINANZAS,JEFATURA_FINANZAS} from './cxp-reglas.js';

export {AGENTE_FINANZAS,JEFATURA_FINANZAS};
export const PROVEEDOR_SIMULADO='Proveedor (simulado)';
// Parámetros FIN que rigen cuentas por pagar (FIN-10 cotejo, FIN-11 pago, caja mínima). Los demás de cxp-reglas son de la segunda parte.
export const AP_CLAVES=['lote_pago_max','pago_ventana_dias','cotejo_tolerancia_cantidad','cotejo_tolerancia_precio_pct','caja_minima','caja_horizonte_dias','banco_tolerancia_dias','ajuste_bancario_max'];
const soles=c=>`S/ ${(c/100).toFixed(2)}`;
const dinero=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;

// La sesión viaja con la transacción: prepararAbas(q,sesion) la recuerda para poder pedir la caja de Finanzas.
const sesiones=new WeakMap(),pagadoEnTx=new WeakMap();
export const recordarSesion=(q,sc)=>sesiones.set(q,sc);
// Caja disponible: la calcula Finanzas (finanzasGenerales). finanzas.js registra aquí su lector (evita un import circular).
let lectorCaja=null;
export const registrarCaja=f=>{lectorCaja=f;};
export async function cajaDisponible(q,ahora){
  if(!lectorCaja)return null;
  const saldo=await lectorCaja(ahora,sesiones.get(q));
  // Lo ya pagado en esta misma transacción aún no lo ve la lectura de Finanzas (otra conexión): se descuenta aquí.
  return Number.isFinite(saldo)?dinero(saldo-(pagadoEnTx.get(q)||0)):null;
}

const preparados=new Set();
export async function prepararCxp(q,sc){
  if(preparados.has(sc))return;
  await q(`CREATE TABLE IF NOT EXISTS abas_proveedor(id text PRIMARY KEY,ruc text NOT NULL,razon_social text NOT NULL,cuenta text NOT NULL,cuenta_verificada boolean NOT NULL DEFAULT false,estado text NOT NULL DEFAULT 'ACTIVO',creado_sim text NOT NULL)`);
  await q(`ALTER TABLE abas_proveedor ADD COLUMN IF NOT EXISTS contacto text,ADD COLUMN IF NOT EXISTS correo text,ADD COLUMN IF NOT EXISTS telefono text,ADD COLUMN IF NOT EXISTS origen_alta text`);
  await q(`CREATE TABLE IF NOT EXISTS abas_prov_producto(id bigserial PRIMARY KEY,id_proveedor text NOT NULL,insumo text,precio_cent int NOT NULL,creado_sim text NOT NULL,activo boolean NOT NULL DEFAULT true,nombre text,unidad text,condicion text,retirado_sim text)`);
  await q(`ALTER TABLE abas_prov_producto ADD COLUMN IF NOT EXISTS insumo text,ADD COLUMN IF NOT EXISTS retirado_sim text,ALTER COLUMN nombre DROP NOT NULL,ALTER COLUMN unidad DROP NOT NULL,ALTER COLUMN condicion DROP NOT NULL`);
  await q(`CREATE TABLE IF NOT EXISTS abas_factura_prov(id bigserial PRIMARY KEY,id_oc text NOT NULL,id_proveedor text NOT NULL,numero text NOT NULL,cantidad int NOT NULL,precio_cent int NOT NULL,total_cent int NOT NULL,
    estado text NOT NULL,cotejo jsonb,reemplaza bigint,emitida_sim text NOT NULL,actor text NOT NULL)`);
  await q(`CREATE TABLE IF NOT EXISTS abas_lote(id text PRIMARY KEY,estado text NOT NULL,items jsonb NOT NULL,total_cent int NOT NULL,regla text,propuesto_por text NOT NULL,propuesto_sim text NOT NULL,aplicado_sim text)`);
  await q(`CREATE TABLE IF NOT EXISTS abas_caso(id text PRIMARY KEY,tipo text NOT NULL,ref text NOT NULL,monto_cent int NOT NULL DEFAULT 0,motivos jsonb NOT NULL DEFAULT '[]'::jsonb,estado text NOT NULL DEFAULT 'ABIERTO',
    escalado_por text NOT NULL,creado_sim text NOT NULL,decision text,nota text,decidido_por text,resuelto_sim text)`);
  await q(`CREATE TABLE IF NOT EXISTS abas_param(clave text PRIMARY KEY,valor jsonb NOT NULL,actor text NOT NULL,sim text NOT NULL)`);
  // Siembra: un proveedor por origen de INSUMOS (la leche llega por cisternas intragrupo y no entra al portal). Cuenta de demostración verificada
  // para que el flujo avance solo; el control se ve en lo que excede el tope o la caja, y al cambiar la cuenta de un proveedor.
  const origenes=[...new Set(Object.values(INSUMOS).map(i=>i.origen).filter(Boolean))];
  for(const [n,o] of origenes.entries()){
    const nombre=PROVEEDORES[o]?.nombre||o;
    await q(`INSERT INTO abas_proveedor(id,ruc,razon_social,cuenta,cuenta_verificada,creado_sim) VALUES($1,$2,$3,$4,true,'0000') ON CONFLICT (id) DO NOTHING`,
      [o,'2010000000'+(n+1),nombre,'002194000000000000'+String(10+n)]);
  }
  preparados.add(sc);
}

const siguiente=async(q,tabla,pref)=>`${pref}-${String((await q(`SELECT COUNT(*)::int AS n FROM ${tabla}`))[0].n+1).padStart(3,'0')}`;
export const idProveedorOC=o=>o.origen_id||INSUMOS[o.insumo]?.origen;
export async function parametrosFin(q){return (await parametros(q)).P;}
async function parametros(q){
  const aj=Object.fromEntries((await q('SELECT clave,valor FROM abas_param')).map(r=>[r.clave,r.valor]));
  return {aj,P:parametrosEfectivos(aj)};
}

// ---------- lectura (a la hora consultada) ----------
export async function leerCxp(q,ahora){
  const {aj}=await parametros(q);
  const provs=await q('SELECT * FROM abas_proveedor ORDER BY id');
  const ofertas=await ofertasVigentes(q,ahora);
  const facturas=(await q('SELECT * FROM abas_factura_prov WHERE emitida_sim<=$1 ORDER BY id',[ahora])).map(f=>({...f,id:Number(f.id)}));
  // Un caso resuelto después de la hora consultada se ve todavía abierto.
  const casos=(await q('SELECT * FROM abas_caso WHERE creado_sim<=$1 ORDER BY id',[ahora])).map(c=>c.resuelto_sim&&c.resuelto_sim>ahora?{...c,estado:'ABIERTO',decision:null,nota:null,decidido_por:null,resuelto_sim:null}:c);
  const lotes=(await q('SELECT * FROM abas_lote WHERE propuesto_sim<=$1 ORDER BY id',[ahora])).map(l=>l.aplicado_sim&&l.aplicado_sim>ahora?{...l,estado:'PROPUESTO',aplicado_sim:null}:l);
  return {
    proveedores:provs.filter(p=>!p.creado_sim||p.creado_sim<=ahora).map(p=>({id:p.id,ruc:p.ruc,razon_social:p.razon_social,cuenta:p.cuenta,cuenta_verificada:p.cuenta_verificada,estado:p.estado,contacto:p.contacto||null,correo:p.correo||null,telefono:p.telefono||null,alta:p.creado_sim==='0000'?null:p.creado_sim,
      catalogo:catalogoDe(p.id,ofertas)})),
    facturas,casos,lotes,parametros:listarParametros(aj).filter(p=>AP_CLAVES.includes(p.clave))
  };
}

// ---------- factura que emite el proveedor + cotejo a tres vías (OC · recepción · factura) ----------
// Devuelve {aprobada, factura, cotejo}. Si cuadra, quien llama registra la factura en abas_oc (misma actualización de siempre).
export async function cotejarFacturaProveedor(q,{o,a,ahora,actor}){
  if(o.factura)falla(`${o.id_oc} ya tiene la factura ${o.factura} aprobada.`);
  if(!['RECIBIDA','RECIBIDA_PARCIAL'].includes(a.estado_oc))falla(a.estado_oc==='EN_RECEPCION'?'Espera que termine la inspección de la recepción (45 min).':`${o.id_oc} no se puede facturar en estado ${a.estado_oc}.`);
  const numero=String(a.numero||'').trim().toUpperCase();if(!/^[A-Z0-9-]{3,30}$/.test(numero))falla('Indica el número de la factura (ej. F001-8820).');
  const cantidad=Number(a.cantidad),precio=Number(a.precio);
  if(!Number.isInteger(cantidad)||cantidad<=0)falla('La cantidad facturada debe ser un entero mayor que cero.');
  if(!Number.isFinite(precio)||precio<=0)falla('El precio unitario facturado debe ser mayor que cero.');
  const dup=await q(`SELECT 1 FROM abas_factura_prov WHERE numero=$1 AND estado NOT IN ('REEMPLAZADA','ANULADA') UNION ALL SELECT 1 FROM abas_oc WHERE factura=$1`,[numero]);
  if(dup.length)falla('Esa factura ya fue registrada.');
  let previa=null;
  if(a.reemplaza!==undefined&&a.reemplaza!==null&&a.reemplaza!==''){
    [previa]=await q(`SELECT * FROM abas_factura_prov WHERE id=$1 AND id_oc=$2 FOR UPDATE`,[Number(a.reemplaza),o.id_oc]);
    if(!previa||previa.estado!=='INCIDENCIA')falla('Solo se puede reemplazar una factura de esta orden que esté en incidencia.');
  }else{
    const [abierta]=await q(`SELECT numero FROM abas_factura_prov WHERE id_oc=$1 AND estado='INCIDENCIA'`,[o.id_oc]);
    if(abierta)falla(`${o.id_oc} tiene la factura ${abierta.numero} en incidencia: envía la corrección indicando que la reemplaza.`);
  }
  const {P}=await parametros(q);
  const precioOC=o.precio_cent/100;
  const cot=cotejarTresVias({oc:{precio_unitario:precioOC,cantidad:o.cantidad},recibido:o.conformes,factura:{cantidad,precio_unitario:precio}},P);
  // Su CxP siempre es «lo conforme × precio»: facturar menos que lo recibido conforme tampoco cuadra (no se paga a medias por la vía normal).
  const falta=o.conformes-cantidad;
  if(falta>P.cotejo_tolerancia_cantidad)cot.diferencias.push({tipo:'CANTIDAD_MENOR_A_LA_RECEPCION',cantidad:falta,importe:dinero(falta*precioOC),detalle:`${cantidad} facturadas frente a ${o.conformes} recibidas conformes`});
  const aprobada=cot.diferencias.length===0;
  const base=Math.round(precio*cantidad*100),total_cent=INSUMOS[o.insumo].igv===false?base:base+Math.round(base*0.18);
  const [f]=await q(`INSERT INTO abas_factura_prov(id_oc,id_proveedor,numero,cantidad,precio_cent,total_cent,estado,cotejo,reemplaza,emitida_sim,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING id`,
    [o.id_oc,idProveedorOC(o),numero,cantidad,Math.round(precio*100),total_cent,aprobada?'APROBADA':'INCIDENCIA',JSON.stringify({...cot,resultado:aprobada?'APROBADA':'INCIDENCIA'}),previa?previa.id:null,ahora,actor]);
  if(previa){
    await q(`UPDATE abas_factura_prov SET estado='REEMPLAZADA' WHERE id=$1`,[previa.id]);
    await q(`UPDATE abas_caso SET estado='CERRADO',decision='REEMPLAZADA',nota=$2,decidido_por='Proveedor',resuelto_sim=$3 WHERE tipo='FACTURA_INCIDENCIA' AND ref=$1 AND estado='ABIERTO'`,[o.id_oc,`El proveedor envió ${numero}`,ahora]);
  }
  let caso=null;
  if(!aprobada)caso=await abrirCaso(q,{tipo:'FACTURA_INCIDENCIA',ref:o.id_oc,monto_cent:Math.round(Math.abs(cot.importe_diferencia||0)*100),motivos:cot.diferencias.map(d=>d.detalle),escalado_por:AGENTE_FINANZAS,ahora});
  return {aprobada,numero,cotejo:cot,id_factura:Number(f.id),caso};
}

async function abrirCaso(q,{tipo,ref,monto_cent,motivos,escalado_por,ahora}){
  const [ya]=await q(`SELECT id FROM abas_caso WHERE tipo=$1 AND ref=$2 AND estado='ABIERTO'`,[tipo,ref]);if(ya)return ya.id;
  const id=await siguiente(q,'abas_caso','CASO-FIN');
  await q(`INSERT INTO abas_caso(id,tipo,ref,monto_cent,motivos,escalado_por,creado_sim) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7)`,[id,tipo,ref,monto_cent,JSON.stringify(motivos),escalado_por,ahora]);
  return id;
}
export const tieneCasoPago=async(q,ref)=>(await q(`SELECT 1 FROM abas_caso WHERE tipo='PAGO_ESCALADO' AND ref=$1`,[ref])).length>0;

// ---------- lote de pago (FIN-11): el agente autoriza dentro de sus topes; lo que los excede escala a la Jefatura ----------
// cuentas = cuentasPorPagar(...) de Abastecimiento; ids restringe el lote a esas cuentas (pago puntual o proceso automático).
export async function proponerLote(q,{cuentas,ocs,ahora,ids=null,intragrupo=c=>c.tipo==='cis'}){
  const {P}=await parametros(q);
  const caja=await cajaDisponible(q,ahora);
  const abiertos=new Set((await q(`SELECT ref FROM abas_caso WHERE tipo='PAGO_ESCALADO' AND estado='ABIERTO'`)).map(r=>r.ref));
  const hoy=String(ahora).slice(0,10);
  const provs=[...(await q('SELECT id,estado,cuenta_verificada FROM abas_proveedor')),{id:'CAL',estado:'ACTIVO',cuenta_verificada:true}];
  const idDe=c=>c.tipo==='cis'?'CAL':idProveedorOC(ocs.find(o=>o.id_oc===c.ref)||{});
  const elegibles=cuentas.filter(c=>c.saldo_cent>0&&(!ids||ids.includes(c.id))&&!abiertos.has(c.id))
    .map(c=>({c,id_proveedor:idDe(c)}));
  const mapa=g=>g.map(({c,id_proveedor})=>({id:c.id,id_proveedor,numero:c.id,saldo:c.saldo_cent/100,vencimiento:c.vencimiento||hoy,tipo:c.tipo}));
  // Con ids explícitos se paga ahora (sin esperar la ventana). Las liquidaciones intragrupo de leche (CAL) quedan exentas del tope del lote.
  const Pn=ids?{...P,pago_ventana_dias:36500}:P;
  const a=armarLotePago({cuentas:mapa(elegibles.filter(x=>!intragrupo(x.c))),proveedores:provs,hoy,caja_disponible:caja},Pn);
  const b=armarLotePago({cuentas:mapa(elegibles.filter(x=>intragrupo(x.c))),proveedores:provs,hoy,caja_disponible:caja===null?null:dinero(caja-a.total_autorizar)},{...Pn,lote_pago_max:Number.MAX_SAFE_INTEGER});
  const autorizar=[...a.autorizar,...b.autorizar],escalar=[...a.escalar,...b.escalar];
  const total=dinero(a.total_autorizar+b.total_autorizar);
  if(!autorizar.length&&!escalar.length)return {vacio:true,mensaje:ids?'Esa cuenta no tiene saldo pendiente o ya está en manos de la Jefatura.':'No hay cuentas por pagar que venzan dentro de la ventana del lote.'};
  const items=[...autorizar.map(x=>({id_cxp:x.cxp.id,monto_cent:Math.round(x.monto*100),estado:'AUTORIZADO',proveedor:x.cxp.id_proveedor})),
    ...escalar.map(x=>({id_cxp:x.cxp.id,monto_cent:Math.round(x.monto*100),estado:'ESCALADO',motivos:x.motivos,proveedor:x.cxp.id_proveedor}))];
  let id_lote=null;
  if(autorizar.length){
    id_lote=await siguiente(q,'abas_lote','LOTE');
    await q(`INSERT INTO abas_lote(id,estado,items,total_cent,regla,propuesto_por,propuesto_sim) VALUES($1,'PROPUESTO',$2::jsonb,$3,$4,$5,$6)`,[id_lote,JSON.stringify(items.filter(i=>i.estado==='AUTORIZADO')),Math.round(total*100),a.regla,AGENTE_FINANZAS,ahora]);
  }
  const casos=[];
  for(const x of escalar)casos.push(await abrirCaso(q,{tipo:'PAGO_ESCALADO',ref:x.cxp.id,monto_cent:Math.round(x.monto*100),motivos:x.motivos,escalado_por:AGENTE_FINANZAS,ahora}));
  return {id_lote,autorizadas:autorizar.length,escaladas:escalar.length,total_cent:Math.round(total*100),casos,caja,regla:a.regla,items};
}

// abonar({id_cxp,monto_cent,referencia,actor}) lo aporta Abastecimiento: registra el abono en abas_oc/abas_cisterna (de ahí leen caja, P&L y presupuesto).
export async function aplicarLote(q,{id_lote,ahora,abonar,actor=AGENTE_FINANZAS}){
  const [l]=await q('SELECT * FROM abas_lote WHERE id=$1 FOR UPDATE',[String(id_lote||'')]);
  if(!l)falla('Lote de pago no encontrado.',404);
  if(l.estado!=='PROPUESTO')falla(`El lote ${l.id} ya está ${l.estado}.`);
  const out=[];let n=0;
  for(const it of l.items){n++;
    const ref=`TRF-${l.id}-${n}`;
    await abonar({id_cxp:it.id_cxp,monto_cent:it.monto_cent,referencia:ref,actor});
    pagadoEnTx.set(q,(pagadoEnTx.get(q)||0)+it.monto_cent/100);
    out.push({...it,estado:'PAGADO',referencia:ref});
  }
  await q(`UPDATE abas_lote SET estado='APLICADO',items=$2::jsonb,aplicado_sim=$3 WHERE id=$1`,[l.id,JSON.stringify(out),ahora]);
  return {id_lote:l.id,pagos:out,total_cent:l.total_cent};
}

// ---------- Jefatura de Finanzas ----------
export async function decidirCaso(q,{id_caso,decision,nota,ahora,abonar,cuentas,origen}){
  rechazarDecisionIA(origen);
  const [c]=await q('SELECT * FROM abas_caso WHERE id=$1 FOR UPDATE',[String(id_caso||'')]);
  if(!c)falla('Caso no encontrado.',404);
  if(c.estado!=='ABIERTO')falla(`El caso ${c.id} ya fue resuelto (${c.estado}).`);
  try{validarQuienDecide({escalado_por:c.escalado_por,decide:JEFATURA_FINANZAS});}catch(e){falla(e.message);}
  const d=String(decision||'').toUpperCase();if(!['APROBAR','RECHAZAR'].includes(d))falla('La decisión debe ser APROBAR o RECHAZAR.');
  const texto=String(nota||'').trim().slice(0,300);
  if(d==='RECHAZAR'&&texto.length<4)falla('Indica el motivo del rechazo.');
  if(c.tipo==='FACTURA_INCIDENCIA'){
    // La CxP de Abastecimiento siempre es «lo conforme × precio de la OC»: una excepción no puede cambiar el monto. Solo se rechaza y se exige la corregida.
    if(d==='APROBAR')falla('Una factura con diferencias no se aprueba por excepción: la cuenta por pagar se calcula sobre lo recibido conforme. Pide al proveedor la factura corregida.');
    await q(`UPDATE abas_factura_prov SET estado='ANULADA' WHERE id_oc=$1 AND estado='INCIDENCIA'`,[c.ref]);
  }else if(d==='APROBAR'){
    const cx=cuentas.find(x=>x.id===c.ref);
    if(!cx||cx.saldo_cent<=0)falla('La cuenta ya no tiene saldo pendiente.');
    await abonar({id_cxp:cx.id,monto_cent:Math.min(cx.saldo_cent,c.monto_cent),referencia:`TRF-${c.id}`,actor:JEFATURA_FINANZAS});
    pagadoEnTx.set(q,(pagadoEnTx.get(q)||0)+Math.min(cx.saldo_cent,c.monto_cent)/100);
  }
  await q(`UPDATE abas_caso SET estado=$2,decision=$3,nota=$4,decidido_por=$5,resuelto_sim=$6 WHERE id=$1`,[c.id,d==='APROBAR'?'APROBADO':'RECHAZADO',d,texto||null,JEFATURA_FINANZAS,ahora]);
  return {id_caso:c.id,tipo:c.tipo,ref:c.ref,decision:d};
}
export async function fijarParametro(q,{clave,valor,ahora,origen}){
  rechazarDecisionIA(origen);
  if(!AP_CLAVES.includes(clave))falla(`El parámetro «${clave}» no se edita aquí.`);
  let v;try{v=validarParametro(clave,valor);}catch(e){falla(e.message);}
  await q(`INSERT INTO abas_param(clave,valor,actor,sim) VALUES($1,$2::jsonb,$3,$4) ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor,actor=EXCLUDED.actor,sim=EXCLUDED.sim`,[clave,JSON.stringify(v),JEFATURA_FINANZAS,ahora]);
  return {clave,valor:v};
}
export async function cambiarCuentaProveedor(q,{id_proveedor,cuenta}){
  if(!/^\d{10,20}$/.test(String(cuenta||'').replace(/[\s-]/g,'')))falla('La cuenta bancaria (CCI) debe tener entre 10 y 20 dígitos.');
  const r=await q(`UPDATE abas_proveedor SET cuenta=$2,cuenta_verificada=false WHERE id=$1 RETURNING id`,[String(id_proveedor||''),String(cuenta).replace(/[\s-]/g,'')]);
  if(!r.length)falla('Proveedor no encontrado.',404);
  return {id_proveedor};
}
export async function verificarCuentaProveedor(q,{id_proveedor}){
  const r=await q(`UPDATE abas_proveedor SET cuenta_verificada=true WHERE id=$1 RETURNING id`,[String(id_proveedor||'')]);
  if(!r.length)falla('Proveedor no encontrado.',404);
  return {id_proveedor};
}

// Alta de un proveedor desde el portal «Proveedores» (como el alta de clientes en «Clientes»). Queda ACTIVO pero con la cuenta SIN verificar:
// mientras Finanzas no la verifique, cualquier pago a ese proveedor escala a la Jefatura. Un RUC no se repite.
export async function altaProveedor(q,{ruc,razon_social,contacto,correo,telefono,cuenta,ahora}){
  const r=String(ruc||'').replace(/\D/g,''),rs=String(razon_social||'').trim().replace(/\s+/g,' '),cci=String(cuenta||'').replace(/[\s-]/g,'');
  if(!/^(10|15|17|20)\d{9}$/.test(r))falla('El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20.');
  if(rs.length<3||rs.length>120)falla('Indica la razón social (3 a 120 caracteres).');
  if(!/^\d{10,20}$/.test(cci))falla('La cuenta bancaria (CCI) debe tener entre 10 y 20 dígitos.');
  const mail=String(correo||'').trim();if(mail&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail))falla('El correo no es válido.');
  const tel=String(telefono||'').replace(/[^\d+ ]/g,'').trim();
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':prov'))`);
  if((await q('SELECT 1 FROM abas_proveedor WHERE ruc=$1',[r])).length)falla('Ya existe un proveedor con ese RUC.',409);
  const id=await siguiente(q,'abas_proveedor','PRV');
  await q(`INSERT INTO abas_proveedor(id,ruc,razon_social,cuenta,cuenta_verificada,estado,creado_sim,contacto,correo,telefono,origen_alta) VALUES($1,$2,$3,$4,false,'ACTIVO',$5,$6,$7,$8,'PORTAL')`,
    [id,r,rs,cci,ahora,String(contacto||'').trim().slice(0,80)||null,mail||null,tel||null]);
  return {id,razon_social:rs};
}

// Catálogo del proveedor: elige entre los insumos que Gloria ya compra (latas, cartón, HDPE, cajas, aditivos; la leche llega por cisternas) y
// maneja SU precio. Plazo de entrega y condición de pago son política de Gloria (los del insumo). El proveedor de siempre de cada insumo
// (INSUMOS.origen) es el preferido por defecto; un precio propio sobre su insumo habitual reemplaza al de referencia.
const ofertable=k=>!!INSUMOS[k]&&k!=='INS-LECHE';
export async function ofertasVigentes(q,ahora){
  const filas=await q('SELECT id_proveedor,insumo,precio_cent FROM abas_prov_producto WHERE insumo IS NOT NULL AND creado_sim<=$1 AND (retirado_sim IS NULL OR retirado_sim>$1) ORDER BY id',[ahora]);
  const m=new Map();for(const f of filas)m.set(f.id_proveedor+'|'+f.insumo,Number(f.precio_cent));return m;
}
export function catalogoDe(id,ofertas){
  return Object.keys(INSUMOS).filter(ofertable).filter(k=>INSUMOS[k].origen===id||ofertas.has(id+'|'+k)).map(k=>{const i=INSUMOS[k],propio=ofertas.get(id+'|'+k);
    return {insumo:k,nombre:i.nombre,unidad:i.unidad,precio:propio!=null?propio/100:i.precio,precio_referencia:i.precio,condicion:i.condicion,plazo_h:i.plazo_h,habitual:i.origen===id};});
}
// Precio vigente con el que un proveedor ofrece un insumo (null si no lo ofrece).
export async function precioOferta(q,id_proveedor,insumo,ahora='9999'){
  const o=await ofertasVigentes(q,ahora);const c=catalogoDe(id_proveedor,o).find(x=>x.insumo===insumo);return c?Math.round(c.precio*100):null;
}
export async function ofrecerInsumo(q,{id_proveedor,insumo,precio,ahora}){
  const [p]=await q('SELECT id FROM abas_proveedor WHERE id=$1',[String(id_proveedor||'')]);if(!p)falla('Proveedor no encontrado.',404);
  if(!ofertable(insumo))falla('Elige un producto de la lista de Gloria (la leche llega por cisternas y no se ofrece aquí).');
  const pr=Number(precio),ref=INSUMOS[insumo].precio;
  if(!Number.isFinite(pr)||pr<=0)falla('El precio unitario (sin IGV) debe ser mayor que cero.');
  if(pr>ref*10)falla(`El precio parece fuera de rango (referencia de Gloria: S/ ${ref.toFixed(2)}).`);
  await q(`SELECT pg_advisory_xact_lock(hashtext(current_schema()||':ofertas'))`);
  const centavos=Math.round(pr*100),nuevo=!catalogoDe(p.id,await ofertasVigentes(q,ahora)).some(x=>x.insumo===insumo);
  // Cada cambio de precio es una fila nueva (queda el historial): la última vigente a la hora consultada manda.
  await q('INSERT INTO abas_prov_producto(id_proveedor,insumo,precio_cent,creado_sim) VALUES($1,$2,$3,$4)',[p.id,insumo,centavos,ahora]);
  return {insumo,nuevo,precio:centavos/100};
}
export async function retirarInsumo(q,{id_proveedor,insumo,ahora}){
  if(INSUMOS[insumo]?.origen===id_proveedor)falla('Es tu producto habitual con Gloria: no se retira (solo puedes cambiar tu precio).');
  const r=await q('UPDATE abas_prov_producto SET retirado_sim=$3 WHERE id_proveedor=$1 AND insumo=$2 AND retirado_sim IS NULL RETURNING insumo',[String(id_proveedor||''),String(insumo||''),ahora]);
  if(!r.length)falla('Ese producto no está en tu catálogo.',404);
  return {insumo};
}
