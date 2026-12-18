// Simulación 3D del Centro Logístico (Three.js r170, servido desde /vendor). Entorno industrial completo:
// naves con racks selectivos de 4 niveles, pallets instanciados, montacargas con mástil y torreta, operarios articulados,
// red de abastecimiento (centros de acopio → planta → almacén), laboratorio QM y muelles con la flota. El movimiento se interpola en memoria a 60 FPS con el
// reloj de la simulación; los datos (lotes, pedido) llegan del servidor cada 8 s o tras una acción.
import * as THREE from './vendor/three.module.min.js';
import {NAVES,NIVELES,ALTURA_NIVEL,zRack,anchoBahia,coordPosicion,zonas,LAB,ruta,puntoEnRuta,otrosProductos,montacargasEnRecarga,
  TIEMPOS_INGRESO,estadoLote,asignarPosicion,loteCausal,actividadTurno,alertaCamara,tareaOtros} from './wms-modelo.js?v=2';
import {ahoraSim,ahoraSimMin} from './reloj-sim.js?v=2';
import {aMin} from './produccion-plan.js?v=6';
import {construirRed,animarRed} from './almacen-red3d.js?v=1';
import {crearFlujo,actualizarFlujo,layout as layoutFlujo} from './almacen-flujo3d.js?v=1';

const COLOR={EN_INSPECCION:0xf2b705,LIBERADO:0x16a34a,RESERVADO:0x2563eb,BLOQUEADO:0xdc2626,EN_RECEPCION:0xf97316,OTROS:0x9ca3af};
const MAX_PALLETS=1400;
let S=null;

