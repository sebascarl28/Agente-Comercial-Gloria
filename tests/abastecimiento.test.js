import test from 'node:test';
import assert from 'node:assert/strict';
import {inventario,estadoOC,estadoCisterna,propuestasMRP,cobertura,cuentasPorPagar,totalCent,BOM_ABAS} from '../public/abas-modelo.js';
const ops=[{id_plan:'P1',id_producto:'PRD-002',cajas:100,inicio:'2026-12-15T10:00:00'},{id_plan:'P2',id_producto:'PRD-002',cajas:100,inicio:'2026-12-16T10:00:00'}];
test('BOM y consumo al iniciar la OP; surtido a línea 2 h antes',()=>{
  assert.deepEqual(BOM_ABAS['PRD-002'],{'INS-LECHE':41,'INS-LATA':48,'INS-CAJA':1,'INS-ADIT':1});
  const d={inicio:'2026-12-15T00:00:00',ops,ocs:[],cisternas:[]};
  assert.equal(inventario(d,'2026-12-15T08:30:00')['INS-LATA'].asignado,4800);
  assert.equal(inventario(d,'2026-12-15T09:59:00')['INS-LATA'].stock,18000);
  assert.equal(inventario(d,'2026-12-15T10:00:00')['INS-LATA'].stock,13200);
  assert.equal(cobertura(inventario(d,'2026-12-15T10:00:00'),ops,'2026-12-15T10:00:00')['INS-LATA'].ops,1);
});
test('Cisterna: llenado, tránsito, calidad (dictamen humano) y trasvase que sube los silos',()=>{
  const c={id:'CIS-001',cal:'CAL-LUR',litros:20000,despacho_sim:'2026-12-15T00:00:00'};
  assert.equal(estadoCisterna(c,'2026-12-15T00:10:00').estado,'LLENADO');
  assert.equal(estadoCisterna(c,'2026-12-15T01:00:00').estado,'TRANSITO');
  assert.equal(estadoCisterna(c,'2026-12-15T05:00:00').estado,'EN_CALIDAD','sin dictamen no se descarga');
  const ap={...c,dictamen:'APROBADA',dictamen_sim:'2026-12-15T02:00:00'};
  assert.equal(estadoCisterna(ap,'2026-12-15T01:59:00').estado,'EN_CALIDAD','retroceder oculta el dictamen');
  const d={inicio:'2026-12-15T00:00:00',ops:[],ocs:[],cisternas:[ap]};
  assert.ok(inventario(d,'2026-12-15T02:20:00')['INS-LECHE'].stock>inventario(d,'2026-12-15T02:00:00')['INS-LECHE'].stock);
  assert.equal(estadoCisterna(ap,'2026-12-15T03:00:00').documentos.map(x=>x.codigo).join(),'GRA-CIS-001,TRL-CIS-001,CXP-TRL-CIS-001');
});
test('OC: aprobación, tránsito, recepción parcial con NC-PROV, cruce 3 vías y abonos',()=>{
  const oc={id_oc:'OC-2026-001',insumo:'INS-LATA',cantidad:10000,creada_sim:'2026-12-15T03:00:00',aprobada_sim:'2026-12-15T03:10:00',recibida_sim:'2026-12-15T07:20:00',conformes:9500,danadas:500,factura:'F1',factura_sim:'2026-12-15T08:40:00',abonos:[{monto_cent:100000,referencia:'OP1',fecha:'2026-12-15T08:50:00'}]};
  assert.equal(estadoOC(oc,'2026-12-15T03:05:00').estado,'PENDIENTE_APROBACION');
  assert.equal(estadoOC(oc,'2026-12-15T05:00:00').estado,'EN_TRANSITO');
  assert.equal(estadoOC(oc,'2026-12-15T07:15:00').estado,'EN_MUELLE');
  assert.equal(estadoOC(oc,'2026-12-15T07:30:00').estado,'EN_RECEPCION');
  assert.equal(estadoOC(oc,'2026-12-15T08:15:00').estado,'DESCARGA_ALM','45 min de verificación y luego 30 min de descarga');
  const p=estadoOC(oc,'2026-12-15T08:36:00');assert.equal(p.estado,'RECIBIDA_PARCIAL');assert.ok(p.documentos.some(d=>d.codigo==='NC-PROV-OC-2026-001'));
  const e=estadoOC(oc,'2026-12-15T09:00:00');assert.equal(e.estado,'PENDIENTE_PAGO');assert.equal(e.neto_cent,totalCent('INS-LATA',9500));assert.equal(e.descuento_cent,18290);assert.equal(e.saldo_cent,347510-100000);
  assert.equal(estadoOC(oc,'2026-12-15T02:00:00'),null,'antes de crearla no existe');
  // Contado / adelanto 50 %: no sale hasta que Finanzas paga el adelanto.
  const ad={id_oc:'OC-2026-002',insumo:'INS-ADIT',cantidad:4000,creada_sim:'2026-12-15T03:00:00',aprobada_sim:'2026-12-15T03:00:00',abonos:[]};
  assert.equal(estadoOC(ad,'2026-12-15T20:00:00').estado,'ESPERANDO_ADELANTO');
  assert.equal(cuentasPorPagar([ad],[],'2026-12-15T20:00:00')[0].estado,'ADELANTO_PENDIENTE');
});
test('MRP propone por lote económico cuando el proyectado a 48 h baja del reorden',()=>{
  const muchas=[1,2,3].map(i=>({id_plan:'E'+i,id_producto:'PRD-002',cajas:100,inicio:`2026-12-1${5+i%2}T1${i}:00:00`}));
  const d={inicio:'2026-12-15T00:00:00',ops:muchas,ocs:[],cisternas:[]},p=propuestasMRP(inventario(d,'2026-12-15T09:00:00'),d,'2026-12-15T09:00:00');
  assert.deepEqual(p.ocs.map(x=>[x.insumo,x.cantidad]),[['INS-LATA',15000]]);
});

