// Escenas 3D del despacho (Three.js): zona de packing y embalaje, carga del pedido al camión e interior del camión.
// Un solo renderer reutilizado entre redibujos; la escena se reconstruye solo si cambia el modo o el pedido.
import * as THREE from './vendor/three.module.min.js';

let R=null;
const mat=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:0.75,metalness:0.05,...o});
const caja=(w,h,d,m)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.castShadow=true;o.receiveShadow=true;return o;};
const cil=(r1,r2,h,m,s=20)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,s),m);o.castShadow=true;return o;};
const lerp=(a,b,f)=>a+(b-a)*f,suave=f=>f<0?0:f>1?1:f*f*(3-2*f);
function texto(t,{fondo='rgba(15,23,42,.85)',color='#fff',escala=1}={}){
  const c=document.createElement('canvas'),x=c.getContext('2d');x.font='bold 40px system-ui, sans-serif';const w=Math.ceil(x.measureText(t).width)+40;c.width=w;c.height=64;
  x.font='bold 40px system-ui, sans-serif';x.fillStyle=fondo;x.beginPath();x.roundRect(0,0,w,64,14);x.fill();x.fillStyle=color;x.textBaseline='middle';x.fillText(t,20,34);
  const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tx,depthTest:false}));s.scale.set(w/64*0.55*escala,0.55*escala,1);s.renderOrder=10;return s;
}
function piso(x,z,w,d,color,etq){
  const g=new THREE.Group(),p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat(color,{roughness:0.9}));p.rotation.x=-Math.PI/2;p.position.set(x,0.012,z);p.receiveShadow=true;g.add(p);
  const borde=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w,0.01,d)),new THREE.LineBasicMaterial({color:0xfacc15}));borde.position.set(x,0.02,z);g.add(borde);
  if(etq){const s=texto(etq,{fondo:'rgba(250,204,21,.95)',color:'#111827',escala:1.1});s.position.set(x,3.2,z-d/2+0.2);g.add(s);}
  return g;
}
// Operario con casco; brazos al frente cuando carga una caja.
function persona(nombre,casco=0xfacc15,chaleco=0xf97316){
  const g=new THREE.Group(),piel=mat(0xe0b48f);
  const cuerpo=caja(0.55,0.75,0.32,mat(chaleco));cuerpo.position.y=1.3;const cab=new THREE.Mesh(new THREE.SphereGeometry(0.18,16,12),piel);cab.position.y=1.85;
  const cas=new THREE.Mesh(new THREE.SphereGeometry(0.2,16,10,0,Math.PI*2,0,Math.PI/2),mat(casco,{roughness:0.35}));cas.position.y=1.9;
  const pierna=(x)=>{const p=new THREE.Group();p.position.set(x,0.92,0);const e=caja(0.18,0.9,0.18,mat(0x1f2a44));e.position.y=-0.45;p.add(e);g.add(p);return p;};
  const brazo=(x)=>{const p=new THREE.Group();p.position.set(x,1.62,0);const e=caja(0.13,0.68,0.13,piel);e.position.y=-0.34;p.add(e);g.add(p);return p;};
  g.add(cuerpo,cab,cas);g.userData={pi:pierna(-0.14),pd:pierna(0.14),bi:brazo(-0.36),bd:brazo(0.36),fase:0};
  const mano=new THREE.Group();mano.position.set(0,1.15,0.45);g.add(mano);g.userData.mano=mano;
  if(nombre){const s=texto(nombre,{escala:0.75});s.position.y=2.45;g.add(s);}
  return g;
}
function mover(o,x,z,{carga=false}={}){
  const u=o.userData,dx=x-o.position.x,dz=z-o.position.z,d=Math.hypot(dx,dz);
  if(d>0.002){o.rotation.y=Math.atan2(dx,dz);u.fase+=d*3.4;}else u.fase*=0.85;
  o.position.x=x;o.position.z=z;const a=d>0.002?Math.sin(u.fase)*0.5:0;
  u.pi.rotation.x=a;u.pd.rotation.x=-a;
  if(carga){u.bi.rotation.x=u.bd.rotation.x=-1.25;}else{u.bi.rotation.x=-a*0.7;u.bd.rotation.x=a*0.7;}
}
const cajaGloria=(film=false)=>{const g=new THREE.Group(),b=caja(0.5,0.34,0.4,mat(0xc08a4b));g.add(b);
  const cinta=caja(0.51,0.06,0.41,mat(0xb91c2b));g.add(cinta);
  if(film){const f=caja(0.54,0.38,0.44,mat(0xe0f2fe,{transparent:true,opacity:0.45,roughness:0.1}));g.add(f);}return g;};
