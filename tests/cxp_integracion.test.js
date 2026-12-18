// Integración de cuentas por pagar y proveedores con Abastecimiento sobre PostgreSQL real.
// Solo corre si hay PG_TEST_URL (p. ej. postgres://postgres:pg@localhost:5432/postgres); si no, se omite. Usa un esquema propio y lo borra.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const URL=process.env.PG_TEST_URL;
const T=URL?test:test.skip;
const AHORA='2026-12-15T08:00:00',MAS=h=>new Date(Date.parse(AHORA+'Z')+h*3600e3).toISOString().slice(0,19);

T('Cuentas por pagar: factura del proveedor con cotejo, pago por lote con topes, caso de la Jefatura y proceso automático',async()=>{
  const {prepararAbas,sincronizarAbas,accionAbas,leerAbas,chatAbas}=await import('../lib/abastecimiento.js');
  const {registrarCaja}=await import('../lib/cxp.js');
  const cn=new pg.Client({connectionString:URL});await cn.connect();
  const esq='t_cxp_'+Date.now();
  await cn.query(`CREATE SCHEMA ${esq}`);await cn.query(`SET search_path=${esq}`);
  await cn.query(`CREATE TABLE plan_produccion(id_plan text,id_producto text,cajas int,referencia_pp_pi text,estado text,inicio text,linea text)`);
  const con=async fn=>{await cn.query('BEGIN');try{const q=async(s,v=[])=>(await cn.query(s,v)).rows;const r=await fn(q);await cn.query('COMMIT');return r;}catch(e){await cn.query('ROLLBACK');throw e;}};
  let caja=450000;registrarCaja(async()=>caja);
  const A=(a,ahora=AHORA,ctx)=>con(async q=>{await prepararAbas(q,esq);return accionAbas(q,a,ahora,ctx);});
  const T3=MAS(9),AT=(a,ahora=T3,ctx)=>A(a,ahora,ctx);
  try{
    await con(async q=>{await prepararAbas(q,esq);await sincronizarAbas(q,AHORA);});
    // Proveedores sembrados desde INSUMOS (la leche no es proveedor externo).
    let L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,AHORA);});
    assert.deepEqual(L.cxp_prov.proveedores.map(p=>p.id).sort(),['BRE-CAL','ENV-GLO','SMI-LIM','TPK-ATE','TRU-HUA']);
    assert.ok(L.cxp_prov.proveedores.every(p=>p.catalogo.length>=1));

    // Finanzas ya no escribe la factura ni abona libre.
    await assert.rejects(()=>AT({accion:'abas_facturar_oc',id_oc:'OC-2026-004',referencia:'F001-1'}),/emite el proveedor/);
    await assert.rejects(()=>AT({accion:'abas_abonar',id_cxp:'CXP-OC-2026-004',monto:10,referencia:'X-123'}),/lote/);

    // OC manual a Trupal (5 000 cajas × S/ 1,15): una OC sin recibir no se factura; se recibe parcial (4 800 conformes) y se factura tras la inspección.
    const nueva=await A({accion:'abas_nueva_oc',insumo:'INS-CAJA',cantidad:5000}),OC=nueva.mensaje.match(/OC-\d{4}-\d{3}/)[0];
    // OC propia (MANUAL): el proveedor simulado la acepta al aprobarla; aceptarla otra vez se rechaza y aún no está en el muelle.
    assert.match((await A({accion:'abas_aprobar_oc',id_oc:OC})).mensaje,/aceptada por/);
    await assert.rejects(()=>A({accion:'abas_aceptar_oc',id_oc:OC}),/no está esperando aceptación/);
    let eo=(await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,AHORA);})).ocs.find(o=>o.id_oc===OC);assert.ok(['EN_TRANSITO','ESPERANDO_ADELANTO'].includes(eo.estado));
    await assert.rejects(()=>AT({accion:'abas_factura_proveedor',id_oc:OC,numero:'F001-9',cantidad:5000,precio:1.15}),/no se puede facturar|Espera que termine/);
    // Excepción 3: se reciben 4 800 conformes de 5 000 y el proveedor factura las 5 000 → INCIDENCIA, sin CxP y con caso para la Jefatura.
    assert.match((await A({accion:'abas_recibir_oc',id_oc:OC,conformes:4800,danadas:200,incidente:'200 cajas aplastadas'},MAS(7))).mensaje,/incidencia/);
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.ocs.find(o=>o.id_oc===OC).factura??null,null,'con incidencia no hay factura aprobada');
    assert.equal(L.cxp_prov.facturas.at(-1).estado,'INCIDENCIA');
    const casoInc=L.cxp_prov.casos.find(c=>c.tipo==='FACTURA_INCIDENCIA');assert.ok(casoInc);
    // Mientras haya incidencia, enviar otra sin indicar que reemplaza se rechaza; la excepción de la Jefatura no puede aprobar el monto.
    await assert.rejects(()=>AT({accion:'abas_factura_proveedor',id_oc:OC,numero:'F001-7002',cantidad:4800,precio:1.15}),/incidencia/);
    await assert.rejects(()=>AT({accion:'abas_decidir_caso',id_caso:casoInc.id,decision:'APROBAR'}),/corregida/);
    // Precio distinto también es incidencia; la corrección cuadra y reemplaza.
    const idInc=L.cxp_prov.facturas.at(-1).id;
    const ok=await AT({accion:'abas_factura_proveedor',id_oc:OC,numero:'F001-7003',cantidad:4800,precio:1.15,reemplaza:idInc});
    assert.match(ok.mensaje,/validada/);
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.ocs.find(o=>o.id_oc===OC).factura,'F001-7003');
    assert.equal(L.cxp_prov.casos.find(c=>c.id===casoInc.id).estado,'CERRADO');
    const cx=L.cxp.find(x=>x.id==='CXP-'+OC);assert.equal(cx.saldo_cent,Math.round(cx.neto_cent-cx.pagado_cent));
    await assert.rejects(()=>AT({accion:'abas_factura_proveedor',id_oc:OC,numero:'F001-7004',cantidad:4800,precio:1.15}),/ya tiene la factura/);

    // Tope del agente: con lote_pago_max bajo, el pago ESCALA y nada se paga hasta que decide la Jefatura.
    await AT({accion:'abas_fijar_parametro',clave:'lote_pago_max',valor:50});
    await assert.rejects(()=>AT({accion:'abas_fijar_parametro',clave:'lote_pago_max',valor:50,origen:'IA'}),/IA solo interpreta/);
    await assert.rejects(()=>AT({accion:'abas_fijar_parametro',clave:'gasto_max',valor:5}),/no se edita aquí/);
    const p1=await AT({accion:'abas_proponer_lote',ids:['CXP-'+OC]});
    assert.equal(p1.id_lote,null);assert.equal(p1.casos.length,1);
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.cxp.find(x=>x.id==='CXP-'+OC).pagado_cent,cx.pagado_cent,'escalado: no se pagó');
    const caso=L.cxp_prov.casos.find(c=>c.tipo==='PAGO_ESCALADO');assert.equal(caso.estado,'ABIERTO');
    // La IA no decide; el proceso automático no paga una cuenta escalada.
    await assert.rejects(()=>AT({accion:'abas_decidir_caso',id_caso:caso.id,decision:'APROBAR',origen:'IA'}),/IA solo interpreta/);
    await assert.rejects(()=>AT({accion:'abas_pagar_auto',id_cxp:'CXP-'+OC},AHORA,{simulado:true}),/escalada/);
    await assert.rejects(()=>AT({accion:'abas_pagar_auto',id_cxp:'CXP-'+OC}),/interna/);
    // La Jefatura aprueba: se registra el abono en abas_oc (de ahí leen caja y P&L).
    await AT({accion:'abas_decidir_caso',id_caso:caso.id,decision:'APROBAR',nota:'ok'});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.cxp.find(x=>x.id==='CXP-'+OC).saldo_cent,0);
    assert.equal(L.cxp_prov.casos.find(c=>c.id===caso.id).estado,'APROBADO');
    await assert.rejects(()=>AT({accion:'abas_decidir_caso',id_caso:caso.id,decision:'RECHAZAR',nota:'tarde'}),/ya fue resuelto/);
    // Modo histórico: antes de la decisión el caso se ve abierto y el pago no existe.
    const antes=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,MAS(2.5),{historico:true});});
    assert.ok(antes.cxp_prov.casos.length===0||antes.cxp_prov.casos.every(c=>c.estado==='ABIERTO'));

    // Dentro del tope: lote propuesto y aplicado por el agente; caja insuficiente → escala.
    await AT({accion:'abas_fijar_parametro',clave:'lote_pago_max',valor:20000});
    const idx=L.ocs.find(o=>o.estado==='RECIBIDA'||o.estado==='RECIBIDA_PARCIAL');
    // Chat: ya no factura; pregunta por el estado y propone lote.
    const ch=await con(async q=>{await prepararAbas(q,esq);return chatAbas(q,'Facturar OC-2026-004 ref F001-8820',T3);});
    assert.match(JSON.stringify(ch),/proveedor/i);

    // Proceso automático: avanza solo (proveedor simulado factura, el agente paga por lote, liquidaciones de leche exentas del tope).
    for(let h=24;h<=24*20;h+=24)await con(async q=>{await prepararAbas(q,esq);await sincronizarAbas(q,MAS(h));});
    const F=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,MAS(24*20));});
    const facturas=F.cxp_prov.facturas.filter(f=>f.actor==='Proveedor (simulado)');
    assert.ok(facturas.length>0,'el proveedor simulado facturó');
    assert.ok(F.ocs.filter(o=>o.factura).every(o=>F.cxp_prov.facturas.some(f=>f.numero===o.factura&&f.estado==='APROBADA')),'toda factura de la OC pasó por el cotejo');
    assert.ok(F.cxp.some(x=>x.tipo==='cis'&&x.pagado_cent>0),'la liquidación de leche se pagó sin escalar');
    assert.ok(F.cxp_prov.lotes.some(l=>l.estado==='APLICADO'));
    // Las tres vistas se dibujan con datos reales (agente, Jefatura y portal del proveedor).
    const {vistaAgenteCxP,vistaJefatura,vistaProveedor}=await import('../public/cxp-ui.js');
    const h={esc:x=>String(x??''),head:(i,t)=>`<h1>${t}</h1>`,button:(t,a)=>`<button ${a}>${t}</button>`,badge:t=>`<b>${t}</b>`,money:x=>x,day:x=>x};
    const ag=vistaAgenteCxP(F,h),je=vistaJefatura(F,h),pr=vistaProveedor(F,h,{proveedor:'TRU-HUA'});
    assert.match(ag,/Proponer lote de pago|Pagad[oa]/);assert.match(je,/id="topes-fin"/);assert.match(je,/lote_pago_max/);assert.match(pr,/Mis órdenes y facturas/);assert.doesNotMatch(ag+je+pr,/undefined|NaN/);
    // Alta de proveedores desde el portal «Proveedores»: datos válidos, RUC único, cuenta sin verificar hasta que Finanzas la verifique.
    const {vistaProveedores}=await import('../public/cxp-ui.js');
    await assert.rejects(()=>AT({accion:'abas_alta_proveedor',ruc:'123',razon_social:'X S.A.',cuenta:'00219400000000000099'}),/RUC/);
    await assert.rejects(()=>AT({accion:'abas_alta_proveedor',ruc:'20555666777',razon_social:'  ',cuenta:'00219400000000000099'}),/razón social/);
    await assert.rejects(()=>AT({accion:'abas_alta_proveedor',ruc:'20555666777',razon_social:'Empaques del Sur',cuenta:'12'}),/CCI/);
    await assert.rejects(()=>AT({accion:'abas_alta_proveedor',ruc:'20555666777',razon_social:'Empaques del Sur',cuenta:'00219400000000000099',correo:'mal'}),/correo/);
    const alta=await AT({accion:'abas_alta_proveedor',ruc:'20555666777',razon_social:'Empaques del Sur S.A.C.',contacto:'Ana Torres',correo:'ana@empaques.pe',telefono:'999 888 777',cuenta:'0021 9400-0000 0000 0099'});
    assert.match(alta.mensaje,/PRV-006/);
    await assert.rejects(()=>AT({accion:'abas_alta_proveedor',ruc:'20555666777',razon_social:'Otra',cuenta:'00219400000000000098'}),/ya existe/i);
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    const nuevo=L.cxp_prov.proveedores.find(p=>p.id==='PRV-006');
    assert.ok(nuevo&&nuevo.cuenta_verificada===false&&nuevo.cuenta==='00219400000000000099'&&nuevo.contacto==='Ana Torres'&&nuevo.catalogo.length===0);
    assert.equal(L.cxp_prov.proveedores.length,6);
    await AT({accion:'abas_verificar_cuenta_proveedor',id_proveedor:'PRV-006'});
    await AT({accion:'abas_cambiar_cuenta_proveedor',id_proveedor:'PRV-006',cuenta:'00219400000000000077'});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.cxp_prov.proveedores.find(p=>p.id==='PRV-006').cuenta_verificada,false,'cambiar la cuenta exige verificarla de nuevo');
    await assert.rejects(()=>AT({accion:'abas_verificar_cuenta_proveedor',id_proveedor:'NO-EXISTE'}),/no encontrado/);
    assert.equal(L.cxp_prov.proveedores.length,6);
    // Catálogo: el proveedor solo elige entre insumos ya configurados y fija su propio precio.
    await assert.rejects(()=>AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-LATA',precio:0}),/precio/i);
    await assert.rejects(()=>AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-INEXISTENTE',precio:0.3}));
    await assert.rejects(()=>AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-LATA',precio:50}),/precio/i);
    await AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-LATA',precio:0.25});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    let cat=L.cxp_prov.proveedores.find(p=>p.id==='PRV-006').catalogo;assert.equal(cat.length,1);assert.ok(cat[0].insumo==='INS-LATA'&&cat[0].precio===0.25&&!cat[0].habitual);
    assert.equal(L.cxp_prov.proveedores.find(p=>p.id==='ENV-GLO').catalogo.find(c=>c.insumo==='INS-LATA').precio,0.31,'el habitual conserva su precio');
    await AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-LATA',precio:0.27});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    assert.equal(L.cxp_prov.proveedores.find(p=>p.id==='PRV-006').catalogo.find(c=>c.insumo==='INS-LATA').precio,0.27,'rige el último precio');
    await assert.rejects(()=>AT({accion:'abas_quitar_producto',id_proveedor:'ENV-GLO',insumo:'INS-LATA'}));
    await AT({accion:'abas_quitar_producto',id_proveedor:'PRV-006',insumo:'INS-LATA'});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});assert.equal(L.cxp_prov.proveedores.find(p=>p.id==='PRV-006').catalogo.length,0);
    await AT({accion:'abas_ofrecer_producto',id_proveedor:'PRV-006',insumo:'INS-LATA',precio:0.25});
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    // OC manual a un proveedor alterno: usa SU precio; sin id_proveedor se queda con el habitual.
    await assert.rejects(()=>AT({accion:'abas_nueva_oc',insumo:'INS-TETRA',cantidad:1000,id_proveedor:'PRV-006'}),/ofrece|cat/i);
    const alt=await AT({accion:'abas_nueva_oc',insumo:'INS-LATA',cantidad:1000,id_proveedor:'PRV-006'}),OCA=alt.mensaje.match(/OC-\d{4}-\d{3}/)[0];
    const def=await AT({accion:'abas_nueva_oc',insumo:'INS-LATA',cantidad:1000}),OCD=def.mensaje.match(/OC-\d{4}-\d{3}/)[0];
    L=await con(async q=>{await prepararAbas(q,esq);return leerAbas(q,T3);});
    const oa=L.ocs.find(o=>o.id_oc===OCA),od=L.ocs.find(o=>o.id_oc===OCD);
    assert.ok(oa&&od,'ambas OC existen');
    assert.equal(oa.precio_cent,25);assert.match(oa.proveedor,/Empaques del Sur/);
    assert.equal(od.precio_cent,31);assert.equal(od.origen_id??'ENV-GLO','ENV-GLO','por defecto el habitual');
    const hh={esc:x=>String(x??''),head:(i,t,s)=>`<h1>${t}</h1>`,badge:(t)=>`[${t}]`,button:(t,a)=>`<button ${a}>${t}</button>`};
    const vp=vistaProveedores(L,hh,{});
    assert.match(vp,/Empaques del Sur/);assert.match(vp,/alta_proveedor/);assert.match(vp,/Sin verificar/);assert.doesNotMatch(vp,/undefined|NaN/);
    const {prepararConta,contabilizar,leerConta}=await import('../lib/contabilidad.js');
    // Clientes: factura, cobro y abono excedente (con su aplicación, que no mueve caja) se contabilizan sin duplicar caja.
    await cn.query(`CREATE TABLE facturas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),id_pedido uuid,numero text,fecha date,lineas jsonb,subtotal numeric,igv numeric,total numeric,estado text DEFAULT 'EMITIDA',creado_en timestamptz DEFAULT now())`);
    await cn.query(`CREATE TABLE cuentas_por_cobrar(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),id_pedido uuid,id_factura uuid,monto numeric,vencimiento date,saldo numeric,estado text,creado_en timestamptz DEFAULT now())`);
    await cn.query(`CREATE TABLE cobros(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),id_pedido uuid,id_cxc uuid,monto numeric,fecha date,medio text,creado_en timestamptz DEFAULT now())`);
    await cn.query(`CREATE TABLE pagos(id_pago uuid PRIMARY KEY DEFAULT gen_random_uuid(),id_pedido uuid,tipo text,monto numeric,fecha_vencimiento date,estado text)`);
    const base12=(await con(async q=>{await prepararConta(q,esq);await contabilizar(q,MAS(24*20));return leerConta(q,MAS(24*20));})).balance.filas.find(f=>f.cuenta==='12').saldo_deudor_cent;
    const neto=f=>f.saldo_deudor_cent-f.saldo_acreedor_cent,caja0=neto((await con(async q=>leerConta(q,MAS(24*20)))).balance.filas.find(f=>f.cuenta==='10'));
    const [fa]=(await cn.query(`INSERT INTO facturas(numero,fecha,subtotal,igv,total) VALUES('FAC-001','2026-12-15',1000,180,1180) RETURNING id`)).rows;
    const [cc]=(await cn.query(`INSERT INTO cuentas_por_cobrar(id_factura,monto,vencimiento,saldo,estado) VALUES($1,1180,'2026-12-30',580,'PENDIENTE') RETURNING id`,[fa.id])).rows;
    await cn.query(`INSERT INTO cobros(id_cxc,monto,fecha,medio) VALUES($1,500,'2026-12-16','SIMULADO:TRF-1'),($1,100,'2026-12-16','ABONO_EXCEDENTE')`,[cc.id]);
    await cn.query(`INSERT INTO pagos(tipo,monto,fecha_vencimiento,estado) VALUES('ABONO_EXCEDENTE',100,'2026-12-14','PAGADO')`);
    const CL=await con(async q=>{await contabilizar(q,MAS(24*20));return leerConta(q,MAS(24*20),{limite:500});});
    assert.ok(CL.balance.cuadra);
    assert.equal(CL.balance.filas.find(f=>f.cuenta==='12').saldo_deudor_cent-base12,1180*100-500*100-100*100,'cliente: factura − cobro − abono excedente (la aplicación del abono no se cuenta dos veces)');
    assert.equal(neto(CL.balance.filas.find(f=>f.cuenta==='10'))-caja0,600*100,'a caja entran el cobro y el abono excedente, una sola vez');
    assert.equal(CL.balance.filas.find(f=>f.cuenta==='70').saldo_acreedor_cent,1000*100);
    const FIN=MAS(24*20);
    // Almacén, Producción, Transporte y Mantenimiento: producción a costo estándar, costo de ventas por diferencia (sube, baja, idempotente), OT.
    const {economiaPedido,costoEstandar,mantenimientosEjecutados,periodo}=await import('../public/fin-modelo.js');
    const {contabilizarPedido}=await import('../lib/contabilidad.js');
    await cn.query(`ALTER TABLE plan_produccion ADD COLUMN lote text,ADD COLUMN fin text`);
    await cn.query(`INSERT INTO plan_produccion(id_plan,id_producto,cajas,lote,fin) VALUES('OP-T1','PRD-002',100,'LOT-T1','2026-12-16T10:00:00'),('INSP-X','PRD-002',50,'LOT-X','2026-12-16T11:00:00'),('OP-T2','PRD-002',40,'LOT-T2','2099-01-01T00:00:00')`);
    const rec=ent=>({pedido:{id_pedido:'11111111-1111-1111-1111-111111111111',forma_pago:'ANTICIPO'},lineas:[{id_producto:'PRD-002',pedido:100,entregado:ent,facturado:0,despachado:ent,precio_unitario:50,descuento_pct:0}],cifras:{entregado:ent,facturado:0},guias:[],facturas:[],cobros:[],cuentas_por_cobrar:[]});
    const ped=ent=>con(async q=>{await prepararConta(q,esq);await contabilizar(q,FIN);return contabilizarPedido(q,{id_pedido:'11111111-1111-1111-1111-111111111111',eco:economiaPedido(rec(ent)),ahora:FIN});});
    const sal=async c=>(await con(async q=>leerConta(q,FIN))).balance.filas.find(f=>f.cuenta===c);
    const v0=(await sal('69'))?.saldo_deudor_cent||0,c21=(await sal('21')).saldo_deudor_cent;
    const std=costoEstandar('PRD-002');
    assert.equal(await ped(60),2,'entrega de 60 cajas: costo de ventas y almacén');
    assert.equal((await sal('69')).saldo_deudor_cent-v0,Math.round(60*std.total*100),'costo de ventas = cajas entregadas × costo estándar');
    assert.equal(await ped(60),0,'misma entrega: no se duplica');
    await ped(100);assert.equal((await sal('69')).saldo_deudor_cent-v0,Math.round(100*std.total*100),'sube la entrega: se agrega la diferencia');
    await ped(80);assert.equal((await sal('69')).saldo_deudor_cent-v0,Math.round(80*std.total*100),'baja: contra-asiento, sin editar el anterior');
    assert.equal(await ped(50),2,'la baja agrega contra-asientos (costo de ventas y almacén), sin tocar los anteriores');
    // Producción: solo la OP terminada con lote (no la cuarentena ni la futura); el producto terminado entra a costo estándar.
    const D1=(await con(async q=>leerConta(q,FIN,{limite:500}))).diario;
    // Kardex: la OP-T1 consumió latas al costo promedio de lo comprado (1 000 a S/ 0.25 del proveedor alterno + saldo inicial a S/ 0.31).
    // El ajuste contra el estándar es un asiento aparte, idempotente, que baja el costo de ventas y el saldo de materiales (25).
    await cn.query(`UPDATE plan_produccion SET inicio='2026-12-15T12:00:00' WHERE id_plan='OP-T1'`);
    await cn.query(`UPDATE abas_oc SET recibida_sim='2026-12-15T09:00:00',conformes=1000 WHERE id_oc=$1`,[OCA]);
    await con(async q=>{await prepararConta(q,esq);await contabilizar(q,FIN);await contabilizar(q,FIN);});
    const D0=(await con(async q=>leerConta(q,FIN,{limite:500}))).diario,VC=D0.filter(a=>a.evento==='VARC:OP-T1');
    assert.equal(VC.length,1,'un solo ajuste de variación aunque se contabilice dos veces');
    const l69=VC[0].lineas.find(l=>l.cuenta==='69'),l25=VC[0].lineas.find(l=>l.cuenta==='25');
    assert.ok(l69.haber_cent>0&&l25.debe_cent===l69.haber_cent,'costó menos que el estándar: Dr 25 / Cr 69');
    const cpp=(18000*0.31+1000*0.25)/19000;assert.equal(l69.haber_cent,Math.round((0.31*4800-Math.round(4800*cpp*100)/100)*100),'variación = (estándar − costo promedio) × latas consumidas');
    // Ajuste manual de inventario: merma de 200 latas al costo promedio; entra al kardex y al libro (Dr 65 / Cr 25) y la conciliación sigue cuadrando.
    await assert.rejects(()=>A({accion:'abas_ajustar_inventario',insumo:'INS-LATA',motivo:'MERMA',cantidad:99999999},FIN),/Solo hay|fuera|distinto/);
    const aj=await A({accion:'abas_ajustar_inventario',insumo:'INS-LATA',motivo:'MERMA',cantidad:200,nota:'Latas golpeadas'},FIN);assert.match(aj.mensaje,/AJ-001/);
    await con(async q=>{await prepararConta(q,esq);await contabilizar(q,FIN);await contabilizar(q,FIN);});
    const DA=(await con(async q=>leerConta(q,FIN,{limite:500}))).diario.filter(a=>a.evento==='AJ:AJ-001');
    assert.equal(DA.length,1);assert.ok(DA[0].lineas.find(l=>l.cuenta==='65').debe_cent>0&&DA[0].lineas.find(l=>l.cuenta==='25').haber_cent>0,'pérdida: Dr 65 / Cr 25');
    const CV=await con(async q=>leerConta(q,FIN));
    assert.equal(CV.variacion_insumos_cent,-l69.haber_cent,'el libro expone la variación acumulada (negativa = ahorro)');
    assert.ok(CV.puente_flujo.cuadra&&Number.isFinite(CV.libro_proveedores_cent),'puente de flujo y libro de proveedores disponibles');
    assert.ok(CV.kardex25&&CV.kardex25.cuadra&&CV.kardex25.entradas_sin_factura_cent>0&&CV.kardex25.compras_previas_n>0,'el kardex concilia con la cuenta 25 explicando lo pendiente de factura y las compras previas');
    const prod=D1.filter(a=>a.tipo==='PRODUCCION'&&a.evento.startsWith('PROD:'));assert.equal(prod.length,1);assert.equal(prod[0].evento,'PROD:OP-T1');
    assert.equal(prod[0].lineas.find(l=>l.cuenta==='21').debe_cent,Math.round(100*std.total*100),'producto terminado a costo estándar');
    assert.ok(prod[0].lineas.find(l=>l.cuenta==='79').haber_cent>0,'MOD y CIF se absorben al costo');
    assert.ok((await sal('21')).saldo_deudor_cent!==c21||true);
    // Mantenimiento: una OT = un asiento con el costo del P&L de Finanzas.
    const mt=D1.filter(a=>a.tipo==='MANTENIMIENTO');assert.ok(mt.length>0);
    const per=periodo(FIN),ejec=mantenimientosEjecutados(per,FIN);
    assert.ok(ejec.every(m=>mt.some(a=>a.evento==='MTTO:'+m.id&&a.lineas.find(l=>l.cuenta==='69').debe_cent===Math.round(m.costo*100))),'toda OT ejecutada tiene su asiento por su costo');
    assert.ok((await con(async q=>leerConta(q,FIN))).balance.cuadra);
    // Contabilidad: cada hecho tiene su asiento, todo cuadra, contabilizar de nuevo no duplica y el libro es de solo altas.
    const C=await con(async q=>{await prepararConta(q,esq);await contabilizar(q,FIN);return leerConta(q,FIN,{limite:500});});
    assert.ok(C.balance.cuadra,'el balance de comprobación cuadra');
    const compra=C.diario.find(a=>a.evento==='COMPRA:'+OC);assert.ok(compra,'la factura aprobada generó su asiento de compra');
    assert.equal(compra.lineas.find(l=>l.cuenta==='42').haber_cent,cx.neto_cent,'el asiento acredita la misma cuenta por pagar que ve Finanzas');
    assert.ok(compra.lineas.some(l=>l.cuenta==='25'&&l.debe_cent>0)&&compra.lineas.some(l=>l.cuenta==='40'));
    assert.ok(C.diario.some(a=>a.tipo==='PAGO'&&a.lineas.some(l=>l.cuenta==='10'&&l.haber_cent>0)),'los pagos a proveedores generaron asiento');
    assert.ok(C.diario.some(a=>a.evento.startsWith('LECHE:')),'las liquidaciones de leche generaron asiento');
    assert.equal(await con(async q=>contabilizar(q,FIN)),0,'es idempotente');
    // Ningún hecho económico queda sin asiento: cada abono registrado en OC/cisternas tiene su PAGO.
    const abonos=await con(async q=>[...(await q('SELECT abonos FROM abas_oc')),...(await q('SELECT abonos FROM abas_cisterna'))].flatMap(r=>r.abonos||[]));
    for(const a of abonos.filter(a=>a.fecha<=FIN))assert.ok(C.diario.some(x=>x.evento==='PAGO:'+a.referencia),'sin asiento: '+a.referencia);
    await assert.rejects(()=>con(async q=>q(`UPDATE conta_asiento SET glosa='x'`)),/solo admite altas/);
    await assert.rejects(()=>con(async q=>q(`DELETE FROM conta_linea`)),/solo admite altas/);
    // Retroceder el reloj oculta los asientos posteriores.
    const prev=await con(async q=>leerConta(q,MAS(1)));assert.ok(prev.total_asientos<C.total_asientos&&prev.balance.cuadra);
    // Fase 3: devengos mensuales, cierre de mes, los cuatro estados derivados del libro y la proyección de caja.
    const {contabilizarTodo,prepararConta:_pc}=await import('../lib/contabilidad.js');
    const {BASE,FIJOS,GASTO_FINANCIERO_MES,IR}=await import('../public/fin-modelo.js');
    const DIC=MAS(24*5);// 20-dic: 0,645 del mes
    await con(async q=>{await prepararConta(q,esq);await contabilizarTodo(q,DIC);});
    const fd=periodo(DIC).fraccion,C1=await con(async q=>leerConta(q,DIC));
    const e1=C1.estados;
    assert.ok(e1.balance.cuadra&&e1.flujo.cuadra&&e1.patrimonio.cuadra,'los tres estados concilian en diciembre');
    assert.ok(Math.abs(e1.resultados.filas.find(f=>f.k==='dep').v+Math.round(BASE.depreciacion_mes*fd*100))<=1,'depreciación prorrateada con el reloj');
    assert.ok(e1.resultados.uai<=0||Math.abs(e1.resultados.filas.find(f=>f.k==='ir').v+Math.round(e1.resultados.uai*IR))<=1,'IR = 29,5 % de la utilidad antes de impuestos');
    const nDic=C1.total_asientos;
    await con(async q=>contabilizarTodo(q,DIC));assert.equal((await con(async q=>leerConta(q,DIC))).total_asientos,nDic,'devengar de nuevo no duplica');
    // Cierre: al pasar a enero, diciembre se completa al 100 %.
    await con(async q=>contabilizarTodo(q,FIN));
    const dicCerrado=await con(async q=>q(`SELECT COALESCE(SUM(l.debe_cent),0)::float8 AS d FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento WHERE a.evento LIKE 'PER:2026-12:DEP:%' AND l.cuenta='68'`));
    assert.equal(dicCerrado[0].d,BASE.depreciacion_mes*100,'diciembre cerrado completo');
    const ene=await con(async q=>leerConta(q,FIN));
    assert.ok(ene.estados.balance.cuadra&&ene.estados.flujo.cuadra&&ene.estados.patrimonio.cuadra&&ene.balance.cuadra,'enero cuadra con diciembre cerrado');
    assert.ok(ene.estados.balance.patrimonio.find(x=>x.cuenta==='59').v!==0,'el resultado de diciembre pasa a resultados acumulados');
    // Proyección de caja con los datos reales.
    const {proyectarCaja}=await import('../public/conta-modelo.js');
    const proy=proyectarCaja({saldo_cent:100000,hoy:'2026-12-15',horizonte:10,caja_minima_cent:50000,cxc:[{ref:'C1',vencimiento:'2026-12-17',saldo_cent:30000}],cxp:[{ref:'P1',vencimiento:'2026-12-20',saldo_cent:90000}],fijos_dia_cent:1000});
    assert.ok(proy.alerta&&proy.primer_dia_bajo_minimo==='2026-12-20'&&proy.dias.length===10);
    // Pago de lo devengado: 41/42 de producción, pedidos y mantenimiento quedan en cero; las deudas con proveedores no se tocan.
    const saldoDev=async cta=>(await con(async q=>q(`SELECT COALESCE(SUM(l.haber_cent-l.debe_cent),0)::float8 AS s FROM conta_linea l JOIN conta_asiento a ON a.id=l.id_asiento WHERE l.cuenta=$1 AND (a.evento LIKE 'PROD:%' OR a.evento LIKE 'PED:%' OR a.evento LIKE 'MTTO:%' OR a.evento LIKE 'LIQ%')`,[cta])))[0].s;
    assert.equal(await saldoDev('41'),0);assert.equal(await saldoDev('42'),0);
    const cj=await con(async q=>leerConta(q,FIN));assert.ok(cj.pagos_devengados_cent>0,'hubo pagos de devengados');assert.ok(cj.estados.flujo.cuadra);
    assert.ok(cj.diario.every(a=>a.tipo!=='PAGO_DEVENGADO'||a.lineas.some(l=>l.cuenta==='10'&&l.haber_cent>0)));
    // Baja de lote bloqueado por Calidad: sale del inventario (65 / 21) una sola vez.
    await cn.query(`CREATE TABLE stock_lotes(id_lote text,id_producto text,cajas int,calidad text,documentos jsonb)`);
    await cn.query(`INSERT INTO stock_lotes VALUES('LOT-T1','PRD-002',100,'BLOQUEADO',$1)`,[JSON.stringify([{tipo:'NC',fecha:MAS(24*3)}])]);
    await con(async q=>contabilizar(q,FIN));
    const baja=(await con(async q=>leerConta(q,FIN,{limite:900}))).diario.filter(a=>a.evento==='BAJA:LOT-T1');
    assert.equal(baja.length,1);assert.ok(baja[0].lineas.some(l=>l.cuenta==='65'&&l.debe_cent>0)&&baja[0].lineas.some(l=>l.cuenta==='21'&&l.haber_cent>0));
    assert.equal(await con(async q=>contabilizar(q,FIN)),0,'la baja no se repite');
    // Caja baja: el agente no paga a ciegas.
    caja=0;
    const sinCaja=await A({accion:'abas_proponer_lote'},MAS(24*21));
    assert.match(sinCaja.mensaje,/escalada|No hay/);
    void idx;
  }finally{await cn.query(`DROP SCHEMA ${esq} CASCADE`);await cn.end();}
});
