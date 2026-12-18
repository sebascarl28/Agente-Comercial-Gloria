// Flujo físico del pedido dentro del almacén 3D (una sola escena, sin cortes):
// 1) Picking: el operario sale con una transpaleta eléctrica y un pallet vacío, recoge las cajas del lote (con su
//    tamaño y forma reales) y las lleva al carril del pedido en staging. Si el lote no cabe en un pallet de tránsito,
//    hace varios viajes. El pallet del lote en el rack va bajando a medida que saca cajas.
// 2) Packing (staging): se escanea cada pallet de tránsito y se consolidan las cajas de varios productos en una
//    unidad de carga (caja más pesada abajo). Mientras tanto, las otras estaciones trabajan otros pedidos.
// 3) Embalaje de salida: stretch film en la envolvedora, esquineros, zunchos y etiqueta de despacho; el pallet
//    queda en la zona de pre-carga frente a su muelle.
// 4) Despacho: el montacargas de muelle sube cada pallet al camión asignado (los demás camiones de la flota siguen
//    en sus muelles) y los ayudantes acomodan la carga dentro del furgón.
// El avance visual nunca salta: si la simulación va más rápido que la animación, la animación acelera hasta alcanzarla.
import * as THREE from './vendor/three.module.min.js';
import {NAVES,zRack,coordPosicion} from './wms-modelo.js?v=2';

// ---------- cajas reales por producto (m) ----------
export const CAJAS={
  'PRD-001':{w:0.30,h:0.22,d:0.25,nombre:'Leche entera UHT 1 L · caja ×12',fondo:'#f8fafc',banda:'#1d4ed8',txt:'UHT 1 L',peso:13},
  'PRD-002':{w:0.42,h:0.20,d:0.30,nombre:'Leche evaporada 410 g · caja ×48',fondo:'#c79a63',banda:'#b91c2b',txt:'EVAPORADA',peso:21},
  'PRD-003':{w:0.40,h:0.28,d:0.30,nombre:'Leche fresca 946 ml · canastilla ×12',fondo:'#2563eb',banda:'#e0f2fe',txt:'FRESCA',peso:12},
  'OTR':{w:0.38,h:0.25,d:0.28,nombre:'Otros productos Gloria',fondo:'#e7e5e4',banda:'#64748b',txt:'GLORIA',peso:10}
};
// Acomodo por capa: se elige la orientación de la caja que entra más veces en la tarima de 1,2 × 1,0 m.
export function geomCaja(p){const c=CAJAS[p]||CAJAS.OTR,a=[Math.floor(1.2/c.w),Math.floor(1.0/c.d)],b=[Math.floor(1.2/c.d),Math.floor(1.0/c.w)],gira=b[0]*b[1]>a[0]*a[1],o=gira?b:a;
  const nx=Math.max(1,o[0]),nz=Math.max(1,o[1]);return {...c,gira,we:gira?c.d:c.w,de:gira?c.w:c.d,nx,nz,porCapa:nx*nz,capas:Math.max(1,Math.floor(1.5/c.h))};}
// Un pallet de tránsito (picking) se arma hasta ~1,3 m de alto: más alto se vuelve inestable para la transpaleta.
export const capViaje=p=>{const g=geomCaja(p);return g.porCapa*Math.max(1,Math.floor(1.3/g.h));};
const V=5.5; // m/s de la transpaleta en la escena (comprimido para que el viaje se vea completo)
const suave=f=>f<=0?0:f>=1?1:f*f*(3-2*f),lerp=(a,b,f)=>a+(b-a)*f,c01=f=>Math.max(0,Math.min(1,f));
const corto=id=>String(id||'').slice(0,8).toUpperCase();

// ---------- disposición del staging y los muelles de cada nave ----------
export function layout(alm){
  const n=NAVES[alm],z0=n.z0,ultimo=zRack(alm,n.racks),ancho=(n.x1-n.x0)/(n.muelles+1);
  const muelles=[...Array(n.muelles)].map((_,i)=>n.x0+ancho*(i+1)),est={x:n.x1-22,z:z0+5.2};
  const muelle=muelles.reduce((a,b)=>Math.abs(b-est.x)<Math.abs(a-est.x)?b:a);
  return {n,alm,z0,corr:(ultimo-0.6+z0+8)/2,carril:{x:n.x1-36.5,z:z0+6.7},vacios:{x:n.x1-39,z:z0+6.7},est,
    otras:[{x:n.x1-14.5,z:z0+5.2},{x:n.x1-7.5,z:z0+5.2}],muelle,muelles,lat:n.x1-2.5,otrosHasta:n.x1-41,mesa:{x:est.x,z:z0+2.9}};
}
const slotCarril=(L,j)=>({x:L.carril.x+(j%8)*1.45,z:L.carril.z+Math.floor(j/8)*1.3});
const slotPre=(L,k)=>({x:L.muelle+((k%4)-1.5)*1.4,z:L.z0+1.45+Math.floor(k/4)*1.25});
const slotCamion=(L,k)=>({x:L.muelle+(k%2?0.62:-0.62),z:L.z0-2.5-Math.floor(k/2)*1.25});
const yRampa=z=>z>=0.8?0:z<=-1.7?0.95:0.95*(0.8-z)/2.5;   // relativo a z0: rampa niveladora del muelle

// Posiciones de las cajas sobre un pallet. Devuelve [{p,x,y,z}] relativos al centro de la tarima (y=0 = sobre la tarima).
function apilar(capas){
  const r=[];let y=0;
  for(const {p,n} of capas){const g=geomCaja(p);let i=0;
    while(i<n){const enCapa=Math.min(g.porCapa,n-i);
      for(let j=0;j<enCapa;j++){const ix=j%g.nx,iz=Math.floor(j/g.nx);r.push({p,gira:g.gira,x:(ix-(g.nx-1)/2)*g.we*1.02,y:y+g.h/2,z:(iz-(g.nz-1)/2)*g.de*1.02});}
      i+=enCapa;y+=g.h;}}
  return {cajas:r,alto:y};
}
const capasDe=(p,n)=>n>0?[{p,n}]:[];
// Unidades de carga: producto más pesado abajo; capas completas por producto; alto máximo 1,5 m sobre la tarima.
function unidadesDeCarga(porProd){
  const orden=Object.keys(porProd).filter(p=>porProd[p]>0).sort((a,b)=>(CAJAS[b]?.peso||0)-(CAJAS[a]?.peso||0));
  const U=[];let cur={capas:[],alto:0};
  for(const p of orden){const g=geomCaja(p);let r=porProd[p];
    while(r>0){if(cur.alto+g.h>1.5){U.push(cur);cur={capas:[],alto:0};}
      const n=Math.min(g.porCapa,r);const ult=cur.capas.at(-1);if(ult&&ult.p===p&&ult.n%g.porCapa===0)ult.n+=n;else cur.capas.push({p,n});cur.alto+=g.h;r-=n;}}
  if(cur.capas.length)U.push(cur);
  return U.map(u=>({...u,total:u.capas.reduce((s,c)=>s+c.n,0)}));
}

