// Mantenimiento de planta: calendario semanal de OT, máquinas con imagen, horarios, rendimiento mensual
// y calendario mensual por máquina. Reloj operativo: fecha de la simulación + hora actual de Lima.
import {LINEAS_OP,MTTO_SEMANAL,MTTO_MENSUAL,SILOS_COMPARTIDOS,mantenimientos,estadoOT,detalleMaquinas,sumarDiasISO,aMin,horaDe} from './produccion-plan.js?v=6';
import {svgMaquina} from './maquinas-svg.js?v=1';
import {MTTO_CAJA} from './fin-modelo.js?v=5';
import {ahoraOperativo,avisoSimulada} from './produccion-ui.js?v=11';

const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const DIAS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'],DIAS_C=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const ORD=['','1.er','2.º','3.er','4.º'];
const dmy=iso=>{const d=String(iso).slice(0,10).split('-');return `${d[2]}/${d[1]}`;};
const diaSem=iso=>new Date(String(iso).slice(0,10)+'T12:00:00Z').getUTCDay();
const lunesDe=iso=>sumarDiasISO(iso,-((diaSem(iso)+6)%7));
const horas=m=>m>=60?`${Math.floor(m/60)} h${m%60?' '+m%60+' min':''}`:`${m} min`;

// Maestro de equipos PM: máquinas de las tres líneas + silos de leche cruda (único equipo compartido).
const AREAS={'LP-01':'Línea fresca · LP-01','LP-02':'Línea UHT · LP-02','LP-03':'Línea evaporada · LP-03',PLANTA:'Silos de leche cruda (compartidos)'};
const COMUNES=SILOS_COMPARTIDOS.map(([c,n])=>[c,n,'PLANTA']);
export function equipos(){
  const lista=[];
  for(const [prod,c] of Object.entries(LINEAS_OP))for(const [codigo,nombre] of c.maquinas)lista.push({codigo,nombre,area:c.linea,producto:prod,velocidad:`${c.R*60} cajas/h (línea)`});
  for(const [codigo,nombre,area] of COMUNES)lista.push({codigo,nombre,area});
  return lista;
}
// Descripción del plan de cada equipo: cuándo y de qué hora a qué hora.
function planesDe(codigo){
  const p=[];
  for(const s of MTTO_SEMANAL.filter(s=>s[2]===codigo)){
    const ini=s[1],fin=hm(ini,s[5]),disp=hm(ini,s[5]+s[6]);
    p.push({tipo:s[4],texto:s[4]==='Por condición'?`Inspección semanal (el día varía según su condición: martes, miércoles o viernes)`:`Cada ${DIAS[s[0]].toLowerCase()}`,horario:`${ini} – ${fin}`,liberacion:s[6]?`liberación hasta ${disp}`:'sin liberación (equipo en marcha)',dur:s[5]});
  }
  for(const m of MTTO_MENSUAL.filter(m=>m[2]===codigo)){
    const fin=hm(m[4],m[5]),disp=hm(m[4],m[5]+m[6]);
    p.push({tipo:m[7],texto:`${ORD[m[0]]} ${DIAS[m[1]].toLowerCase()} de cada mes`,horario:`${m[4]} – ${fin}`,liberacion:`liberación hasta ${disp}`,dur:m[5]});
  }
  return p;
}
function hm(h,min){const t=Number(h.slice(0,2))*60+Number(h.slice(3,5))+min;return `${String(Math.floor(t/60)%24).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;}

// Rendimiento del mes: disponibilidad (descontando mantenimiento + liberación), producción atribuible a nuestras OP y OT.
function rendimiento(eq,mes,planes,ahora){
  const [y,m]=mes.split('-').map(Number),dias=new Date(Date.UTC(y,m,0)).getUTCDate(),desde=`${mes}-01`,hasta=`${mes}-${String(dias).padStart(2,'0')}`;
  const total=dias*24*60,ot=mantenimientos(desde,hasta).filter(e=>e.codigo===eq.codigo);
  const parada=ot.reduce((a,e)=>a+(aMin(e.disponible)-aMin(e.inicio)),0);
  let prod=0,ops=0;
  if(eq.producto)for(const op of planes.filter(p=>p.inicio&&p.id_producto===eq.producto&&!String(p.id_plan).startsWith('INSP-')&&p.inicio.slice(0,7)===mes)){
    const x=detalleMaquinas(op.id_producto,op.cajas,op.inicio).find(q=>q.codigo===eq.codigo);if(x){prod+=x.ventana_min;ops++;}
  }
  const hechas=ot.filter(e=>aMin(e.disponible)<=aMin(ahora)).length;
  return {disponibilidad:(total-parada)/total,parada,prod,ops,ot:ot.length,hechas,ot_lista:ot};
}

let estado={maq:false,semana:0,area:'TODAS',datos:null,fecha:null,h:null,maquina:null};

function calendarioSemanal(fecha,ahora){
  const lunes=sumarDiasISO(lunesDe(fecha),estado.semana*7),dias=[...Array(7)].map((_,i)=>sumarDiasISO(lunes,i));
  const ev=mantenimientos(dias[0],dias[6]),hoy=ahora.slice(0,10);
  const cols=dias.map(d=>{
    const del=ev.filter(e=>e.fecha===d);
    return `<div class="mt-col ${d===hoy?'hoy':''}"><div class="mt-col-head"><b>${DIAS_C[diaSem(d)]}</b><span>${dmy(d)}</span></div>${del.length?del.map(e=>{const s=estadoOT(e,ahora);return `<button type="button" class="mt-ot ${e.tipo==='Por condición'?'cond':'prev'} fase-${s.fase.toLowerCase()}" data-mt-maquina="${esc(e.codigo)}" data-ot-live data-ot-ini="${e.inicio}" data-ot-fin="${e.fin_tecnico}" data-ot-disp="${e.disponible}" data-ot-tipo="${esc(e.tipo)}">
      <span class="mt-ot-hora">${horaDe(e.inicio)} – ${horaDe(e.fin_tecnico)}</span>${svgMaquina(e.equipo,'xs')}<b>${esc(e.codigo)}</b><small>${esc(e.equipo)}</small>
      <small class="mt-ot-lib">${e.liberacion_min?`Liberación hasta ${horaDe(e.disponible)}`:'Sin liberación'}</small><span class="mt-ot-estado" data-ot-estado>${esc(s.texto)}</span></button>`;}).join(''):'<p class="mt-vacio">Sin intervenciones</p>'}</div>`;
  }).join('');
  return `<section class="card mt-semana"><div class="mt-semana-head"><button type="button" class="btn sm outline" data-mt-semana="-1">‹ Semana anterior</button><h2>Semana del ${dmy(dias[0])} al ${dmy(dias[6])}</h2><button type="button" class="btn sm outline" data-mt-semana="1">Semana siguiente ›</button></div>
  <div class="mt-leyenda"><span class="prev">Preventivo</span><span class="cond">Inspección por condición</span><span>Horario: inicio – fin técnico · luego liberación posterior</span></div><div class="mt-grid">${cols}</div></section>`;
}
function tarjeta(eq,mes,planes,ahora){
  const r=rendimiento(eq,mes,planes,ahora),pl=planesDe(eq.codigo);
  const prox=mantenimientos(ahora.slice(0,10),sumarDiasISO(ahora.slice(0,10),62)).find(e=>e.codigo===eq.codigo&&aMin(e.disponible)>aMin(ahora));
  return `<article class="card mt-maq"><div class="mt-maq-img">${svgMaquina(eq.nombre,'md')}</div><div class="mt-maq-cuerpo">
    <div class="mt-maq-tit"><b>${esc(eq.codigo)}</b><span>${esc(eq.nombre)}</span></div><small class="mt-area">${esc(AREAS[eq.area]||eq.area)}</small>
    <ul class="mt-planes">${pl.length?pl.map(p=>`<li><span class="mt-tag ${p.tipo==='Por condición'?'cond':'prev'}">${esc(p.tipo)}</span>${esc(p.texto)} · <b>${p.horario}</b> <em>(${horas(p.dur)}; ${esc(p.liberacion)})</em></li>`).join(''):'<li class="mt-sin">Sin mantenimiento recurrente: se atiende por condición o falla.</li>'}</ul>
    <div class="mt-prox">${prox?`Próximo: <b>${DIAS[diaSem(prox.fecha)]} ${dmy(prox.fecha)} · ${horaDe(prox.inicio)}–${horaDe(prox.fin_tecnico)}</b>`:'Sin intervenciones en los próximos 2 meses'}</div>
    <div class="mt-rend"><div><small>Disponibilidad ${MESES[Number(mes.slice(5))-1]}</small><b>${(r.disponibilidad*100).toFixed(2)} %</b><div class="mt-bar"><i style="width:${(r.disponibilidad*100).toFixed(1)}%"></i></div></div>
      <div><small>Parada por mantenimiento</small><b>${horas(Math.round(r.parada))}</b></div>
      <div><small>Producción (nuestras OP)</small><b>${eq.producto?`${horas(Math.round(r.prod))} · ${r.ops} OP`:'No aplica'}</b></div>
      <div><small>OT del mes</small><b>${r.hechas}/${r.ot} ejecutadas</b></div></div>
    <button type="button" class="btn sm secondary" data-mt-maquina="${esc(eq.codigo)}">Ver calendario</button></div></article>`;
}
export function vistaMantenimientoPlan(datos,h,fecha){
  estado={...estado,datos,fecha,h};
  return `<div id="mtVista">${contenido()}</div>`;
}
function contenido(){
  const {datos,fecha,h}=estado,ahora=ahoraOperativo(fecha),mes=ahora.slice(0,7),planes=datos?.planes||[];
  const lista=equipos().filter(e=>estado.area==='TODAS'||e.area===estado.area);
  const conPlan=lista.filter(e=>planesDe(e.codigo).length),sinPlan=lista.filter(e=>!planesDe(e.codigo).length);
  const chips=['TODAS',...Object.keys(AREAS)].map(a=>`<button type="button" class="mt-chip ${estado.area===a?'sel':''}" data-mt-area="${a}">${a==='TODAS'?'Todas las áreas':esc(AREAS[a])}</button>`).join('');
  return `${h.head('🛠','Mantenimiento de planta','Calendario de mantenimiento preventivo e inspecciones por condición, horarios y rendimiento de cada máquina.')}
  <div class="card pp-reloj"><div><small>RELOJ OPERATIVO</small><b data-reloj-op>${DIAS[diaSem(ahora)]} ${dmy(ahora)} · ${ahora.slice(11,19)}</b>${avisoSimulada(fecha)}</div><div><small>PLAN</small><b>${MTTO_SEMANAL.length} semanales · ${MTTO_MENSUAL.length} mensuales</b></div><div><small>REGLA</small><b>Las OP no se cruzan con mantenimiento ni liberación</b></div></div>
  <section class="card ef-panel mt-entrega"><h2>Qué entrega Mantenimiento a los demás agentes</h2><ul>
    <li><b>Producción:</b> la disponibilidad de cada línea y de los silos compartidos. Una OP solo se programa fuera de las ventanas de mantenimiento y de la liberación posterior; por eso este calendario fija cuándo puede producirse cada OP y, con ello, la fecha que Comercial promete.</li>
    <li><b>Abastecimiento:</b> las OT en los centros de acopio (CAL) bloquean la carga y salida de cisternas de leche mientras dura el trabajo; el agente de Abastecimiento reprograma esas cisternas.</li>
    <li><b>Finanzas:</b> el costo del plan preventivo (S/ 1,450 por semana y S/ 4,800 por mes) se asigna a cada caja producida: ${Object.entries(MTTO_CAJA).map(([l,v])=>`${l} S/ ${v.toFixed(3)}`).join(' · ')}. Aparece como costo indirecto en la hoja de costos de cada pedido.</li></ul></section>
  ${calendarioSemanal(fecha,ahora)}
  <details class="card mt-todas" data-mt-maq ${estado.maq?'open':''}><summary><b>Máquinas y equipos</b><span>${conPlan.length} con plan de mantenimiento${sinPlan.length?` · ${sinPlan.length} sin mantenimiento recurrente`:''} · pulsa para ver el detalle de cada una</span></summary><div class="mt-chips">${chips}</div>
  <div class="mt-maqs">${conPlan.map(e=>tarjeta(e,mes,planes,ahora)).join('')}</div>
  ${sinPlan.length?`<details class="mt-otros"><summary>${sinPlan.length} equipos sin mantenimiento recurrente</summary><div class="mt-maqs">${sinPlan.map(e=>tarjeta(e,mes,planes,ahora)).join('')}</div></details>`:''}</details>
  <p class="pp-nota">Disponibilidad = horas del mes menos mantenimiento y liberación posterior. La utilización total de planta no está determinada: solo representamos tres productos. El mantenimiento de camiones y cisternas es de Raciemsa o del transportista, no de Planta.</p>`;
}
function calendarioMaquina(codigo){
  const eq=equipos().find(e=>e.codigo===codigo);if(!eq)return '';
  const ahora=ahoraOperativo(estado.fecha),mesBase=ahora.slice(0,7);
  const [y,m]=mesBase.split('-').map(Number),off=estado.mesOff||0,ref=new Date(Date.UTC(y,m-1+off,1)),mes=ref.toISOString().slice(0,7);
  const dias=new Date(Date.UTC(ref.getUTCFullYear(),ref.getUTCMonth()+1,0)).getUTCDate(),primero=`${mes}-01`;
  const ot=mantenimientos(primero,`${mes}-${String(dias).padStart(2,'0')}`).filter(e=>e.codigo===codigo);
  const vacias=(diaSem(primero)+6)%7,celdas=[...Array(vacias)].map(()=>'<div class="mt-dia vacio"></div>');
  for(let d=1;d<=dias;d++){const f=`${mes}-${String(d).padStart(2,'0')}`,del=ot.filter(e=>e.fecha===f);
    celdas.push(`<div class="mt-dia ${del.length?'con':''} ${f===ahora.slice(0,10)?'hoy':''}"><b>${d}</b>${del.map(e=>`<span class="mt-mini ${e.tipo==='Por condición'?'cond':'prev'}">${horaDe(e.inicio)}–${horaDe(e.fin_tecnico)}</span>`).join('')}</div>`);}
  const r=rendimiento(eq,mes,estado.datos?.planes||[],ahora);
  return `<div class="modal-head"><h2>${esc(eq.codigo)} · ${esc(eq.nombre)}</h2><button class="close-x" data-mt-cerrar aria-label="Cerrar">×</button></div>
  <div class="modal-body"><div class="mt-cal-top">${svgMaquina(eq.nombre,'md')}<div><small class="mt-area">${esc(AREAS[eq.area]||eq.area)}</small>
    <ul class="mt-planes">${planesDe(codigo).map(p=>`<li><span class="mt-tag ${p.tipo==='Por condición'?'cond':'prev'}">${esc(p.tipo)}</span>${esc(p.texto)} · <b>${p.horario}</b> <em>(${esc(p.liberacion)})</em></li>`).join('')||'<li class="mt-sin">Sin mantenimiento recurrente.</li>'}</ul>
    <div class="mt-rend compacto"><div><small>Disponibilidad</small><b>${(r.disponibilidad*100).toFixed(2)} %</b></div><div><small>Parada</small><b>${horas(Math.round(r.parada))}</b></div><div><small>OT</small><b>${r.hechas}/${r.ot}</b></div></div></div></div>
    <div class="mt-cal-nav"><button type="button" class="btn sm outline" data-mt-mes="-1">‹</button><h3>${MESES[ref.getUTCMonth()]} ${ref.getUTCFullYear()}</h3><button type="button" class="btn sm outline" data-mt-mes="1">›</button></div>
    <div class="mt-mes">${['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>`<div class="mt-dia-h">${d}</div>`).join('')}${celdas.join('')}</div>
    ${ot.length?`<table class="data-table mt-tabla"><thead><tr><th>Fecha</th><th>Tipo</th><th>Mantenimiento</th><th>Liberación</th><th>Disponible</th><th>Estado</th></tr></thead><tbody>${ot.map(e=>`<tr><td>${DIAS_C[diaSem(e.fecha)]} ${dmy(e.fecha)}</td><td>${esc(e.tipo)}</td><td>${horaDe(e.inicio)} – ${horaDe(e.fin_tecnico)} (${horas(e.mtto_min)})</td><td>${e.liberacion_min?horas(e.liberacion_min):'—'}</td><td>${horaDe(e.disponible)}</td><td>${esc(estadoOT(e,ahora).texto)}</td></tr>`).join('')}</tbody></table>`:'<p class="mt-vacio">Sin intervenciones este mes.</p>'}
  </div>`;
}
function abrirMaquina(codigo){
  let d=document.getElementById('mtDialog');
  if(!d){d=document.createElement('dialog');d.id='mtDialog';d.className='modal mt-dialog';document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target.closest('[data-mt-cerrar]'))d.close();const b=e.target.closest('[data-mt-mes]');if(b){estado.mesOff=(estado.mesOff||0)+Number(b.dataset.mtMes);d.innerHTML=calendarioMaquina(estado.maquina);}});}
  estado.maquina=codigo;estado.mesOff=0;d.innerHTML=calendarioMaquina(codigo);if(!d.open)d.showModal();
}
// Clics propios de la vista (semana, área, máquina), sin redibujar toda la aplicación.
document.addEventListener('click',e=>{
  const s=e.target.closest('[data-mt-semana]'),a=e.target.closest('[data-mt-area]'),m=e.target.closest('[data-mt-maquina]');
  const vista=document.getElementById('mtVista');
  if(s&&vista){estado.semana+=Number(s.dataset.mtSemana);vista.innerHTML=contenido();}
  else if(a&&vista){estado.area=a.dataset.mtArea;vista.innerHTML=contenido();}
  else if(m&&!e.target.closest('#mtDialog'))abrirMaquina(m.dataset.mtMaquina);
});
document.addEventListener('toggle',e=>{if(e.target?.dataset?.mtMaq!==undefined)estado.maq=e.target.open;},true);
export function actualizarMantenimiento(fecha){
  const ahora=ahoraOperativo(fecha);
  document.querySelectorAll('[data-reloj-op]').forEach(x=>{x.textContent=`${DIAS[diaSem(ahora)]} ${dmy(ahora)} · ${ahora.slice(11,19)}`;});
  for(const el of document.querySelectorAll('[data-ot-live]')){
    const s=estadoOT({inicio:el.dataset.otIni,fin_tecnico:el.dataset.otFin,disponible:el.dataset.otDisp,tipo:el.dataset.otTipo},ahora);
    const t=el.querySelector('[data-ot-estado]');if(t)t.textContent=s.texto;
    el.className=el.className.replace(/fase-\S+/,'fase-'+s.fase.toLowerCase());
  }
}
