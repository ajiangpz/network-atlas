import * as THREE from 'three';
import type { AtlasSimulation, Hall, Rack } from './model.ts';

// All geometry and textures here are hand-authored for Network Atlas.
// Metres, Y-up; source-independent from the Future Yard assets.
const unit = new THREE.BoxGeometry(1, 1, 1);
const facePlane = new THREE.PlaneGeometry(1, 1);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
const stoneGeo = new THREE.IcosahedronGeometry(1, 0);
const leafGeo = new THREE.IcosahedronGeometry(1, 1);
const trunkGeo = new THREE.CylinderGeometry(.62, 1, 1, 8);
const A = new THREE.Color();
const transform = new THREE.Object3D();

function rng(seed = 84) { return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); }
const random = rng();
function texture(base: string, variation: number, type: 'stone' | 'grass' | 'water' | 'tar' = 'stone') {
  const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!; g.fillStyle = base; g.fillRect(0, 0, size, size);
  const r = rng(31);
  if (type === 'water') {
    for (let i = 0; i < 175; i++) {
      const x = r() * 256, y = r() * 256, d = 2 + 24 * r();
      g.strokeStyle = i % 3 ? 'rgba(173,219,203,.075)' : 'rgba(12,42,49,.12)';
      g.beginPath(); g.moveTo(x,y); g.bezierCurveTo(x+d*.28,y-.5,x+d*.65,y+1.1,x+d,y-.3); g.stroke();
    }
  }
  const im = g.getImageData(0,0,size,size);
  for (let i=0;i<im.data.length;i+=4) {
    const k=(r()-.5)*variation;
    im.data[i]+=k; im.data[i+1]+=k; im.data[i+2]+=k;
  }
  g.putImageData(im,0,0);
  if (type === 'grass') {
    for (let i=0;i<1000;i++) {
      g.fillStyle=i%3?'rgba(137,148,108,.23)':'rgba(50,62,42,.20)';
      g.fillRect(r()*size,r()*size,.6+r()*1.5,.5+r());
    }
  }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; return t;
}
// Hand-authored surface maps: brushed sheet metal, powder-coated rack skins,
// aggregate floor and punched perforations have different feature scales.
function brushedMap() {
  const c=document.createElement('canvas'); c.width=c.height=256;
  const g=c.getContext('2d')!, r=rng(511);
  g.fillStyle='#d3d0c6';g.fillRect(0,0,256,256);
  for(let i=0;i<280;i++){
    g.strokeStyle=i%2?'rgba(255,255,255,.08)':'rgba(45,46,46,.052)';
    const y=r()*256, x=r()*32;
    g.beginPath();g.moveTo(x,y);g.lineTo(x+50+r()*240,y);g.stroke();
  }
  const m=new THREE.CanvasTexture(c);m.colorSpace=THREE.SRGBColorSpace;m.anisotropy=4;return m;
}
function perforationMap() {
  const c=document.createElement('canvas');c.width=256;c.height=128;
  const g=c.getContext('2d')!;
  g.fillStyle='#626864';g.fillRect(0,0,256,128);
  for(let y=3;y<128;y+=6)for(let x=3;x<256;x+=6){
    g.fillStyle='#171d1b';g.fillRect(x,y,3.5,3.5);
    g.fillStyle='#858c84';g.fillRect(x,y+3.5,3.5,.7);
  }
  const m=new THREE.CanvasTexture(c);m.colorSpace=THREE.SRGBColorSpace;m.anisotropy=4;return m;
}
function contactMap() {
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d')!;
  const im=g.createImageData(128,128);
  // This is authored local ambient occlusion, never a simulated shadow light.
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const dx=Math.abs((x+.5)/64-1),dy=Math.abs((y+.5)/64-1);
    const box=Math.max(dx,dy), t=Math.min(1,Math.max(0,(box-.31)/.69));
    const i=(y*128+x)*4;im.data[i]=20;im.data[i+1]=22;im.data[i+2]=18;
    im.data[i+3]=Math.round(165*(1-t*t*(3-2*t)));
  }
  g.putImageData(im,0,0);
  const m=new THREE.CanvasTexture(c);m.colorSpace=THREE.SRGBColorSpace;return m;
}
const contactGeometry=new THREE.PlaneGeometry(1,1);
// Far-field port face: preserve the rim and contacts without three solid boxes.
function socketFaceMap(){
  const c=document.createElement('canvas');c.width=c.height=64;
  const g=c.getContext('2d')!;
  g.fillStyle='#92988d';g.fillRect(0,0,64,64);
  g.fillStyle='#111918';g.fillRect(7,7,50,50);
  g.fillStyle='#48514a';g.fillRect(8,48,48,8);
  g.fillStyle='#bcaa68';
  for(let i=0;i<8;i++)g.fillRect(11+i*5,12,3,9);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
export type Materials = ReturnType<typeof makeMaterials>;
export function makeMaterials() {
  const brushed=brushedMap(), perforation=perforationMap(), contact=contactMap();
  const canvasNoise=texture('#eeeeec',14);
  const stoneMap=texture('#ebe8e0',15);
  const asphalt=texture('#838680',16,'tar');
  const grass=texture('#849479',25,'grass');
  const water=texture('#347078',9,'water');
  water.repeat.set(25, 25);
  const s=(color:number, roughness=.83, metalness=.02, map?:THREE.Texture) =>
    new THREE.MeshStandardMaterial({color,roughness,metalness,map:map??null});
  return {
    grass:s(0xb3b9a9,.96,0,grass), soil:s(0x8f8c7a,1,0,stoneMap), gravel:s(0xb2ad99,.98,0,stoneMap),
    water:s(0x95c4c6,.52,.18,water), asphalt:s(0xbcbfbb,.96,0,asphalt), curb:s(0xe4ddcd,.94,0,stoneMap),
    concrete:s(0xc8c5ba,.95,0,stoneMap), wall:s(0xd8d6cd,.93,0,stoneMap), wallLight:s(0xe6e2d8,.88,0,stoneMap),
    foundation:s(0xa9a79e,.92,0,stoneMap), join:s(0xb3ad9b,.9), tile:s(0xd7d4c8,.89,0,stoneMap), roof:s(0xbcbab0,.95,0,stoneMap),
    white:s(0xf3efe1), roadPaint:s(0xe8e5d6), roadYellow:s(0xd5ad63), window:s(0x677e7d,.28,.31),
    glare:s(0x94a9a0,.28,.14), innerGlass:s(0x8c9991,.46,.18), trim:s(0x535b59,.67,.27), steel:s(0x9ba3a2,.42,.58,canvasNoise),
    vent:s(0x747e7a,.8,.32), dark:s(0x303a3a,.78,.34,canvasNoise), black:s(0x222a29,.83,.21),
    metal:s(0x51605e,.68,.42,canvasNoise), switchFace:s(0x8e9994,.65,.47,canvasNoise), socket:s(0x161e1d,.83,.05),
    inspectionFace:s(0x626f72,.40,.54,brushed),
    farSocket:s(0xffffff,.78,.10,socketFaceMap()),
    rackDepth:s(0x3e4948,.76,.26), dust:s(0x778178,.83,.26), warmLamp:new THREE.MeshBasicMaterial({color:0xffe2ad}),
    glassRoof:new THREE.MeshStandardMaterial({color:0xb2c7bd,transparent:true,opacity:.40,depthWrite:false,roughness:.35,metalness:.13}),
    trunk:s(0x88806a,.96), foliage:s(0xffffff,.99), stone:s(0xffffff,.95),
    tray:s(0xb9a57b,.67,.16), cable:s(0x0b6d69,.61,.12), cableBlue:s(0x3e6689,.66,.1),
    path:new THREE.MeshBasicMaterial({color:0x35bca7}),
    pathSoft:new THREE.MeshBasicMaterial({color:0x227b70,transparent:true,opacity:.27,depthWrite:false}),
    pathDot:new THREE.MeshBasicMaterial({color:0xe5fff0}),
    floorTile:s(0xb4b6af,.77,.045,stoneMap),
    floorTileAlt:s(0xacafa9,.82,.04,stoneMap),
    floorSeam:s(0x656b66,.95),
    interiorConcrete:s(0xa5a7a0,.94,0,stoneMap),
    interiorEdge:s(0xc1c0b8,.87,.05,stoneMap),
    duct:s(0xc8c3b6,.42,.46,brushed),
    ductFlange:s(0xa5b0ae,.49,.57,brushed),
    rackSkin:s(0x3d484d,.47,.33,canvasNoise),
    rackLip:s(0x687577,.43,.53,brushed),
    rackInner:s(0x262d30,.86,.08),
    rackVent:s(0xb9bdb9,.72,.15,perforation),
    rackShelf:s(0x454f54,.58,.32,brushed),
    grate:s(0x999d97,.79,.20,perforation),
    utilityYellow:s(0xe6b95d,.67,.06),
    contactShade:new THREE.MeshBasicMaterial({map:contact,transparent:true,opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),
    underglow:new THREE.MeshBasicMaterial({color:0x27a88e,transparent:true,opacity:.30,depthWrite:false}),
    rackLight:new THREE.MeshBasicMaterial({color:0x6ce4bf}),

  };
}
interface Placement {matrix:THREE.Matrix4; color?:number;}
export class Batch {
  private layouts = new Map<THREE.BufferGeometry, Map<THREE.Material, Placement[]>>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x:number,y:number,z:number,
    sx:number,sy:number,sz:number, ry=0, color?:number, rx=0, rz=0) {
    let materials=this.layouts.get(geo);
    if(!materials)this.layouts.set(geo,materials=new Map());
    let c=materials.get(mat);
    if(!c) materials.set(mat,c=[]);
    transform.position.set(x,y,z);transform.scale.set(sx,sy,sz);transform.rotation.set(rx,ry,rz);transform.updateMatrix();
    c.push({matrix:transform.matrix.clone(),color});
  }
  box(mat:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,angle=0) {
    this.add(unit,mat,x,y,z,w,h,d,angle);
  }
  round(mat:THREE.Material,x:number,y:number,z:number,r:number,h:number,ry=0,rx=0) {
    this.add(cyl,mat,x,y,z,r,h,r,ry,undefined,rx);
  }
  flush(group:THREE.Group, casts = true, receives=true) {
    for (const [geo,materials] of this.layouts) for(const [mat, placements] of materials){
      const m=new THREE.InstancedMesh(geo,mat,placements.length);
      for(let i=0;i<placements.length;i++){
        m.setMatrixAt(i,placements[i].matrix);
        if(placements[i].color!==undefined)m.setColorAt(i,A.setHex(placements[i].color!));
      }
      m.castShadow=casts;m.receiveShadow=receives;m.computeBoundingSphere();group.add(m);
    }
    this.layouts.clear();
  }
}
type XZ = [number,number];
const at=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
export function route<M extends THREE.Material>(points:THREE.Vector3[],mat:M,radius=.05,segments=64,curve=true){
  const p=curve? new THREE.CatmullRomCurve3(points,false,'centripetal') : new THREE.CurvePath<THREE.Vector3>();
  if(p instanceof THREE.CurvePath) for(let i=1;i<points.length;i++)p.add(new THREE.LineCurve3(points[i-1],points[i]));
  return {path:p,mesh:new THREE.Mesh(new THREE.TubeGeometry(p,segments,radius,6,false),mat)};
}
export function ribbon(path:THREE.Curve<THREE.Vector3>,width:number,y:number,mat:THREE.Material,segments=90){
  const pts=path.getPoints(segments), vertices=[], indices=[], uvs=[];
  for(let i=0;i<pts.length;i++){
    const p=pts[i],before=pts[Math.max(0,i-1)],after=pts[Math.min(pts.length-1,i+1)];
    const vx=after.x-before.x,vz=after.z-before.z,l=Math.hypot(vx,vz)||1;
    const dx=-vz/l*width/2,dz=vx/l*width/2;
    vertices.push(p.x+dx,y,p.z+dz,p.x-dx,y,p.z-dz);uvs.push(0,i/8,1,i/8);
    if(i<pts.length-1){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,mat);m.receiveShadow=true;return m;
}
function slab(points:XZ[],depth:number,top:number,topMat:THREE.Material,sideMat:THREE.Material){
  const shape=new THREE.Shape();
  points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:1});
  const m=new THREE.Mesh(g,[topMat,sideMat]); m.rotation.x=-Math.PI/2;m.position.y=top-depth;
  m.receiveShadow=true;return m;
}
function planeText(text:string,width:number,height:number,color='#38413e', bg?:string) {
  const c=document.createElement('canvas'); c.width=256;c.height=128;
  const g=c.getContext('2d')!;
  if(bg){g.fillStyle=bg;g.fillRect(0,0,256,128)}
  g.font='bold 74px system-ui, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;g.fillText(text,128,65,244);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));
}
const emit = (color:number)=>new THREE.MeshBasicMaterial({color});
export const rackFaceZ = .718;
export const switchY = (i:number)=>1.12+i*.47;
export const portPos = (i:number,y:number,z:number)=>({
  x:-.538+(i%12)*.091+.014*Math.floor((i%12)/4),
  y:y+(i<12?.071:-.062),
  z,
});