// ---------- modelos ----------
function texturaCaja(H,p){
  const c=CAJAS[p];
  return H.lienzo(128,96,(x,w,h)=>{x.fillStyle=c.fondo;x.fillRect(0,0,w,h);
    if(p==='PRD-003'){x.strokeStyle='#1e3a8a';x.lineWidth=5;for(let i=10;i<w;i+=22){x.strokeRect(i,14,14,h-28);}}
    else{x.fillStyle=c.banda;x.fillRect(0,h*0.62,w,h*0.16);x.fillStyle=p==='PRD-001'?'#1e3a8a':'#7c2d12';x.font='bold 17px Inter,system-ui,sans-serif';x.textAlign='center';x.fillText('GLORIA',w/2,h*0.36);x.font='600 12px Inter,system-ui,sans-serif';x.fillText(c.txt,w/2,h*0.56);
      x.strokeStyle='rgba(0,0,0,.25)';x.lineWidth=3;x.strokeRect(1,1,w-2,h-2);}});
}
function transpaleta(H){
  const {caja,mat}=H,g=new THREE.Group(),rojo=mat(0xd92d20,{roughness:0.45,metalness:0.2}),negro=mat(0x1f2937),acero=mat(0x9ca3af,{metalness:0.8,roughness:0.3});
  const motor=caja(0.82,0.95,0.62,rojo);motor.position.set(0,0.55,0.25);g.add(motor);
  const tapa=caja(0.86,0.08,0.66,negro);tapa.position.set(0,1.06,0.25);g.add(tapa);
  const plataforma=caja(0.7,0.08,0.45,negro);plataforma.position.set(0,0.12,0.8);g.add(plataforma);
  const barra=caja(0.05,0.9,0.05,negro);barra.position.set(0,1.0,0.62);barra.rotation.x=-0.35;g.add(barra);
  const mango=caja(0.5,0.06,0.08,negro);mango.position.set(0,1.42,0.78);g.add(mango);
  const horq=new THREE.Group();for(const x of [-0.28,0.28]){const f=caja(0.17,0.08,1.15,acero);f.position.set(x,0,-0.62);horq.add(f);}
  horq.position.y=0.09;g.add(horq);
  const luz=new THREE.Mesh(new THREE.SphereGeometry(0.06,10,8),new THREE.MeshStandardMaterial({color:0xf59e0b,emissive:0xf59e0b,emissiveIntensity:1.6}));luz.position.set(0,1.15,0.25);g.add(luz);
  g.userData={horq,luz};g.traverse(o=>{if(o.isMesh)o.castShadow=true;});return g;
}
function envolvedora(H,{nuestra=false}={}){
  const {caja,cil,mat}=H,g=new THREE.Group();
  const base=cil(1.05,1.1,0.1,mat(0x334155,{metalness:0.5}),32);base.position.y=0.05;g.add(base);
  const plato=new THREE.Group();const disco=cil(0.95,0.95,0.06,mat(0x64748b,{metalness:0.7,roughness:0.3}),32);disco.position.y=0.13;plato.add(disco);plato.position.y=0;g.add(plato);
  const mastil=caja(0.2,2.7,0.2,mat(0x0f766e,{roughness:0.4}));mastil.position.set(1.35,1.35,0);g.add(mastil);
  const carro=new THREE.Group();const c=caja(0.36,0.32,0.32,mat(0x115e59));carro.add(c);const rollo=cil(0.1,0.1,0.52,mat(0xe0f2fe,{transparent:true,opacity:0.85,roughness:0.1}),16);rollo.position.set(-0.26,0,0);carro.add(rollo);
  carro.position.set(1.35,0.45,0);g.add(carro);
  const panel=caja(0.5,1.2,0.3,mat(0x0f766e));panel.position.set(1.35,0.6,0.55);g.add(panel);
  const pant=caja(0.3,0.2,0.02,mat(0x0ea5e9,{emissive:0x0369a1,emissiveIntensity:0.8}));pant.position.set(1.35,1.0,0.71);g.add(pant);
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  g.userData={plato,carro,nuestra};return g;
}
function mesaEscaneo(H){
  const {caja,mat}=H,g=new THREE.Group();
  const m=caja(1.8,0.9,0.75,mat(0x94a3b8,{metalness:0.4}));m.position.y=0.45;g.add(m);
  const tope=caja(1.9,0.05,0.8,mat(0xe2e8f0));tope.position.y=0.92;g.add(tope);
  const mon=caja(0.55,0.36,0.04,mat(0x0f172a,{emissive:0x0c4a6e,emissiveIntensity:0.6}));mon.position.set(-0.4,1.25,-0.2);g.add(mon);
  const imp=caja(0.3,0.22,0.3,mat(0xf1f5f9));imp.position.set(0.55,1.06,0);g.add(imp);
  return g;
}
// Envoltura de una unidad de carga: film, esquineros, zunchos y etiqueta (las cajas van instanciadas aparte).
function envoltura(H){
  const {caja,mat}=H,g=new THREE.Group();
  const film=caja(1.26,1,1.06,new THREE.MeshStandardMaterial({color:0xdbeafe,transparent:true,opacity:0.38,roughness:0.08,metalness:0.1,depthWrite:false}));film.castShadow=false;g.add(film);
  const esq=[];for(const [x,z] of [[-0.62,-0.52],[0.62,-0.52],[-0.62,0.52],[0.62,0.52]]){const e=caja(0.09,1,0.09,mat(0x92400e,{roughness:0.9}));e.position.set(x,0,z);g.add(e);esq.push(e);}
  const zun=[];for(let i=0;i<2;i++){const z=caja(1.29,0.035,1.09,mat(0x111827,{roughness:0.6}));g.add(z);zun.push(z);}
  const zunV=caja(0.035,1,1.1,mat(0x111827,{roughness:0.6}));g.add(zunV);zun.push(zunV);
  const c=document.createElement('canvas');c.width=256;c.height=160;const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  const etq=new THREE.Mesh(new THREE.PlaneGeometry(0.42,0.26),new THREE.MeshStandardMaterial({map:t,roughness:0.8}));g.add(etq);
  g.userData={film,esq,zun,etq,c,t,txt:null};return g;
}
function pintarEtiqueta(e,lineas){
  const u=e.userData,k=lineas.join('|');if(u.txt===k)return;u.txt=k;
  const x=u.c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,256,160);x.fillStyle='#111827';x.font='bold 26px Inter,system-ui,sans-serif';x.fillText(lineas[0]||'',12,34);
  x.font='600 19px Inter,system-ui,sans-serif';lineas.slice(1).forEach((l,i)=>x.fillText(l,12,64+i*26));
  for(let i=0;i<28;i++){x.fillRect(150+i*3.4,118,(i*7)%3+1,34);}u.t.needsUpdate=true;
}

