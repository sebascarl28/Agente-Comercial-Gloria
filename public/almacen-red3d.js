// Red física que abastece al almacén: centros de acopio (CAL) → Planta Huachipa → Centro logístico.
// La planta y los CAL se muestran por fuera (edificios cerrados, silos y tanques): no hay nada adentro.
// Las cisternas de leche cruda recorren la carretera en ciclo continuo y descargan en la recepción de la planta;
// el producto terminado sale de la planta por fajas cubiertas hasta los portones de recepción del almacén.
// Las distancias reales se indican en los letreros; la geografía está comprimida para que todo entre en la escena.
import * as THREE from './vendor/three.module.min.js';
import {NAVES,zonas,puntoEnRuta} from './wms-modelo.js?v=2';

// Planta Huachipa: nave de producción cerrada frente a los portones de recepción del almacén.
export const PLANTA_3D={x0:-66,x1:92,z0:15,z1:37,alto:12};
// Centros de acopio (mismos nombres y kilómetros que Abastecimiento). Posición comprimida.
export const CAL_3D=[
  {id:'CAL-SUPE',nombre:'CAL Supe / Barranca',km:195,x:-190,z:168},
  {id:'CAL-HUA',nombre:'CAL Huaura / Huacho',km:165,x:-75,z:182},
  {id:'CAL-LUR',nombre:'CAL Lurín',km:48,x:70,z:182},
  {id:'CAL-CAN',nombre:'CAL Cañete',km:155,x:185,z:168}
];
const CARRETERA_Z=128,ACCESO_X=26,RECEPCION_LECHE={x:56,z:47};