function tree(b:Batch,m:Materials,x:number,z:number,s=1) {
  const h=(1.12+random()*.42)*s;
  b.add(trunkGeo,m.trunk,x,h*.5+.10,z,.065*s,h,.067*s,random()*6);
  const c=[0x647457,0x778667,0x53684f,0x86936f,0x718663,0x8f9971];
  for(let i=0;i<9;i++){
    const ang=i*2.4,spread=(i===0?.02:.20+random()*.34)*s, size=(.25+random()*.25)*s;
    b.add(leafGeo,m.foliage,x+Math.sin(ang)*spread,h+(.07+random()*.55)*s,z+Math.cos(ang)*spread,size,size*(.76+random()*.65),size*(.80+random()*.48),ang,c[Math.floor(random()*c.length)],random()*.8,random()*.5);
  }
}
function shrub(b:Batch,m:Materials,x:number,z:number,h=.28) {
  b.add(leafGeo,m.foliage,x,h*.52+.1,z,.21+random()*.19,h,.20+random()*.16,random()*6,random()<.5?0x8c9873:0x667c59);
}
function condenser(b:Batch,m:Materials,x:number,y:number,z:number,side=.95){
  b.box(m.steel,x,y+.27,z,side,.53,side*.84);
  b.box(m.wallLight,x,y+.55,z,side+.1,.05,side*.91);
  b.round(m.trim,x,y+.59,z,side*.31,.025);
  b.round(m.metal,x,y+.605,z,side*.077,.028);
  for(let i=0;i<5;i++){
    b.box(m.dust,x,y+.613,z,side*.50,.013,.032,i*Math.PI/5);
    b.box(m.vent,x+(i-2)*side*.14,y+.27,z+side*.431,.047,.32,.026);
  }
  b.box(m.trim,x-side*.35,y+.04,z,side*.11,.10,side*.92);
  b.box(m.trim,x+side*.35,y+.04,z,side*.11,.10,side*.92);
}
function bollard(b:Batch,m:Materials,x:number,z:number,y=.20){
  b.round(m.roadYellow,x,y+.29,z,.062,.57);b.round(m.trim,x,y+.38,z,.066,.085);
}
function lamp(b:Batch,m:Materials,x:number,z:number,angle=0){
  b.round(m.foundation,x,.16,z,.14,.18);
  b.round(m.trim,x,1.85,z,.04,3.55);
  b.box(m.trim,x+Math.cos(angle)*.18,3.58,z+Math.sin(angle)*.18,.56,.052,.095,-angle);
  b.box(m.warmLamp,x+Math.cos(angle)*.36,3.54,z+Math.sin(angle)*.36,.28,.026,.09,-angle);
}
function fieldFence(b:Batch,m:Materials,x:number,z:number,w:number,d:number) {
  for(const zz of [z-d/2,z+d/2]){
    for(let i=0;i<Math.ceil(w/.75)+1;i++)for(let k=0;k<(i%3===0?1:0);k++) b.box(m.vent,x-w/2+i*w/Math.ceil(w/.75),.68,zz,.045,1.25,.048);
    for(let k=0;k<4;k++)b.box(m.vent,x,.32+k*.28,zz,w,.013,.017);
  }
  for(const xx of [x-w/2,x+w/2]){
    for(let i=0;i<=Math.ceil(d/2);i++) b.box(m.vent,xx,.68,z-d/2+i*d/Math.ceil(d/2),.045,1.25,.048);
    for(let k=0;k<4;k++)b.box(m.vent,xx,.32+k*.28,z,.017,.013,d);
  }
}
function stripedCrossing(b:Batch,m:Materials,x:number,z:number,turn=0){
  for(let i=0;i<7;i++){
    const d=(i-3)*.46;
    b.box(m.roadPaint,x+Math.cos(turn)*d,.088,z-Math.sin(turn)*d,.24,.014,1.03,turn);
  }
}
function truck(b:Batch,m:Materials,x:number,z:number,angle=0){
  const p=(xx:number,yy:number,zz:number,w:number,h:number,d:number,mat:THREE.Material)=>
    b.box(mat,x+zz*Math.sin(angle)+xx*Math.cos(angle),yy,z+zz*Math.cos(angle)-xx*Math.sin(angle),w,h,d,angle);
  p(0,.37,0,1.3,.24,4.17,m.trim);
  p(0,.97,-.49,1.47,1.15,3.03,m.white);
  p(0,.80,1.42,1.34,.87,1.1,m.wallLight);
  p(0,1.185,1.91,1.17,.25,.055,m.window);
  p(0,.51,2.005,1.11,.098,.055,m.trim);
  p(-.53,.60,2.01,.16,.12,.026,m.warmLamp);p(.53,.60,2.01,.16,.12,.026,m.warmLamp);
  for(const side of [-1,1])for(const zz of [-1.52,-.84,1.44]){
    b.add(cyl,m.black,x+Math.sin(angle)*zz+Math.cos(angle)*side*.641,.275,z+Math.cos(angle)*zz-Math.sin(angle)*side*.641,.21,.17,.21,angle,undefined,0,Math.PI/2);
  }
}
export function makeGround(world:THREE.Group,m:Materials){
  const water=new THREE.Mesh(new THREE.PlaneGeometry(180,180),m.water);
  water.rotation.x=-Math.PI/2;water.position.set(12,-.75,14);water.receiveShadow=true;world.add(water);
  const coast:XZ[]=[[-45,-34],[41,-34],[40,-21],[36,-12],[34,-4],[31,3],[31,10],[29,17],[25.2,21],[20.8,23.7],[15.1,25.2],[10,29],[4,31.9],[-3.8,32.9],[-12,33.9],[-20,34.8],[-30,34.2],[-44,37]];
  world.add(slab(coast,1.24,.035,m.grass,m.soil));
  const b=new Batch();
  // Irregular mineral beds and thickets break the broad lawn by the shoreline.
  const beds:XZ[][]=[
    [[26.1,13.7],[28.3,13.2],[29.15,15.3],[27.58,19.19],[25.3,20.4],[24.1,19.5]],
    [[14.13,23.7],[18.58,21.45],[21.3,21.55],[19.28,23.7],[15.88,24.4],[13.6,24.7]],
    [[3.17,26.8],[8.81,25.6],[11.1,26.1],[8.7,28.85],[4.2,30.0],[1.6,29.8],[.2,28.25]],
    [[-30.2,19.3],[-26.6,19.0],[-25.1,22],[-27.6,24.2],[-29.26,23.67],[-31.2,21.2]],
    [[31.0,-15.9],[35.9,-18.6],[34.8,-13.7],[33.0,-9.2],[31.0,-9.3],[29.35,-12.0]],
  ];
  for(const points of beds)world.add(slab(points,.022,.056,m.gravel,m.grass));
  for(const [x,z] of [[26.7,17.1],[17.7,23.0],[4.3,28.1],[-28.7,22.1],[33,-14.7],[-33,7],[-29,-23],[28.1,6],[14.2,26.0]]) {
    for(let i=0;i<11;i++){
      const dx=(random()-.5)*3.9,dz=(random()-.5)*2.4;
      if(i<3){
        const radius=.17+random()*.33;
        b.add(stoneGeo,m.stone,x+dx,.10,z+dz,radius,radius*.55,radius*.74,random()*6,[0xa7a391,0xbfb8a4,0x898978][i],random()*.6);
      }else shrub(b,m,x+dx,z+dz,.23+random()*.28);
    }
  }
  const edge=coast.slice(2);
  for(let i=0;i<edge.length-1;i++){
    const [x,z]=edge[i],[xx,zz]=edge[i+1],dist=Math.hypot(xx-x,zz-z);
    const n=Math.floor(dist*2.45);
    for(let j=0;j<n;j++){
      const t=j/n, dx=(random()-.5)*.95, dz=(random()-.5)*.75;
      const size=.24+random()*.62;
      b.add(stoneGeo,m.stone,x+(xx-x)*t+dx,-.28+random()*.21,z+(zz-z)*t+dz,size,.27+random()*.40,size*(.75+random()*.4),random()*6,[0xaca596,0x9c9787,0xbcb5a0,0x989480][j%4],random()*.9,random()*.7);
    }
  }
  const road=new THREE.CatmullRomCurve3([
    at(-2.98,.06,-32),at(-3.25,.06,-19),at(-3.4,.06,-9),at(-3.52,.06,-.8),at(-4.58,.06,8.9),
    at(-4.0,.06,15.5),at(1,.06,18.2),at(9,.06,18.1),at(18.5,.06,16.25),at(24.95,.06,11),
    at(24.5,.06,3),at(24.1,.06,-4.4),at(25.5,.06,-13.5),at(29,.06,-24),at(29.3,.06,-32),
  ]);
  const west=new THREE.CatmullRomCurve3([at(-37,.06,14),at(-24.3,.06,13.6),at(-14.2,.06,13),at(-8,.06,12.7),at(-4.47,.06,10.7)]);
  const back=new THREE.CatmullRomCurve3([at(-35,.06,-30.5),at(-31,.06,-25),at(-27.3,.06,-20.7),at(-19,.06,-19.7),at(-13,.06,-20.6),at(-4,.06,-21)]);
  for(const [p,w] of [[road,3.25],[west,2.75],[back,2.7]] as const){
    world.add(ribbon(p,w+.52,.053,m.curb),ribbon(p,w,.068,m.asphalt));
    const v=new THREE.Vector3(),d=new THREE.Vector3(),len=p.getLength(),n=Math.floor(len/2.72);
    for(let i=1;i<n;i++){
      p.getPointAt(i/n,v);p.getTangentAt(i/n,d);
      b.box(m.roadPaint,v.x,.083,v.z,.051,.007,1.17,Math.atan2(d.x,d.z));
    }
  }
  stripedCrossing(b,m,8.0,18.1);stripedCrossing(b,m,-3.46,-1.85,Math.PI/2);stripedCrossing(b,m,-15,13.05,0);
  for(const [x,z,turn] of [[-5.4,-15,.1],[-6.4,4,0],[2.4,20.35,1.7],[14.2,20.25,2.3],[24.2,14.3,2.12],[27.1,-4,-.6],[-14.4,15.2,-2.1],[-23.4,16.6,-2.0],[-26,-18,1.7],[-19,-17.9,-1.3]]) lamp(b,m,x,z,turn);
  for(const [x,z,w,d] of [[-13.9,4.0,17.2,4.35],[8.6,14.4,18.2,1.45],[-17.2,-24.1,20,3.3],[26.8,-1,2.2,10],[-27.5,21.5,4,4.4]]){
    b.box(m.curb,x,.086,z,w,.10,d);
    b.box(m.grass,x,.145,z,w-.26,.04,d-.26);
    for(let j=0;j<Math.floor(w/.67);j++)shrub(b,m,x-w/2+.46+j*.65,z+(random()-.5)*Math.max(.7,d-.7),.22+random()*.26);
  }
  for(const [x,z,s] of [
    [-36,-17,1.48],[-32,-16,1.15],[-34,-11,1.12],[-31,-6,1.45],[-33,1,1.78],[-29.3,4,1.25],[-33.8,9.7,1.7],
    [-30,-27,1.45],[-26,-27.5,1.9],[-20.9,-28.1,1.4],[-13.3,-23.8,1.25],[-10.2,-23.2,1.1],
    [-17,4,1.36],[-11.5,4.2,1.26],[-7.1,5.4,.88],[2.6,14.6,1.05],[6.3,14.6,1.14],
    [11.8,14.5,.90],[17.9,14.3,1.01],[26.5,-3,1.15],[28.8,3.8,1.07],[28.2,9.1,1.28],
    [19.6,21.8,1.33],[14.6,23.1,1.35],[10.5,27.0,1.53],[6.2,29.3,1.1],[1.7,30.1,1.72],
    [-4.8,27.2,1.56],[-8,22.1,1.17],[-14.8,26.8,1.64],[-20.5,28.3,1.4],[-26.0,28.9,1.55],[-32,25,1.8],
    [10,-22,1.45],[14.1,-23.2,1.75],[20.5,-19,1.55],[23.6,-20.8,1.47],[28,-18,1.4],[32.0,-17.8,1.57],
    [-32.1,18.3,1.35],[-29.3,21.3,1.52],[-10.4,18,1.22],
  ]) tree(b,m,x,z,s);
  for(let i=0;i<72;i++){
    const x=8+random()*20,z=21+random()*4.7;
    if(z<26-(x-8)*.26)shrub(b,m,x,z,.2+random()*.27);
  }
  // Pump / electrical utility with yard, rails and reservoir tanks.
  const ux=-18.5,uz=20.0;
  b.box(m.concrete,ux,.11,uz,12.3,.17,8.2);
  b.box(m.wall,ux,.95,uz,7.60,1.67,4.85);
  b.box(m.roof,ux,1.84,uz,7.81,.15,5.05);
  b.box(m.trim,ux-.71,.76,uz+2.427,.85,1.29,.045);
  b.box(m.warmLamp,ux-.71,1.52,uz+2.48,.40,.065,.055);
  b.box(m.steel,ux+2.82,1.89,uz,1.15,.09,2.69);
  condenser(b,m,ux+2.34,1.98,uz-1.15,1.05);condenser(b,m,ux+2.34,1.98,uz+.51,1.00);
  fieldFence(b,m,ux,uz,12.6,8.45);
  for(const i of [-1,0,1]){
    b.round(m.steel,ux-4.57,.74,uz+i*1.96,.60,1.23);
    b.round(m.dust,ux-4.57,1.37,uz+i*1.96,.61,.064);
    b.round(m.trim,ux-4.57,.23,uz+i*1.96,.64,.12);
    const p=route([at(ux-4.54,1.4,uz+i*1.96),at(ux-4.54,1.66,uz+i*1.96),at(ux-3.74,1.6,uz+i*1.96)],m.steel,.079,12);
    world.add(p.mesh);
  }
  const plant=planeText('PWR',1.7,.85,'#454b41');plant.position.set(ux+1.74,1.26,uz+2.45);world.add(plant);
  const px=12.1,pz=-17.30;
  b.box(m.curb,px,.12,pz,13,.18,8.30);
  fieldFence(b,m,px,pz,13.0,8.33);
  for(let i=0;i<4;i++){
    const x=px+(i-1.5)*2.9;
    b.round(m.steel,x,1.22,pz,.89,2.01);
    b.round(m.wallLight,x,2.241,pz,.90,.09);
    b.round(m.dark,x,.25,pz,.94,.16);
    b.round(m.steel,x,2.43,pz,.15,.26);
  }
  for(let i=0;i<7;i++) b.box(m.roadPaint,19.75+i*.72,.085,-4.51,.042,.008,2.08);
  b.flush(world);
}
export interface HallVisual {
  roof:THREE.Group; shell:THREE.Group; cut:THREE.Group; foreground:THREE.Group; exteriorFixtures:THREE.Group; revealEnvelope:THREE.Group; racks:THREE.Group; rackDecor:THREE.Group;
}
export function makeHall(world:THREE.Group,m:Materials,h:Hall):HallVisual {
  const {x,z,width:w,depth:d}=h;
  const structure=new THREE.Group(),shell=new THREE.Group(),cut=new THREE.Group(),roof=new THREE.Group();
  const racks=new THREE.Group(),rackDecor=new THREE.Group(),revealEnvelope=new THREE.Group();
  const foreground=new THREE.Group(),exteriorFixtures=new THREE.Group();
  world.add(structure,shell,cut,roof,revealEnvelope,racks,rackDecor,foreground,exteriorFixtures);
  const s=new Batch(),outside=new Batch(),inside=new Batch(),r=new Batch(),sectionEdge=new Batch(),exterior=new Batch();
  const wallH=4.46;
  s.box(m.curb,x,.132,z,w+2.5,.168,d+2.65);
  s.box(m.foundation,x,.31,z,w+.31,.417,d+.33);
  s.box(m.floorSeam,x,.527,z,w-.08,.11,d-.08);
  // Modular raised floor: physical recessed seams, irregular neutral tiles.
  const tileW=(w-.22)/14, tileD=(d-.22)/10;
  for(let row=0;row<10;row++)for(let col=0;col<14;col++)
    s.box((row*13+col*5)%17<5?m.floorTileAlt:m.floorTile,x+(col-6.5)*tileW,.585,z+(row-4.5)*tileD,tileW-.022,.018,tileD-.022);
  for(let row=0;row<3;row++){
    const zz=z+(row-1)*3.65+1.01;
    // Removable perforated cold-aisle access panels, framed metal borders.
    for(let col=0;col<12;col++){
      const xx=x+(col-5.5)*1.12;
      s.box(m.ductFlange,xx,.604,zz,1.085,.019,.52);
      s.box(m.grate,xx,.616,zz,1.035,.008,.46);
    }
  }
  // Steps, central entry canopy, service dock, painted stalls.
  const sx=x-3.0,sz=z+d/2;
  exterior.box(m.roof,sx,.151,sz+1.25,4.1,.11,1.22);
  exterior.box(m.concrete,sx,.21,sz+.92,3.84,.23,1.05);
  exterior.box(m.wallLight,sx,.31,sz+.68,3.58,.36,.8);
  exterior.box(m.trim,sx-1.61,1.15,sz+.81,.068,1.24,.068);
  exterior.box(m.trim,sx+1.61,1.15,sz+.81,.068,1.24,.068);
  exterior.box(m.steel,sx,2.44,sz+.67,4.28,.135,1.64);
  exterior.box(m.warmLamp,sx,2.36,sz+.83,2.85,.034,.044);
  exterior.box(m.concrete,x+w*.37,.135,sz+1.38,5.45,.145,2.23);
  for(let i=0;i<3;i++){
    const a=x+w*.28+i*1.51;
    exterior.box(m.roadYellow,a,.21,sz+2.12,.054,.012,1.13);
    bollard(exterior,m,a-.18,sz+1.01);
  }
  if(h.id==='A') truck(exterior,m,x+8.1,sz+1.83,-.02);
  for(let i=0;i<4;i++) condenser(exterior,m,x+w/2-.69,.57,z-d*.35+i*2.1,.79);

  exterior.flush(exteriorFixtures);

  // Exterior glazing strips, panels, solid parapets and service doors.
  const front=z+d/2,back=z-d/2, l=x-w/2,right=x+w/2;
  outside.box(m.wall,x,wallH/2+.40,back,w,wallH,.26);
  outside.box(m.wall,x,wallH/2+.40,front,w,wallH,.26);
  outside.box(m.wall,l,wallH/2+.40,z,.26,wallH,d);
  outside.box(m.wall,right,wallH/2+.40,z,.26,wallH,d);
  for(const zz of [front+.147,back-.144]){
    for(let i=0;i<12;i++){
      const xx=x+(i-5.5)*1.69;
      outside.box(i%4===0?m.wallLight:m.wall,xx,2.69,zz,.0+1.668,4.13,.073);
      if(i>=1&&i<=7){
        outside.box(m.trim,xx,2.11,zz+Math.sign(zz-z)*.079,1.46,2.36,.052);
        outside.box(i%3===0?m.glare:m.window,xx,2.12,zz+Math.sign(zz-z)*.114,1.36,2.22,.026);
        outside.box(m.steel,xx,2.54,zz+Math.sign(zz-z)*.137,1.37,.028,.025);
        outside.box(m.trim,xx-.07,2.08,zz+Math.sign(zz-z)*.147,.033,2.22,.025);
        if(i%2===0)outside.box(m.warmLamp,xx-.08,1.16,zz+Math.sign(zz-z)*.14,.97,.022,.024);
      }
    }
    outside.box(m.concrete,x,.52,zz,w+.15,.12,.15);
  }
  for(const side of [l-.147,right+.147]){
    for(let i=0;i<9;i++){
      const zz=z+(i-4)*1.63;
      outside.box(i%4===0?m.wallLight:m.wall,side,2.65,zz,.058,4.15,1.59);
      if(i>1&&i<7){
        outside.box(m.trim,side+Math.sign(side-x)*.05,2.19,zz,.061,2.18,1.45);
        outside.box(i%2===0?m.glare:m.window,side+Math.sign(side-x)*.091,2.21,zz,.028,2.05,1.35);
        outside.box(m.steel,side+Math.sign(side-x)*.112,2.52,zz,.022,.024,1.36);
      }
    }
  }
  for(let i=0;i<3;i++){
    const xx=x+5.8+i*1.50;
    outside.box(m.trim,xx,1.51,front+.196,1.30,2.19,.10);
    outside.box(m.dark,xx,1.57,front+.251,1.16,1.93,.036);
    for(let a=0;a<8;a++)outside.box(m.metal,xx,.78+a*.20,front+.272,1.13,.029,.020);
    outside.box(m.warmLamp,xx,2.74,front+.24,.41,.050,.060);
  }
  for(const zz of [front+.224,back-.225]){
    const sign=planeText(h.id,1.65,1.10,'#434c47');sign.position.set(x-w*.38,3.37,zz);if(zz<z)sign.rotation.y=Math.PI;shell.add(sign);
  }
  outside.flush(shell);
  // Reveal full rear walls and front half-height thresholds during drilldown.
  inside.box(m.interiorConcrete,x,2.67,back,w,wallH,.30);
  inside.box(m.interiorConcrete,l,2.67,z,.27,wallH,d);
  sectionEdge.box(m.foundation,x,.84,front,w,.58,.27);
  sectionEdge.box(m.foundation,right,.866,z,.27,.63,d);
  sectionEdge.box(m.steel,x,1.153,front,w+.14,.064,.34);
  sectionEdge.box(m.steel,right,1.20,z,.34,.087,d+.12);
  inside.box(m.interiorEdge,x,4.925,back,w+.15,.11,.42);
  inside.box(m.interiorEdge,l,4.925,z,.42,.11,d+.13);
  // Section edges and a retained low foreground window mullion strip establish depth.
  sectionEdge.box(m.interiorEdge,x,1.025,front,w+.11,.14,.35);
  sectionEdge.box(m.interiorEdge,right,1.045,z,.35,.14,d+.12);
  for(let i=0;i<12;i++){
    const xx=x+(i-5.5)*1.69;
    sectionEdge.box(m.rackLip,xx,.84,front+.155,.045,.48,.045);
    sectionEdge.box(m.innerGlass,xx+.75,.80,front+.153,1.44,.36,.018);
  }
  sectionEdge.flush(foreground);
  // Air-handling backbone is physically attached to the back wall with
  // hanger plates, collars, connected supply drops and service equipment.
  inside.box(m.duct,x,4.24,back+.71,w-1.8,.69,.94);
  for(let i=0;i<8;i++){
    const xx=x+(i-3.5)*2.37;
    inside.box(m.ductFlange,xx,4.24,back+.71,.048,.74,1.00);
    inside.box(m.ductFlange,xx,4.63,back+.67,.055,.34,.061);
    inside.box(m.rackLip,xx,4.72,back+.31,.21,.04,.70);
    inside.box(m.trim,xx,3.78,back+.71,.045,.13,.042);
    inside.box(m.warmLamp,xx,3.72,back+.79,1.56,.047,.10);
  }
  for(let i=0;i<4;i++){
    const xx=x+(i-1.5)*4.5;
    inside.box(m.duct,xx,3.39,back+.87,.68,1.34,.71);
    inside.box(m.ductFlange,xx,3.75,back+.87,.74,.069,.77);
    inside.box(m.duct,xx,2.07,back+.83,1.40,2.0,.97);
    inside.box(m.ductFlange,xx,1.97,back+1.325,1.33,1.33,.04);
    inside.box(m.grate,xx,1.97,back+1.354,1.21,1.20,.027);
    inside.box(m.rackLip,xx,1.10,back+.85,1.40,.081,1.0);
  }
  for(let u=-8.4;u<8.5;u+=2.1){
    inside.box(m.join,x+u,2.74,back+.17,.034,4.28,.018);
    inside.box(m.trim,x+u,3.19,back+.21,.43,.18,.12);
    inside.box(m.warmLamp,x+u,3.14,back+.286,.39,.057,.068);
    inside.box(m.rackLip,x+u,.72,back+.36,1.02,.22,.23);
    inside.box(m.utilityYellow,x+u-.455,.78,back+.50,.065,.09,.02);
  }
  for(let i=0;i<5;i++){
    const zz=z-4.5+i*2.26;
    inside.box(m.join,l+.18,2.73,zz,.013,4.33,.018);
    inside.box(m.steel,l+.62,1.83,zz,.81,2.60,1.52);
    inside.box(m.vent,l+1.04,2.02,zz,.042,1.88,1.31);
    for(let k=0;k<8;k++)inside.box(m.dust,l+1.069,2.02,zz+(k-3.5)*.146,.025,1.69,.034);
    inside.box(m.trim,l+.54,3.18,zz,.44,.146,1.10);
  }
  inside.flush(cut);
  const marker=planeText(h.name,2.4,1.05,'#4b534a');marker.position.set(x-7.9,3.94,back+.179);cut.add(marker);
  // Flat roof, raised parapet, realistic ducting and HVAC isolation bases.
  r.box(m.roof,x,4.95,z,w+.22,.22,d+.19);
  for(const zz of [front,back]){
    r.box(m.concrete,x,5.18,zz,w+.36,.42,.26);
    r.box(m.wallLight,x,5.43,zz,w+.41,.086,.30);
  }
  for(const xx of [l,right]){
    r.box(m.concrete,xx,5.18,z,.26,.42,d+.24);
    r.box(m.wallLight,xx,5.43,z,.30,.086,d+.34);
  }
  for(let i=-4;i<=4;i++)r.box(m.join,x+i*2.19,5.071,z,.022,.009,d-.53);
  r.box(m.curb,x-1.3,5.13,z-1.65,10.6,.12,3.44);
  for(let j=0;j<2;j++)for(let i=0;i<6;i++)condenser(r,m,x-5.45+i*1.5,5.23,z-2.40+j*1.45,1.23);
  r.box(m.vent,x+6.10,5.30,z+2.79,.77,.38,5.25);
  for(let i=0;i<4;i++)r.round(m.steel,x-6.9,5.41,z+1.34+i*.99,.19,.55);
  r.flush(roof);
  // Overview-only architectural frame; lower walls remain in the drilldown.
  const e=new Batch(),glass=new Batch();
  e.box(m.roof,x,4.94,back+.88,w+.25,.245,1.98);
  e.box(m.roof,x,4.95,front-.46,w+.25,.228,1.11);
  e.box(m.roof,l+.73,4.95,z,1.68,.242,d-.32);
  e.box(m.roof,right-.62,4.95,z,1.45,.239,d-.32);
  for(const zz of [front+.064,back-.08]){
    e.box(m.wallLight,x,5.135,zz,w+.29,.115,.20);
    e.box(m.steel,x,4.74,zz,w+.29,.088,.156);
  }
  for(const xx of [l-.07,right+.062]){
    e.box(m.wallLight,xx,5.138,z,.22,.118,d+.12);
    e.box(m.steel,xx,4.73,z,.159,.084,d+.13);
  }
  for(let i=0;i<=12;i++){
    const xx=x+(i-6)*1.73;
    e.box(m.trim,xx,2.92,front+.055,.050,3.53,.071);
    if(i<12){
      glass.box(m.glassRoof,xx+.865,3.03,front+.060,1.68,3.33,.012);
      e.box(m.steel,xx+.865,2.77,front+.065,1.68,.029,.03);
    }
  }
  for(let i=0;i<=8;i++){
    const zz=z+(i-4)*1.832;
    e.box(m.trim,right+.064,2.98,zz,.060,3.46,.052);
    if(i<8)glass.box(m.glassRoof,right+.066,3.02,zz+.916,.013,3.39,1.784);
  }
  e.box(m.wall,x+8.0,2.17,front+.13,4.49,3.22,.20);
  for(let i=0;i<3;i++){
    const xx=x+6.61+i*1.394;
    e.box(m.black,xx,1.62,front+.255,1.02,1.79,.052);
    e.box(m.vent,xx,1.62,front+.281,.91,1.61,.024);
    for(let j=0;j<8;j++)e.box(m.dark,xx,.907+j*.204,front+.299,.90,.018,.006);
    e.box(m.warmLamp,xx,2.73,front+.273,.33,.048,.045);
  }
  for(let j=0;j<5;j++)condenser(e,m,x-4.5+j*1.45,5.13,back+.98,1.04);
  const plaque=planeText(h.id,1.38,1.00,'#4c554b');plaque.position.set(x+8.01,3.50,front+.25);revealEnvelope.add(plaque);
  e.flush(revealEnvelope);glass.flush(revealEnvelope,false);
  s.flush(structure);
  return {roof,shell,cut,foreground,exteriorFixtures,revealEnvelope,racks,rackDecor};
}
export interface RackVisual {
  statusBatches: Array<{mesh:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;ids:string[]}>;
  ledBatch:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
  leds:Array<{id:string;portIndex:number}>;
}
export function makeRacks(group:THREE.Group,decor:THREE.Group,m:Materials,h:Hall,detailed=false):RackVisual {
  const b=new Batch(),shades=new Batch(),leds:Array<{id:string;portIndex:number}>=[],positions:THREE.Matrix4[]=[];
  const statusBatches=[{mesh:new THREE.InstancedMesh(unit,emit(0xffffff),h.racks.length),ids:[] as string[]},
    {mesh:new THREE.InstancedMesh(facePlane,emit(0xffffff),h.racks.reduce((sum,r)=>sum+r.devices.length,0)),ids:[] as string[]}];
  function status(batch:typeof statusBatches[number],id:string,x:number,y:number,z:number,w:number,h:number,d:number){
    transform.position.set(x,y,z);transform.scale.set(w,h,d);transform.rotation.set(0,0,0);transform.updateMatrix();
    batch.mesh.setMatrixAt(batch.ids.length,transform.matrix);batch.ids.push(id);
  }
  for(const rack of h.racks){
    const {x,z}=rack;
    shades.add(contactGeometry,m.contactShade,x,.613,z,2.44,2.22,1,0,undefined,-Math.PI/2);
    b.box(m.rackInner,x,.675,z,1.74,.157,1.51);
    b.box(m.rackSkin,x,.775,z,1.76,.068,1.53);
    b.box(m.rackDepth,x,2.21,z-.616,1.65,2.98,.124);
    // Cabinet skin: recessed panel and frame joints, base runner and flange.
    for(const side of [-1,1]){
      const xx=x+side*.841;
      b.box(m.rackSkin,xx,2.23,z,.046,2.92,1.29);
      b.box(m.rackLip,xx+side*.026,3.66,z,.032,.048,1.30);
      b.box(m.rackLip,xx+side*.026,.809,z,.032,.043,1.30);
      b.box(m.rackLip,xx+side*.026,2.24,z+.58,.034,2.93,.042);
      b.box(m.rackInner,xx+side*.027,2.24,z-.59,.025,2.93,.023);
      b.box(m.rackSkin,xx+side*.034,2.55,z-.16,.018,.43,.78);
      b.box(m.rackLip,xx+side*.047,2.55,z-.16,.017,.037,.33);
      b.box(m.rackLip,xx+side*.046,1.05,z-.41,.018,.025,.07);
    }
    // The glowing strip is a status display, not an extra shadow source.
    status(statusBatches[0],rack.id,x,.65,z+.772,1.47,.026,.018);
    for(const side of [-1,1]){
      b.box(m.rackInner,x+side*.811,2.23,z,.081,3.03,1.34);
      b.box(m.rackLip,x+side*.754,2.25,z+.61,.061,3.02,.054);
      if(detailed)for(let n=0;n<24;n++) b.box(m.dust,x+side*.753,1.01+n*.109,z+.644,.027,.023,.013);
    }
    b.box(m.rackSkin,x,3.772,z,1.74,.095,1.46);
    b.box(m.rackLip,x,3.824,z,1.63,.025,1.36);
    b.box(m.rackInner,x,3.845,z,1.50,.025,1.20);
    b.box(m.rackVent,x,3.862,z,1.38,.013,1.08);
    b.box(m.rackInner,x,2.19,z+.43,1.47,3.02,.14);
    b.box(m.rackVent,x,3.21,z+.591,1.41,.225,.023);
    b.box(m.rackLip,x,3.44,z+.64,1.47,.032,.04);
    for(let n=0;n<6;n++){
      const y=.82+n*.446;
      b.box(m.rackShelf,x,y,z+.56,1.48,.138,.15);
      b.box(m.rackVent,x,y,z+.643,1.36,.087,.020);
    }
    rack.devices.forEach((sw,index)=>{
      const sy=switchY(index);
      b.box(m.rackDepth,x,sy,z+.13,1.44,.301,.92);
      b.box(m.rackShelf,x,sy,z+.655,1.455,.295,.087);
      b.box(m.trim,x,sy+.152,z+.696,1.43,.025,.026);
      b.box(m.trim,x,sy-.15,z+.696,1.43,.018,.026);
      for(const side of [-1,1]) b.round(m.steel,x+side*.673,sy-.013,z+.710,.026,.025,0,Math.PI/2);
      for(let p=0;p<24;p++){
        const v=portPos(p,sy,z+rackFaceZ);
        if(detailed){
          b.box(m.steel,x+v.x,v.y,v.z,.078,.078,.008);
          b.box(m.socket,x+v.x,v.y,v.z+.009,.062,.062,.019);
          b.box(m.roadYellow,x+v.x,v.y+.019,v.z+.020,.043,.008,.003);
        }else b.add(facePlane,m.farSocket,x+v.x,v.y,v.z+.021,.078,.078,1);
        transform.position.set(x+v.x-.017,v.y+.048,v.z+.018);transform.scale.set(.023,.009,.014);transform.rotation.set(0,0,0);transform.updateMatrix();
        positions.push(transform.matrix.clone());leds.push({id:sw.id,portIndex:p});
      }
      status(statusBatches[1],sw.id,x+.626,sy+.007,z+.720,.023,.075,1);
    });
    // Local patch cords distinctly occupy the rack's left-side cable channel.
    for(let i=0;i<2;i++){
      const sy=switchY(3)-i*.47;
      const path=route([at(x-.54,sy+.075,z+.742),at(x-.55,sy+.073,z+.97),at(x-.65,sy-.083,z+.99),at(x-.69,sy-.27,z+.866)],i===0?m.cableBlue:m.cable,.026,12);
      decor.add(path.mesh);
    }
    const num=planeText(rack.id.slice(-2),.66,.35,'#f3f3ec');
    num.position.set(x-.38,3.54,z+.739);decor.add(num);
    b.box(m.rackLip,x+.647,3.53,z+.745,.08,.16,.034);
  }
  b.flush(group);shades.flush(decor,false,false);
  const ledBatch=new THREE.InstancedMesh(detailed?unit:facePlane,emit(0xffffff),positions.length);
  positions.forEach((t,i)=>ledBatch.setMatrixAt(i,t));ledBatch.computeBoundingSphere();group.add(ledBatch);
  statusBatches.forEach(({mesh})=>{mesh.computeBoundingSphere();decor.add(mesh)});
  return{statusBatches,ledBatch,leds};
}
export function makeTrays(group:THREE.Group,m:Materials,h:Hall){
  const b=new Batch();
  const trayPaths:Array<ReturnType<typeof route>>=[];
  const x=h.x,z=h.z;
  for(let row=0;row<3;row++){
    const zz=z+(row-1)*3.65-.81;
    b.box(m.ductFlange,x,4.15,zz,16.3,.062,.34);
    b.box(m.ductFlange,x,4.274,zz+.174,16.4,.052,.034);
    b.box(m.ductFlange,x,4.274,zz-.174,16.4,.052,.034);
    // A golden power bundle and cool data line are distinct physical routes.
    for(let j=0;j<3;j++)b.box(m.utilityYellow,x,4.217+j*.012,zz-.079+j*.05,16.07,.036,.030);
    for(let a=-8;a<8;a+=.322)b.box(m.vent,x+a,4.176,zz,.033,.037,.3);
    for(const xx of [-8.1,8.1])b.box(m.steel,x+xx,2.44,zz,.071,3.69,.071);
    const path=route([at(x-8.1,4.237,zz),at(x+7.8,4.237,zz),at(x+8.19,4.237,zz-.42),at(x+8.25,4.237,z-6.0)],m.cable,.025,28,false);
    group.add(path.mesh);trayPaths.push(path);
  }
  for(const rack of h.racks){
    const zz=rack.z-.81;

    const path=route([at(rack.x,3.83,rack.z-.48),at(rack.x,4.13,rack.z-.47),at(rack.x,4.25,zz),at(x+8.1,4.25,zz)],m.cableBlue,.026,23,false);
    group.add(path.mesh);trayPaths.push(path);
  }
  b.flush(group);return trayPaths;
}
export function buildCampus(world:THREE.Group,m:Materials,sim:AtlasSimulation){
  makeGround(world,m);
  const layouts=sim.halls.map(h=>{
    const hall=makeHall(world,m,h);
    const tray=new THREE.Group();world.add(tray);
    const rack=makeRacks(hall.racks,hall.rackDecor,m,h);
    const trayPaths=makeTrays(tray,m,h);
    return{h,...hall,tray,...rack,trayPaths};
  });
  return layouts;
}