// ---------- creación ----------
export function crearFlujo(S,H){
  const scene=S.scene,F={S,H,cajas:{},bases:null,actores:{},estaciones:{},env:[],nEnv:0,etiquetas:{},runners:{},clave:null,foco:null,vis:{pack:0,carga:0},ult:performance.now()};
  // Cajas instanciadas por producto y tarimas de madera dinámicas.
  for(const p of Object.keys(CAJAS)){const g=geomCaja(p),t=texturaCaja(H,p);
    const lado=new THREE.MeshStandardMaterial({map:t,roughness:0.8}),tapa=new THREE.MeshStandardMaterial({color:p==='PRD-003'?0x1d4ed8:new THREE.Color(CAJAS[p].fondo).multiplyScalar(0.92),roughness:0.85});
    const im=new THREE.InstancedMesh(new THREE.BoxGeometry(g.w,g.h,g.d),[lado,lado,tapa,tapa,lado,lado],2600);im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.castShadow=true;im.receiveShadow=true;im.count=0;im.frustumCulled=false;scene.add(im);F.cajas[p]={im,n:0};}
  {const im=new THREE.InstancedMesh(new THREE.BoxGeometry(1.2,0.14,1.0),new THREE.MeshStandardMaterial({map:H.TEX.madera,roughness:0.9}),220);im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.castShadow=true;im.receiveShadow=true;im.count=0;im.frustumCulled=false;scene.add(im);F.bases={im,n:0};}
  // Estaciones de packing por nave: la nuestra y dos que atienden otros pedidos todo el turno.
  for(const alm of Object.keys(NAVES)){const L=layout(alm),E=[];
    const pintar=(x,z,w,d,c,op=0.85)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshStandardMaterial({color:c,transparent:true,opacity:op,roughness:0.6}));p.rotation.x=-Math.PI/2;p.position.set(x,0.115,z);scene.add(p);};
    const rotulo=(t,x,z,c='#facc15',a=5)=>{const m=H.textoPlano(t,{color:c,ancho:a,alto:0.9});m.rotation.x=-Math.PI/2;m.position.set(x,0.125,z);scene.add(m);};
    [L.est,...L.otras].forEach((p,i)=>{const env=envolvedora(H,{nuestra:i===0});env.position.set(p.x,0.1,p.z);scene.add(env);
      const mesa=mesaEscaneo(H);mesa.position.set(p.x,0.1,L.mesa.z);scene.add(mesa);
      for(const o of [env,mesa])o.traverse(m=>{if(m.isMesh){m.userData={tipo:'estacion',n:i+1,alm,nuestra:i===0};S.pick.push(m);}});
      for(const [a,b,w,d] of [[0,-1.6,3.4,0.1],[0,1.6,3.4,0.1],[-1.7,0,0.1,3.3],[1.7,0,0.1,3.3]])pintar(p.x+a,p.z+b,w,d,0xfacc15,0.95);
      rotulo(`PACKING ${i+1}`,p.x,p.z+2.05,'#fde047',3.4);
      E.push({...p,env,i});});
    pintar(L.carril.x+5,L.carril.z+0.6,12.4,2.6,0x818cf8,0.28);rotulo('CARRIL DEL PEDIDO · consolidación',L.carril.x+5,L.carril.z+2.25,'#a5b4fc',7.5);
    pintar(L.muelle,L.z0+2.05,6,2.9,0x22c55e,0.25);rotulo('PRE-CARGA',L.muelle,L.z0+3.75,'#4ade80',3.6);
    pintar(L.vacios.x,L.vacios.z,1.5,1.3,0xa16207,0.3);
    // Rampa niveladora de cada muelle (une el piso del almacén con el piso del furgón).
    for(const x of L.muelles){const r=H.caja(3.2,0.08,2.6,H.mat(0x6b7280,{metalness:0.6,roughness:0.4}));r.position.set(x,0.5,L.z0-0.45);r.rotation.x=-Math.atan2(0.95,2.5);scene.add(r);}
    F.estaciones[alm]=E;
  }
  // Actores del flujo: transpaletas (picking y estaciones), operarios de packing y muelle, montacargas de muelle.
  const nuevo=(id,o,tipo='otros_operario')=>{o.traverse(x=>{if(x.isMesh)x.userData={tipo,id};});scene.add(o);S.pick.push(...mallas(o));F.actores[id]=o;return o;};
  for(const alm of Object.keys(NAVES)){const L=layout(alm),fr=alm==='ALM-FRIO';
    nuevo('TP-'+alm,transpaleta(H),'vehiculo');
    nuevo('AUXPICK-'+alm,H.operario({nombre:fr?'Aux. picking · frío':'Aux. picking · seco',casco:0xfacc15,chaleco:'lima'}),'operario');
    F.estaciones[alm].slice(1).forEach((e,i)=>{nuevo(`PK-${alm}-${i}`,H.operario({casco:0xf97316,chaleco:i%2?'lima':'naranja'}));const tp=transpaleta(H);nuevo(`PKTP-${alm}-${i}`,tp,'vehiculo');});
    const mc=H.montacargas(fr?'MC-MF':'MC-MS');mc.traverse(x=>{if(x.isMesh&&!x.userData.tipo)x.userData={tipo:'montacargas',id:fr?'MC-MF':'MC-MS'};});scene.add(mc);S.pick.push(...mallas(mc));F.actores['MCM-'+alm]=mc;
    const c=H.operario({casco:0xfacc15,chaleco:'naranja'});H.colocarConductor(mc,c);mc.userData.conductor=c;
    mc.position.set(L.muelle+4,0,L.z0+3.4);
    nuevo('AUXDES-'+alm,H.operario({nombre:fr?'Aux. despacho · frío':null,casco:0xfacc15,chaleco:'lima'}));
    for(let i=0;i<2;i++)nuevo(`AYU-${alm}-${i}`,H.operario({casco:0xfacc15,chaleco:i?'lima':'naranja'}),'operario');
    nuevo('COND-'+alm,H.operario({casco:0xffffff,chaleco:'lima'}),'operario');
    nuevo(`CUADRILLA-${alm}`,H.operario({casco:0xf97316,chaleco:'naranja'}));
    nuevo(`CUADTP-${alm}`,transpaleta(H),'vehiculo');
  }
  // Marcador del operario seguido y trazo de su recorrido.
  F.aro=new THREE.Mesh(new THREE.RingGeometry(1.1,1.45,40),new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.85,side:THREE.DoubleSide,depthWrite:false}));F.aro.rotation.x=-Math.PI/2;F.aro.visible=false;scene.add(F.aro);
  F.trazo=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial({color:0x06b6d4,dashSize:0.7,gapSize:0.45}));F.trazo.visible=false;scene.add(F.trazo);
  F.laser=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.012,1,6),new THREE.MeshBasicMaterial({color:0xef4444}));F.laser.visible=false;scene.add(F.laser);
  const cartel=o=>{const s=H.etiqueta(' ',o);s.userData={...o};s.visible=false;scene.add(s);return s;};
  F.cartel=cartel({escala:0.95,fondo:'rgba(8,145,178,.92)',color:'#ffffff',borde:'#0e7490'});
  F.cartelPack=cartel({escala:0.75,fondo:'rgba(250,204,21,.95)'});
  F.cartelCamion=cartel({escala:0.9,fondo:'rgba(185,28,43,.92)',color:'#ffffff',borde:'#7f1d1d'});
  return F;
}
const mallas=o=>{const r=[];o.traverse(x=>{if(x.isMesh)r.push(x);});return r;};

// ---------- dibujo por cuadro ----------
const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),eje=new THREE.Vector3(0,1,0),vp=new THREE.Vector3(),uno=new THREE.Vector3(1,1,1);
function caja3(F,p,x,y,z,rot=0){const c=F.cajas[p]||F.cajas.OTR;if(c.n>=c.im.instanceMatrix.count)return;q.setFromAxisAngle(eje,rot);vp.set(x,y,z);m4.compose(vp,q,uno);c.im.setMatrixAt(c.n++,m4);}
function tarima(F,x,y,z,rot=0){const b=F.bases;if(b.n>=220)return;q.setFromAxisAngle(eje,rot);vp.set(x,y+0.07,z);m4.compose(vp,q,uno);b.im.setMatrixAt(b.n++,m4);}
// Pallet con cajas: base en (x,y,z), rotación rot; capas [{p,n}]; mostrar=cuántas cajas dibujar (de abajo hacia arriba).
function pallet(F,x,y,z,rot,capas,mostrar=Infinity){
  tarima(F,x,y,z,rot);const {cajas,alto}=apilar(capas),c=Math.cos(rot),s=Math.sin(rot);
  cajas.slice(0,Math.max(0,Math.min(cajas.length,mostrar))).forEach(b=>caja3(F,b.p,x+b.x*c+b.z*s,y+0.14+b.y,z-b.x*s+b.z*c,rot+(b.gira?Math.PI/2:0)));
  return alto;
}
function envolver(F,x,y,z,rot,alto,{film=0,esq=false,zun=false,etq=null}={}){
  if(F.nEnv>=F.env.length){const e=envoltura(F.H);F.S.scene.add(e);F.env.push(e);}
  const e=F.env[F.nEnv++],u=e.userData,H=Math.max(0.2,alto);e.visible=true;e.position.set(x,y+0.14,z);e.rotation.y=rot;
  u.film.visible=film>0.01;u.film.scale.set(1,Math.max(0.01,H*film),1);u.film.position.y=H*film/2;
  u.esq.forEach(m=>{m.visible=esq;m.scale.y=H;m.position.y=H/2;});
  u.zun[0].visible=u.zun[1].visible=u.zun[2].visible=zun;u.zun[0].position.y=H*0.25;u.zun[1].position.y=H*0.8;u.zun[2].scale.y=H+0.02;u.zun[2].position.y=H/2;
  u.etq.visible=!!etq;if(etq){pintarEtiqueta(e,etq);u.etq.position.set(0,H*0.55,0.555);}
}
function posar(o,x,z,dir,y=0){o.position.set(x,y,z);o.rotation.y=dir;}
// Operario a bordo de la transpaleta (de pie en la plataforma trasera).
function aBordo(F,op,tp){
  const d=tp.rotation.y;op.position.set(tp.position.x+Math.sin(d)*0.78,tp.position.y+0.14,tp.position.z+Math.cos(d)*0.78);op.rotation.y=d;op.userData.prev=null;
  const m=op.userData.miembros;if(m){m.pi.rotation.x=m.pd.rotation.x=0;m.bi.rotation.x=m.bd.rotation.x=-0.7;}
}
// Pose de un vehículo sobre una ruta con tramos en reversa (rev: índices de tramo).
function pose(r,f){
  const p=puntoEnRutaSeg(r.pts,f);return {x:p.x,z:p.z,dir:r.rev?.includes(p.seg)?p.dir+Math.PI:p.dir};
}
function puntoEnRutaSeg(pts,t){
  if(pts.length<2)return {...pts[0],dir:0,seg:0};
  const seg=pts.slice(1).map((p,i)=>Math.abs(p.x-pts[i].x)+Math.abs(p.z-pts[i].z)),tot=seg.reduce((s,x)=>s+x,0)||1;let d=c01(t)*tot;
  for(let i=0;i<seg.length;i++){if(d<=seg[i]||i===seg.length-1){const a=pts[i],b=pts[i+1],f=seg[i]?Math.min(1,d/seg[i]):1;return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,dir:Math.atan2(b.x-a.x,b.z-a.z),seg:i};}d-=seg[i];}
  return {...pts.at(-1),dir:0,seg:seg.length-1};
}
const largo=pts=>pts.slice(1).reduce((s,p,i)=>s+Math.abs(p.x-pts[i].x)+Math.abs(p.z-pts[i].z),0);
const delante=(o,dist)=>({x:o.position.x-Math.sin(o.rotation.y)*dist,z:o.position.z-Math.cos(o.rotation.y)*dist});