// ---------- materiales y texturas procedurales ----------
const mat=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:0.7,metalness:0.05,...o});
const acero=()=>mat(0xd7dde4,{metalness:0.85,roughness:0.22});
function lienzo(w,h,dibujar,rep){
  const c=document.createElement('canvas');c.width=w;c.height=h;dibujar(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
  if(rep){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep[0],rep[1]);}
  return t;
}
const ruido=(x,w,h,n,a,col)=>{for(let i=0;i<n;i++){x.fillStyle=`rgba(${col},${Math.random()*a})`;x.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*2,1+Math.random()*2);}};
const TEX={};
function texturas(){
  TEX.asfalto=lienzo(256,256,(x,w,h)=>{x.fillStyle='#4b5059';x.fillRect(0,0,w,h);ruido(x,w,h,5000,0.25,'255,255,255');ruido(x,w,h,4000,0.3,'0,0,0');},[60,60]);
  TEX.pasto=lienzo(128,128,(x,w,h)=>{x.fillStyle='#6f9a4a';x.fillRect(0,0,w,h);ruido(x,w,h,3000,0.35,'40,80,20');ruido(x,w,h,1500,0.25,'180,220,120');},[80,80]);
  TEX.epoxi=lienzo(512,512,(x,w,h)=>{const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#c9ced6');g.addColorStop(1,'#bfc5cf');x.fillStyle=g;x.fillRect(0,0,w,h);
    ruido(x,w,h,6000,0.08,'0,0,0');ruido(x,w,h,3000,0.12,'255,255,255');x.strokeStyle='rgba(70,80,95,.35)';x.lineWidth=2;x.strokeRect(0,0,w,h);x.beginPath();x.moveTo(w/2,0);x.lineTo(w/2,h);x.moveTo(0,h/2);x.lineTo(w,h/2);x.stroke();},[14,10]);
  TEX.panelFrio=lienzo(256,256,(x,w,h)=>{x.fillStyle='#f4f7fb';x.fillRect(0,0,w,h);for(let i=0;i<w;i+=32){x.fillStyle='#dfe6ee';x.fillRect(i,0,3,h);}},[12,1]);
  TEX.panelSeco=lienzo(256,256,(x,w,h)=>{x.fillStyle='#e7e2d8';x.fillRect(0,0,w,h);for(let i=0;i<w;i+=16){x.fillStyle='#d3cdc0';x.fillRect(i,0,6,h);}x.fillStyle='#9aa3ad';x.fillRect(0,h-26,w,26);},[16,1]);
  TEX.cajas=lienzo(256,256,(x,w,h)=>{x.fillStyle='#c79a63';x.fillRect(0,0,w,h);ruido(x,w,h,1500,0.12,'90,60,20');x.strokeStyle='#8a6338';x.lineWidth=3;
    for(let i=0;i<=4;i++){x.beginPath();x.moveTo(0,i*h/4);x.lineTo(w,i*h/4);x.stroke();}for(let r=0;r<4;r++)for(let i=0;i<=3;i++){x.beginPath();x.moveTo(i*w/3+(r%2)*w/6,r*h/4);x.lineTo(i*w/3+(r%2)*w/6,(r+1)*h/4);x.stroke();}
    x.fillStyle='rgba(255,255,255,.45)';x.fillRect(w*0.46,0,w*0.08,h);x.fillRect(0,h*0.47,w,h*0.06);});
  TEX.madera=lienzo(128,64,(x,w,h)=>{x.fillStyle='#9a6b3f';x.fillRect(0,0,w,h);for(let i=0;i<5;i++){x.fillStyle=i%2?'#7c532d':'#a87a4b';x.fillRect(0,i*h/5,w,h/5-3);}ruido(x,w,h,600,0.2,'60,30,10');});
  TEX.puertaSeccional=lienzo(128,128,(x,w,h)=>{x.fillStyle='#cfd5dc';x.fillRect(0,0,w,h);x.strokeStyle='#8f99a5';x.lineWidth=3;for(let i=1;i<6;i++){x.beginPath();x.moveTo(0,i*h/6);x.lineTo(w,i*h/6);x.stroke();}x.fillStyle='#7d8894';x.fillRect(w*0.1,h*0.38,w*0.8,4);});
  TEX.chaleco=lienzo(64,64,(x,w,h)=>{x.fillStyle='#f97316';x.fillRect(0,0,w,h);x.fillStyle='#e5e7eb';x.fillRect(0,h*0.55,w,7);x.fillRect(0,h*0.25,w,5);});
  TEX.chalecoAm=lienzo(64,64,(x,w,h)=>{x.fillStyle='#d9f99d';x.fillRect(0,0,w,h);x.fillStyle='#e5e7eb';x.fillRect(0,h*0.55,w,7);x.fillRect(0,h*0.25,w,5);});
  TEX.logo=lienzo(512,128,(x,w,h)=>{x.fillStyle='#ffffff';x.fillRect(0,0,w,h);x.fillStyle='#b91c2b';x.font='bold 74px Georgia,serif';x.textBaseline='middle';x.fillText('GLORIA',24,h/2+4);x.fillStyle='#1e3a8a';x.font='600 30px Inter,system-ui,sans-serif';x.fillText('Distribución · DEPRODECA',270,h/2+4);});
}
function textoPlano(texto,{color='#facc15',fondo=null,ancho=8,alto=1.6,fuente=64}={}){
  const t=lienzo(1024,Math.round(1024*alto/ancho),(x,w,h)=>{if(fondo){x.fillStyle=fondo;x.fillRect(0,0,w,h);}x.fillStyle=color;x.font=`800 ${fuente}px Inter,system-ui,sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillText(texto,w/2,h/2);});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(ancho,alto),new THREE.MeshStandardMaterial({map:t,transparent:!fondo,roughness:0.9}));return m;
}
function etiqueta(texto,{color='#0f172a',fondo='rgba(255,255,255,.9)',escala=1,borde='#cbd5e1'}={}){
  const c=document.createElement('canvas'),x=c.getContext('2d'),f=34;x.font=`600 ${f}px Inter,system-ui,sans-serif`;
  const w=Math.ceil(x.measureText(texto).width)+36;c.width=w;c.height=f+24;
  x.font=`600 ${f}px Inter,system-ui,sans-serif`;x.fillStyle=fondo;x.strokeStyle=borde;x.lineWidth=3;x.beginPath();x.roundRect(2,2,w-4,c.height-4,14);x.fill();x.stroke();
  x.fillStyle=color;x.textBaseline='middle';x.fillText(texto,18,c.height/2+1);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,transparent:true}));s.renderOrder=10;s.scale.set(w/c.height*escala,escala,1);return s;
}
const caja=(w,h,d,m,sombra=true)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.castShadow=sombra;o.receiveShadow=true;return o;};
const cil=(r1,r2,h,m,seg=24)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,seg),m);o.castShadow=true;o.receiveShadow=true;return o;};

// ---------- operario articulado ----------
function operario({nombre=null,casco=0xfacc15,chaleco='naranja'}={}){
  const g=new THREE.Group(),piel=mat(0xe0b48f),pantalon=mat(0x1f2a44),bota=mat(0x111827);
  const torso=caja(0.62,0.78,0.34,new THREE.MeshStandardMaterial({map:chaleco==='naranja'?TEX.chaleco:TEX.chalecoAm,roughness:0.8}));torso.position.y=1.32;
  const cabeza=new THREE.Mesh(new THREE.SphereGeometry(0.19,16,12),piel);cabeza.position.y=1.92;cabeza.castShadow=true;
  const cas=new THREE.Mesh(new THREE.SphereGeometry(0.215,16,10,0,Math.PI*2,0,Math.PI/2),mat(casco,{roughness:0.35}));cas.position.y=1.96;
  const visera=caja(0.36,0.03,0.14,mat(casco));visera.position.set(0,1.97,0.2);
  g.add(torso,cabeza,cas,visera);
  const extremidad=(x,y,largo,ancho,m)=>{const p=new THREE.Group();p.position.set(x,y,0);const e=caja(ancho,largo,ancho,m);e.position.y=-largo/2;p.add(e);g.add(p);return p;};
  const pi=extremidad(-0.16,0.95,0.92,0.2,pantalon),pd=extremidad(0.16,0.95,0.92,0.2,pantalon);
  for(const p of [pi,pd]){const b=caja(0.22,0.12,0.32,bota);b.position.set(0,-0.9,0.05);p.add(b);}
  const bi=extremidad(-0.4,1.66,0.72,0.15,piel),bd=extremidad(0.4,1.66,0.72,0.15,piel);
  g.userData.miembros={pi,pd,bi,bd};g.userData.fase=0;g.userData.prev=null;
  if(nombre){const e=etiqueta(nombre,{escala:0.62,fondo:'rgba(15,23,42,.78)',color:'#f8fafc',borde:'rgba(255,255,255,.2)'});e.position.y=2.6;g.add(e);g.userData.etiqueta=e;}
  return g;
}
// Postura sentada (conductor de montacargas): muslos hacia adelante y brazos al volante.
function sentar(o,si){
  const m=o.userData.miembros;if(!m||o.userData.sentado===si)return;o.userData.sentado=si;
  m.pi.rotation.x=m.pd.rotation.x=si?-1.45:0;m.bi.rotation.x=m.bd.rotation.x=si?-0.95:0;
}
function caminar(o,p,y=0,dt=0.016){
  if(o.userData.sentado)return;
  const prev=o.userData.prev,d=prev?Math.hypot(p.x-prev.x,p.z-prev.z):0;
  o.position.set(p.x,y,p.z);if(p.dir!==undefined&&d>0.002)o.rotation.y=p.dir;
  o.userData.prev={x:p.x,z:p.z};
  const m=o.userData.miembros;if(!m)return;
  if(d>0.003&&d<3){o.userData.fase+=d*3.2;}else o.userData.fase*=0.9;
  const a=d>0.003&&d<3?Math.sin(o.userData.fase)*0.55:0;
  m.pi.rotation.x=a;m.pd.rotation.x=-a;m.bi.rotation.x=-a*0.8;m.bd.rotation.x=a*0.8;
}

// ---------- montacargas contrapesado ----------
function montacargas(id,{reservado=false}={}){
  const g=new THREE.Group(),amarillo=mat(reservado?0xf5b800:0xe2a400,{roughness:0.45,metalness:0.2}),negro=mat(0x1f2937,{roughness:0.6}),gris=mat(0x4b5563,{metalness:0.6,roughness:0.4});
  const chasis=caja(1.35,0.55,2.3,amarillo);chasis.position.set(0,0.62,0.1);
  const contrapeso=caja(1.4,0.75,0.55,amarillo);contrapeso.position.set(0,0.95,1.05);
  const asiento=caja(0.55,0.5,0.5,negro);asiento.position.set(0,1.15,0.45);
  g.add(chasis,contrapeso,asiento);
  // Jaula ROPS
  for(const [x,z] of [[-0.6,0.95],[0.6,0.95],[-0.6,-0.35],[0.6,-0.35]]){const p=caja(0.07,1.5,0.07,negro);p.position.set(x,1.65,z);g.add(p);}
  const techo=caja(1.3,0.06,1.4,negro);techo.position.set(0,2.4,0.3);g.add(techo);
  // Mástil doble y carro elevador con horquillas
  for(const x of [-0.45,0.45]){const r=caja(0.12,3.1,0.14,gris);r.position.set(x,1.85,-1.05);g.add(r);}
  const carro=new THREE.Group();carro.position.set(0,0,-1.2);
  const placa=caja(1.05,0.6,0.08,gris);placa.position.y=0.45;carro.add(placa);
  for(const x of [-0.3,0.3]){const u=caja(0.12,0.05,1.2,mat(0x9ca3af,{metalness:0.8,roughness:0.3}));u.position.set(x,0.18,-0.6);carro.add(u);}
  const carga=new THREE.Group();carga.position.set(0,0.22,-0.65);carga.visible=false;carro.add(carga);
  g.add(carro);
  // Ruedas, faros y torreta ámbar giratoria
  const ruedas=[];const rg=new THREE.CylinderGeometry(0.32,0.32,0.26,18),rm=mat(0x111827);
  for(const [x,z] of [[-0.68,0.85],[0.68,0.85],[-0.68,-0.6],[0.68,-0.6]]){const r=new THREE.Mesh(rg,rm);r.rotation.z=Math.PI/2;r.position.set(x,0.32,z);r.castShadow=true;g.add(r);ruedas.push(r);}
  for(const x of [-0.5,0.5]){const f=new THREE.Mesh(new THREE.SphereGeometry(0.08,10,8),new THREE.MeshStandardMaterial({color:0xfff7cc,emissive:0xfff3b0,emissiveIntensity:1.6}));f.position.set(x,2.35,-0.38);g.add(f);}
  const torreta=new THREE.Group();torreta.position.set(0,2.52,0.6);
  const domo=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.12,0.18,14),new THREE.MeshStandardMaterial({color:0xf59e0b,emissive:0xf59e0b,emissiveIntensity:1.4,transparent:true,opacity:0.9}));
  const destello=new THREE.Mesh(new THREE.ConeGeometry(0.5,1.3,12,1,true),new THREE.MeshBasicMaterial({color:0xffb020,transparent:true,opacity:0.18,side:THREE.DoubleSide,depthWrite:false}));
  destello.rotation.z=Math.PI/2;destello.position.x=0.65;
  const giro=new THREE.Group();giro.add(destello);torreta.add(domo,giro);g.add(torreta);
  const e=etiqueta(id,{escala:0.5,fondo:'rgba(255,255,255,.85)',color:'#334155'});e.position.y=3.3;g.add(e);
  g.userData={tipo:'montacargas',id,carro,carga,ruedas,giro,domo,prev:null};
  return g;
}
function colocarConductor(m,c){m.add(c);c.position.set(0,0.45,0.45);c.rotation.y=Math.PI;c.userData.prev=null;sentar(c,true);}
function moverMontacargas(m,p,alturaCarro=0,cargado=false,colorCarga=null){
  const prev=m.userData.prev,d=prev?Math.hypot(p.x-prev.x,p.z-prev.z):0;
  m.position.set(p.x,0,p.z);if(p.dir!==undefined&&d>0.002)m.rotation.y=p.dir+Math.PI;
  m.userData.prev={x:p.x,z:p.z};
  if(d<3)for(const r of m.userData.ruedas)r.rotation.x-=d/0.32;
  m.userData.carro.position.y+=(alturaCarro-m.userData.carro.position.y)*0.15;
  m.userData.carga.visible=cargado;
  if(cargado&&colorCarga!==null){const c=m.userData.carga;if(!c.children.length)c.add(palletSuelto(colorCarga));c.children[0].userData.banda.material.color.setHex(colorCarga);}
}
function palletSuelto(color){
  const g=new THREE.Group();
  const b=caja(1.2,0.14,1.0,new THREE.MeshStandardMaterial({map:TEX.madera}));b.position.y=0.07;
  const c=caja(1.12,0.95,0.95,new THREE.MeshStandardMaterial({map:TEX.cajas,roughness:0.85}));c.position.y=0.62;
  const banda=caja(1.14,0.1,0.97,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:0.35}));banda.position.y=1.12;
  g.add(b,c,banda);g.userData.banda=banda;return g;
}

// ---------- camión furgón ----------
function camion(refrigerado){
  const g=new THREE.Group(),blanco=mat(0xf8fafc,{roughness:0.5}),azul=mat(0x1e3a8a,{roughness:0.4,metalness:0.3}),negro=mat(0x111827);
  // Furgón hueco (piso, paredes, techo y puertas traseras abiertas) para ver la carga dentro.
  const paredM=mat(0xf8fafc,{roughness:0.5,transparent:true,opacity:1}),logoM=new THREE.MeshStandardMaterial({map:TEX.logo,transparent:true,opacity:1});
  const pisoF=caja(2.6,0.3,9,mat(0x9ca3af,{metalness:0.5,roughness:0.5}));pisoF.position.set(0,0.85,0);g.add(pisoF);
  const paredes=[];for(const s of [-1,1]){const pw=caja(0.08,2.6,9,paredM);pw.position.set(s*1.26,2.3,0);g.add(pw);paredes.push(pw);
    const l=new THREE.Mesh(new THREE.PlaneGeometry(6.5,1.6),logoM);l.position.set(s*1.31,2.4,0);l.rotation.y=s*Math.PI/2;g.add(l);paredes.push(l);}
  const frente=caja(2.6,2.6,0.08,paredM);frente.position.set(0,2.3,-4.46);g.add(frente);
  const techoF=caja(2.6,0.1,9,paredM);techoF.position.set(0,3.6,0);g.add(techoF);
  for(const s of [-1,1]){const pu=caja(1.3,2.6,0.06,paredM);pu.position.set(s*1.44,2.3,5.13);pu.rotation.y=s*-1.35;g.add(pu);}
  if(refrigerado){const u=caja(1.8,0.9,0.5,mat(0x94a3b8,{metalness:0.5}));u.position.set(0,3.1,-4.75);g.add(u);}
  const cab=caja(2.5,2.5,2.3,azul);cab.position.set(0,1.65,-5.9);g.add(cab);
  const vid=caja(2.3,0.9,0.05,mat(0x0f172a,{metalness:0.6,roughness:0.1}));vid.position.set(0,2.3,-7.06);g.add(vid);
  const rg=new THREE.CylinderGeometry(0.5,0.5,0.35,18);
  for(const z of [-5.9,2.2,3.5])for(const x of [-1.15,1.15]){const r=new THREE.Mesh(rg,negro);r.rotation.z=Math.PI/2;r.position.set(x,0.5,z);r.castShadow=true;g.add(r);}
  g.userData.furgon={paredM,logoM,techoF};
  return g;
}

// ---------- construcción de la escena ----------
function construir(){
  texturas();
  const wrap=document.createElement('div');wrap.className='wms3d-wrap';
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);
  // Cabecera de ubicación, pantalla completa y leyenda (persisten con la escena).
  const cab=document.createElement('div');cab.className='wms3d-cabecera';
  cab.innerHTML=`<div><b>CENTRO LOGÍSTICO GLORIA / DEPRODECA</b> — Planta Huachipa (Av. La Capitana 190, Lurigancho-Chosica, Lima)<small data-wms3d-sub>-12.0053, -76.9063</small></div>
    <div class="wms3d-cab-der"><span data-wms3d-reloj></span><button type="button" class="wms3d-fs" data-wms3d-fs>⛶ Pantalla completa</button></div>`;
  wrap.appendChild(cab);
  const pop=document.createElement('div');pop.className='wms3d-pop';pop.hidden=true;wrap.appendChild(pop);
  const leyenda=document.createElement('div');leyenda.className='wms3d-leyenda';
  leyenda.innerHTML=[['#f97316','Recepción'],['#f2b705','En inspección'],['#16a34a','Liberado'],['#2563eb','Reservado (pedido)'],['#dc2626','Bloqueado'],['#9ca3af','Otros productos']].map(([c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('');
  wrap.appendChild(leyenda);
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0xdfe8f3,0.0032);
  const camera=new THREE.PerspectiveCamera(42,1,0.5,2000);
  const S0={wrap,renderer,scene,camera,pop,cab,pick:[],actores:{},luces:{}};
  // Cielo con gradiente atmosférico.
  const cieloMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{arriba:{value:new THREE.Color(0x5f9fe0)},horizonte:{value:new THREE.Color(0xe6eef7)}},
    vertexShader:'varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}',
    fragmentShader:'uniform vec3 arriba;uniform vec3 horizonte;varying vec3 vP;void main(){float h=clamp(normalize(vP).y*1.6,0.,1.);gl_FragColor=vec4(mix(horizonte,arriba,pow(h,.7)),1.);}'});
  const cielo=new THREE.Mesh(new THREE.SphereGeometry(900,32,16),cieloMat);scene.add(cielo);S0.cielo=cieloMat;
  // Luces: hemisférica suave + sol con sombras PCF suaves.
  const hemi=new THREE.HemisphereLight(0xffffff,0x8d95a1,1.1);scene.add(hemi);S0.luces.hemi=hemi;
  const sol=new THREE.DirectionalLight(0xfff4e0,2.1);sol.position.set(60,120,80);sol.castShadow=true;
  sol.shadow.mapSize.set(2048,2048);Object.assign(sol.shadow.camera,{left:-120,right:120,top:90,bottom:-90,near:10,far:400});sol.shadow.bias=-0.0004;sol.shadow.normalBias=0.03;
  scene.add(sol);S0.luces.sol=sol;
  // Exterior: patio de asfalto, pasto perimetral, veredas amarillas y carriles de camiones.
  const pasto=new THREE.Mesh(new THREE.PlaneGeometry(1400,1400),new THREE.MeshStandardMaterial({map:TEX.pasto,roughness:1}));pasto.rotation.x=-Math.PI/2;pasto.position.y=-0.05;pasto.receiveShadow=true;scene.add(pasto);
  const asfalto=new THREE.Mesh(new THREE.PlaneGeometry(220,140),new THREE.MeshStandardMaterial({map:TEX.asfalto,roughness:0.95}));asfalto.rotation.x=-Math.PI/2;asfalto.position.set(12,0,-12);asfalto.receiveShadow=true;scene.add(asfalto);
  const lineaMat=new THREE.MeshBasicMaterial({color:0xf8fafc}),amarMat=new THREE.MeshStandardMaterial({color:0xfacc15,roughness:0.6});
  for(let x=-90;x<120;x+=8){const l=new THREE.Mesh(new THREE.PlaneGeometry(4,0.25),lineaMat);l.rotation.x=-Math.PI/2;l.position.set(x,0.02,-62);scene.add(l);}
  for(const [x,z,w,d] of [[12,9.5,200,1.4],[12,-79,220,1.6],[-99,-12,1.6,140],[123,-12,1.6,140]]){const v=new THREE.Mesh(new THREE.PlaneGeometry(w,d),amarMat);v.rotation.x=-Math.PI/2;v.position.set(x,0.03,z);v.receiveShadow=true;scene.add(v);}
  // Naves industriales.
  for(const [alm,n] of Object.entries(NAVES))construirNave(S0,alm,n);
  construirLaboratorio(S0);
  const H={THREE,caja,cil,mat,acero,lienzo,TEX,etiqueta,textoPlano,operario,caminar,sentar,montacargas,moverMontacargas,colocarConductor,palletSuelto};S0.H=H;
  construirRed(S0,H);
  // Pallets instanciados: base de madera, carga de cajas con fleje y banda de estado.
  const ip=(geo,m)=>{const im=new THREE.InstancedMesh(geo,m,MAX_PALLETS);im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.castShadow=true;im.receiveShadow=true;im.count=0;scene.add(im);return im;};
  S0.pBase=ip(new THREE.BoxGeometry(1.2,0.14,1.0),new THREE.MeshStandardMaterial({map:TEX.madera,roughness:0.9}));
  S0.pCarga=ip(new THREE.BoxGeometry(1.12,1,0.95),new THREE.MeshStandardMaterial({map:TEX.cajas,roughness:0.85}));
  S0.pBanda=ip(new THREE.BoxGeometry(1.14,0.09,0.97),new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.35}));
  S0.pBanda.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(MAX_PALLETS*3),3);
  S0.pick.push(S0.pCarga,S0.pBanda);S0.instInfo=[];
  // Anillos de progreso (sobre lotes de leche en inspección o en picking): solo de cerca o al pasar el mouse.
  S0.anillos=[];for(let i=0;i<24;i++){const a=anillo();a.visible=false;scene.add(a);S0.anillos.push(a);}
  // Actores: operarios con ficha, cuadrilla anónima, flota de montacargas, transpaleta y camiones.
  const A=S0.actores;
  const fichas=[['OP-WMS-REC','Carlos Mendoza',0xfacc15,'naranja'],['OP-QM-01','Dra. Elena Ríos',0xffffff,'lima'],['OP-WMS-SEB','Sebastián',0xfacc15,'naranja'],['OP-WMS-DES','Pedro Salazar',0xfacc15,'lima']];
  for(const [id,nombre,c,ch] of fichas){const o=operario({nombre,casco:c,chaleco:ch});o.traverse(x=>{if(x.isMesh)x.userData={tipo:'operario',id};});A[id]=o;scene.add(o);S0.pick.push(...meshes(o));}
  for(let i=0;i<8;i++){const o=operario({casco:i%3?0xfacc15:0xf97316,chaleco:i%2?'naranja':'lima'});o.traverse(x=>{if(x.isMesh)x.userData={tipo:'otros_operario'};});A['GRIS-'+i]=o;scene.add(o);S0.pick.push(...meshes(o));}
  for(const n of Object.values(NAVES))for(const id of n.montacargas){const m=montacargas(id,{reservado:n.reservados.includes(id)});m.traverse(x=>{if(x.isMesh&&!x.userData.tipo)x.userData={tipo:'montacargas',id};});A[id]=m;scene.add(m);S0.pick.push(...meshes(m));
    // Los montacargas de Otros productos llevan su operador sentado (anónimo); los de la leche, a Carlos cuando hace el putaway.
    {const c=operario({casco:0xf97316,chaleco:'naranja'});c.traverse(x=>{if(x.isMesh)x.userData={tipo:'otros_operario'};});colocarConductor(m,c);m.userData.conductor=c;S0.pick.push(...meshes(c));}}
  // Pallets sueltos: el que se ve en las horquillas, el que queda donde se deja y la marca de «Ubicar».
  S0.sueltos=[];S0.guardadas=new Map();
  S0.marca=new THREE.Group();{const haz=new THREE.Mesh(new THREE.CylinderGeometry(0.7,0.7,12,24,1,true),new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.35,side:THREE.DoubleSide,depthWrite:false}));haz.position.y=6.5;
    const aro=new THREE.Mesh(new THREE.TorusGeometry(0.95,0.1,10,36),new THREE.MeshBasicMaterial({color:0x06b6d4,depthTest:false}));aro.rotation.x=Math.PI/2;aro.renderOrder=12;
    const flecha=new THREE.Mesh(new THREE.ConeGeometry(0.55,1.1,20),new THREE.MeshBasicMaterial({color:0x0891b2,depthTest:false}));flecha.rotation.x=Math.PI;flecha.position.y=2.2;flecha.renderOrder=12;
    S0.marca.add(haz,aro,flecha);S0.marca.userData={aro,flecha};}
  S0.marca.visible=false;scene.add(S0.marca);
  S0.camiones=[];
  for(const [alm,n] of Object.entries(NAVES))for(let i=0;i<n.muelles;i++){const c=camion(alm==='ALM-FRIO');const x=n.x0+(n.x1-n.x0)*(i+1)/(n.muelles+1);c.position.set(x,0,n.z0-6.2);c.userData={...c.userData,alm,x,i};scene.add(c);S0.camiones.push(c);}
  // Flujo físico del pedido: picking por viajes, staging/packing/embalaje y carga al camión asignado.
  S0.flujo=crearFlujo(S0,H);S0.ocultosFlujo=new Set();
  S0.flujo.ocultarLotes=ids=>{for(const id of ids){const i=S.instPorLote?.get(id);if(i!==undefined){ocultarInstancia(i,true);S.ocultosFlujo.add(i);}}};
  // Cámara orbital: arrastrar = girar, Mayús/derecho = desplazar, rueda = acercar.
  S0.orbita={...PRESETS.panoramica()};S0.objetivo=null;
  instalarControles(S0);
  return S0;
}
const meshes=o=>{const r=[];o.traverse(x=>{if(x.isMesh)r.push(x);});return r;};
function anillo(){
  const c=document.createElement('canvas');c.width=c.height=128;
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,transparent:true}));s.scale.set(1.5,1.5,1);s.renderOrder=11;s.userData={c,t,pct:-1};return s;
}
function pintarAnillo(s,pct,color){
  if(s.userData.pct===pct&&s.userData.color===color)return;s.userData.pct=pct;s.userData.color=color;
  const x=s.userData.c.getContext('2d');x.clearRect(0,0,128,128);
  x.beginPath();x.arc(64,64,52,0,Math.PI*2);x.fillStyle='rgba(15,23,42,.72)';x.fill();
  x.lineWidth=11;x.strokeStyle='rgba(255,255,255,.18)';x.beginPath();x.arc(64,64,44,0,Math.PI*2);x.stroke();
  x.strokeStyle=color;x.lineCap='round';x.beginPath();x.arc(64,64,44,-Math.PI/2,-Math.PI/2+Math.PI*2*pct/100);x.stroke();
  x.fillStyle='#fff';x.font='800 30px Inter,system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(pct+'%',64,66);s.userData.t.needsUpdate=true;
}

function construirNave(S0,alm,n){
  const scene=S0.scene,fria=alm==='ALM-FRIO',w=n.x1-n.x0,d=n.z1-n.z0,cx=(n.x0+n.x1)/2,cz=(n.z0+n.z1)/2,H=10;
  const piso=new THREE.Mesh(new THREE.BoxGeometry(w,0.2,d),new THREE.MeshStandardMaterial({map:TEX.epoxi,roughness:0.35,metalness:0.05,color:fria?0xe3ecf7:0xf1ede6}));
  piso.position.set(cx,0.0,cz);piso.receiveShadow=true;scene.add(piso);
  // Muros perimetrales (fondo y laterales altos; frente bajo con portones de recepción).
  const panel=new THREE.MeshStandardMaterial({map:(fria?TEX.panelFrio:TEX.panelSeco).clone(),roughness:0.8,side:THREE.DoubleSide});
  const muro=(x,z,ww,dd,h=H)=>{const m=caja(ww,h,dd,panel);m.position.set(x,h/2,z);scene.add(m);return m;};
  muro(n.x0,cz,0.35,d);muro(n.x1,cz,0.35,d);
  // Fondo con puertas seccionales de muelle.
  const ancho=w/(n.muelles+1);
  // El muro de muelles tiene su propio material: se vuelve translúcido mientras se carga el camión del pedido.
  const panelF=panel.clone();(S0.fondo||(S0.fondo={}))[alm]=panelF;S0.puertasMuelle=S0.puertasMuelle||[];
  for(let i=0;i<=n.muelles;i++){const x0=i===0?n.x0:n.x0+ancho*i+2.2,x1=i===n.muelles?n.x1:n.x0+ancho*(i+1)-2.2;const m=caja(x1-x0,H,0.35,panelF);m.position.set((x0+x1)/2,H/2,n.z0);scene.add(m);}
  for(let i=1;i<=n.muelles;i++){const x=n.x0+ancho*i;const p=new THREE.Mesh(new THREE.PlaneGeometry(4.4,4.6),new THREE.MeshStandardMaterial({map:TEX.puertaSeccional,roughness:0.6}));p.position.set(x,2.3,n.z0+0.2);scene.add(p);S0.puertasMuelle.push({alm,x,mesh:p});
    const dintel=caja(4.4,H-4.6,0.35,panelF);dintel.position.set(x,4.6+(H-4.6)/2,n.z0);scene.add(dintel);
  }
  // Frente: muro bajo (deja ver el interior) y portones de recepción con cortinas de lamas en la cámara fría.
  muro(cx,n.z1,w,0.35,2.2);
  const puertas=fria?[zonas(alm).recepcion.x]:[zonas(alm).recepcion.x,zonas(alm).recepcion.x+10];
  for(const x of puertas){
    for(const s of [-1,1]){const c=caja(0.3,5,0.4,mat(0x374151,{metalness:0.6}));c.position.set(x+s*2.3,2.5,n.z1);scene.add(c);}
    const dint=caja(4.9,0.5,0.4,mat(0x374151,{metalness:0.6}));dint.position.set(x,5,n.z1);scene.add(dint);
    if(fria)for(let i=0;i<9;i++){const l=new THREE.Mesh(new THREE.PlaneGeometry(0.48,4.6),new THREE.MeshStandardMaterial({color:0xcfe8ff,transparent:true,opacity:0.32,side:THREE.DoubleSide,roughness:0.1}));l.position.set(x-2+i*0.5,2.4,n.z1+0.05);scene.add(l);}
  }
  // Columnas H y cerchas reticuladas del techo (sin cubierta para ver el interior).
  const colGeo=new THREE.BoxGeometry(0.45,H,0.45),colMat=mat(0x64748b,{metalness:0.7,roughness:0.35});
  const cols=[];for(let x=n.x0;x<=n.x1+0.1;x+=w/6)for(const z of [n.z0,n.z1])cols.push([x,z]);
  const colIM=new THREE.InstancedMesh(colGeo,colMat,cols.length),m4=new THREE.Matrix4();
  cols.forEach(([x,z],i)=>{m4.makeTranslation(x,H/2,z);colIM.setMatrixAt(i,m4);});colIM.castShadow=true;scene.add(colIM);
  const barra=new THREE.BoxGeometry(0.16,0.16,1),cercha=[];
  for(let x=n.x0;x<=n.x1+0.1;x+=w/6){
    cercha.push([x,H+0.9,cz,0.2,0.2,d,0]);cercha.push([x,H,cz,0.2,0.2,d,0]);
    for(let z=n.z0;z<n.z1;z+=3){cercha.push([x,H+0.45,z+1.5,0.12,0.12,Math.hypot(3,0.9),Math.atan2(0.9,3)*((Math.round((z-n.z0)/3))%2?1:-1)]);}
  }
  for(let z=n.z0;z<=n.z1;z+=d/4)cercha.push([cx,H+0.9,z,w,0.18,0.18,0]);
  const cIM=new THREE.InstancedMesh(barra,colMat,cercha.length),q=new THREE.Quaternion(),e=new THREE.Euler(),sc=new THREE.Vector3(),pos=new THREE.Vector3();
  cercha.forEach(([x,y,z,sx,sy,sz,rx],i)=>{e.set(rx,0,0);q.setFromEuler(e);sc.set(sx/0.16,sy/0.16,sz);pos.set(x,y,z);m4.compose(pos,q,sc);cIM.setMatrixAt(i,m4);});scene.add(cIM);
  // Iluminación LED (blanco-azulado en frío, cálido en seco) y luces de trabajo nocturno.
  for(let x=n.x0+6;x<n.x1;x+=w/4)for(let z=n.z0+6;z<n.z1;z+=d/3){const l=caja(3,0.08,0.3,new THREE.MeshStandardMaterial({color:0xffffff,emissive:fria?0xdbeafe:0xfff3d6,emissiveIntensity:1.6}),false);l.position.set(x,H-0.2,z);scene.add(l);}
  const interior=new THREE.PointLight(fria?0xbfdcff:0xffe1b3,fria?240:300,Math.max(w,d)*1.3,1.6);interior.position.set(cx,H-1,cz);scene.add(interior);
  S0.luces[alm]=interior;
  // Piso: zonas delimitadas, cebras, flechas de tránsito y letreros de pasillo.
  const z=zonas(alm),pintar=(x,zz,ww,dd,c,op=0.9)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(ww,dd),new THREE.MeshStandardMaterial({color:c,transparent:true,opacity:op,roughness:0.6}));p.rotation.x=-Math.PI/2;p.position.set(x,0.11,zz);p.receiveShadow=true;scene.add(p);return p;};
  const marco=(x,zz,ww,dd,c)=>{for(const [a,b,c2,d2] of [[x,zz-dd/2,ww,0.16],[x,zz+dd/2,ww,0.16],[x-ww/2,zz,0.16,dd],[x+ww/2,zz,0.16,dd]])pintar(a,b,c2,d2,c);};
  const rotulo=(t,x,zz,c='#facc15',ancho=9)=>{const m=textoPlano(t,{color:c,ancho,alto:1.3});m.rotation.x=-Math.PI/2;m.position.set(x,0.12,zz);scene.add(m);};
  const recW=fria?16:26;
  marco(z.recepcion.x+(fria?0:5),z.recepcion.z,recW,6,0xf97316);rotulo('RECEPCIÓN',z.recepcion.x+(fria?0:5),z.recepcion.z+1.6,'#f97316');
  marco(cx,z.staging.z,w-12,6,0x6366f1);rotulo('STAGING',cx-w/4,z.staging.z,'#818cf8');
  {const xa=n.x0+7,xb=layoutFlujo(alm).otrosHasta;for(let i=0;i<5;i++)pintar(xa+i*(xb-xa)/4,z.staging.z,0.12,5.6,0xa5b4fc);}
  marco(z.jaula.x,z.jaula.z,9,6,0xdc2626);rotulo('JAULA BLOQUEADOS',z.jaula.x,z.jaula.z+1.6,'#ef4444',8);
  rotulo('RACKS',n.x1-9,zRack(alm,1)+2.5,'#facc15',6);
  for(let k=1;k<=n.racks;k++){
    const zp=zRack(alm,k)+2.5;pintar(cx+2.5,zp-1.9,w-14,0.12,0xfacc15);
    rotulo(fria?`PASILLO F-${String(k).padStart(2,'0')}`:`PASILLO ${'ABCDEF'[k-1]}`,n.x0+12,zp,'#facc15',8);
    for(let x=n.x0+22;x<n.x1-8;x+=14){const f=textoPlano('➜',{color:'#e5e7eb',ancho:2,alto:1.2,fuente:150});f.rotation.x=-Math.PI/2;f.position.set(x,0.12,zp);scene.add(f);}
  }
  pintar(z.lateral_x,cz,2.2,d-4,0x94a3b8,0.25);
  for(let i=0;i<8;i++)pintar(n.x0+8+i*0.8,n.z1-8.5,0.45,2.4,0xfacc15);
  construirRacks(S0,alm,n);
  // Cámara fría: indicadores digitales de temperatura en los muros.
  if(fria){S0.termometros=[];for(const [x,zz,ry] of [[n.x0+0.25,cz,Math.PI/2],[n.x1-0.25,cz-6,-Math.PI/2],[cx,n.z0+0.25,0]]){
    const c=document.createElement('canvas');c.width=256;c.height=110;const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(2.6,1.1),new THREE.MeshBasicMaterial({map:t}));m.position.set(x,5,zz);m.rotation.y=ry;scene.add(m);S0.termometros.push({c,t,valor:null});}}
  const titulo=etiqueta(fria?'ALM-FRIO · Cámara Fría':'ALM-ATE · Cámara Seca',{escala:4.2,color:fria?'#1d4ed8':'#9a3412'});titulo.position.set(cx,H+6,n.z0);scene.add(titulo);
  // Estación de carga de baterías.
  const carga=pintar(n.x0+7,n.z1-14.5,8,3,0x86efac,0.7);rotulo('CARGA BATERÍAS',n.x0+7,n.z1-14.5,'#166534',6);
}

function construirRacks(S0,alm,n){
  const scene=S0.scene,ab=anchoBahia(alm),alto=ALTURA_NIVEL.at(-1)+1.7,m4=new THREE.Matrix4(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),sc=new THREE.Vector3(1,1,1),e=new THREE.Euler();
  const azul=mat(0x1d4ed8,{metalness:0.55,roughness:0.4}),naranja=mat(0xea580c,{metalness:0.45,roughness:0.45});
  const par=[],vig=[],cru=[];
  for(let k=1;k<=n.racks;k++){
    const zr=zRack(alm,k);
    for(let b=0;b<=n.bahias;b++){const x=n.x0+5+b*ab;
      for(const dz of [-0.6,0.6])par.push([x,alto/2,zr+dz]);
      for(let j=0;j<4;j++)cru.push([x,0.8+j*(alto-0.8)/4,zr,j%2?0.9:-0.9]);}
    for(let b=0;b<n.bahias;b++)for(let lv=1;lv<=NIVELES;lv++)for(const dz of [-0.6,0.6])vig.push([n.x0+5+(b+0.5)*ab,ALTURA_NIVEL[Math.min(lv,NIVELES-1)]-(lv<NIVELES?0.12:-1.55),zr+dz]);
    const cart=textoPlano(`PASILLO ${n.prefijo}-${String(k).padStart(2,'0')}`,{color:'#ffffff',fondo:'#1e3a8a',ancho:4,alto:0.8,fuente:70});cart.position.set(n.x0+5-0.1,alto+0.6,zr);cart.rotation.y=-Math.PI/2;scene.add(cart);
    const cart2=cart.clone();cart2.position.x=n.x1-5+0.1;cart2.rotation.y=Math.PI/2;scene.add(cart2);
  }
  const imPar=new THREE.InstancedMesh(new THREE.BoxGeometry(0.11,alto,0.11),azul,par.length);par.forEach(([x,y,z],i)=>{m4.makeTranslation(x,y,z);imPar.setMatrixAt(i,m4);});
  const imVig=new THREE.InstancedMesh(new THREE.BoxGeometry(ab-0.12,0.14,0.08),naranja,vig.length);vig.forEach(([x,y,z],i)=>{m4.makeTranslation(x,y,z);imVig.setMatrixAt(i,m4);});
  const imCru=new THREE.InstancedMesh(new THREE.BoxGeometry(0.05,0.05,1.45),azul,cru.length);cru.forEach(([x,y,z,r],i)=>{e.set(r,0,0);q.setFromEuler(e);pos.set(x,y,z);m4.compose(pos,q,sc);imCru.setMatrixAt(i,m4);});
  for(const im of [imPar,imVig,imCru]){im.castShadow=true;im.receiveShadow=true;scene.add(im);}
}

function construirLaboratorio(S0){
  const scene=S0.scene,{x,z,ancho,fondo}=LAB,H=3.4;
  const piso=caja(ancho,0.15,fondo,mat(0xf1f5f9,{roughness:0.3}));piso.position.set(x,0.08,z);scene.add(piso);
  const vidrio=new THREE.Mesh(new THREE.BoxGeometry(ancho,H,fondo),new THREE.MeshStandardMaterial({color:0xbfe6ff,transparent:true,opacity:0.16,roughness:0.05,metalness:0.1,depthWrite:false}));
  vidrio.position.set(x,H/2,z);vidrio.userData={tipo:'laboratorio'};scene.add(vidrio);S0.pick.push(vidrio);S0.labVidrio=vidrio;
  const alu=mat(0xcbd5e1,{metalness:0.9,roughness:0.25});
  const borde=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(ancho,H,fondo)),new THREE.LineBasicMaterial({color:0x94a3b8}));borde.position.copy(vidrio.position);scene.add(borde);
  for(let i=-ancho/2;i<=ancho/2+0.01;i+=ancho/6)for(const s of [-1,1]){const m=caja(0.08,H,0.08,alu);m.position.set(x+i,H/2,z+s*fondo/2);scene.add(m);}
  const blanco=mat(0xffffff,{roughness:0.4});
  for(const [dx,dz] of [[-3.5,-2.5],[3.5,-2.5],[0,2.2]]){const t=caja(4,0.9,1.4,blanco);t.position.set(x+dx,0.45,z+dz);scene.add(t);
    const mic=new THREE.Group();const b=caja(0.3,0.06,0.3,mat(0x111827));const c=cil(0.05,0.05,0.5,mat(0x111827));c.position.y=0.28;mic.add(b,c);mic.position.set(x+dx-1,0.95,z+dz);scene.add(mic);
    for(let i=0;i<5;i++){const tubo=cil(0.04,0.04,0.25,mat(0xfef3c7,{transparent:true,opacity:0.8}),8);tubo.position.set(x+dx+0.4+i*0.15,1.03,z+dz);scene.add(tubo);}}
  S0.incubadoras=[];
  for(let i=0;i<3;i++){const inc=caja(1.1,1.7,0.9,mat(0xe5e7eb,{metalness:0.4}));inc.position.set(x-ancho/2+1+i*1.3,0.85,z+fondo/2-0.7);scene.add(inc);
    const vis=new THREE.Mesh(new THREE.PlaneGeometry(0.7,0.6),new THREE.MeshStandardMaterial({color:0xfde68a,emissive:0xfbbf24,emissiveIntensity:0.8}));vis.position.set(inc.position.x,1.1,inc.position.z-0.46);vis.rotation.y=Math.PI;scene.add(vis);S0.incubadoras.push(vis);}
  const e=etiqueta('Laboratorio QM',{escala:1.6,color:'#0369a1'});e.position.set(x,H+1.2,z);scene.add(e);
}

// ---------- controles de cámara ----------
function instalarControles(S0){
  const el=S0.renderer.domElement;let drag=null,movido=0;
  el.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey};movido=0;el.setPointerCapture(e.pointerId);});
  el.addEventListener('pointermove',e=>{
    if(!drag){S0.hover={x:e.clientX,y:e.clientY};return;}
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;movido+=Math.abs(dx)+Math.abs(dy);S0.objetivo=null;S0.manualHasta=performance.now()+25000;
    const o=S0.orbita;if(drag.pan){const k=o.r/700,s=Math.sin(o.th),c=Math.cos(o.th);o.target.x-=(dx*c-dy*s)*k;o.target.z-=(dx*s+dy*c)*k;}
    else{o.th-=dx*0.005;o.ph=Math.max(0.2,Math.min(1.38,o.ph-dy*0.004));}
    if(S0.seguir&&movido>40)dejarDeSeguir();});
  el.addEventListener('pointerup',e=>{const fue=drag&&movido<6;drag=null;if(fue)seleccionar(e);});
  el.addEventListener('pointerleave',()=>{S0.hover=null;});
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('wheel',e=>{e.preventDefault();S0.objetivo=null;S0.manualHasta=performance.now()+25000;S0.orbita.r=Math.max(8,Math.min(280,S0.orbita.r*(1+Math.sign(e.deltaY)*0.08)));},{passive:false});
}
const PRESETS={
  panoramica:()=>({target:new THREE.Vector3(12,0,-4),r:150,th:0,ph:0.74}),
  fria:()=>({target:new THREE.Vector3(-40,1,-15),r:66,th:-0.28,ph:0.88}),
  seca:()=>({target:new THREE.Vector3(52,1,-18),r:88,th:0.26,ph:0.86}),
  lab:()=>({target:new THREE.Vector3(LAB.x,1,LAB.z),r:24,th:0.2,ph:0.95}),
  pedido:()=>{const f=S?.flujo?.foco;if(f)return {target:new THREE.Vector3(f.target.x,f.target.y,f.target.z),r:f.r,th:f.th,ph:f.ph};const p=S?.focoPedido||{x:52,z:-30};return {target:new THREE.Vector3(p.x,1.5,p.z),r:30,th:0.15,ph:0.85};},
  red:()=>({target:new THREE.Vector3(10,0,75),r:235,th:Math.PI*0.96,ph:0.98})
};
// Vista elegida a mano: pausa el enfoque automático; «pedido» lo reanuda.
export function vistaCamara(nombre){if(!S)return;S.objetivo=(PRESETS[nombre]||PRESETS.panoramica)();
  if(nombre==='pedido'){S.manualHasta=0;S.focoK=null;}else S.manualHasta=performance.now()+600000;}

// ---------- selección (Raycaster) ----------
const raycaster=new THREE.Raycaster(),puntero=new THREE.Vector2();
function impacto(cx,cy){
  const r=S.renderer.domElement.getBoundingClientRect();
  puntero.set((cx-r.left)/r.width*2-1,-(cy-r.top)/r.height*2+1);raycaster.setFromCamera(puntero,S.camera);
  for(const h of raycaster.intersectObjects(S.pick,false)){
    if(h.object.isInstancedMesh){const info=S.instInfo[h.instanceId];if(info)return info;continue;}
    if(h.object.userData?.tipo)return h.object.userData;
  }
  return null;
}
function seleccionar(e){
  const u=impacto(e.clientX,e.clientY),r=S.renderer.domElement.getBoundingClientRect();
  const html=u?S.opciones?.describir?.(u,S.datos)||'':'';
  if(!html){S.pop.hidden=true;return;}
  S.pop.innerHTML=`<button class="wms3d-cerrar" aria-label="Cerrar">✕</button>${html}`;S.pop.hidden=false;S.pop.classList.remove('abierto');
  S.pop.style.left=Math.min(r.width-300,Math.max(8,e.clientX-r.left+12))+'px';S.pop.style.top=Math.min(r.height-80,Math.max(56,e.clientY-r.top-20))+'px';
}

// ---------- datos → pallets instanciados ----------
const m4=new THREE.Matrix4(),vPos=new THREE.Vector3(),vQ=new THREE.Quaternion(),vEsc=new THREE.Vector3(),colorTmp=new THREE.Color();
function lotesPropiosAhora(ahora){
  return (S.datos?.wms?.lotes||[]).map(l=>loteCausal(l,ahora)).filter(l=>l&&Number(l.cajas)>0).map(l=>{const e=estadoLote(l,ahora);return {...l,estado_wms:e.estado,subfase:e.subfase||null,pct:e.pct,pct_calidad:e.pct_calidad};});
}
function reconstruir(ahora){
  let n=0;S.instInfo=[];S.lotesPos=[];S.instPorPos=new Map();S.guardadas=new Map();S.instPorLote=new Map();
  const poner=(x,y,z,color,alto,info)=>{if(n>=MAX_PALLETS)return;
    vQ.identity();vPos.set(x,y+0.07,z);vEsc.set(1,1,1);m4.compose(vPos,vQ,vEsc);S.pBase.setMatrixAt(n,m4);
    vPos.set(x,y+0.14+alto/2,z);vEsc.set(1,alto,1);m4.compose(vPos,vQ,vEsc);S.pCarga.setMatrixAt(n,m4);
    vPos.set(x,y+0.14+alto+0.045,z);vEsc.set(1,1,1);m4.compose(vPos,vQ,vEsc);S.pBanda.setMatrixAt(n,m4);
    S.pBanda.setColorAt(n,colorTmp.setHex(color));S.instInfo[n]=info;n++;};
  const lotes=lotesPropiosAhora(ahora),ocupadas=new Set(lotes.filter(l=>/^[FA]-/.test(l.posicion||'')).map(l=>l.posicion));
  const enRec={'ALM-FRIO':0,'ALM-ATE':0},enJaula={'ALM-FRIO':0,'ALM-ATE':0};
  S.putaways=[];
  for(const l of lotes){
    const alm=l.almacen in NAVES?l.almacen:'ALM-ATE',z=zonas(alm);
    const color=l.subfase?COLOR.EN_RECEPCION:COLOR[l.estado_wms]||COLOR.LIBERADO,alto=Math.min(1.35,0.75+Number(l.cajas)/180);
    const info={tipo:'lote',id_lote:l.id_lote};
    if(l.subfase==='PUTAWAY'){const destino=coordPosicion(l.posicion)||coordPosicion(asignarPosicion(alm,ocupadas));S.putaways.push({lote:l,alm,destino,desde:{x:z.recepcion.x+enRec[alm]*1.5,z:z.recepcion.z},color});continue;}
    let p;
    if(l.subfase==='RECEPCION'){const i=enRec[alm]++;p={x:z.recepcion.x-4+(i%5)*1.5,y:0.1,z:z.recepcion.z-1+Math.floor(i/5)*1.4};}
    else if(l.estado_wms==='BLOQUEADO'){const i=enJaula[alm]++;p={x:z.jaula.x-3+(i%4)*1.6,y:0.1,z:z.jaula.z-1.2+Math.floor(i/4)*1.4};}
    else{const c=coordPosicion(l.posicion);if(!c)continue;p={x:c.x,y:c.y,z:c.z};}
    S.instPorLote.set(l.id_lote,n);poner(p.x,p.y,p.z,color,alto,info);S.lotesPos.push({l,p:{x:p.x,y:p.y+alto+0.6,z:p.z}});
  }
  const otros=otrosProductos(ahora,ocupadas);S.otros=otros;
  const st={'ALM-FRIO':0,'ALM-ATE':0},rc={'ALM-FRIO':0,'ALM-ATE':0};
  for(const l of otros.lotes){
    const z=zonas(l.almacen),info={tipo:'otros',almacen:l.almacen},alto=0.85+(l.cajas%3)*0.15;
    if(String(l.posicion).startsWith('ST-')){const i=st[l.almacen]++,xa=NAVES[l.almacen].x0+3,xb=layoutFlujo(l.almacen).otrosHasta,porFila=Math.max(1,Math.floor((xb-xa)/1.7));
      poner(xa+0.6+(i%porFila)*1.7,0.1,z.staging.z-1.4+Math.floor(i/porFila)*1.6,COLOR.OTROS,alto,info);}
    else if(l.estado==='EN_RECEPCION'){const i=rc[l.almacen]++;poner(z.recepcion.x+3+(i%5)*1.5,0.1,z.recepcion.z+0.6+Math.floor(i/5)*1.3,COLOR.OTROS,alto,info);}
    else{const c=coordPosicion(l.posicion);if(c){if(l.base)S.instPorPos.set(l.posicion,n);poner(c.x,c.y,c.z,COLOR.OTROS,alto,info);}}
  }
  // Pallets de Otros que la flota puede mover (stock base, estable) y huecos libres de N2–N4 por nave.
  const ocupTodas=new Set([...ocupadas,...otros.lotes.map(l=>l.posicion)]);
  S.basePorNave={};S.libresPorNave={};
  for(const alm of Object.keys(NAVES)){const pre=NAVES[alm].prefijo+'-';
    S.basePorNave[alm]=[...S.instPorPos.keys()].filter(p=>p.startsWith(pre));
    S.libresPorNave[alm]=[];for(let k=1;k<=NAVES[alm].racks;k++)for(let h=1;h<=NAVES[alm].bahias*NIVELES;h++){const p=`${pre}${String(k).padStart(2,'0')}-${String(h).padStart(2,'0')}`;if((h-1)%NIVELES>0&&!ocupTodas.has(p))S.libresPorNave[alm].push(p);}}
  for(const im of [S.pBase,S.pCarga,S.pBanda]){im.count=n;im.instanceMatrix.needsUpdate=true;im.computeBoundingSphere();im.computeBoundingBox?.();}
  S.pBanda.instanceColor.needsUpdate=true;
  const idPed=S.datos?.rec?.pedido?.id_pedido;
  const res=lotes.filter(l=>(l.pedidos||[]).some(x=>x.id_pedido===idPed)).map(l=>({c:coordPosicion(l.posicion),l})).filter(x=>x.c);
  S.focoPedido=res.length?{x:res.reduce((s,r)=>s+r.c.x,0)/res.length,z:res.reduce((s,r)=>s+r.c.z,0)/res.length}:null;
  S.reservasPedido=res.map(r=>r.c);S.lotesPedido=new Set(res.map(r=>r.l.id_lote));S.posLote=new Map(res.map(r=>[r.l.id_lote,r.c]));
}

// ---------- animación ----------
const ciclo=(ms,periodo,desfase=0)=>(((ms+desfase)%periodo)+periodo)%periodo/periodo;
const idaVuelta=(pts,f)=>f<0.5?puntoEnRuta(pts,f*2):puntoEnRuta([...pts].reverse(),(f-0.5)*2);
function animarOtrosMC(ms,id,alm,i,franja,recarga){
  const m=S.actores[id],n=NAVES[alm],z=zonas(alm);
  if(recarga.includes(id)){moverMontacargas(m,{x:n.x0+4+i*2.2,z:n.z1-14.5,dir:Math.PI},0,false);m.userData.domo.material.color.setHex(0x22c55e);m.userData.domo.material.emissive.setHex(0x22c55e);return;}
  m.userData.domo.material.color.setHex(0xf59e0b);m.userData.domo.material.emissive.setHex(0xf59e0b);
  if(m.userData.conductor)m.userData.conductor.visible=true;
  const periodo=38000+i*5000,f=ciclo(ms,periodo,i*9000),vuelta=Math.floor((ms+i*9000)/periodo),par=Math.floor(vuelta/2),ida=vuelta%2===0;
  // Par de ciclos: ida lleva el pallet de A a B; la vuelta lo regresa de B a A. Así nunca aparece ni desaparece de golpe.
  const base=S.basePorNave?.[alm]||[],libres=S.libresPorNave?.[alm]||[],sel=(lista,k)=>lista.length?lista[(par*7+i*13+k)%lista.length]:null;
  const codA=sel(base,0);let A=codA?{...coordPosicion(codA),cod:codA}:null,B;
  if(franja==='RECEPCION'){A={x:z.recepcion.x+3+i*3,z:z.recepcion.z+1.5};const c=sel(libres,3);B=c?{...coordPosicion(c)}:null;}
  else if(franja==='STAGING'||franja==='DESPACHO'){B={x:z.staging.x-8+i*5+(par%3)*2,z:z.staging.z-1};}
  else{const c=sel(franja==='NOCTURNO'?libres.filter(p=>(Number(p.slice(-2))-1)%NIVELES===1):libres,5)||sel(libres,5);B=c?{...coordPosicion(c)}:null;}
  if(!A||!B){moverMontacargas(m,{x:n.x0+4+i*2.2,z:n.z1-14.5,dir:Math.PI},0,false);return;}
  const O=ida?A:B,D=ida?B:A,pts=ruta(O,{x:D.x,z:D.z,pasillo_z:D.pasillo_z},alm);
  // Levanta en origen (0–0.1), viaja cargado (0.1–0.45), eleva y deja en destino (0.45–0.6), vuelve vacío (0.6–1).
  let p,alt=0.1,carga;
  if(f<0.1){p=puntoEnRuta(pts,0);alt=(O.y||0)*Math.sin(f/0.1*Math.PI)+0.1;carga=f>=0.05;}
  else if(f<0.45){p=puntoEnRuta(pts,(f-0.1)/0.35);carga=true;}
  else if(f<0.6){p=puntoEnRuta(pts,1);const g=(f-0.45)/0.15;alt=(D.y||0)*Math.sin(g*Math.PI)+0.1;carga=g<0.5;}
  else{p=puntoEnRuta([...pts].reverse(),(f-0.6)/0.4);carga=false;}
  moverMontacargas(m,p,alt,carga,COLOR.OTROS);
  // ¿Dónde está el pallet ahora? en A, en las horquillas o en B.
  const enA=ida?f<0.05:f>=0.525,enB=ida?f>=0.525:f<0.05;
  if(A.cod)ocultarInstancia(S.instPorPos.get(A.cod),!enA);
  else if(enA)suelto(A.x,0.1,A.z,COLOR.OTROS);
  if(enB)suelto(B.x,B.y??0.1,B.z,COLOR.OTROS);
  return p;
}
const mOculta=new THREE.Matrix4().makeScale(0,0,0);
function ocultarInstancia(idx,ocultar){
  if(idx===undefined)return;const g=S.guardadas.get(idx);
  if(ocultar&&!g){const m=[new THREE.Matrix4(),new THREE.Matrix4(),new THREE.Matrix4()];[S.pBase,S.pCarga,S.pBanda].forEach((im,k)=>{im.getMatrixAt(idx,m[k]);im.setMatrixAt(idx,mOculta);im.instanceMatrix.needsUpdate=true;});S.guardadas.set(idx,m);}
  else if(!ocultar&&g){[S.pBase,S.pCarga,S.pBanda].forEach((im,k)=>{im.setMatrixAt(idx,g[k]);im.instanceMatrix.needsUpdate=true;});S.guardadas.delete(idx);}
}
let sueltoN=0;
function suelto(x,y,z,color){
  if(sueltoN>=S.sueltos.length){const p=palletSuelto(color);S.scene.add(p);S.sueltos.push(p);}
  const p=S.sueltos[sueltoN++];p.visible=true;p.position.set(x,y,z);p.userData.banda.material.color.setHex(color);return p;
}
function animar(ms){
  sueltoN=0;
  const ahora=ahoraSim(),t=ahoraSimMin(),A=S.actores,rec=S.datos?.rec,act=actividadTurno(ahora),dt=0.016;
  if(!S.ultimo||Math.abs(t-S.ultimo)>=1||S.sucio){reconstruir(ahora);S.ultimo=t;S.sucio=false;}
  // Día / noche: sol, cielo y luces de trabajo.
  const h=Number(ahora.slice(11,13))+Number(ahora.slice(14,16))/60,dia=Math.max(0,Math.sin((h-6)/12*Math.PI));
  S.luces.sol.intensity=0.25+2.0*dia;S.luces.hemi.intensity=0.35+0.8*dia;
  S.cielo.uniforms.arriba.value.setHex(dia>0.15?0x5f9fe0:0x0b1730);S.cielo.uniforms.horizonte.value.setHex(dia>0.15?0xe6eef7:0x334466);
  S.scene.fog.color.setHex(dia>0.15?0xdfe8f3:0x1e2a44);
  for(const alm of Object.keys(NAVES))S.luces[alm].intensity=(alm==='ALM-FRIO'?240:300)*(act.noche?2.2:1);
  // Termómetros de la cámara fría.
  const temp=S.datos?.wms?.camara?.temperatura_c??alertaCamara(ahora).temperatura_c;
  for(const th of S.termometros||[])if(th.valor!==temp){th.valor=temp;const x=th.c.getContext('2d');x.fillStyle='#020617';x.fillRect(0,0,256,110);x.fillStyle=temp>6?'#f87171':'#38bdf8';x.font='800 64px ui-monospace,monospace';x.textAlign='center';x.textBaseline='middle';x.fillText(String(temp.toFixed?temp.toFixed(1):temp).replace('.',',')+' °C',128,60);th.t.needsUpdate=true;}
  const recarga=montacargasEnRecarga(ahora).map(r=>r.id);
  // Montacargas reservados a la leche: estacionados o haciendo el putaway real (Carlos).
  const parquear=(id,i,alm)=>{const n=NAVES[alm];moverMontacargas(A[id],{x:n.x0+4+i*2.2,z:n.z1-14.5,dir:Math.PI},0,false);};
  parquear('MC-F1',0,'ALM-FRIO');parquear('MC-A1',0,'ALM-ATE');parquear('MC-A2',1,'ALM-ATE');
  for(const id of ['MC-F1','MC-A1','MC-A2'])A[id].userData.conductor.visible=false;
  const carlos=A['OP-WMS-REC'];let carlosOcupado=false;S.posDinamica={};
  for(const pw of S.putaways||[]){
    if(!pw.destino)continue;
    const {lote,alm,destino,desde,color}=pw,mcId=alm==='ALM-FRIO'?'MC-F1':lote.id_producto==='PRD-002'?'MC-A2':'MC-A1',ing=TIEMPOS_INGRESO[lote.id_producto];
    const f=Math.max(0,Math.min(1,(t-aMin(lote.fin)-ing.recepcion)/ing.putaway));
    const pts=ruta(desde,{x:destino.x,z:destino.z,pasillo_z:destino.pasillo_z},alm);
    let p,alt=0.1,carga=true;
    if(f<0.55)p=puntoEnRuta(pts,f/0.55);else if(f<0.75){p=puntoEnRuta(pts,1);const g=(f-0.55)/0.2;alt=destino.y*Math.sin(Math.min(1,g)*Math.PI)+0.1;carga=g<0.5;}else{p=puntoEnRuta([...pts].reverse(),(f-0.75)/0.25);carga=false;}
    moverMontacargas(A[mcId],p,alt,carga,color);
    S.posDinamica[lote.id_lote]={x:p.x,y:carga?alt+1:1,z:p.z,etapa:f<0.55?'Putaway · trasladando al rack':f<0.75?'Putaway · elevando al nivel N'+(destino.nivel+1):'Putaway · lote dejado en '+(lote.posicion||'rack'),pct:Math.round(f*100)};
    if(f>=0.65)suelto(destino.x,destino.y,destino.z,COLOR.EN_INSPECCION);
    // Carlos conduce el primer putaway; si hay otro a la vez, lo lleva un operador de recepción.
    if(!carlosOcupado){if(carlos.parent!==A[mcId])colocarConductor(A[mcId],carlos);carlosOcupado=true;}
    else A[mcId].userData.conductor.visible=true;
  }
  if(!carlosOcupado&&carlos.parent!==S.scene){S.scene.add(carlos);sentar(carlos,false);carlos.rotation.set(0,0,0);carlos.userData.prev=null;}
  if(!carlosOcupado){const enRec=lotesPropiosAhora(ahora).find(l=>l.subfase==='RECEPCION'),z=zonas(enRec?enRec.almacen:'ALM-ATE');
    const pts=[{x:z.recepcion.x-3,z:z.recepcion.z+2},{x:z.recepcion.x+4,z:z.recepcion.z+2}];caminar(carlos,idaVuelta(pts,ciclo(ms,enRec?6000:14000)));}
  // Dra. Elena: entre mesas, incubadoras y microscopio si hay lotes en cuarentena.
  const enQM=lotesPropiosAhora(ahora).filter(l=>l.estado_wms==='EN_INSPECCION'),elena=A['OP-QM-01'];
  const ptsLab=[{x:LAB.x-4,z:LAB.z-1.2},{x:LAB.x+3.5,z:LAB.z-1.2},{x:LAB.x+3.5,z:LAB.z+1},{x:LAB.x-4.5,z:LAB.z+2.6},{x:LAB.x-4,z:LAB.z-1.2}];
  if(enQM.length)caminar(elena,puntoEnRuta(ptsLab,ciclo(ms,16000)));else caminar(elena,{x:LAB.x,z:LAB.z+1,dir:Math.PI});
  S.labVidrio.material.opacity=enQM.length?0.2+0.05*Math.sin(ms/500):0.14;
  for(const v of S.incubadoras)v.material.emissiveIntensity=enQM.length?0.8+0.4*Math.sin(ms/300):0.25;
  // Flujo físico del pedido (picking por viajes → staging/packing/embalaje → carga al camión asignado).
  const seb=A['OP-WMS-SEB'],pedro=A['OP-WMS-DES'];
  const G=S.guia&&S.guia.id_pedido===rec?.pedido?.id_pedido?S.guia:null;
  const preparado=rec&&rec.cifras?.preparado>=rec.cifras?.pedido;
  const prevOc=S.ocultosFlujo;S.ocultosFlujo=new Set();
  const F=actualizarFlujo(S.flujo,ms,{rec,G,items:S.datos?.items,wms:S.datos?.wms,fase:S.datos?.fase,ahora,seb,pedro});
  for(const i of prevOc)if(!S.ocultosFlujo.has(i))ocultarInstancia(i,false);
  const almP=F.principal||'ALM-ATE',LP=layoutFlujo(almP);
  // Sebastián: sin viaje en curso, revisa el carril del pedido en staging. Pedro: en la zona de pre-carga y muelle.
  if(!F.usaSeb)caminar(seb,idaVuelta([{x:LP.carril.x,z:LP.carril.z-1.6},{x:LP.carril.x+9,z:LP.carril.z-1.6}],ciclo(ms,16000)));
  if(pedro.parent===S.scene)caminar(pedro,idaVuelta([{x:LP.muelle-3.2,z:LP.z0+4.1},{x:LP.muelle+3.2,z:LP.z0+4.1}],ciclo(ms,F.ff==='PRECARGA'?9000:18000)));
  // Flota de Otros productos (24 h, 3 turnos): MC-F2, MC-F3, MC-A3, MC-A4 siempre en movimiento.
  [['MC-F2','ALM-FRIO',0],['MC-F3','ALM-FRIO',1],['MC-A3','ALM-ATE',0],['MC-A4','ALM-ATE',1]].map(([id,alm,i])=>animarOtrosMC(ms,id,alm,i,act.franja,recarga));
  // Cuadrilla de fondo según la franja horaria.
  for(let i=0;i<8;i++){
    const o=A['GRIS-'+i],alm=i<3?'ALM-FRIO':'ALM-ATE',n=NAVES[alm],z=zonas(alm),k=1+(i%n.racks),zr=zRack(alm,k)+2.5;
    let pts;
    if(act.franja==='RECEPCION')pts=[{x:z.recepcion.x-4,z:z.recepcion.z+1},{x:z.recepcion.x+6,z:z.recepcion.z+1},{x:z.recepcion.x+6,z:z.recepcion.z-2}];
    else if(act.franja==='ROTACION')pts=i===7?[{x:zonas('ALM-ATE').recepcion.x,z:NAVES['ALM-ATE'].z1+3},{x:LAB.x+4,z:NAVES['ALM-ATE'].z1+3},{x:LAB.x+4,z:LAB.z+5}]:[{x:z.lateral_x,z:zr},{x:n.x1-7,z:zr}];
    else if(act.franja==='STAGING'||act.franja==='DESPACHO'){const mx=n.x0+(n.x1-n.x0)*(1+(i%n.muelles))/(n.muelles+1);pts=[{x:z.staging.x-8+(i%4)*4,z:z.staging.z},{x:mx,z:z.staging.z},{x:mx,z:n.z0+1}];}
    else pts=[{x:z.lateral_x,z:zr},{x:n.x1-7,z:zr}];
    caminar(o,idaVuelta(pts,ciclo(ms,20000+i*3700,i*4100)));
  }
  // Camiones: en despacho (18–22) salen y vuelven a sus bahías; el del pedido activo espera en su muelle.
  for(const c of S.camiones){const {alm,x,i}=c.userData,n=NAVES[alm];let zz=n.z0-6.2;
    const nuestro=F.muelleNuestro!=null&&alm===almP&&Math.abs(x-F.muelleNuestro)<0.1,fu=c.userData.furgon;
    // Camión asignado: furgón translúcido y sin techo para ver la carga; la flota de esa nave queda en sus muelles.
    if(fu){const op=nuestro?0.22:1;fu.paredM.opacity=fu.logoM.opacity=op;fu.paredM.depthWrite=fu.logoM.depthWrite=!nuestro;fu.techoF.visible=!nuestro;}
    if(act.franja==='DESPACHO'&&!(F.muelleNuestro!=null&&alm===almP)){const f=ciclo(ms,40000,i*11000);zz=f<0.3?n.z0-6.2-f/0.3*30:f<0.6?n.z0-36.2:n.z0-36.2+(f-0.6)/0.4*30;}
    c.position.set(x,0,zz);
    // Puerta seccional del muelle: se enrolla arriba cuando hay un camión acoplado.
    const pu=S.puertasMuelle.find(d=>d.alm===alm&&Math.abs(d.x-x)<0.1);if(pu){const y=zz>n.z0-7?6.9:2.3;pu.mesh.position.y+=(y-pu.mesh.position.y)*0.08;}}
  for(const [alm,m] of Object.entries(S.fondo||{})){const tr=F.ff==='CARGA'&&alm===almP;if(m.transparent!==tr){m.transparent=tr;m.opacity=tr?0.28:1;m.depthWrite=!tr;m.needsUpdate=true;}}
  // Torretas ámbar giratorias.
  for(const id of ['MC-F1','MC-F2','MC-F3','MC-A1','MC-A2','MC-A3','MC-A4'])A[id].userData.giro.rotation.y=ms/180+id.charCodeAt(4);
  animarRed(S,ms);
  // Anillos de progreso: lotes en inspección o del pedido en picking, solo de cerca o con el mouse encima.
  let hov=null;if(S.hover&&(!S.ultHover||ms-S.ultHover>120)){S.ultHover=ms;const u=impacto(S.hover.x,S.hover.y);S.hovId=u?.tipo==='lote'?u.id_lote:null;}hov=S.hovId;
  let k=0;const cam=S.camera.position;
  for(const {l,p} of S.lotesPos||[]){
    if(k>=S.anillos.length)break;
    const insp=l.estado_wms==='EN_INSPECCION',pick=S.lotesPedido?.has(l.id_lote)&&rec&&!preparado;
    if(!insp&&!pick)continue;
    const cerca=Math.hypot(cam.x-p.x,cam.y-p.y,cam.z-p.z)<34;
    if(!cerca&&hov!==l.id_lote)continue;
    const a=S.anillos[k++];a.visible=true;a.position.set(p.x,p.y+0.4,p.z);
    const pct=insp?l.pct_calidad:Math.min(100,Math.round(100*(rec.picking_borrador||[]).reduce((s,b)=>s+Number(b.cajas),0)/Math.max(1,rec.cifras.pedido)));
    pintarAnillo(a,pct,insp?'#fbbf24':'#60a5fa');
  }
  for(;k<S.anillos.length;k++)S.anillos[k].visible=false;
  for(let k2=sueltoN;k2<S.sueltos.length;k2++)S.sueltos[k2].visible=false;
  // Ubicar: haz y aro pulsante sobre el pallet. Seguimiento: la cámara acompaña al lote, al montacargas o al operario.
  if(S.marcaHasta&&ms<S.marcaHasta){S.marca.visible=true;S.marca.userData.aro.scale.setScalar(1+0.25*Math.sin(ms/160));S.marca.userData.flecha.position.y=2.2+0.4*Math.sin(ms/220);}else S.marca.visible=false;
  if(S.seguir)seguirLote(ms,rec,preparado);
  // Cámara: enfoque automático por etapa (picking = sigue al operario; packing = estación de staging; despacho = muelle),
  // salvo que el usuario haya movido la cámara hace poco o esté siguiendo un lote.
  const o=S.orbita,fo=F.foco;
  if(fo&&!S.seguir&&!(S.manualHasta>ms)){const tg=new THREE.Vector3(fo.target.x,fo.target.y,fo.target.z);
    if(S.focoK!==fo.k){S.focoK=fo.k;S.objetivo={target:tg,r:fo.r,th:fo.th,ph:fo.ph,auto:true};}
    else if(fo.seguir){if(S.objetivo?.auto)S.objetivo.target.copy(tg);else if(!S.objetivo)o.target.lerp(tg,0.05);}}
  else if(!fo)S.focoK=null;
  if(S.objetivo){const g=S.objetivo,f=0.07;o.target.lerp(g.target,f);o.r+=(g.r-o.r)*f;o.th+=(g.th-o.th)*f;o.ph+=(g.ph-o.ph)*f;if(Math.abs(g.r-o.r)<0.2&&o.target.distanceTo(g.target)<0.1)S.objetivo=null;}
  S.camera.position.set(o.target.x+o.r*Math.sin(o.ph)*Math.sin(o.th),o.target.y+o.r*Math.cos(o.ph),o.target.z+o.r*Math.sin(o.ph)*Math.cos(o.th));
  S.camera.lookAt(o.target);
  S.scene.fog.density=0.0032*Math.min(1,110/Math.max(110,o.r));
  // Cabecera: hora, turno y zona térmica.
  if(!S.ultCab||ms-S.ultCab>500){S.ultCab=ms;const r=S.cab.querySelector('[data-wms3d-reloj]'),sub=S.cab.querySelector('[data-wms3d-sub]');
    if(r)r.textContent=`${ahora.slice(8,10)}/${ahora.slice(5,7)} ${ahora.slice(11,19)} · ${act.turno}`;
    if(sub)sub.textContent=`-12.0053°, -76.9063° · Cámara Fría ${String(temp).replace('.',',')} °C · Cámara Seca ambiente · ${act.texto}`;}
}
function bucle(ms){
  requestAnimationFrame(bucle);
  if(!S||!S.wrap.isConnected)return;
  const w=S.wrap.clientWidth,h=S.wrap.clientHeight;
  if(w&&h&&(S.w!==w||S.h!==h)){S.renderer.setSize(w,h,false);S.camera.aspect=w/h;S.camera.updateProjectionMatrix();S.w=w;S.h=h;}
  try{animar(ms);}catch(e){if(!S.errorMostrado){console.error('Simulación 3D:',e);S.errorMostrado=true;}}
  S.renderer.render(S.scene,S.camera);
}

// ---------- API pública ----------
// Monta la escena (una sola vez) dentro de host. opciones.describir(userData,datos) devuelve el HTML del pop-up.
export function montar3D(host,opciones={}){
  if(!host)return false;
  if(!S){
    try{S=construir();}catch(e){console.error(e);host.innerHTML='<div class="notice warn">Este navegador no permite WebGL; la tabla de inventario sigue disponible.</div>';S=null;return false;}
    S.pop.addEventListener('click',e=>{if(e.target.closest('.wms3d-cerrar'))S.pop.hidden=true;else if(e.target.closest('[data-wms-mas]'))S.pop.classList.toggle('abierto');});
    // Pantalla completa sobre la escena persistente (cabecera y leyenda incluidas).
    S.cab.querySelector('[data-wms3d-fs]').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen?.();else S.wrap.requestFullscreen?.();});
    document.addEventListener('fullscreenchange',()=>{const b=S.cab.querySelector('[data-wms3d-fs]');b.textContent=document.fullscreenElement===S.wrap?'✕ Salir de pantalla completa':'⛶ Pantalla completa';S.w=0;});
    requestAnimationFrame(bucle);
  }
  S.opciones=opciones;
  if(S.wrap.parentElement!==host)host.appendChild(S.wrap);
  return true;
}
// Picking guiado: la app indica la fase (ANTES, IR, ESPERA, PACKING, EMBALADO), el tramo y los lotes del pedido.
export function guia3D(g){if(!S)return;S.guia=g?{...g,t0:g.t0??performance.now()}:null;}
export function posicionLote(id){return S?.posLote?.get(id)||null;}
export function actualizar3D(datos){if(!S)return;S.datos=datos;S.sucio=true;}
// Posición actual de un lote propio (rack, recepción, jaula o montacargas si va en putaway).
function posLote(id){return S.posDinamica?.[id]||S.lotesPos?.find(x=>x.l.id_lote===id)?.p||null;}
// «Ubicar»: lleva la cámara al lugar exacto del lote y lo marca unos segundos.
export function enfocarLote(id,modo='ubicar'){
  if(!S)return false;
  if(modo==='seguir'){S.seguir={id};S.objetivo=null;mostrarSeguimiento();return true;}
  dejarDeSeguir();
  const p=posLote(id);if(!p)return false;
  S.objetivo={target:new THREE.Vector3(p.x,Math.max(1,p.y-1),p.z),r:13,th:S.orbita.th*0.3+0.25,ph:0.95};
  S.marca.position.set(p.x,p.y-0.3,p.z);S.marcaHasta=performance.now()+12000;
  return true;
}
export function dejarDeSeguir(){if(!S)return;S.seguir=null;const b=S.wrap.querySelector('.wms3d-seguir');if(b)b.hidden=true;}
function mostrarSeguimiento(){
  let b=S.wrap.querySelector('.wms3d-seguir');
  if(!b){b=document.createElement('div');b.className='wms3d-seguir';b.innerHTML='<span data-seg-txt></span><div class="wms-mini grande"><i data-seg-bar></i></div><button type="button" data-seg-fin>Dejar de seguir</button>';
    b.querySelector('[data-seg-fin]').addEventListener('click',dejarDeSeguir);S.wrap.appendChild(b);}
  b.hidden=false;
}
function seguirLote(ms,rec,preparado){
  const id=S.seguir.id,l=lotesPropiosAhora(ahoraSim()).find(x=>x.id_lote===id),A=S.actores;
  let p=null,txt='',pct=0;
  if(!l){txt=`${id} · ya no está en el almacén (despachado)`;pct=100;}
  else if(S.posDinamica?.[id]){const d=S.posDinamica[id];p=d;txt=`${id} · ${d.etapa}`;pct=d.pct;}
  else if(l.subfase==='RECEPCION'){p=posLote(id);txt=`${id} · Recepción y conteo (VI)`;pct=l.pct;}
  else if(rec&&S.lotesPedido?.has(id)){
    const ped=rec.cifras.pedido,rep=(rec.picking_borrador||[]).reduce((s,b)=>s+Number(b.cajas),0);
    if(rec.guia_pendiente||(rec.embalaje&&rec.carga_pendiente)){p=A['OP-WMS-DES'].getWorldPosition(new THREE.Vector3());txt=`${id} · ${rec.guia_pendiente?'Guía emitida · esperando salida':'Plan de carga en el muelle'} (Pedro)`;pct=rec.guia_pendiente?85:70;}
    else if(S.flujo?.texto){p=S.flujo.foco?.target||A['OP-WMS-SEB'].position;txt=`${id} · ${S.flujo.texto}`;pct=preparado?(rec.carga_pendiente?60:70):Math.round(40*rep/Math.max(1,ped));}
    else if(rec.carga_pendiente){p=A['OP-WMS-SEB'].position;txt=`${id} · Embalaje en staging (Sebastián)`;pct=55;}
    else if(!preparado){p=A['OP-WMS-SEB'].position;txt=`${id} · Picking · ${rep}/${ped} cajas (Sebastián)`;pct=Math.round(40*rep/Math.max(1,ped));}
    else{p=posLote(id);txt=`${id} · Preparado`;pct=50;}
  }else{p=posLote(id);txt=`${id} · ${l.estado_wms==='EN_INSPECCION'?`Cuarentena · Calidad ${l.pct_calidad} %`:l.estado_wms.toLowerCase().replace('_',' ')}`;pct=l.estado_wms==='EN_INSPECCION'?l.pct_calidad:100;}
  if(p){const o=S.orbita,t=new THREE.Vector3(p.x,1.2,p.z);o.target.lerp(t,0.08);o.r+=(16-o.r)*0.05;o.ph+=(0.9-o.ph)*0.05;}
  if(!S.ultSeg||ms-S.ultSeg>300){S.ultSeg=ms;const b=S.wrap.querySelector('.wms3d-seguir');if(b){b.querySelector('[data-seg-txt]').textContent='👁 Siguiendo '+txt;b.querySelector('[data-seg-bar]').style.width=pct+'%';}}
}
export const hay3D=()=>!!S;