export function construirRed(S0,H){
  const {caja,cil,mat,etiqueta,textoPlano,TEX,acero}=H,scene=S0.scene;
  S0.red={cisternas:[],cal:[]};
  // ---------- carreteras ----------
  const pista=mat(0x3f444c,{roughness:0.95}),linea=new THREE.MeshBasicMaterial({color:0xf8fafc}),amar=new THREE.MeshBasicMaterial({color:0xfacc15});
  const via=(x,z,w,d)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),pista);p.rotation.x=-Math.PI/2;p.position.set(x,0.015,z);p.receiveShadow=true;scene.add(p);};
  const trazo=(x,z,w,d,m=linea)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),m);p.rotation.x=-Math.PI/2;p.position.set(x,0.03,z);scene.add(p);};
  via(0,CARRETERA_Z,440,9);for(let x=-215;x<220;x+=7)trazo(x,CARRETERA_Z,3.5,0.22);
  trazo(0,CARRETERA_Z-4.2,440,0.18,amar);trazo(0,CARRETERA_Z+4.2,440,0.18,amar);
  via(ACCESO_X,(58+CARRETERA_Z)/2,8,CARRETERA_Z-58);for(let z=62;z<CARRETERA_Z-5;z+=7)trazo(ACCESO_X,z,0.22,3.5);
  for(const c of CAL_3D){const z0=CARRETERA_Z,z1=c.z-12;via(c.x+7,(z0+z1)/2,7,z1-z0);}
  const cartel=etiqueta('Carretera Panamericana · CAL → Planta Huachipa',{escala:2.2,fondo:'rgba(22,101,52,.92)',color:'#f0fdf4',borde:'#14532d'});cartel.position.set(ACCESO_X+14,6,CARRETERA_Z-7);scene.add(cartel);
  // ---------- Planta Huachipa (cerrada) ----------
  const P=PLANTA_3D,w=P.x1-P.x0,d=P.z1-P.z0,cx=(P.x0+P.x1)/2,cz=(P.z0+P.z1)/2;
  const muroTex=H.lienzo(256,128,(x,ww,hh)=>{x.fillStyle='#f1f5f9';x.fillRect(0,0,ww,hh);for(let i=0;i<ww;i+=16){x.fillStyle='#e2e8f0';x.fillRect(i,0,5,hh);}x.fillStyle='#1d4ed8';x.fillRect(0,hh-18,ww,10);x.fillStyle='#b91c2b';x.fillRect(0,hh-8,ww,8);},[w/8,1]);
  const muroMat=new THREE.MeshStandardMaterial({map:muroTex,roughness:0.75});
  const nave=new THREE.Group();
  const cuerpo=caja(w,P.alto,d,muroMat);cuerpo.position.set(cx,P.alto/2,cz);nave.add(cuerpo);
  // Techo a dos aguas con lucernarios.
  const techoMat=mat(0x94a3b8,{metalness:0.55,roughness:0.4});
  for(const s of [-1,1]){const t=caja(w+1,0.25,d/2+1.2,techoMat);t.position.set(cx,P.alto+1.4,cz+s*d/4);t.rotation.x=s*0.14;nave.add(t);}
  for(let x=P.x0+8;x<P.x1-4;x+=14){const l=caja(5,0.12,1.6,mat(0xe0f2fe,{emissive:0x93c5fd,emissiveIntensity:0.25,roughness:0.2}));l.position.set(x,P.alto+2.05,cz);nave.add(l);}
  // Ventanas corridas, portones seccionales y letrero de la planta.
  const vidrio=mat(0x1e293b,{metalness:0.6,roughness:0.15});
  for(let x=P.x0+6;x<P.x1-4;x+=9){const v=caja(6,1.2,0.1,vidrio);v.position.set(x,P.alto-2.4,P.z0-0.06);nave.add(v);const v2=v.clone();v2.position.z=P.z1+0.06;nave.add(v2);}
  const portones=[[P.x0+10,'Salida de producto terminado'],[cx-30,'Mantenimiento'],[cx+40,'Insumos y envases']];
  for(const [x] of portones){const p=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.MeshStandardMaterial({map:TEX.puertaSeccional,roughness:0.6}));p.position.set(x,2.5,P.z0-0.07);p.rotation.y=Math.PI;nave.add(p);}
  const logo=new THREE.Mesh(new THREE.PlaneGeometry(26,6.5),new THREE.MeshStandardMaterial({map:TEX.logo,roughness:0.5}));logo.position.set(cx,P.alto-5.6,P.z0-0.08);logo.rotation.y=Math.PI;nave.add(logo);
  nave.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.userData={tipo:'planta'};S0.pick.push(o);}});
  scene.add(nave);
  const tit=etiqueta('PLANTA HUACHIPA · Producción (LP-01 fresca · LP-02 UHT · LP-03 evaporada)',{escala:1.5,color:'#1e3a8a'});tit.position.set(cx,P.alto+5,cz);scene.add(tit);
  // Chimenea de la caldera y torres de enfriamiento en la azotea (exterior).
  const chim=cil(0.9,1.1,9,mat(0xcbd5e1,{metalness:0.6,roughness:0.3}));chim.position.set(P.x1-8,P.alto+4.5,P.z1-4);scene.add(chim);
  for(let i=0;i<3;i++){const t=caja(3,2.2,3,mat(0x64748b,{metalness:0.4}));t.position.set(P.x0+20+i*4,P.alto+2.6,P.z1-4);scene.add(t);}
  // Silos de leche cruda (exteriores, detrás de la planta) y bahía de recepción de cisternas.
  for(let i=0;i<6;i++){const x=RECEPCION_LECHE.x-36+i*5.4,s=cil(2.1,2.1,15,acero());s.position.set(x,7.5,P.z1+5);const c=new THREE.Mesh(new THREE.ConeGeometry(2.1,1.4,24),acero());c.position.set(x,15.7,P.z1+5);
    s.userData=c.userData={tipo:'silo',codigo:`MP-${String(i+1).padStart(2,'0')}`};scene.add(s,c);S0.pick.push(s,c);}
  const pasarela=caja(33,0.25,1.4,mat(0x475569,{metalness:0.6}));pasarela.position.set(RECEPCION_LECHE.x-22.5,15.2,P.z1+5);scene.add(pasarela);
  const losa=caja(16,0.2,13,mat(0xcbd5e1,{roughness:0.9}));losa.position.set(RECEPCION_LECHE.x+2,0.1,RECEPCION_LECHE.z+1);scene.add(losa);
  const techo=caja(16,0.3,10,mat(0xf1f5f9,{metalness:0.3}));techo.position.set(RECEPCION_LECHE.x+2,6.2,RECEPCION_LECHE.z+1);scene.add(techo);
  for(const [dx,dz] of [[-7.6,-4.6],[7.6,-4.6],[-7.6,4.6],[7.6,4.6]]){const c=caja(0.35,6,0.35,mat(0x64748b));c.position.set(RECEPCION_LECHE.x+2+dx,3,RECEPCION_LECHE.z+1+dz);scene.add(c);}
  const er=etiqueta('Recepción de leche cruda · muestreo y descarga a silos',{escala:1.2,fondo:'rgba(255,255,255,.92)'});er.position.set(RECEPCION_LECHE.x+2,8,RECEPCION_LECHE.z+1);scene.add(er);
  // Acceso de cisternas: de la carretera a la bahía (detrás de la planta).
  via(ACCESO_X,52,8,12);via((ACCESO_X+RECEPCION_LECHE.x)/2+2,RECEPCION_LECHE.z+1,RECEPCION_LECHE.x-ACCESO_X+8,7);
  // Fajas cubiertas de producto terminado: de la planta a cada portón de recepción del almacén.
  const destinos=[['LP-01','ALM-FRIO',0],['LP-02','ALM-ATE',0],['LP-03','ALM-ATE',10]];
  for(const [cod,alm,off] of destinos){const x=zonas(alm).recepcion.x+off,n=NAVES[alm];
    const cub=caja(2.4,0.15,P.z0-n.z1+0.6,mat(0xe2e8f0,{metalness:0.4,roughness:0.4}));cub.position.set(x,3.1,(P.z0+n.z1)/2);scene.add(cub);
    for(const s of [-1.1,1.1]){const l=caja(0.08,2.1,P.z0-n.z1,mat(0x93c5fd,{transparent:true,opacity:0.25,roughness:0.1}));l.position.set(x+s,2.05,(P.z0+n.z1)/2);scene.add(l);}
    const e=etiqueta(`${cod} → ${NAVES[alm].nombre}`,{escala:0.8});e.position.set(x,4.2,(P.z0+n.z1)/2);scene.add(e);}
  // ---------- centros de acopio (exterior) ----------
  for(const c of CAL_3D){
    const g=new THREE.Group();g.position.set(c.x,0,c.z);
    const piso=caja(34,0.2,24,mat(0xd6d3d1,{roughness:0.95}));piso.position.y=0.1;g.add(piso);
    const ofi=caja(12,5,7,mat(0xf8fafc,{roughness:0.6}));ofi.position.set(-9,2.6,-4);g.add(ofi);
    const tej=caja(12.6,0.3,7.6,mat(0x1d4ed8,{roughness:0.5}));tej.position.set(-9,5.25,-4);g.add(tej);
    const pv=caja(3,2.4,0.1,mat(0x475569));pv.position.set(-9,1.3,-0.45);g.add(pv);
    for(let i=0;i<2;i++){const t=cil(2,2,7.5,acero());t.position.set(4+i*5,3.95,-5);g.add(t);const tp=new THREE.Mesh(new THREE.SphereGeometry(2,20,10,0,Math.PI*2,0,Math.PI/2),acero());tp.position.set(4+i*5,7.7,-5);g.add(tp);}
    const enf=caja(3,1.8,2,mat(0x94a3b8,{metalness:0.5}));enf.position.set(13.5,1.1,-5);g.add(enf);
    const can=caja(12,0.25,8,mat(0xe2e8f0,{metalness:0.3}));can.position.set(7,5.6,5);g.add(can);
    for(const [dx,dz] of [[-5.6,-3.6],[5.6,-3.6],[-5.6,3.6],[5.6,3.6]]){const p=caja(0.3,5.5,0.3,mat(0x64748b));p.position.set(7+dx,2.85,5+dz);g.add(p);}
    // Cerco perimetral con portón hacia la carretera.
    const cerco=mat(0x9ca3af,{metalness:0.6,roughness:0.4});
    for(const [x,z,ww,dd] of [[0,12,34,0.08],[-17,0,0.08,24],[17,0,0.08,24],[-7.5,-12,19,0.08],[14.5,-12,5,0.08]]){const f=caja(ww,1.8,dd,cerco);f.position.set(x,0.9,z);g.add(f);}
    g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.userData={tipo:'cal',id:c.id,nombre:c.nombre,km:c.km};S0.pick.push(o);}});
    scene.add(g);
    const e=etiqueta(`${c.nombre} · ${c.km} km`,{escala:2,color:'#166534'});e.position.set(c.x,11,c.z);scene.add(e);
    S0.red.cal.push(c);
  }
  // ---------- cisternas en ruta ----------
  for(let i=0;i<5;i++){const t=cisterna(H);t.traverse(o=>{if(o.isMesh){o.userData={tipo:'cisterna',i};S0.pick.push(o);}});scene.add(t);S0.red.cisternas.push(t);}
}