// ---------- plan del pedido (por nave) ----------
function planPedido(ctx){
  const {rec,G,wms}=ctx;if(!rec?.pedido)return null;
  const idp=rec.pedido.id_pedido,lotesWms=wms?.lotes||[];
  let items=(G?.items?.length?G.items:ctx.items||[]).map(x=>({id:x.id,cajas:Number(x.cajas)||0,prod:x.prod,pos:x.pos,alm:x.alm}));
  if(!items.length)items=lotesWms.filter(l=>(l.pedidos||[]).some(p=>p.id_pedido===idp)).map(l=>({id:l.id_lote,cajas:Number((l.pedidos||[]).find(p=>p.id_pedido===idp).cajas)||0,prod:l.id_producto}));
  // reservado: el lote aún guarda la reserva del pedido (las cajas del pedido todavía cuentan en su stock).
  items=items.map(it=>{const l=lotesWms.find(x=>x.id_lote===it.id),c=coordPosicion(l?.posicion||it.pos),reservado=!l||(l.pedidos||[]).some(p=>p.id_pedido===idp);
    return {...it,prod:it.prod||l?.id_producto||'PRD-001',total:l?Number(l.cajas)||0:it.cajas,reservado,alm:c?.almacen||l?.almacen||it.alm||'ALM-ATE',c};}).filter(it=>it.c&&it.cajas>0);
  if(!items.length)return null;
  const naves={};
  items.forEach((it,i)=>{const N=naves[it.alm]||(naves[it.alm]={alm:it.alm,L:layout(it.alm),items:[],viajes:[]});it.i=i;N.items.push(it);
    let r=it.cajas;const cap=capViaje(it.prod);while(r>0){const n=Math.min(cap,r);N.viajes.push({lote:i,item:it,n});r-=n;}});
  const principal=items[0].alm;
  return {clave:idp+'|'+items.map(i=>i.id+':'+i.cajas).join(','),idp,items,naves,principal};
}
// Fase física del pedido a partir de la fase de la app (o del recorrido si no hay fase).
function faseFisica(ctx){
  const {fase,rec,G}=ctx,k=fase?.k;
  if(k==='CALIDAD')return 'ESPERA';
  if(k==='PICKING')return G?.fase==='ANTES'?'ESPERA':'PICKING';
  if(k==='PACKING')return 'PACKING';
  if(['FLOTA','TRIPULACION','RUTAS','DOCUMENTOS'].includes(k))return 'PRECARGA';
  if(k==='CARGA')return 'CARGA';
  if(k)return 'FUERA';
  if(!rec)return null;
  if(G?.fase==='PACKING')return 'PACKING';if(G?.fase==='EMBALADO')return 'PRECARGA';
  const prep=rec.cifras?.preparado>=rec.cifras?.pedido;
  if(rec.carga_pendiente&&!rec.embalaje)return 'PACKING';
  if(rec.embalaje&&(rec.carga_pendiente||rec.guia_pendiente))return 'PRECARGA';
  if(!prep)return 'PICKING';
  return 'FUERA';
}
const ORDEN_F=['ESPERA','PICKING','PACKING','PRECARGA','CARGA','FUERA'];
// Hasta qué lote puede avanzar el picking (índice global); Infinity = todos.
function limiteLote(ctx,ff){
  const G=ctx.G;if(ff!=='PICKING')return ORDEN_F.indexOf(ff)>1?Infinity:-1;
  if(!G||!G.fase)return Infinity;
  if(G.fase==='IR'||G.fase==='ESPERA')return G.idx??0;
  if(['PACKING','EMBALADO','CONFIRMAR','CERRANDO'].includes(G.fase))return Infinity;
  return -1;
}

// ---------- picking por viajes ----------
function rutasViaje(N,v,j,ultimoVacios){
  const L=N.L,c=v.item.c,paso=c.pasillo_z,lat=Math.abs(c.x-L.lat)<Math.abs(c.x-(L.n.x0+2.5))?L.lat:L.n.x0+2.5,sg=Math.sign(c.x-lat)||1;
  const stop=c.x+sg*1.0,sl=slotCarril(L,j),vac={x:L.vacios.x,z:L.vacios.z-1.0};
  const ir={pts:[vac,{x:vac.x,z:L.corr},{x:lat,z:L.corr},{x:lat,z:paso},{x:stop,z:paso}],rev:[0]};
  const vol={pts:[{x:stop,z:paso},{x:lat,z:paso},{x:lat,z:L.corr},{x:sl.x,z:L.corr},{x:sl.x,z:sl.z-1.0}],rev:[0]};
  const dej={pts:[{x:sl.x,z:sl.z-1.0},{x:sl.x,z:L.z0+4.25},{x:vac.x,z:L.z0+4.25},vac],rev:[2]};
  return {ir,vol,dej,stop,paso,sl,c};
}
function duraciones(R,v){return {ir:Math.max(2,largo(R.ir.pts)/V),rec:Math.max(5,v.n*0.12),vol:Math.max(2,largo(R.vol.pts)/V),dej:Math.max(3,largo(R.dej.pts)/V+1.2)};}