function pallet(){const g=new THREE.Group(),m=mat(0x9a6b3f);for(const z of [-0.45,0,0.45]){const t=caja(1.2,0.12,0.18,m);t.position.set(0,0.06,z);g.add(t);}const top=caja(1.2,0.04,1.0,m);top.position.y=0.14;g.add(top);return g;}
// Pallet embalado (cajas + film + banda roja).
function palletEmbalado(color=0xc08a4b,{film=true,etq=null}={}){
  const g=pallet(),b=caja(1.12,1.0,0.94,mat(color));b.position.y=0.66;g.add(b);
  if(film){const f=caja(1.18,1.04,1.0,mat(0xe0f2fe,{transparent:true,opacity:0.4,roughness:0.1}));f.position.y=0.66;g.add(f);const ba=caja(1.19,0.14,1.01,mat(0xb91c2b));ba.position.y=0.85;g.add(ba);}
  if(etq){const s=texto(etq,{escala:0.6});s.position.y=1.55;g.add(s);}
  return g;
}
function montacargas(){
  const g=new THREE.Group(),ama=mat(0xf59e0b,{roughness:0.45}),neg=mat(0x1f2937);
  const cuerpo=caja(1.1,0.7,1.6,ama);cuerpo.position.set(0,0.65,-0.2);const techo=caja(1.05,0.06,1.1,neg);techo.position.set(0,2.05,-0.3);g.add(cuerpo,techo);
  for(const [x,z] of [[-0.45,0.1],[0.45,0.1],[-0.45,-0.75],[0.45,-0.75]]){const p=caja(0.06,1.4,0.06,neg);p.position.set(x*0.95,1.35,z*0.5-0.05);g.add(p);}
  for(const [x,z] of [[-0.55,0.35],[0.55,0.35],[-0.55,-0.75],[0.55,-0.75]]){const r=cil(0.28,0.28,0.22,neg);r.rotation.z=Math.PI/2;r.position.set(x,0.28,z);g.add(r);}
  const mastil=caja(0.9,2.3,0.1,neg);mastil.position.set(0,1.2,0.68);g.add(mastil);
  const carro=new THREE.Group();for(const x of [-0.3,0.3]){const u=caja(0.12,0.05,1.1,mat(0x6b7280,{metalness:0.6}));u.position.set(x,0,0.6);carro.add(u);}carro.position.set(0,0.12,0.7);g.add(carro);
  const luz=cil(0.08,0.08,0.1,mat(0xf59e0b,{emissive:0xf59e0b,emissiveIntensity:1.5}));luz.position.set(0,2.12,-0.3);g.add(luz);
  g.userData={carro,luz};return g;
}
function camion({frio=false,placa='',abierto=true}={}){
  const g=new THREE.Group(),L=8,W=2.5,H=2.6;
  const piso=caja(L,0.2,W,mat(0x374151));piso.position.set(0,1.2,0);g.add(piso);
  const pared=mat(frio?0xe0f2fe:0xf1f5f9,{transparent:true,opacity:0.35,side:THREE.DoubleSide});
  for(const z of [-W/2,W/2]){const p=caja(L,H,0.06,pared);p.position.set(0,1.3+H/2,z);g.add(p);}
  const techo=caja(L,0.06,W,pared);techo.position.set(0,1.3+H,0);g.add(techo);const fondo=caja(0.06,H,W,mat(0xcbd5e1));fondo.position.set(-L/2,1.3+H/2,0);g.add(fondo);
  const rojo=mat(0xb91c2b,{roughness:0.4});const cab=caja(1.9,2.2,W,rojo);cab.position.set(-L/2-1.05,1.1+1.1,0);g.add(cab);
  const vid=caja(0.05,0.9,W*0.86,mat(0x93c5fd,{metalness:0.3,roughness:0.1}));vid.position.set(-L/2-2.0,2.75,0);g.add(vid);
  if(frio){const u=caja(0.5,0.9,1.4,mat(0x94a3b8));u.position.set(-L/2-0.05,1.3+H-0.6,0);g.add(u);}
  for(const x of [-L/2-1.2,-1.2,0.2,2.6]){for(const z of [-W/2+0.15,W/2-0.15]){const r=cil(0.5,0.5,0.35,mat(0x111827));r.rotation.x=Math.PI/2;r.position.set(x,0.5,z);g.add(r);}}
  if(placa){const s=texto(`${placa}${frio?' · ❄ 2–6 °C':''}`,{fondo:'rgba(185,28,43,.92)',escala:1});s.position.set(0,1.3+H+0.8,0);g.add(s);}
  g.userData={L,W,H,base:1.3};return g;
}
// Posiciones de pallets dentro del contenedor (2 por fila a lo ancho; de la cabina hacia la puerta).
const slot=(i,L,W)=>({x:-L/2+0.75+Math.floor(i/2)*1.3,z:(i%2?1:-1)*W/4});

