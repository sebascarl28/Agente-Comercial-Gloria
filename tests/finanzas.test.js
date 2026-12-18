import test from 'node:test';
import assert from 'node:assert/strict';
import {costoEstandar,economiaPedido,asientoPedido,flujoPedido,finanzasGenerales,periodo,mantenimientoPeriodo,costoGuiaTMS} from '../public/fin-modelo.js';

test('Costo estándar por caja: MD según la BOM de Abastecimiento y conversión MOD + CIF',()=>{
  assert.equal(costoEstandar('PRD-003').md,21.16);assert.equal(costoEstandar('PRD-001').md,22.98);assert.equal(costoEstandar('PRD-002').md,71.56);
  assert.equal(costoEstandar('PRD-003').conversion,4.20);assert.equal(costoEstandar('PRD-001').conversion,5.20);assert.equal(costoEstandar('PRD-002').conversion,10.30);
  assert.equal(costoEstandar('PRD-003').total,25.36);
});
const rec={pedido:{id_pedido:'93fd7666-0000-4000-8000-000000000000',forma_pago:'CREDITO',total:8779.2},cliente:{plazo_credito_dias:30},finanzas:{porcentaje:0},
  cifras:{entregado:120,facturado:120},
  lineas:[{id_producto:'PRD-003',pedido:120,despachado:120,entregado:120,facturado:120,precio_unitario:62,descuento_pct:0}],
  guias:[{numero:'T001-000001',estado:'ENTREGADA',transporte:{vehiculo:'VEH-01',retraso_min:0,ruta:{real:true,id:'R1',km:30,min:60,peajes:6,costo:61.5,alternativas:[{id:'R1',costo:61.5},{id:'R2',costo:80}]},
    incidentes:[{tipo:'ACCIDENTE',aprobado:'2026-12-14T10:00:00',ruta_alterna:'R2'}]}}],
  recepciones:[{id:'r1',constancia:{numero:'POD-1'}}],facturas:[{id:'f1',numero:'F001-000001',fecha:'2026-12-14',subtotal:7440,igv:1339.2,total:8779.2}],
  cuentas_por_cobrar:[{id:'c1',id_factura:'f1',monto:8779.2,saldo:4000}],cobros:[{monto:4779.2,fecha:'2026-12-15',medio:'TRANSFERENCIA'}]};
test('Radiografía del pedido: cascada desde la venta hasta la utilidad neta',()=>{
  const e=economiaPedido(rec);
  assert.equal(e.base,'FACTURADO');assert.equal(e.venta_neta,7440);assert.equal(e.cogs.total,3043.2);
  assert.equal(e.utilidad_bruta,7440-3043.2);
  assert.equal(e.wms.total,174);
  assert.equal(e.tms_total,80,'ruta planificada 61.50 + desvío por accidente 18.50');
  assert.equal(e.contribucion,Math.round((7440-3043.2-174-80)*100)/100);
  assert.ok(e.cumple_umbral);assert.equal(e.ir,Math.round(e.uai*0.295*100)/100);
  assert.equal(e.saldo,4000);assert.equal(e.cobrado,4779.2);
});
test('El asiento PCGE cuadra (debe = haber) en cada glosa',()=>{
  const as=asientoPedido(rec);assert.ok(as.length>=4);
  for(const a of as){const d=a.lineas.reduce((s,l)=>s+l.debe,0),h=a.lineas.reduce((s,l)=>s+l.haber,0);assert.ok(Math.abs(d-h)<0.005,a.glosa);}
  assert.deepEqual(as[0].lineas.map(l=>l.cuenta.slice(0,2)),['12','40','70']);
});
test('Flujo del dinero: crédito → guía → POD → factura; cobro aún parcial',()=>{
  const f=flujoPedido(rec);assert.deepEqual(f.map(x=>x.hecho),[true,true,true,true,true,false]);
});
test('Precio por debajo del costo estándar genera alerta y margen bajo el umbral',()=>{
  const e=economiaPedido({...rec,lineas:[{id_producto:'PRD-002',pedido:10,despachado:10,entregado:10,facturado:10,precio_unitario:58,descuento_pct:0}],guias:[]});
  assert.ok(!e.cumple_umbral);assert.equal(e.alertas.length,1);
});
test('P&L general: la cascada es aritméticamente consistente y la caja parte de S/ 450 000',()=>{
  const g=finanzasGenerales({pedidos:[{eco:economiaPedido(rec)}],cxc:[{cobrado:4779.2,saldo:4000,vencimiento:'2027-01-13'}],cxp:[{saldo:1000,descuento:50}],pagosCxP:2000},'2026-12-14T12:00:00');
  const v=k=>g.pl.find(x=>x.k===k).v;
  assert.equal(Math.round((v('ventas')+v('cogs'))*100)/100,v('ub'));
  assert.equal(Math.round((v('ub')+v('opex'))*100)/100,v('ebitda'));
  assert.equal(Math.round((v('ebitda')+v('dep'))*100)/100,v('uai'));
  assert.equal(Math.round((v('uai')+v('ir'))*100)/100,v('neta'));
  assert.equal(g.caja.inicial,450000);assert.equal(g.cxc.pendiente,4000);assert.equal(g.cxp.pendiente,1000);
  assert.ok(g.presupuesto.ejecucion_pct>0);
});
test('Periodo y mantenimiento con el reloj simulado; TMS sin ruta no inventa costo',()=>{
  const p=periodo('2026-12-15T12:00:00');assert.equal(p.dias_mes,31);assert.equal(p.dias_transcurridos,14.5);
  const mt=mantenimientoPeriodo(p,'2026-12-15T12:00:00');
  assert.ok(mt.ots>0&&mt.total>0,'cuesta las OT del plan de Producción');assert.equal(mt.total,Math.round((mt.semanal+mt.mensual)*100)/100);
  assert.ok(mantenimientoPeriodo(p,'2026-12-15T12:00:00').total>mantenimientoPeriodo(p,'2026-12-05T12:00:00').total,'crece con el reloj');
  assert.equal(costoGuiaTMS({numero:'x',transporte:{}}),null);
});