function correrPicking(F,N,ctx,ff,dt,lim){
  const r=F.runners[N.alm];
  // Velocidad: normal; acelera si la simulación ya va por delante (siguiente lote autorizado o packing en curso).
  const v=N.viajes[r.k];
  if(v){const mul=ORDEN_F.indexOf(ff)>1?4:lim>v.lote?2.5:1;
    if(v.lote<=lim||r.t>0){r.t+=dt*mul;const R=rutasViaje(N,v,r.k),D=duraciones(R,v),tot=D.ir+D.rec+D.vol+D.dej;
      if(r.t>=tot){r.entregado[r.k]=v.n;r.k++;r.t=0;}}}
}
function dibujarPicking(F,N,ctx,ms){
  const r=F.runners[N.alm],L=N.L,tp=F.actores['TP-'+N.alm],op=N.alm===ctx.plan.principal?ctx.seb:F.actores['AUXPICK-'+N.alm];
  op.visible=true;tp.visible=true;
  // Lote en el rack: muestra lo que queda (hasta un pallet completo) mientras el pedido tenga cajas por recoger.
  const sacadas={};N.viajes.forEach((v,j)=>{const t=j<r.k?v.n:j===r.k?r.cogidas||0:0;sacadas[v.lote]=(sacadas[v.lote]||0)+t;});
  for(const it of N.items){const quedan=Math.max(0,it.total-(it.reservado?sacadas[it.i]||0:Math.max(0,(sacadas[it.i]||0)-it.cajas))),full=geomCaja(it.prod).porCapa*geomCaja(it.prod).capas;
    pallet(F,it.c.x,it.c.y,it.c.z,0,capasDe(it.prod,Math.min(quedan,full)));}
  // Carril del pedido: pallets de tránsito entregados (con lo que queda tras la consolidación).
  const enCarril=r.carril||N.viajes.map((v,j)=>j<r.k?v.n:0);
  N.viajes.forEach((v,j)=>{if(j>=r.k||r.retirado?.[j])return;const sl=slotCarril(L,j);pallet(F,sl.x,0.1,sl.z,0,capasDe(v.item.prod,enCarril[j]));});
  // Pila de pallets vacíos junto al carril.
  for(let i=0;i<Math.max(1,6-r.k);i++)tarima(F,L.vacios.x,0.1+i*0.15,L.vacios.z,0);
  r.cogidas=0;
  const v=N.viajes[r.k];
  if(!v||r.t<=0){
    // Sin viaje en curso: espera en el carril con la transpaleta (escanea, reporta el conteo o espera la hora).
    posar(tp,L.vacios.x,L.vacios.z-1.0,Math.PI);aBordo(F,op,tp);
    if(r.k>=N.viajes.length&&ctx.ff==='PICKING'){op.position.set(L.carril.x+2,0,L.carril.z-1.6);op.rotation.y=Math.PI*0.5;const m=op.userData.miembros;if(m){m.bi.rotation.x=-1.2+0.2*Math.sin(ms/300);m.bd.rotation.x=-0.2;}}
    {const fp=delante(tp,1.0);tarima(F,fp.x,0.1,fp.z,tp.rotation.y);}
    return {x:tp.position.x,z:tp.position.z,texto:r.k>=N.viajes.length?'Lote(s) entregados en el carril del pedido':'Esperando la hora de inicio del picking',op};
  }
  const R=rutasViaje(N,v,r.k),D=duraciones(R,v),t=r.t,it=v.item,g=geomCaja(it.prod);
  let fase='',carga=0,y=0.19;
  if(t<D.ir){const p=pose(R.ir,t/D.ir);posar(tp,p.x,p.z,p.dir);aBordo(F,op,tp);fase='va al lote';}
  else if(t<D.ir+D.rec){const f=(t-D.ir)/D.rec;posar(tp,R.stop,R.paso,Math.atan2(Math.sign(it.c.x-R.stop)||-1,0)+Math.PI);
    carga=Math.floor(v.n*f);r.cogidas=carga;fase='recogiendo cajas';
    // Camina entre el pallet del lote y el pallet de tránsito con una caja en las manos.
    const ciclo=(f*v.n/Math.max(1,Math.ceil(v.n/18)))%1,A={x:it.c.x,z:it.c.z+0.95},B={x:it.c.x+(Math.sign(R.stop-it.c.x)*0.25),z:R.paso-0.85},ida=ciclo<0.5,h=suave(ida?ciclo*2:(ciclo-0.5)*2);
    const px=ida?lerp(A.x,B.x,h):lerp(B.x,A.x,h),pz=ida?lerp(A.z,B.z,h):lerp(B.z,A.z,h);F.H.caminar(op,{x:px,z:pz,dir:Math.atan2(ida?B.x-A.x:A.x-B.x,ida?B.z-A.z:A.z-B.z)});
    const m=op.userData.miembros;if(m&&ida){m.bi.rotation.x=m.bd.rotation.x=-1.3;}
    if(ida){const yb=lerp(it.c.y+0.5,1.05,h);caja3(F,it.prod,op.position.x+Math.sin(op.rotation.y)*0.42,yb,op.position.z+Math.cos(op.rotation.y)*0.42,op.rotation.y);}}
  else if(t<D.ir+D.rec+D.vol){const p=pose(R.vol,(t-D.ir-D.rec)/D.vol);posar(tp,p.x,p.z,p.dir);aBordo(F,op,tp);carga=v.n;fase='lleva el lote al carril';}
  else{const f=(t-D.ir-D.rec-D.vol)/D.dej;
    if(f<0.25){posar(tp,R.sl.x,R.sl.z-1.0,Math.PI);carga=v.n;y=0.19-0.09*suave(f/0.25);fase='deja el pallet en el carril';}
    else{const p=pose(R.dej,(f-0.25)/0.75);posar(tp,p.x,p.z,p.dir);fase='toma un pallet vacío';
      // El pallet ya quedó en el carril.
      pallet(F,R.sl.x,0.1,R.sl.z,0,capasDe(it.prod,v.n));y=f>0.9?0.19:-1;}
    aBordo(F,op,tp);}
  tp.userData.horq.position.y=y>0?0.09+(y-0.19):0.09;
  if(y>0){const fp=delante(tp,1.0);pallet(F,fp.x,y-0.05,fp.z,tp.rotation.y,capasDe(it.prod,carga));}
  const tr=t<D.ir?R.ir.pts:t>=D.ir+D.rec&&t<D.ir+D.rec+D.vol?R.vol.pts:null;
  return {x:tp.position.x,z:tp.position.z,texto:`Viaje ${r.k+1}/${N.viajes.length} · ${fase} · ${carga}/${v.n} cajas ${g.txt} (${it.id})`,op,trazo:tr};
}