function base(host,modo,clave){
  if(!R){const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio));renderer.shadowMap.enabled=true;renderer.outputColorSpace=THREE.SRGBColorSpace;
    const tip=document.createElement('div');tip.className='d3-tip';tip.hidden=true;
    R={renderer,tip,orb:{th:0.7,ph:1.0,r:16,target:new THREE.Vector3(0,1,0)},clave:null};instalar();requestAnimationFrame(bucle);}
  if(R.renderer.domElement.parentElement!==host){host.appendChild(R.renderer.domElement);host.appendChild(R.tip);}
  const w=host.clientWidth||800,h=host.clientHeight||420;R.renderer.setSize(w,h);
  if(R.clave===clave)return false;
  R.clave=clave;R.modo=modo;R.t0=performance.now();
  const scene=new THREE.Scene();scene.background=new THREE.Color(0xe8edf3);scene.fog=new THREE.Fog(0xe8edf3,40,90);
  scene.add(new THREE.HemisphereLight(0xffffff,0x94a3b8,1.1));const sol=new THREE.DirectionalLight(0xffffff,1.6);sol.position.set(8,16,10);sol.castShadow=true;sol.shadow.mapSize.set(1024,1024);
  Object.assign(sol.shadow.camera,{left:-20,right:20,top:20,bottom:-20});scene.add(sol);
  const suelo=new THREE.Mesh(new THREE.PlaneGeometry(120,120),mat(0xcfd6de,{roughness:0.95}));suelo.rotation.x=-Math.PI/2;suelo.receiveShadow=true;scene.add(suelo);
  R.scene=scene;R.camera=new THREE.PerspectiveCamera(45,w/h,0.1,300);R.pick=[];R.anim=null;return true;
}
function instalar(){
  const el=R.renderer.domElement;let drag=null;
  el.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId);});
  el.addEventListener('pointermove',e=>{if(drag){const o=R.orb;o.th-=(e.clientX-drag.x)*0.006;o.ph=Math.max(0.25,Math.min(1.45,o.ph-(e.clientY-drag.y)*0.005));drag.x=e.clientX;drag.y=e.clientY;return;}
    R.hover={x:e.clientX,y:e.clientY};});
  el.addEventListener('pointerup',()=>{drag=null;});el.addEventListener('pointerleave',()=>{R.hover=null;R.tip.hidden=true;});
  el.addEventListener('wheel',e=>{e.preventDefault();R.orb.r=Math.max(5,Math.min(60,R.orb.r*(1+Math.sign(e.deltaY)*0.08)));},{passive:false});
}
function bucle(ms){
  requestAnimationFrame(bucle);
  if(!R?.scene||!R.renderer.domElement.isConnected)return;
  const el=R.renderer.domElement,host=el.parentElement,w=host.clientWidth,h=host.clientHeight;
  if(w&&h&&(el.width!==Math.round(w*R.renderer.getPixelRatio())||el.height!==Math.round(h*R.renderer.getPixelRatio()))){R.renderer.setSize(w,h);R.camera.aspect=w/h;R.camera.updateProjectionMatrix();}
  if(R.anim)R.anim((ms-R.t0)/1000);
  const o=R.orb;R.camera.position.set(o.target.x+o.r*Math.sin(o.ph)*Math.sin(o.th),o.target.y+o.r*Math.cos(o.ph),o.target.z+o.r*Math.sin(o.ph)*Math.cos(o.th));R.camera.lookAt(o.target);
  if(R.hover&&R.pick.length){const r=el.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((R.hover.x-r.left)/r.width*2-1,-(R.hover.y-r.top)/r.height*2+1),R.camera);
    const hit=ray.intersectObjects(R.pick,true)[0];let o2=hit?.object;while(o2&&!o2.userData.tip)o2=o2.parent;
    if(o2){R.tip.hidden=false;R.tip.innerHTML=o2.userData.tip;R.tip.style.left=(R.hover.x-r.left+14)+'px';R.tip.style.top=(R.hover.y-r.top+10)+'px';}else R.tip.hidden=true;}
  R.renderer.render(R.scene,R.camera);
}