function cisterna(H){
  const {caja,cil,mat,acero,etiqueta}=H,g=new THREE.Group(),blanco=mat(0xf8fafc,{roughness:0.5}),negro=mat(0x111827);
  const cab=caja(2.4,2.5,2.3,mat(0xb91c2b,{roughness:0.4,metalness:0.2}));cab.position.set(0,1.75,-4.6);g.add(cab);
  const vid=caja(2.2,0.9,0.05,mat(0x0f172a,{metalness:0.6,roughness:0.1}));vid.position.set(0,2.4,-5.76);g.add(vid);
  const chasis=caja(1.4,0.35,9.6,negro);chasis.position.set(0,0.75,-0.3);g.add(chasis);
  const tanque=cil(1.25,1.25,7.4,acero(),28);tanque.rotation.x=Math.PI/2;tanque.position.set(0,2.25,0.6);g.add(tanque);
  for(const z of [-3.1,4.3]){const tapa=new THREE.Mesh(new THREE.SphereGeometry(1.25,20,12),acero());tapa.scale.set(1,1,0.25);tapa.position.set(0,2.25,z);g.add(tapa);}
  const franja=cil(1.27,1.27,1.1,mat(0x1d4ed8),28);franja.rotation.x=Math.PI/2;franja.position.set(0,2.25,0.6);g.add(franja);
  const rg=new THREE.CylinderGeometry(0.48,0.48,0.35,16);
  for(const z of [-4.6,2.4,3.6])for(const x of [-1.05,1.05]){const r=new THREE.Mesh(rg,negro);r.rotation.z=Math.PI/2;r.position.set(x,0.48,z);g.add(r);}
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  const e=etiqueta('Cisterna · leche cruda 4 °C',{escala:0.7,fondo:'rgba(255,255,255,.88)',color:'#1e3a8a'});e.position.y=4.4;g.add(e);
  return g;
}