// ---------- packing, consolidación y embalaje (nuestra estación) ----------
function unidadesNave(N){const porProd={};N.items.forEach(it=>{porProd[it.prod]=(porProd[it.prod]||0)+it.cajas;});return unidadesDeCarga(porProd);}
function dibujarPacking(F,N,ctx,ms,prog){
  const L=N.L,E=L.est,U=N.U||(N.U=unidadesNave(N)),M=U.length,r=F.runners[N.alm],op=N.alm===ctx.plan.principal?ctx.seb:F.actores['AUXPICK-'+N.alm],tp=F.actores['TP-'+N.alm];
  const env=F.estaciones[N.alm][0].env,plato=env.userData.plato,carro=env.userData.carro;
  // Cajas retiradas del carril (consolidadas) según el avance: se toman del primer pallet de ese producto.
  const movidas={};let res=null;
  const u=prog*M,k=Math.min(M-1,Math.floor(u)),f=M?u-k:0;
  for(let i=0;i<M;i++){const fi=i<k?1:i>k?0:f,armado=Math.round(U[i].total*c01(fi/0.5));
    let rest=armado;for(const c of U[i].capas){const n=Math.min(c.n,rest);movidas[c.p]=(movidas[c.p]||0)+n;rest-=n;}}
  const carril=N.viajes.map(v=>v.n),porProd={...movidas};
  N.viajes.forEach((v,j)=>{const p=v.item.prod,t=Math.min(carril[j],porProd[p]||0);carril[j]-=t;porProd[p]=(porProd[p]||0)-t;});
  r.carril=carril;r.retirado=carril.map(n=>n<=0&&prog>=0.999);
  N.viajes.forEach((v,j)=>{if(carril[j]<=0&&prog>0)tarima(F,slotCarril(L,j).x,0.1,slotCarril(L,j).z,0);});
  // Unidades ya terminadas: en pre-carga frente al muelle. La actual: en la envolvedora.
  for(let i=0;i<M;i++){
    const fi=i<k?1:i>k?0:f;if(fi<=0)continue;
    const sp=slotPre(L,i),etq=[`PEDIDO #${corto(ctx.plan.idp)}`,`${(ctx.rec?.cliente?.razon_social||'Cliente').slice(0,20)}`,`Bulto ${i+1}/${M} · ${U[i].total} cajas`,`Muelle ${L.muelles.indexOf(L.muelle)+1}`];
    if(fi>=1){if(N.cargados>i)continue;const a=pallet(F,sp.x,0.1,sp.z,0,U[i].capas);envolver(F,sp.x,0.1,sp.z,0,a,{film:1,esq:true,zun:true,etq});continue;}
    const giro=fi>0.58&&fi<0.85?((fi-0.58)/0.27)*Math.PI*2*9:0;plato.rotation.y=giro;
    let px=E.x,pz=E.z,rot=giro;
    if(fi>=0.96){const g=suave((fi-0.96)/0.04);px=lerp(E.x,sp.x,g);pz=lerp(E.z,sp.z,g);rot=0;posar(tp,px+0,pz-1.0,Math.PI);aBordo(F,op,tp);}
    const yb=fi>=0.96?0.1:0.26,mostrar=Math.round(U[i].total*c01(fi/0.5)),altoTot=apilar(U[i].capas).alto;pallet(F,px,yb,pz,rot,U[i].capas,mostrar);
    envolver(F,px,yb,pz,rot,altoTot,{film:c01((fi-0.58)/0.27),esq:fi>=0.85,zun:fi>=0.89,etq:fi>=0.92?etq:null});
    carro.position.y=fi>0.58&&fi<0.85?0.45+Math.abs(Math.sin((fi-0.58)/0.27*Math.PI*1.5))*(altoTot):0.45;
    // Operario: lleva cajas del carril a la envolvedora · escanea · rodea el pallet · etiqueta.
    if(fi<0.5){const ciclo=(ms/1400)%1,ida=ciclo<0.5,h=suave(ida?ciclo*2:(ciclo-0.5)*2),jSrc=Math.max(0,N.viajes.findIndex((v,j)=>carril[j]>0)),sl=slotCarril(L,jSrc>=0?jSrc:0);
      const A={x:sl.x+0.9,z:sl.z-0.2},B={x:E.x-1.2,z:E.z+0.3};F.H.caminar(op,{x:ida?lerp(A.x,B.x,h):lerp(B.x,A.x,h),z:ida?lerp(A.z,B.z,h):lerp(B.z,A.z,h),dir:Math.atan2(ida?B.x-A.x:A.x-B.x,ida?B.z-A.z:A.z-B.z)});
      const m=op.userData.miembros;if(m&&ida){m.bi.rotation.x=m.bd.rotation.x=-1.3;const p=N.viajes[jSrc]?.item?.prod||'PRD-001';caja3(F,p,op.position.x+Math.sin(op.rotation.y)*0.42,1.05,op.position.z+Math.cos(op.rotation.y)*0.42,op.rotation.y);}
      if(!ida&&h<0.3){laser(F,op,{x:sl.x,y:0.6,z:sl.z});}
      res={texto:`Bulto ${i+1}/${M} · verificando y consolidando ${mostrar}/${U[i].total} cajas`};}
    else if(fi<0.58){F.H.caminar(op,{x:E.x-0.6,z:L.mesa.z+0.7,dir:Math.PI});laser(F,op,{x:E.x,y:0.8,z:E.z});res={texto:`Bulto ${i+1}/${M} · conteo validado contra la orden (${U[i].total} cajas) ✓`};}
    else if(fi<0.85){F.H.caminar(op,{x:E.x+1.3,z:E.z+1.4,dir:-Math.PI*0.75});res={texto:`Bulto ${i+1}/${M} · envolviendo con stretch film`};}
    else if(fi<0.96){const a2=(ms/2500)%1*Math.PI*2;F.H.caminar(op,{x:E.x+Math.cos(a2)*1.5,z:E.z+Math.sin(a2)*1.5,dir:a2+Math.PI});res={texto:fi<0.92?`Bulto ${i+1}/${M} · esquineros y zunchos`:`Bulto ${i+1}/${M} · etiqueta de despacho`};}
    else res={texto:`Bulto ${i+1}/${M} · a pre-carga frente al muelle`};
  }
  if(!res){posar(tp,L.vacios.x,L.vacios.z-1.0,Math.PI);if(op.parent)F.H.caminar(op,{x:E.x-0.4,z:L.mesa.z+0.8,dir:Math.PI});
    res={texto:prog>=1?`Embalaje terminado · ${M} bulto(s) en pre-carga`:`Listo para empezar el packing`};}
  return {...res,M};
}
function laser(F,op,obj){
  const a=new THREE.Vector3(op.position.x+Math.sin(op.rotation.y)*0.35,1.25,op.position.z+Math.cos(op.rotation.y)*0.35),b=new THREE.Vector3(obj.x,obj.y,obj.z),d=b.clone().sub(a);
  F.laser.visible=true;F.laser.position.copy(a).add(b).multiplyScalar(0.5);F.laser.scale.set(1,d.length(),1);F.laser.quaternion.setFromUnitVectors(eje,d.normalize());
}

// ---------- otras estaciones: otros pedidos en curso todo el turno ----------
function otrosPedidos(F,alm,ms){
  const L=layout(alm),E=F.estaciones[alm];
  E.slice(1).forEach((e,i)=>{
    const P=82000,f=(((ms+i*37000)/P)%1+1)%1,ped=Math.floor((ms+i*37000)/P),op=F.actores[`PK-${alm}-${i}`],tp=F.actores[`PKTP-${alm}-${i}`];
    const mezcla=[{p:'OTR',n:12+(ped*7+i*5)%10},{p:(ped+i)%2?'PRD-002':'OTR',n:6+(ped*3)%7}],U=unidadesDeCarga(Object.fromEntries(mezcla.map(m=>[m.p,m.n])))[0],alto=apilar(U.capas).alto;
    const libres=L.muelles.filter(x=>x!==L.muelle),des={x:libres[(i+ped)%libres.length],z:L.z0-0.2},entrada={x:e.x-0.5,z:L.corr},plato=e.env.userData.plato,carro=e.env.userData.carro;
    const etq=[`PEDIDO #${(0x5a3c+ped*97+i*31).toString(16).toUpperCase()}`,'Otro cliente',`${U.total} cajas`];
    let px=e.x,pz=e.z,rot=0,film=0,esq=false,zun=false,lab=null,y=0.2;
    if(f<0.12){const g=suave(f/0.12);px=e.x;pz=lerp(entrada.z,e.z,g);y=0.19;posar(tp,px,pz+1.0,0);aBordo(F,op,tp);}
    else if(f<0.86){if(f<0.45){const a=(ms/1800+i)%(Math.PI*2);F.H.caminar(op,{x:e.x+Math.cos(a)*1.4,z:e.z+Math.sin(a)*1.4,dir:a+Math.PI/2});laser(F,op,{x:e.x,y:0.7,z:e.z});}
      else F.H.caminar(op,{x:e.x-1.3,z:L.mesa.z+0.8,dir:Math.PI});
      posar(tp,e.x,L.corr-0.5,0);
      if(f>0.45&&f<0.75){rot=((f-0.45)/0.3)*Math.PI*2*8;plato.rotation.y=rot;carro.position.y=0.45+Math.abs(Math.sin((f-0.45)/0.3*Math.PI*1.5))*alto;}else carro.position.y=0.45;
      film=c01((f-0.45)/0.3);esq=f>0.75;zun=f>0.79;lab=f>0.82?etq:null;}
    else{const g=suave((f-0.86)/0.14),ruta=[{x:e.x,z:e.z},{x:e.x,z:L.z0+3.2},{x:des.x,z:L.z0+3.2},{x:des.x,z:des.z}],p=puntoEnRutaSeg(ruta,g);
      px=p.x;pz=p.z;y=0.19;film=1;esq=zun=true;lab=etq;posar(tp,px+Math.sin(p.dir)*1.0,pz+Math.cos(p.dir)*1.0,p.dir);aBordo(F,op,tp);
      if(pz<L.z0+0.2){tp.visible=op.visible=true;return;}}
    if(f>=0.12&&f<0.86)y=0.26;
    pallet(F,px,y,pz,rot,U.capas);envolver(F,px,y,pz,rot,alto,{film,esq,zun,etq:lab});
  });
}
// Cuadrilla de muelle: carga pallets de otros pedidos en otro camión de la flota.
function cuadrillaMuelle(F,alm,ms,muelleNuestro){
  const L=layout(alm),op=F.actores['CUADRILLA-'+alm],tp=F.actores['CUADTP-'+alm],otros=L.muelles.filter(x=>x!==muelleNuestro);if(!otros.length)return;
  const x=otros[0];for(let k=0;k<4;k++){const s=slotCamion({...L,muelle:x},k),a=pallet(F,s.x,1.05,s.z,0,[{p:'OTR',n:20}]);envolver(F,s.x,1.05,s.z,0,a,{film:1,esq:true,zun:true});}
  const f=((ms/26000)%1+1)%1,ida=f<0.5,g=suave(ida?f*2:(f-0.5)*2),zA=L.z0+3.4,zB=L.z0-3.2;
  const z=ida?lerp(zA,zB,g):lerp(zB,zA,g);posar(tp,x,z,0);tp.position.y=Math.max(0,yRampa(z-L.z0));aBordo(F,op,tp);
  if(ida){const p=delante(tp,1.0),a=pallet(F,p.x,tp.position.y+0.12,p.z,0,[{p:'OTR',n:20}]);envolver(F,p.x,tp.position.y+0.12,p.z,0,a,{film:1,esq:true,zun:true,etq:null});}
}

