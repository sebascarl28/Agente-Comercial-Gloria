import test from 'node:test';
import assert from 'node:assert/strict';
import {prepararPedido,despachar,confirmarRecepcion,facturar,registrarCobro,seguimiento} from '../lib/recorrido.js';
import {repoMemoria} from './repo_memoria.mjs';

const POD={recibido_por:'Jorge Quispe',hora:'10:30'};
const VIE='2026-12-11',LUN='2026-12-14';

test('Crédito excedido: el abono previo se aplica a la factura y solo lo de crédito libera deuda',async()=>{
  // 520 cajas UHT = S/ 36,816; crédito disponible S/ 30,000 → abono previo S/ 6,816.
  const repo=repoMemoria({
    pedido:{id_pedido:'p-abono',id_cliente:'CLI-LA-001',estado:'REGISTRADO',total:36816,forma_pago:'CREDITO',plazo_credito_dias:30,abono_excedente:6816,
      lineas:[{id_producto:'PRD-001',cajas:520,precio_unitario:60,descuento_pct:0}],entregas:[{id_producto:'PRD-001',cajas:520,fecha:LUN,origen:'STOCK'}]},
    reservado:[{id_producto:'PRD-001',cajas:520}]
  });
  repo.inventario.deuda=30000;
  const h={id_pedido:'p-abono',hoy:VIE};
  await prepararPedido(repo,h);
  const guia=await despachar(repo,h);
  await confirmarRecepcion(repo,{...h,id_guia:guia.id,...POD});
  const {factura,cuenta_por_cobrar}=await facturar(repo,h);
  assert.equal(factura.total,36816);
  assert.equal(cuenta_por_cobrar.saldo,30000,'el abono de S/ 6,816 ya está cobrado');
  assert.equal(repo.inventario.deuda,30000,'el abono no toca la deuda de crédito');
  await registrarCobro(repo,{...h,id_cxc:cuenta_por_cobrar.id,monto:30000});
  assert.equal(repo.inventario.deuda,0);
  assert.equal((await seguimiento(repo,'p-abono')).pedido.estado,'COBRADO');
});

test('Cada entrega puede tener su dirección y horario: la guía usa los de la entrega en curso',async()=>{
  const repo=repoMemoria({
    pedido:{id_pedido:'p-dos',id_cliente:'CLI-LA-001',estado:'REGISTRADO',total:14160,forma_pago:'CONTADO',
      cliente:{razon_social:'La Alameda',direccion:'ALAMEDA – Gran Mercado Mayorista',distrito:'Santa Anita',ventana_desde:'09:00',ventana_hasta:'13:00'},
      lineas:[{id_producto:'PRD-001',cajas:200,precio_unitario:60,descuento_pct:0}],
      entregas:[{id_producto:'PRD-001',cajas:100,fecha:LUN,origen:'STOCK'},{id_producto:'PRD-001',cajas:100,fecha:'2026-12-16',origen:'STOCK',id_direccion:'DIR-2',ventana_desde:'14:00',ventana_hasta:'18:00'}]},
    reservado:[{id_producto:'PRD-001',cajas:200}]
  });
  repo.direccion=async id=>id==='DIR-2'?{direccion:'Mercado Ceres',distrito:'Ate',lat:-12.04,lng:-76.92}:null;
  const s1=await seguimiento(repo,'p-dos',{hoy:VIE});
  assert.equal(s1.cliente.direccion,'ALAMEDA – Gran Mercado Mayorista');assert.equal(s1.cliente.ventana_desde,'09:00');
  // Despachada y recibida la primera entrega, la siguiente va a la otra dirección y horario.
  repo.tablas.guias_remision.push({id:'g1',id_pedido:'p-dos',numero:'GR-001',fecha:LUN,lineas:[{id_producto:'PRD-001',cajas:100}],estado:'ENTREGADA'});
  const s2=await seguimiento(repo,'p-dos',{hoy:VIE});
  assert.equal(s2.cliente.direccion,'Mercado Ceres');assert.equal(s2.cliente.ventana_desde,'14:00');assert.equal(s2.cliente.tramo_fecha,'2026-12-16');
});