// Ruta de una cisterna: CAL → carretera → acceso a planta → bahía de recepción (y vuelta).
function rutaCisterna(c){
  return [{x:c.x+7,z:c.z+4},{x:c.x+7,z:CARRETERA_Z+(c.x<ACCESO_X?-2:2)},{x:ACCESO_X+(c.x<ACCESO_X?-2:2),z:CARRETERA_Z+(c.x<ACCESO_X?-2:2)},{x:ACCESO_X+(c.x<ACCESO_X?-2:2),z:RECEPCION_LECHE.z+1},{x:RECEPCION_LECHE.x-2,z:RECEPCION_LECHE.z+1}];
}
export function animarRed(S,ms){
  if(!S.red)return;
  const periodo=150000;
  S.red.cisternas.forEach((t,i)=>{
    const c=CAL_3D[i%CAL_3D.length],pts=rutaCisterna(c),f=(((ms/periodo)+i*0.23)%1+1)%1;
    // 0–0.42 viaja a la planta · 0.42–0.55 descarga en la bahía · 0.55–0.97 vuelve al CAL · 0.97–1 carga en el CAL.
    let p;
    if(f<0.42)p=puntoEnRuta(pts,f/0.42);
    else if(f<0.55)p={...pts.at(-1),dir:Math.PI/2};
    else if(f<0.97){p=puntoEnRuta([...pts].reverse(),(f-0.55)/0.42);}
    else p={...pts[0],dir:Math.PI};
    t.position.set(p.x,0,p.z);t.rotation.y=p.dir+Math.PI;
  });
}