// ---------- packing y embalaje ----------
function escenaPacking(d){
  const S=R.scene,n=Math.max(1,Math.min(60,Math.round(d.cajas/10))); // cada caja animada representa ~10 cajas reales
  S.add(piso(-6,0,5,5,0xdbe3ec,'PICKING · LOTES RECOGIDOS'),piso(0,0,6,5,0xfef3c7,'ZONA DE PACKING Y EMBALAJE'),piso(6.5,0,5,5,0xdcfce7,'LISTO PARA DESPACHO'));
  // Pallets de los lotes recogidos (origen).
  const orig=[];(d.lotes.length?d.lotes:[{id:'Lote',cajas:d.cajas}]).slice(0,3).forEach((l,i)=>{const p=pallet();p.position.set(-6.6+i*1.4,0,i%2?1:-0.6);S.add(p);const s=texto(l.id,{escala:0.55});s.position.set(-6.6+i*1.4,2.2,i%2?1:-0.6);S.add(s);orig.push(p);});
  const pila=[];for(let k=0;k<n;k++){const b=cajaGloria(false),p=orig[k%orig.length];b.position.set(p.position.x+((k>>2)%2?0.27:-0.27),0.35+Math.floor(k/(4*orig.length))*0.36,p.position.z+(k%2?0.22:-0.22));S.add(b);pila.push(b);}
  // Mesa con faja de rodillos y brazo de stretch film giratorio.
  const mesa=caja(3.2,0.9,1.1,mat(0x64748b,{metalness:0.5}));mesa.position.set(0,0.45,0);S.add(mesa);
  for(let i=0;i<9;i++){const r=cil(0.05,0.05,1.05,mat(0xd1d5db,{metalness:0.8}));r.rotation.x=Math.PI/2;r.position.set(-1.45+i*0.36,0.95,0);S.add(r);}
  const torre=caja(0.18,2.4,0.18,mat(0x1f2937));torre.position.set(0,1.2,-0.85);S.add(torre);
  const brazo=new THREE.Group();brazo.position.set(0,1.25,0);const rollo=cil(0.09,0.09,0.5,mat(0xe0f2fe,{transparent:true,opacity:0.8}));rollo.position.set(0.55,0,0);brazo.add(rollo);const anillo=new THREE.Mesh(new THREE.TorusGeometry(0.55,0.03,8,40),mat(0x94a3b8,{metalness:0.7}));anillo.rotation.x=Math.PI/2;brazo.add(anillo);S.add(brazo);
  // Pallet de despacho donde se apilan las cajas embaladas.
  const dest=pallet();dest.position.set(6.5,0,0);S.add(dest);
  const listas=[];for(let k=0;k<n;k++){const b=cajaGloria(true);b.visible=false;b.position.set(6.5+((k%4)%2?0.27:-0.27),0.35+Math.floor(k/4)*0.4,(k%4)>1?0.22:-0.22);S.add(b);listas.push(b);}
  const mov=cajaGloria(false);S.add(mov);
  const seb=persona('Sebastián'),pedro=persona('Pedro',0xffffff,0x2563eb);S.add(seb,pedro);
  const cont=texto('',{escala:0.8});cont.position.set(6.5,3.3,0);S.add(cont);
  const T=7,ciclo=n; // segundos por caja
  R.orb={th:0.15,ph:1.05,r:17,target:new THREE.Vector3(0,1,0)};
  let ultimo=-1;
  R.anim=t=>{
    const k=Math.floor(t/T)%(ciclo+2),f=(t%T)/T;
    for(let i=0;i<n;i++){pila[n-1-i].visible=i>=k;listas[i].visible=i<k;}
    const activo=k<n;mov.visible=activo;
    // 0–0.3: Sebastián lleva la caja del lote a la mesa · 0.3–0.7: embalaje en la mesa · 0.7–1: Pedro la lleva a despacho.
    const o=orig[k%orig.length]?.position||{x:-6,z:0};
    if(f<0.3){const g=suave(f/0.3);mover(seb,lerp(o.x+0.8,-1.4,g),lerp(o.z,0.75,g),{carga:true});mov.position.set(seb.position.x+Math.sin(seb.rotation.y)*0.45,1.2,seb.position.z+Math.cos(seb.rotation.y)*0.45);mov.children[2]?.removeFromParent?.();}
    else if(f<0.7){const g=(f-0.3)/0.4;mover(seb,lerp(-1.4,o.x+0.8,g),lerp(0.75,o.z,g));mov.position.set(lerp(-1.2,0,Math.min(1,g*3)),1.17,0);brazo.rotation.y=g*Math.PI*8;
      mov.scale.setScalar(1);if(g>0.35&&mov.children.length<3){const fl=caja(0.54,0.38,0.44,mat(0xe0f2fe,{transparent:true,opacity:0.45,roughness:0.1}));mov.add(fl);}}
    else{const g=suave((f-0.7)/0.3);mover(pedro,lerp(1.6,5.9,g),lerp(0.8,0.6,g),{carga:true});mov.position.set(pedro.position.x+Math.sin(pedro.rotation.y)*0.45,1.2,pedro.position.z+Math.cos(pedro.rotation.y)*0.45);}
    if(f<0.7&&f>=0.3)mover(pedro,1.6,0.8);
    if(f>=0.98&&mov.children.length>=3)mov.children[2].removeFromParent();
    if(k!==ultimo){ultimo=k;const cs=Math.min(d.cajas,Math.round(d.cajas*Math.min(k,n)/n));const nt=texto(`Embaladas ${cs} de ${d.cajas} cajas`,{fondo:'rgba(22,163,74,.92)',escala:0.8});cont.material.map=nt.material.map;cont.scale.copy(nt.scale);cont.material.needsUpdate=true;}
  };
}