// ---------- despacho: carga al camión asignado ----------
function dibujarCarga(F,N,ctx,ms,prog){
  const L=N.L,U=N.U||(N.U=unidadesNave(N)),M=U.length,mc=F.actores['MCM-'+N.alm],idp=ctx.plan.idp,t=ctx.fase?.guia?.transporte||{};
  // Pedro (despacho) conduce el montacargas de muelle de la nave principal.
  if(N.alm===ctx.plan.principal&&ctx.pedro&&ctx.pedro.parent!==mc){F.H.colocarConductor(mc,ctx.pedro);if(mc.userData.conductor)mc.userData.conductor.visible=false;}
  const otrosEnCamion=Math.min(6,(t.otros_pedidos||[]).reduce((s,o)=>s+Math.ceil(Number(o.cajas||0)/80),0));
  for(let i=0;i<otrosEnCamion;i++){const s=slotCamion(L,i);const a=pallet(F,s.x,1.05,s.z,0,[{p:'OTR',n:24}]);envolver(F,s.x,1.05,s.z,0,a,{film:1,esq:true,zun:true});}
  const u=prog*M,k=Math.min(M,Math.floor(u)),f=u-k;N.cargados=0;let texto='';
  for(let i=0;i<M;i++){const etq=[`PEDIDO #${corto(idp)}`,`${t.vehiculo||'Camión'} · ${t.placa||''}`,`Bulto ${i+1}/${M} · ${U[i].total} cajas`];
    const dest=slotCamion(L,otrosEnCamion+i),alto=apilar(U[i].capas).alto;
    if(i<k){const a=pallet(F,dest.x,1.05,dest.z,0,U[i].capas);envolver(F,dest.x,1.05,dest.z,0,a,{film:1,esq:true,zun:true,etq});N.cargados=i+1;continue;}
    if(i>k||prog>=1){const sp=slotPre(L,i),a=pallet(F,sp.x,0.1,sp.z,0,U[i].capas);envolver(F,sp.x,0.1,sp.z,0,a,{film:1,esq:true,zun:true,etq});continue;}
    // Bulto en movimiento: 0–0.25 el montacargas llega a pre-carga · 0.25–0.65 sube al camión · 0.65–0.75 lo deja · 0.75–1 sale.
    const sp=slotPre(L,i),park={x:L.muelle+3.5,z:L.z0+4.6};let p,alt=0.1,cargado=false,dir=Math.PI;
    if(f<0.25){const g=suave(f/0.25);p={x:lerp(park.x,sp.x,g),z:lerp(park.z,sp.z+1.3,g)};}
    else if(f<0.65){const g=suave((f-0.25)/0.4),ruta=[{x:sp.x,z:sp.z+1.3},{x:L.muelle,z:L.z0+3.8},{x:L.muelle,z:L.z0+3.0},{x:dest.x,z:dest.z+1.3}];p=puntoEnRutaSeg(ruta,g);cargado=true;alt=0.25;}
    else if(f<0.75){p={x:dest.x,z:dest.z+1.3};cargado=(f-0.65)/0.1<0.6;alt=0.25-0.15*c01((f-0.65)/0.1);}
    else{const g=suave((f-0.75)/0.25);p={x:lerp(dest.x,park.x,g),z:lerp(dest.z+1.3,park.z,g)};}
    const yv=Math.max(0,yRampa(p.z-L.z0));F.H.moverMontacargas(mc,{x:p.x,z:p.z,dir},alt,false);mc.position.y=yv;mc.rotation.y=0;
    if(cargado){const fp=delante(mc,1.85);const a=pallet(F,fp.x,yv+alt,fp.z,0,U[i].capas);envolver(F,fp.x,yv+alt,fp.z,0,a,{film:1,esq:true,zun:true,etq});}
    else if(f>=0.7){const a=pallet(F,dest.x,1.05,dest.z,0,U[i].capas);envolver(F,dest.x,1.05,dest.z,0,a,{film:1,esq:true,zun:true,etq});}
    else{const a=pallet(F,sp.x,0.1,sp.z,0,U[i].capas);envolver(F,sp.x,0.1,sp.z,0,a,{film:1,esq:true,zun:true,etq});}
    texto=`Cargando bulto ${i+1}/${M} en ${t.vehiculo||'el camión'} · ${f<0.25?'el montacargas toma el pallet':f<0.65?'sube por la rampa niveladora':f<0.75?'lo deja dentro del furgón':'vuelve por el siguiente'}`;
  }
  if(k>=M||prog>=1){F.H.moverMontacargas(mc,{x:L.muelle+3.5,z:L.z0+4.6,dir:Math.PI},0.1,false);mc.position.y=0;mc.rotation.y=0;texto=`Carga completa · ${M} bulto(s) dentro de ${t.vehiculo||'el camión'} · falta confirmar «Carga terminada»`;}
  // Ayudantes (o el chofer) acomodan dentro del furgón; el chofer revisa la guía junto a la cabina.
  const ay=(t.ayudantes||[]).length||1;
  for(let i=0;i<2;i++){const o=F.actores[`AYU-${N.alm}-${i}`];o.visible=i<ay&&prog<1.02;if(!o.visible)continue;
    const zz=L.z0-2.6-((ms/2600+i*0.5)%1)*Math.max(1.2,(otrosEnCamion+k)*0.6);F.H.caminar(o,{x:L.muelle+(i?0.55:-0.55),z:zz,dir:Math.PI},1.05);
    const m=o.userData.miembros;if(m){m.bi.rotation.x=m.bd.rotation.x=-1.0+0.3*Math.sin(ms/400+i);}}
  const cond=F.actores['COND-'+N.alm];cond.visible=true;F.H.caminar(cond,{x:L.muelle+2.2,z:L.z0-9.5,dir:Math.PI*0.5});const cm=cond.userData.miembros;if(cm){cm.bi.rotation.x=-1.1;}
  return {texto};
}