test('DeepSeek solo puede proponer comandos permitidos y con los datos que escribió el usuario',async()=>{
  const {comandoValido,interpretarAbas}=await import('../lib/ia-abastecimiento.js');
  assert.ok(comandoValido('Aprobar OC-2026-001','oye, aprueba la 001 de latas'));
  assert.ok(comandoValido('Recibir OC-2026-003: 4800 conformes, 200 dañadas','llegaron las cajas de la 003, 4800 buenas y 200 aplastadas'));
  assert.ok(!comandoValido('Recibir OC-2026-003: 5000 conformes, 0 dañadas','llegaron las cajas de la 003'),'no inventa cantidades');
  assert.ok(!comandoValido('Borrar todo','borra todo'));
  assert.ok(comandoValido('Aprobar cisterna CIS-001','la cisterna 1 está bien, apruébala'));
  // Sin clave: el chat sigue con reglas.
  assert.equal((await interpretarAbas('hola',{},{env:{}})).motor,'reglas');
  // Con clave: usa la respuesta JSON del modelo y descarta un comando inválido.
  const pedir=async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({comando:'Facturar OC-2026-004 ref F001-9999',respuesta:'Falta la referencia'})}}]})});
  const r=await interpretarAbas('factura la 004',{},{env:{DEEPSEEK_API_KEY:'x'},pedir});assert.equal(r.comando,null);assert.equal(r.respuesta,'Falta la referencia');
});

test('Horarios reales: cisternas 24/7, proveedores L-V 07–18, sábado 07–13 y domingo cerrado',async()=>{
  const {horarioRecepcion,PROGRAMA_CISTERNAS,PROGRAMA_PROVEEDORES,CALS,CALS_HUACHIPA}=await import('../public/abas-modelo.js');
  assert.equal(PROGRAMA_CISTERNAS.length,4);assert.equal(PROGRAMA_PROVEEDORES.lv.length,4);assert.equal(PROGRAMA_PROVEEDORES.sab.length,2);
  assert.equal(horarioRecepcion('2026-12-14T10:00:00').abierto,true,'lunes');
  assert.equal(horarioRecepcion('2026-12-14T18:30:00').abierto,false,'lunes de noche');
  assert.equal(horarioRecepcion('2026-12-19T12:00:00').abierto,true,'sábado mañana');
  assert.equal(horarioRecepcion('2026-12-19T14:00:00').abierto,false,'sábado tarde');
  assert.equal(horarioRecepcion('2026-12-20T10:00:00').abierto,false,'domingo');
  assert.equal(horarioRecepcion('2026-12-20T10:00:00','ENV-GLO').abierto,true,'transferencia interna');
  assert.equal(CALS.length,7);assert.deepEqual(CALS_HUACHIPA.map(c=>c.id),['CAL-LUR','CAL-HUA','CAL-CAN','CAL-SUPE','CAL-TRU']);
});
test('Una OT abierta en el CAL suspende la cisterna programada; sin OT sigue su ciclo',async()=>{
  const {estadoCisterna}=await import('../public/abas-modelo.js');
  const c={id:'CIS-1215-0630',cal:'CAL-LUR',litros:28000,origen:'PROGRAMA',despacho_sim:'2026-12-15T05:20:00'};
  assert.equal(estadoCisterna(c,'2026-12-15T05:00:00').estado,'PROGRAMADA');
  assert.equal(estadoCisterna(c,'2026-12-15T05:30:00').estado,'LLENADO');
  const ot=[{id:'OT-PM-CAL-001',cal:'CAL-LUR',equipo:'Enfriador de placas',inicio:'2026-12-15T04:00:00',fin:null}];
  const s=estadoCisterna(c,'2026-12-15T05:30:00',ot);assert.equal(s.estado,'SUSPENDIDA');assert.match(s.texto,/OT-PM-CAL-001/);
  assert.equal(estadoCisterna(c,'2026-12-15T05:30:00',[{...ot[0],cal:'CAL-HUA'}]).estado,'LLENADO','la OT de otro CAL no afecta');
});