// ---------- carga al camión ----------
function escenaCarga(d){
  const S=R.scene,np=Math.max(3,Math.min(10,Math.ceil(d.cajas/40)));
  S.add(piso(-7,4,7,6,0xdcfce7,'DESPACHO · PALLETS EMBALADOS'));
  const muelle=caja(16,1.2,3,mat(0x9ca3af));muelle.position.set(-1,0.6,-1.6);S.add(muelle);
  const puerta=caja(4,4.2,0.3,mat(0x475569));puerta.position.set(5.5,2.1,-3.2);S.add(puerta);
  const tr=camion({frio:d.frio,placa:`${d.vehiculo||'Camión'} · ${d.placa||''}`});tr.rotation.y=Math.PI/2;tr.position.set(5.5,0,-8.4);S.add(tr);
  const {L,W,base:B}=tr.userData;
  // Otros pedidos ya a bordo (gris) al fondo del contenedor.
  const otrosP=d.otros.reduce((s,o)=>s+Math.ceil(o.cajas/80),0);
  const aTruck=i=>{const s=slot(i,L,W);const v=new THREE.Vector3(s.x,B,s.z);return tr.localToWorld(v);};
  tr.updateMatrixWorld(true);
  for(let i=0;i<Math.min(otrosP,14);i++){const p=palletEmbalado(0x9ca3af,{film:false});p.position.copy(aTruck(i));p.rotation.y=Math.PI/2;S.add(p);}
  const s0=texto(`Otros pedidos (${d.otros.length})`,{escala:0.7});s0.position.copy(aTruck(0)).add(new THREE.Vector3(0,3.4,0));S.add(s0);
  const nuestros=[];for(let i=0;i<np;i++){const p=palletEmbalado(0xc08a4b);p.scale.set(1,0.6,1);p.userData.origen=new THREE.Vector3(-9+(i%4)*1.5,0,2.5+Math.floor(i/4)*1.4);p.userData.destino=aTruck(Math.min(otrosP+i,27));p.position.copy(p.userData.origen);S.add(p);nuestros.push(p);}
  const mc=montacargas();S.add(mc);const op=persona('Pedro · montacargas',0xffffff,0x2563eb);op.scale.setScalar(0.8);S.add(op);
  const ayud=(d.ayudantes.length?d.ayudantes:[`${d.conductor||'Chofer'} (chofer)`]).slice(0,3).map((nm,i)=>{const p=persona(nm,0xfacc15,i%2?0x16a34a:0xf97316);S.add(p);const b=cajaGloria(true);S.add(b);return {p,b,i};});
  R.orb={th:-0.42,ph:0.98,r:19,target:new THREE.Vector3(-1,1,-2.5)};
  const T=8;
  R.anim=t=>{
    const k=Math.floor(t/T),f=(t%T)/T;
    nuestros.forEach((p,i)=>{if(i<k){p.position.copy(p.userData.destino);p.rotation.y=Math.PI/2;}else if(i>k){p.position.copy(p.userData.origen);p.rotation.y=0;}});
    const p=nuestros[k];
    if(p){const o=p.userData.origen,dd=p.userData.destino,muel=new THREE.Vector3(5.5,0,-1.2);
      let pos,lift=0.15;
      if(f<0.2){const g=suave(f/0.2);pos=new THREE.Vector3(lerp(muel.x,o.x,g),0,lerp(muel.z,o.z+1.4,g));}
      else if(f<0.55){const g=suave((f-0.2)/0.35);pos=new THREE.Vector3(lerp(o.x,muel.x,g),0,lerp(o.z+1.4,muel.z,g));lift=lerp(0.2,1.35,g);}
      else if(f<0.8){const g=suave((f-0.55)/0.25);pos=new THREE.Vector3(muel.x,0,lerp(muel.z,dd.z+1.4,g));lift=1.35;}
      else{const g=suave((f-0.8)/0.2);pos=new THREE.Vector3(muel.x,0,lerp(dd.z+1.4,muel.z,g));lift=1.35-g;}
      const prev=mc.position.clone();mc.position.copy(pos);const dv=pos.clone().sub(prev);if(dv.lengthSq()>1e-6)mc.rotation.y=Math.atan2(dv.x,dv.z)+(f>=0.2&&f<0.8?0:0);
      mc.userData.carro.position.y=0.12+lift*0.9;
      if(f>=0.2&&f<0.8){const fw=new THREE.Vector3(0,0,1.25).applyAxisAngle(new THREE.Vector3(0,1,0),mc.rotation.y);p.position.set(pos.x+fw.x,lift*0.9,pos.z+fw.z);p.rotation.y=mc.rotation.y;}
      else if(f>=0.8){p.position.copy(dd);p.rotation.y=Math.PI/2;}
    }else{mc.position.set(3,0,-0.5);mc.userData.carro.position.y=0.12;}
    op.position.set(mc.position.x,0.55,mc.position.z);op.rotation.y=mc.rotation.y+Math.PI;
    mc.userData.luz.material.emissiveIntensity=Math.sin(t*8)>0?2:0.3;
    // Ayudantes (o el chofer): llevan cajas sueltas del staging al camión.
    for(const a of ayud){const g=((t/5+a.i*0.33)%1),ida=g<0.5,h=suave(ida?g*2:(g-0.5)*2);
      const ox=-6+a.i*1.2,oz=4,dx=4.4+a.i*0.6,dz=-3.6;mover(a.p,ida?lerp(ox,dx,h):lerp(dx,ox,h),ida?lerp(oz,dz,h):lerp(dz,oz,h),{carga:ida});
      a.p.position.y=a.p.position.z<-1?1.2*suave((-a.p.position.z-1)/2):0;
      a.b.visible=ida;a.b.position.set(a.p.position.x+Math.sin(a.p.rotation.y)*0.45,a.p.position.y+1.2,a.p.position.z+Math.cos(a.p.rotation.y)*0.45);a.b.rotation.y=a.p.rotation.y;}
  };
}