// ---------- ciclo principal ----------
export function actualizarFlujo(F,ms,ctx){
  const dt=Math.min(0.25,Math.max(0,(ms-(F.ultMs??ms))/1000));F.ultMs=ms;
  for(const p in F.cajas)F.cajas[p].n=0;F.bases.n=0;F.nEnv=0;F.laser.visible=false;F.aro.visible=false;F.trazo.visible=false;F.cartel.visible=false;F.cartelPack.visible=false;F.cartelCamion.visible=false;
  const A=F.actores;
  for(const id in A){if(/^(AYU|COND|AUXDES)-/.test(id))A[id].visible=false;}
  const plan=planPedido(ctx),ff=plan?faseFisica(ctx):null;ctx.plan=plan;ctx.ff=ff;
  // Pedido nuevo o entrega nueva: reinicia los viajes; si la fase ya avanzó, lo anterior se da por hecho (sin saltos visibles).
  if(plan&&plan.clave!==F.clave){F.clave=plan.clave;F.runners={};F.vis={pack:0,carga:0};
    const lim0=limiteLote(ctx,ff);
    for(const N of Object.values(plan.naves)){const ya=N.viajes.filter(v=>v.lote<(ff==='PICKING'?lim0:ORDEN_F.indexOf(ff)>1?Infinity:-1)).length;
      F.runners[N.alm]={k:ya,t:0,entregado:N.viajes.map((v,j)=>j<ya?v.n:0)};}
    if(ORDEN_F.indexOf(ff)>2)F.vis.pack=1;if(ff==='CARGA')F.vis.carga=0;if(ff==='FUERA')F.vis={pack:1,carga:1};}
  if(!plan){F.clave=null;}
  let foco=null,muelleNuestro=null;
  // Por defecto los operarios del flujo quedan ocultos (o en su puesto); se muestran según la fase.
  F.usaSeb=false;F.principal=plan?.principal||null;F.ff=ff;
  for(const alm of Object.keys(NAVES)){const L=layout(alm),tp=A['TP-'+alm],aux=A['AUXPICK-'+alm];posar(tp,L.vacios.x,L.vacios.z-1.0,Math.PI);
    // En la nave principal el auxiliar apoya en la mesa de escaneo; en la otra conduce la transpaleta de su nave.
    if(plan&&alm===plan.principal)F.H.caminar(aux,{x:L.est.x+3.3,z:L.mesa.z+0.2,dir:Math.PI*0.5});else aBordo(F,aux,tp);
    const mc=A['MCM-'+alm];if(!(plan&&ff==='CARGA'&&plan.naves[alm])){F.H.moverMontacargas(mc,{x:L.muelle+3.5,z:L.z0+4.6,dir:Math.PI},0.1,false);mc.position.y=0;mc.rotation.y=0;}
    for(let k=0;k<4;k++)tarima(F,L.vacios.x,0.1+k*0.15,L.vacios.z,0);
    for(const e of F.estaciones[alm]){e.env.userData.carro.position.y=0.45;}}
  if(plan&&ff&&ff!=='FUERA'){
    const N0=plan.naves[plan.principal];
    // Picking (y su estado guardado para las fases siguientes).
    const lim=limiteLote(ctx,ff);
    for(const N of Object.values(plan.naves)){if(ORDEN_F.indexOf(ff)>=1)correrPicking(F,N,ctx,ff,dt,lim);}
    const pickTerminado=Object.values(plan.naves).every(N=>F.runners[N.alm].k>=N.viajes.length);
    // Packing: avanza a lo sumo 2,5 %/s y solo cuando el picking físico terminó.
    let objetivoPack=ff==='PACKING'?c01((ctx.G?.fase==='PACKING'?ctx.G.pct:ctx.fase?.inicio&&ctx.fase?.fin?100*(min(ctx.ahora)-min(ctx.fase.inicio))/Math.max(1,min(ctx.fase.fin)-min(ctx.fase.inicio)):60)/100):ORDEN_F.indexOf(ff)>2?1:0;
    if(!pickTerminado)objetivoPack=0;
    F.vis.pack=Math.min(objetivoPack,F.vis.pack+dt*(objetivoPack-F.vis.pack>0.5?0.06:0.025));if(objetivoPack<F.vis.pack&&ORDEN_F.indexOf(ff)<2)F.vis.pack=objetivoPack;
    let objetivoCarga=0;
    if(ff==='CARGA'){const c=ctx.fase?.guia?.transporte?.carga;objetivoCarga=c?.inicio?c01((min(ctx.ahora)-min(c.inicio))/Math.max(1,Number(c.min)||30)):0.5;}
    F.vis.carga=ff==='CARGA'?Math.min(objetivoCarga,F.vis.carga+dt*0.02):0;
    for(const N of Object.values(plan.naves)){
      const principal=N.alm===plan.principal,L=N.L;
      if(F.ocultarLotes)F.ocultarLotes(N.items.map(i=>i.id));
      const enPick=ff==='PICKING'||!pickTerminado;if(principal&&ff!=='CARGA')F.usaSeb=true;
      let d=null;
      if(enPick||ff==='ESPERA'){d=dibujarPicking(F,N,ctx,ms);}
      else{const r=F.runners[N.alm];r.k=N.viajes.length;
        for(const it of N.items){const full=geomCaja(it.prod).porCapa*geomCaja(it.prod).capas,sac=it.reservado?it.cajas:0;pallet(F,it.c.x,it.c.y,it.c.z,0,capasDe(it.prod,Math.min(full,Math.max(0,it.total-sac))));}}
      if(ORDEN_F.indexOf(ff)>=2&&ff!=='CARGA'&&pickTerminado){const dp=dibujarPacking(F,N,ctx,ms,ff==='CARGA'?1:F.vis.pack);if(ff!=='CARGA')d=dp;}
      if(ff==='CARGA'){const dc=dibujarCarga(F,N,ctx,ms,F.vis.carga);d=dc;if(principal)muelleNuestro=L.muelle;
        F.cartelCamion.visible=principal;if(principal){const t=ctx.fase?.guia?.transporte||{};F.cartelCamion.position.set(L.muelle,5.4,L.z0-12.5);setTexto(F,F.cartelCamion,`Pedido #${corto(plan.idp)} → ${t.vehiculo||'camión'} ${t.placa||''}${t.modo==='frio'?' · ❄':''}`);}}
      if(principal&&d){
        if(ff==='PICKING'||ff==='ESPERA'){foco={k:'PICKING',seguir:true,target:{x:d.x,y:1,z:d.z},r:N.alm==='ALM-FRIO'?34:42,ph:0.7,th:0.25};
          if(d.op){F.aro.visible=true;F.aro.position.set(d.op.position.x,0.14,d.op.position.z);F.aro.scale.setScalar(1+0.12*Math.sin(ms/220));}
          if(d.trazo){F.trazo.geometry.setFromPoints(d.trazo.map(p=>new THREE.Vector3(p.x,0.16,p.z)));F.trazo.computeLineDistances();F.trazo.visible=true;}
          F.cartel.visible=true;F.cartel.position.set(d.x,3.8,d.z);setTexto(F,F.cartel,d.texto);}
        else if(ff==='PACKING'||ff==='PRECARGA'){foco={k:ff,seguir:false,target:{x:L.est.x-6,y:0.5,z:L.est.z+1.2},r:ff==='PACKING'?27:30,ph:0.6,th:0.18};
          F.cartelPack.visible=true;F.cartelPack.position.set(L.est.x,3.6,L.est.z);setTexto(F,F.cartelPack,`Pedido #${corto(plan.idp)} · ${d.texto}`);}
        else if(ff==='CARGA'){foco={k:'CARGA',seguir:false,target:{x:L.muelle,y:1.2,z:L.z0-1.5},r:32,ph:0.82,th:Math.PI*0.8};
          F.cartelPack.visible=true;F.cartelPack.position.set(L.muelle,4.4,L.z0+2);setTexto(F,F.cartelPack,d.texto);}
        F.texto=d.texto;}
    }
  }else F.texto=null;
  // Otras estaciones y cuadrilla de muelle: otros pedidos en curso todo el turno.
  for(const alm of Object.keys(NAVES)){otrosPedidos(F,alm,ms);cuadrillaMuelle(F,alm,ms,muelleNuestro);}
  for(const p in F.cajas){const c=F.cajas[p];c.im.count=c.n;c.im.instanceMatrix.needsUpdate=true;}
  F.bases.im.count=F.bases.n;F.bases.im.instanceMatrix.needsUpdate=true;
  for(let i=F.nEnv;i<F.env.length;i++)F.env[i].visible=false;
  // Fuera de la carga, Pedro baja del montacargas y el conductor de muelle vuelve a su puesto.
  if(ctx.pedro&&muelleNuestro===null&&ctx.pedro.parent&&ctx.pedro.parent!==F.S.scene){const mc=ctx.pedro.parent;F.S.scene.add(ctx.pedro);F.H.sentar(ctx.pedro,false);ctx.pedro.rotation.set(0,0,0);ctx.pedro.userData.prev=null;if(mc.userData.conductor)mc.userData.conductor.visible=true;}
  F.foco=foco;F.muelleNuestro=muelleNuestro;
  return F;
}
const min=iso=>Date.parse(String(iso).slice(0,16)+':00Z')/60000;
function setTexto(F,s,t){if(s.userData.txt===t)return;s.userData.txt=t;const {txt,...o}=s.userData,n=F.H.etiqueta(t,o);s.material.map?.dispose();s.material.map=n.material.map;n.material.dispose();s.scale.copy(n.scale);s.material.needsUpdate=true;}
