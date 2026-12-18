import test from 'node:test';
import assert from 'node:assert/strict';
import {opcionesVehiculo,opcionesTripulacion,paradasCamion,ordenesSinGoogle,tramosSinGoogle,armarRuta,flotaDelDia} from '../public/tms-flujo.js';
import {telemetria} from '../public/tms-modelo.js';
const carga={cajas:80,peso_kg:960,volumen_m3:3.2,lineas:[{id_producto:'PRD-001',cajas:80}]};
test('Flota: llenos y vacíos bloqueados; solo parciales compatibles, ordenados por recomendación',()=>{
  const o=opcionesVehiculo(carga,'2026-12-16',{ventana:'09:00–12:00',destino:{lat:-12.05,lng:-76.97}});
  assert.ok(flotaDelDia('2026-12-16').some(v=>v.estado==='LLENO')&&flotaDelDia('2026-12-16').some(v=>v.estado==='VACIO'));
  for(const v of o.flota)if(['LLENO','VACIO'].includes(v.estado))assert.equal(v.habilitado,false);
  const hab=o.flota.filter(v=>v.habilitado);assert.ok(hab.length>=1);assert.equal(hab[0].id,o.recomendado);
  const fresca=opcionesVehiculo({...carga,lineas:[{id_producto:'PRD-003',cajas:80}]},'2026-12-16');for(const v of fresca.flota.filter(x=>x.habilitado))assert.ok(v.frio,'la fresca solo va en frío');
});
test('Ayudante bloqueado si la carga total del camión es menor a 300 cajas',()=>{
  const o=opcionesVehiculo(carga,'2026-12-16'),t=opcionesTripulacion(o.recomendado,carga,'2026-12-16');
  assert.equal(t.permite_ayudante,true);assert.equal(t.sugerido,t.total_cajas>=300);assert.ok(t.ayudantes.every(a=>a.habilitado===a.disponible));
});
test('Varias paradas: espera la confirmación en nuestro cliente y el retraso se suma a las siguientes',()=>{
  const o=opcionesVehiculo(carga,'2026-12-16'),ps=paradasCamion(o.recomendado,'2026-12-16',{id:'P1',cliente:'Alameda',lat:-12.05,lng:-76.97,cajas:80});
  const or=ordenesSinGoogle(ps),tg=tramosSinGoogle(or.sistema),r=armarRuta({id:'R1',orden:or.sistema,legs:tg.legs,pts:tg.pts,veh:o.recomendado,ventana:'09:00–12:00',fecha:'2026-12-16'});
  const t={vehiculo:o.recomendado,ruta:{km:r.km,min:r.min,pts:r.pts},paradas:r.paradas,salida_sim:'2026-12-16T'+r.hora_salida+':00',incidentes:[]};
  const fin=telemetria(t,'2026-12-16T23:00:00'),prop=fin.paradas.find(p=>p.propio);
  assert.equal(prop.estado,'EN_CLIENTE','sin confirmación el camión espera en nuestro cliente');
  const sig=fin.paradas.find(p=>p.orden===prop.orden+1);
  const a=telemetria({...t,pod_sim:prop.llegada_real},'2026-12-16T23:59:00'),b=telemetria({...t,pod_sim:prop.llegada_real.slice(0,11)+String(Number(prop.llegada_real.slice(11,13))+1).padStart(2,'0')+prop.llegada_real.slice(13)},'2026-12-16T23:59:00');
  if(sig){const sa=a.paradas.find(p=>p.orden===sig.orden).llegada_real,sb=b.paradas.find(p=>p.orden===sig.orden).llegada_real;assert.ok(sb>sa,'confirmar una hora más tarde retrasa la parada siguiente');}
  assert.equal(a.paradas.find(p=>p.propio).estado,'ENTREGADA');
});