// ---------- interior del camión ----------
function escenaInterior(d){
  const S=R.scene,tr=camion({frio:d.frio,placa:`${d.vehiculo||''} · ${d.placa||''}`});S.add(tr);tr.updateMatrixWorld(true);
  const {L,W,base:B}=tr.userData;let i=0;
  for(const o of d.otros){for(let c=o.cajas;c>0&&i<12;c-=80){const p=palletEmbalado(0x9ca3af,{film:false});const s=slot(i++,L,W);p.position.set(s.x,B,s.z);p.userData.tip=`<b>Otros pedidos</b><br>${Math.min(80,c)} cajas`;S.add(p);R.pick.push(p);}}
  const lotes=d.lotes.length?d.lotes:[{id:'—',producto:'',cajas:d.cajas}];let resto=d.cajas,li=0;
  while(resto>0&&i<12){const p=palletEmbalado(0xb91c2b);const s=slot(i++,L,W);p.position.set(s.x,B,s.z);const l=lotes[Math.min(li++,lotes.length-1)],n=Math.min(80,resto);resto-=n;
    p.userData.tip=`<b>Pedido #${d.pedido||''} · ${d.cliente}</b><br>Lote ${l.id} · ${({'PRD-001':'Leche entera UHT','PRD-002':'Leche evaporada','PRD-003':'Leche fresca'})[l.producto]||''}<br>${n} cajas`;S.add(p);R.pick.push(p);}
  if(!d.cajas){const s=texto('Tu pedido ya fue entregado',{fondo:'rgba(22,163,74,.92)'});s.position.set(0,5.4,0);S.add(s);}
  R.orb={th:0.6,ph:0.75,r:13,target:new THREE.Vector3(0,2,0)};R.anim=null;
}

export function montarDespacho3D(host,modo,d){
  if(!host)return;const clave=`${modo}|${d.vehiculo}|${d.cajas}|${(d.lotes||[]).map(l=>l.id).join()}|${(d.ayudantes||[]).join()}`;
  if(base(host,modo,clave)){if(modo==='packing')escenaPacking(d);else escenaCarga(d);}
}
export function actualizarDespacho3D(){}
export function montarInterior3D(host,d){if(!host)return;const clave=`interior|${d.vehiculo}|${d.cajas}|${(d.otros||[]).map(o=>o.id).join()}|${Math.random()}`;base(host,'interior',clave);escenaInterior(d);}
