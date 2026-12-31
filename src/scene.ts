import * as THREE from 'three';
import { Batch, buildCampus, makeMaterials, makeRacks, portPos, rackFaceZ, route, switchY } from './campus-geometry.ts';
import type { AtlasSimulation, Device, Hall, Rack } from './model.ts';

type Region = 'campus' | 'hall' | 'rack' | 'device';
type Label = { id:string; level:'hall'|'rack'|'device'; at:THREE.Vector3; el:HTMLButtonElement; detail:HTMLSpanElement };
type Pick = THREE.Mesh<THREE.BoxGeometry,THREE.MeshBasicMaterial>;
const sourceStatus = (s?:string) => s==='offline'?0xe28670:s==='congestion'?0xf5b557:s==='idle'?0x333f3b:0x66df9e;
const pathStatus = (s?:string) => s==='offline'?0xcc7464:s==='congestion'?0xe7ab56:0x52d6bf;
const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
const vertexColor=new THREE.Color();
const meshXform=new THREE.Object3D();
function pickBox(id:string,x:number,y:number,z:number,w:number,h:number,d:number):Pick {
  const e=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial());
  e.position.set(x,y,z);e.userData.id=id;e.updateMatrixWorld(true);return e;
}
function outline(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
  const e=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w,h,d)),new THREE.LineBasicMaterial({color,transparent:true,opacity:.87}));
  e.position.set(x,y,z);e.visible=false;return e;
}

// Domain IDs cross the 3D/UI boundary; material updates consume the same sample
// as the ECharts layer. Geometry remains resident while the camera drills down.
export function createScene(host:HTMLElement,labels:HTMLElement,sim:AtlasSimulation,onSelect:(id:string)=>void,onContextChange:(lost:boolean)=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.55));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const canvas=renderer.domElement;
  canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none;outline:none;cursor:grab';
  canvas.setAttribute('aria-hidden','true');host.append(canvas);
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0xe8e4d9);
  scene.fog=new THREE.Fog(0xe3dfd4,128,237);
  // Small procedural indoor light field: broad luminous ceiling panels and a
  // darker floor, reflected by metallic surfaces without network assets.
  const reflection=document.createElement('canvas');reflection.width=256;reflection.height=128;
  const rc=reflection.getContext('2d')!;
  const sky=rc.createLinearGradient(0,0,0,128);
  sky.addColorStop(0,'#b8c9cf');sky.addColorStop(.36,'#7c949a');
  sky.addColorStop(.52,'#444e50');sky.addColorStop(1,'#262b2b');
  rc.fillStyle=sky;rc.fillRect(0,0,256,128);
  for(const x of [15,79,143,207]){
    const panel=rc.createLinearGradient(x,0,x+28,0);
    panel.addColorStop(0,'#9baab1');panel.addColorStop(.22,'#fff6e3');
    panel.addColorStop(.78,'#fff6e3');panel.addColorStop(1,'#9baab1');
    rc.fillStyle=panel;rc.fillRect(x,19,28,15);
  }
  const reflectionTexture=new THREE.CanvasTexture(reflection);
  reflectionTexture.colorSpace=THREE.SRGBColorSpace;
  reflectionTexture.mapping=THREE.EquirectangularReflectionMapping;
  scene.environment=reflectionTexture;
  scene.environmentIntensity=0;
  const world=new THREE.Group();scene.add(world);
  const camera=new THREE.OrthographicCamera(-10,10,10,-10,.08,310);
  const amb=new THREE.HemisphereLight(0xfffaf0,0x8a9a91,2.17);
  const key=new THREE.DirectionalLight(0xfff1dc,2.28);
  key.position.set(-24,52,32);key.castShadow=true;
  const conservative=matchMedia('(max-width: 760px)').matches;
  key.shadow.mapSize.setScalar(conservative?1024:2048);key.shadow.radius=4.0;
  const shadowCam=key.shadow.camera;
  shadowCam.left=-44;shadowCam.right=44;shadowCam.top=44;shadowCam.bottom=-44;shadowCam.near=1;shadowCam.far=137;
  key.shadow.normalBias=.045;key.shadow.bias=-.00018;shadowCam.updateProjectionMatrix();
  const fill=new THREE.DirectionalLight(0xd7eeeb,.46);fill.position.set(23,15,-29);scene.add(amb,key,key.target,fill);
  // Practical fixtures fill their nearby receivers; one daylight directional
  // source owns cast shadow maps. No imported HDR or texture assets.
  const practicals=[new THREE.PointLight(0xffdab0,0,8,2),new THREE.PointLight(0xffdcb7,0,8,2)];
  scene.add(...practicals);
  function lightRig(hall:Hall|undefined){
    const hx=hall?.x??0,hz=hall?.z??0;
    key.target.position.set(hx,0,hz);key.position.set(hx-24,52,hz+32);
    const extent=hall?20:44;
    shadowCam.left=-extent;shadowCam.right=extent;shadowCam.top=extent;shadowCam.bottom=-extent;
    shadowCam.updateProjectionMatrix();key.shadow.normalBias=hall ? .016 : .045;
    const detail=hall&&(region==='rack'||region==='device');
    scene.environmentIntensity=detail ? .85 : hall ? .38 : 0;
    amb.intensity=detail ? .88 : hall ? 1.18 : 2.17;
    key.intensity=detail?2.05:hall?2.38:2.28;
    fill.intensity=detail ? .90 : hall ? .68 : .46;
    practicals.forEach((light,i)=>{light.position.set(hx+(i===0?-3.55:3.55),3.71,hz-(hall?.depth??15)/2+.87);light.intensity=hall?13:0;});
    key.target.updateMatrixWorld();renderer.shadowMap.needsUpdate=true;
  }
  const m=makeMaterials();
  const layout=buildCampus(world,m,sim);
  const coastFiber=sim.halls.map(h=>{
    const points=h.id==='A'
      ?[v(-14.7,.146,21.3),v(-8.8,.153,20.5),v(-5.00,.151,17.8),v(.76,.15,15.1),v(4.4,.152,15.0),v(7.1,.19,13.9),v(7.1,.315,12.7)]
      :[v(-14.7,.146,19),v(-13.1,.153,16.0),v(-10.1,.149,12.4),v(-7.23,.149,8.4),v(-6.9,.149,3.35),v(-8.6,.149,1.8),v(-12.0,.32,-.35)];
    const mat=m.path.clone();
    const bright=route(points,mat,.05,64);const aura=route(points,m.pathSoft,.12,64);world.add(aura.mesh,bright.mesh);
    const tip=points.at(-1)!;
    const node=new THREE.Mesh(new THREE.SphereGeometry(.17,12,8),m.pathDot);
    node.position.copy(tip).add(v(0,.16,0));world.add(node);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.24,.026,6,20),mat);
    ring.rotation.x=-Math.PI/2;ring.position.copy(tip).add(v(0,.033,0));world.add(ring);
    return{h:h.id,...bright,aura:aura.mesh};
  });
  const packets=new THREE.InstancedMesh(new THREE.SphereGeometry(.085,9,6),m.pathDot,64);
  packets.count=0;packets.frustumCulled=false;world.add(packets);
  const hallPicks=sim.halls.map(h=>pickBox(h.id,h.x,2.70,h.z,h.width,5.42,h.depth));
  const rackPicks=new Map<string,Pick[]>();
  const switchPicks=new Map<string,Pick[]>();
  const rackOutlines=new Map<string,ReturnType<typeof outline>>();
  const swOutlines=new Map<string,ReturnType<typeof outline>>();
  const anchors:Label[]=[];
  function addLabel(id:string,level:Label['level'],title:string,at:THREE.Vector3) {
    const el=document.createElement('button');el.type='button';el.className='scene-label';el.dataset.sceneId=id;el.dataset.level=level;
    const name=document.createElement('span');name.className='scene-label__title';name.textContent=title;
    const detail=document.createElement('span');detail.className='scene-label__detail';
    const arrow=document.createElement('span');arrow.className='scene-label__arrow';arrow.textContent='↗';arrow.setAttribute('aria-hidden','true');
    el.append(name,detail,arrow);el.setAttribute('aria-label',title+' · '+id);
    el.onclick=()=>onSelect(id);el.hidden=true;labels.append(el);anchors.push({id,level,at,el,detail});
  }
  for(const h of sim.halls){
    addLabel(h.id,'hall',h.name,v(h.x+h.width*.19,5.12,h.z-.48));
    rackPicks.set(h.id,[]);
    for(const rack of h.racks){
      rackPicks.get(h.id)!.push(pickBox(rack.id,rack.x,2.17,rack.z,1.82,3.26,1.57));
      const rackHL=outline(rack.x,2.24,rack.z,1.82,3.20,1.60,0x59d9bd);world.add(rackHL);rackOutlines.set(rack.id,rackHL);
      addLabel(rack.id,'rack',rack.name,v(rack.x+.15,3.98,rack.z+.32));
      const entries:Pick[]=[];
      rack.devices.forEach((sw,i)=>{
        const sy=switchY(i);
        entries.push(pickBox(sw.id,rack.x,sy,rack.z+.73,1.49,.332,.19));
        const hl=outline(rack.x,sy,rack.z+.67,1.50,.32,.14,0x59d9bd);world.add(hl);swOutlines.set(sw.id,hl);
        addLabel(sw.id,'device',sw.name,v(rack.x+.92,sy+.10,rack.z+.74));
      });
      switchPicks.set(rack.id,entries);
    }
  }
  // One physical inspection slide, reused at every selected switch.
  const inspection=new THREE.Group();world.add(inspection);inspection.visible=false;
  const tray=new Batch();
  tray.box(m.metal,0,0,.46,1.458,.289,.968);
  tray.box(m.inspectionFace,0,0,.951,1.493,.312,.056);
  tray.box(m.rackShelf,0,.156,.53,1.44,.032,.893);
  tray.box(m.trim,0,.108,.957,1.42,.018,.061);
  tray.box(m.trim,0,-.162,.973,1.42,.020,.049);
  for(const side of [-1,1]){
    tray.box(m.steel,side*.715,0,.381,.044,.065,.91);
    tray.box(m.black,side*.686,0,.977,.096,.091,.032);
    tray.round(m.steel,side*.686,0,.991,.024,.027,0,Math.PI/2);
    for(let j=0;j<5;j++)tray.box(m.dust,side*.617,(j-2)*.043,.989,.069,.016,.014);
  }
  // RJ45 shield rims have four walls, a recessed dark socket back, a latch
  // pocket and eight separate gold contacts rather than a single gold bar.
  // Detailed geometry is restricted to the reused inspection slide.
  for(let p=0;p<24;p++){
    const z=1.00,q=portPos(p,0,z);
    tray.box(m.socket,q.x,q.y,z,.068,.066,.012);
    for(const side of [-1,1]){
      tray.box(m.steel,q.x+side*.0375,q.y,z+.006,.008,.084,.020);
      tray.box(m.steel,q.x,q.y+side*.038,z+.006,.075,.008,.020);
    }
    tray.box(m.trim,q.x,q.y-.027,z+.007,.041,.011,.009);
    tray.box(m.black,q.x,q.y-.026,z+.013,.030,.008,.003);
    for(let pin=0;pin<8;pin++)
      tray.box(m.roadYellow,q.x+(pin-3.5)*.006,q.y+.020,z+.009,.0035,.014,.005);
  }
  // Printed group separators reflect the existing four-port spacing.
  for(const i of [3,7]){
    const a=portPos(i,0,0),b=portPos(i+1,0,0);
    tray.box(m.trim,(a.x+b.x)/2,.007,.985,.004,.044,.005);
  }
  // Plug shoulders visibly seat on the first-row sockets; ribbed boots
  // transition from the rectangular shell to the existing round patch cords.
  for(const [p,mat] of [[0,m.cableBlue],[1,m.cableBlue],[3,m.cable],[5,m.cable]] as const){
    const q=portPos(p,0,0);
    tray.box(m.trim,q.x,q.y,1.043,.058,.052,.052);
    tray.box(mat,q.x,q.y,1.087,.051,.046,.054);
    for(let rib=0;rib<3;rib++)
      tray.box(mat,q.x,q.y,1.112+rib*.012,.045-rib*.004,.041-rib*.004,.006);
  }
  tray.flush(inspection);
  // A single screen-printed faceplate legend, not 24 individual labels.
  const legendCanvas=document.createElement('canvas');legendCanvas.width=2048;legendCanvas.height=512;
  const legend=legendCanvas.getContext('2d')!;
  legend.font='bold 56px system-ui, sans-serif';legend.fillStyle='#fffdf1';legend.textAlign='center';legend.textBaseline='middle';
  for(let i=0;i<24;i++){
    const q=portPos(i,0,0);
    legend.fillText(String(i+1).padStart(2,'0'),(q.x/1.26+.5)*2048,(.5-(i<12?.140:-.130)/.32)*512);
  }
  const legendTexture=new THREE.CanvasTexture(legendCanvas);legendTexture.colorSpace=THREE.SRGBColorSpace;
  const legendMesh=new THREE.Mesh(new THREE.PlaneGeometry(1.26,.32),new THREE.MeshBasicMaterial({map:legendTexture,transparent:true,depthWrite:false}));
  legendMesh.position.z=1.035;inspection.add(legendMesh);
  const inspectLED=new THREE.InstancedMesh(new THREE.BoxGeometry(.024,.014,.016),m.pathDot.clone(),24);
  for(let p=0;p<24;p++){
    const q=portPos(p,0,1.04);
    meshXform.position.set(q.x-.011,q.y+.044,q.z);meshXform.scale.setScalar(1);meshXform.updateMatrix();
    inspectLED.setMatrixAt(p,meshXform.matrix);
  }
  inspectLED.material.color.setHex(0xffffff);inspection.add(inspectLED);
  const inspectionOutline=outline(0,0,.946,1.53,.345,.093,0x7de5cb);inspectionOutline.visible=true;inspection.add(inspectionOutline);
  // Physical bright corner brackets stay legible at high-DPR or oblique
  // camera angles where the standard WebGL line width remains one pixel.
  const bracketMat=new THREE.MeshBasicMaterial({color:0x52d6bf,toneMapped:false});
  const brackets=new Batch();
  for(const x of [-1,1])for(const y of [-1,1]){
    brackets.box(bracketMat,x*.722,y*.173,1.002,.081,.012,.014);
    brackets.box(bracketMat,x*.762,y*.139,1.002,.012,.079,.014);
  }
  brackets.flush(inspection);
  const portBox=outline(0,0,1.07,.088,.091,.012,0xf3df92);inspection.add(portBox);
  for(const [p,mat] of [[0,m.cableBlue],[1,m.cableBlue],[3,m.cable],[5,m.cable]] as const){
    const q=portPos(p,0,1.02);
    const patch=route([v(q.x,q.y,1.125),v(q.x,q.y,1.21),v(q.x-.04,q.y+.14,1.25),v(q.x-.20,q.y+.25,1.10),v(-.80,q.y+.27,.71)],mat,.019,18);
    inspection.add(patch.mesh);
  }
  const isolatedRackGraphics=new Map<string,{mesh:THREE.Group;decor:THREE.Group;visual:ReturnType<typeof makeRacks>;racks:Rack[]}>();
  let hoveredId:string|undefined,lastPointerPick:string|undefined;
  let selected='all',region:Region='campus' ,hallID:string|undefined,activeRack:Rack|undefined,activeDevice:Device|undefined;
  let currentPicks:Pick[]=hallPicks;
  let visible=true,paused=false,dirty=true,drawn=0,contextLost=false;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const look=v(-1,-.1,2.40),lookTo=look.clone();
  const perspective={ az:.48,pol:.86,dist:86,half:24 };
  const goal={...perspective};
  let width=1,height=1,aspect=1,now=0,last=0,elapsed=0;
  let cameraSettled=false;const frameDurations:number[]=[];
  let baseFit=24;
  const projected=new THREE.Vector3();
  function resize() {
    width=Math.max(host.clientWidth,1);height=Math.max(host.clientHeight,1);aspect=width/height;
    renderer.setSize(width,height,false);baseFit=Math.max(21.2,35.0/aspect);cameraGoal();
    dirty=true;
  }
  function cameraGoal(){
    const h=sim.getHall(selected),r=activeRack,d=activeDevice;
    if(region==='campus'){
      lookTo.set(-1.7,.2,1.6);
      Object.assign(goal,{az:.49,pol:.856,dist:90,half:baseFit});
    }else if(region==='hall'&&h){
      lookTo.set(h.x,1.30,h.z+.04);
      Object.assign(goal,{az:.50,pol:.77,dist:55,half:Math.max(8.5,12.9/aspect)});
    }else if(region==='rack'&&r){
      lookTo.set(r.x+(aspect>1.1?.38:0),2.15,r.z+.10);
      Object.assign(goal,{az:.30,pol:1.11,dist:26,half:Math.max(2.84,2.49/aspect)});
    }else if(d&&r){
      const i=r.devices.findIndex(sw=>sw.id===d.id);
      const shelf=switchY(i);
      lookTo.set(r.x+(aspect>1.1?.62:0),shelf+.49,r.z+.54);
      Object.assign(goal,{az:.244,pol:1.30,dist:15,half:Math.max(1.66,1.50/aspect)});
    }
  }
  function applyMode(){
    const close=region==='rack'||region==='device';
    for(const l of layout){
      const isCurrent=l.h.id===hallID;
      const reveal=region==='campus'?l.h.id==='A':isCurrent;
      l.roof.visible=!reveal;l.shell.visible=!reveal;l.cut.visible=reveal;
      l.foreground.visible=reveal&&!(close&&isCurrent);
      l.exteriorFixtures.visible=!(close&&isCurrent);
      l.revealEnvelope.visible=region==='campus'&&l.h.id==='A';
      l.racks.visible=reveal&&!close;l.rackDecor.visible=reveal&&!close;l.tray.visible=reveal&&!close;
    }
    if(close&&activeRack&&!isolatedRackGraphics.has(activeRack.id)){
      const mesh=new THREE.Group(),decor=new THREE.Group();world.add(mesh,decor);
      const h=sim.getHall(activeRack.id) as Hall;
      // Retain a rear-neighbour for architectural depth without placing
      // opaque geometry between the camera and the inspected switch.
      const r=activeRack;
      const behind=h.racks.find(n=>n.col===r.col&&n.row===r.row-1);
      const lateral=h.racks.find(n=>n.col===r.col-1&&n.row===r.row);
      const racks=[r,...(behind?[behind]:[]),...(lateral?[lateral]:[])];
      const visual=makeRacks(mesh,decor,m,{...h,racks},true);
      isolatedRackGraphics.set(activeRack.id,{mesh,decor,visual,racks});
    }
    for(const [id,detail] of isolatedRackGraphics){
      detail.mesh.visible=detail.decor.visible=close&&id===activeRack?.id;
    }
    inspection.visible=!!activeDevice;
    if(activeDevice&&activeRack){
      const index=activeRack.devices.findIndex(sw=>sw.id===activeDevice!.id);
      const sy=switchY(index);
      inspection.position.set(activeRack.x,sy,activeRack.z+.13);
      currentPicks=sim.ports(activeDevice.id).map((p,i)=>{
        const q=portPos(i,sy,activeRack!.z+1.185);
        return pickBox(p.id,activeRack!.x+q.x,q.y,q.z,.086,.101,.12);
      });
    } else {
      currentPicks=region==='rack'?switchPicks.get(activeRack?.id??'')??[]:region==='hall'?rackPicks.get(hallID??'')??[]:hallPicks;
    }
    lightRig(region==='campus'?undefined:sim.getHall(selected));
  }
  function select(id:string) {
    if(!sim.has(id))return;
    selected=id;hoveredId=undefined;
    hallID=sim.getHall(id)?.id;activeRack=sim.getRack(id);activeDevice=sim.getDevice(id);
    region=activeDevice?'device':activeRack?'rack':hallID?'hall':'campus';
    cameraGoal();applyMode();updateMetrics();
  }
  function batchedStatusColor(id:string){
    const l=layout.find(l=>l.h.id===sim.getHall(id)?.id);
    const detail=activeRack?isolatedRackGraphics.get(activeRack.id):undefined;
    const batches=(detail?.mesh.visible?detail.visual:l)?.statusBatches??[];
    for(const {mesh,ids} of batches){
      const index=ids.indexOf(id);
      if(index>=0&&mesh.instanceColor){mesh.getColorAt(index,vertexColor);return vertexColor.getHexString();}
    }
    return null;
  }
  function updateMetrics(){
    const activeGraphics=activeRack?isolatedRackGraphics.get(activeRack.id):undefined;
    const updateRacks=[...layout.map(l=>({visual:l,racks:l.h.racks})),...(activeGraphics&&activeRack?[{visual:activeGraphics.visual,racks:activeGraphics.racks}]:[])];
    for(const {visual:l,racks} of updateRacks){
      const ports=new Map<string,ReturnType<typeof sim.ports>>();
      for(const r of racks)for(const d of r.devices)ports.set(d.id,sim.ports(d.id));
      for(let i=0;i<l.leds.length;i++){
        const led=l.leds[i];l.ledBatch.setColorAt(i,vertexColor.setHex(sourceStatus(ports.get(led.id)?.[led.portIndex]?.status)));
      }
      if(l.ledBatch.instanceColor)l.ledBatch.instanceColor.needsUpdate=true;
      for(const {mesh,ids} of l.statusBatches){
        ids.forEach((id,i)=>mesh.setColorAt(i,vertexColor.setHex(sourceStatus(sim.metric(id)?.status))));
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      }
    }
    for(const [id,o] of rackOutlines){
      const state=sim.metric(id)?.status;
      const r=sim.getRack(id);
      o.visible=hallID===r?.hall&&region!=='device'&&(id===activeRack?.id||state==='offline'||state==='congestion');
      o.material.color.setHex(pathStatus(state));
    }
    for(const [id,o] of swOutlines){
      const state=sim.metric(id)?.status;
      o.visible=region==='rack'&&sim.getDevice(id)?.rack===activeRack?.id&&state!=='online';
      o.material.color.setHex(pathStatus(state));
    }
    for(const a of coastFiber)a.mesh.material.color.setHex(pathStatus(sim.metric(a.h)?.status));
    if(activeDevice){
      const state=sim.metric(activeDevice.id)?.status;
      inspectionOutline.material.color.setHex(pathStatus(state));bracketMat.color.setHex(pathStatus(state));portBox.visible=false;
      sim.ports(activeDevice.id).forEach((p,i)=>{
        inspectLED.setColorAt(i,vertexColor.setHex(sourceStatus(p.status)));
        if(p.id===selected){
          const q=portPos(i,0,1.057);
          portBox.position.set(q.x,q.y,q.z);portBox.visible=true;portBox.material.color.setHex(p.status==='idle'?0xe9ddb4:pathStatus(p.status));
        }
      });
      if(inspectLED.instanceColor)inspectLED.instanceColor.needsUpdate=true;
    }
    for(const a of anchors){
      const state=sim.metric(a.id)?.status;
      a.el.classList.toggle('is-warning',state==='congestion');a.el.classList.toggle('is-offline',state==='offline');
      a.el.classList.toggle('is-selected',a.id===selected);
      const h=sim.getHall(a.id),r=sim.getRack(a.id),d=sim.getDevice(a.id);
      a.detail.textContent=a.level==='hall'&&h?h.racks.length+' racks · '+h.racks.reduce((c,it)=>c+it.devices.length,0)+' switches':
        a.level==='rack'&&r?Math.round((sim.metric(r.id)?.traffic??0)/(r.devices.reduce((sum,d)=>sum+d.capacity,0)||1)*100)+'% load':d?d.id.slice(-3):'';
    }
    dirty=true;
  }
  function renderLabels(){
    camera.updateMatrixWorld();
    for(const a of anchors){
      const on=a.level==='hall'?region==='campus':
        a.level==='rack'?region==='hall'&&sim.getRack(a.id)?.hall===hallID&&
          (a.id===hoveredId||a.el===document.activeElement||sim.metric(a.id)?.status!=='online'):
          region==='rack'&&sim.getDevice(a.id)?.rack===activeRack?.id;
      if(!on){a.el.hidden=true;a.el.style.display='none';continue;}
      projected.copy(a.at).project(camera);
      const inside=Math.abs(projected.x)<.963&&Math.abs(projected.y)<.957&&Math.abs(projected.z)<1;
      a.el.hidden=!inside;a.el.style.display=inside?'':'none';
      if(inside){a.el.style.left=(projected.x*.5+.5)*width+'px';a.el.style.top=(.5-projected.y*.5)*height+'px';}
    }
  }
  function updateCam(){
    const {az,pol,dist,half}=perspective;
    camera.position.set(look.x+dist*Math.sin(az)*Math.sin(pol),look.y+dist*Math.cos(pol),look.z+dist*Math.cos(az)*Math.sin(pol));
    camera.lookAt(look);
    camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
  }
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  function pick(e:PointerEvent){
    if(width<=1||height<=1||!currentPicks.length)return;
    const b=canvas.getBoundingClientRect();
    ndc.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);
    ray.setFromCamera(ndc,camera);
    return ray.intersectObjects(currentPicks,false)[0]?.object.userData.id as string|undefined;
  }
  type Contact={x:number;y:number;initialX:number;initialY:number;moved:boolean};
  const touches=new Map<number,Contact>();
  let pinch=0;
  function pinchDistance(){
    const [a,b]=Array.from(touches.values());return a&&b?Math.hypot(b.x-a.x,b.y-a.y):0;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==2)return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY,initialX:e.clientX,initialY:e.clientY,moved:false});
    if(touches.size>1){touches.forEach(c=>c.moved=true);pinch=pinchDistance();}
    canvas.setPointerCapture?.(e.pointerId);canvas.style.cursor='grabbing';
  });
  canvas.addEventListener('pointermove',e=>{
    const d=touches.get(e.pointerId);
    if(!d){
      const hit=pick(e);canvas.style.cursor=hit?'pointer':'grab';
      if(hit!==hoveredId){hoveredId=hit;renderLabels();}
      return;
    }
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    d.x=e.clientX;d.y=e.clientY;
    d.moved=d.moved||Math.hypot(e.clientX-d.initialX,e.clientY-d.initialY)>4;
    if(touches.size>1){
      const n=pinchDistance();if(pinch>0&&n>0)zoomBy(n/pinch);pinch=n;
    }else if(d.moved){
      if(e.shiftKey||(e.buttons&2)){
        const unit=goal.half*2/height;
        lookTo.x-=Math.cos(goal.az)*dx*unit;lookTo.z+=Math.sin(goal.az)*dx*unit;
        lookTo.x+=Math.sin(goal.az)*dy*unit*.68;lookTo.z+=Math.cos(goal.az)*dy*unit*.68;
      }else{
        goal.az-=dx*.0057;goal.pol=THREE.MathUtils.clamp(goal.pol-dy*.0048,.34,1.49);
      }
      dirty=true;
    }
  });
  canvas.addEventListener('pointerup',e=>{
    const d=touches.get(e.pointerId);
    touches.delete(e.pointerId);pinch=pinchDistance();
    if(d&&!d.moved&&e.button===0){const id=pick(e);if(id){lastPointerPick=id;onSelect(id);}}
    canvas.style.cursor='grab';
  });
  canvas.addEventListener('pointerleave',()=>{hoveredId=undefined;renderLabels()});
  canvas.addEventListener('pointercancel',e=>{touches.delete(e.pointerId);pinch=pinchDistance();canvas.style.cursor='grab'});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0012))},{passive:false});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;host.dataset.contextLost='true';onContextChange(true)});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;delete host.dataset.contextLost;renderer.shadowMap.needsUpdate=true;dirty=true;onContextChange(false)});
  function zoomBy(factor:number) {
    const limits=region==='campus'?[baseFit*.56,baseFit*1.65]:region==='hall'?[4.6,17]:region==='rack'?[1.55,5.4]:[.73,4.5];
    if(Number.isFinite(factor)&&factor>0){goal.half=THREE.MathUtils.clamp(goal.half/factor,limits[0],limits[1]);dirty=true;}
  }
  function movePackets(dt:number){
    elapsed+=dt;
    let at=0;
    const draw=(p:THREE.Curve<THREE.Vector3>,j:number,count:number,off:number,size:number)=>{
      const dot=p.getPointAt((elapsed*.095+j/count+off)%1);
      meshXform.position.copy(dot);meshXform.scale.setScalar(size);meshXform.updateMatrix();packets.setMatrixAt(at++,meshXform.matrix);
    };
    if(region==='campus'){
      coastFiber.forEach((p,i)=>{
        if(sim.metric(p.h)?.online===0)return;
        for(let j=0;j<5;j++)draw(p.path,j,5,i*.13,1.0);
      });
    }else if(region==='hall'){
      const l=layout.find(l=>l.h.id===hallID);
      if(l)for(let i=0;i<l.trayPaths.length;i++)draw(l.trayPaths[i].path,0,1,i*.057,.64);
    }
    packets.count=at;packets.instanceMatrix.needsUpdate=true;
  }
  let animation=0;
  function frame(time:number){
    animation=requestAnimationFrame(frame);
    if(!visible||document.hidden||contextLost||width<=1||height<=1)return;
    const past=time-last;
    if(past<31&&drawn>0)return;
    const dt=Math.max(.006,Math.min(.055,past/1000||.016));
    now=time;
    const moving=look.distanceToSquared(lookTo)>.000012||Math.abs(perspective.az-goal.az)>.00015||
      Math.abs(perspective.pol-goal.pol)>.00015||Math.abs(perspective.half-goal.half)>.00065||Math.abs(perspective.dist-goal.dist)>.004;
    cameraSettled=!moving;
    const flows=(region==='campus'||region==='hall')&&!paused&&!reduced.matches;
    if(!moving&&!flows&&!dirty)return;
    // Camera easing follows elapsed wall time, not the packet-simulation cap.
    // Delayed frames should not stretch a transition into many seconds.
    const cameraDt=Math.max(.006,Math.min(.85,past/1000||.016));
    const t=(reduced.matches||drawn===0||!moving)?1:1-Math.exp(-cameraDt*7);
    look.lerp(lookTo,t);
    for(const k of ['az','pol','dist','half'] as const)perspective[k]+=(goal[k]-perspective[k])*t;
    if(flows)movePackets(dt);else packets.count=0;
    updateCam();renderer.render(scene,camera);renderLabels();
    if((flows||moving)&&last>0){frameDurations.push(past);if(frameDurations.length>120)frameDurations.shift();}
    last=time;dirty=false;drawn++;
  }
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  select('all');animation=requestAnimationFrame(frame);
  return {
    select,updateMetrics,zoomBy,reset(){cameraGoal();dirty=true;},
    setVisible(value:boolean){visible=value;dirty=true;},
    setPaused(value:boolean){paused=value;dirty=true;},
    stats(){return {
      renderer:'webgl',selected,region,cameraZoom:baseFit/perspective.half,cameraExtent:perspective.half,
      cameraTarget:look.toArray(),frameCount:drawn,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      viewport:[width,height],pickables:currentPicks.length,contextLost,nextFrameAt:now,
      cameraSettled,lastPointerPick,frameDurations:frameDurations.slice(),
      rackStatusColor:activeRack?batchedStatusColor(activeRack.id):null,
      deviceStatusColor:activeDevice?batchedStatusColor(activeDevice.id):null,
      deviceOutlineColor:activeDevice?inspectionOutline.material.color.getHexString():null,
      selectedPortLED:activeDevice&&selected!==activeDevice.id&&inspectLED.instanceColor?
        (inspectLED.getColorAt(Math.max(0,sim.ports(activeDevice.id).findIndex(p=>p.id===selected)),vertexColor),vertexColor.getHexString()):null,
      // Read-only projection hints for external browser pointer QA. They do not
      // dispatch or select; tests still click canvas pixels via native events.
      pickTargets:currentPicks.map(p=>{
        const q=p.position.clone().project(camera);
        const g=p.geometry.parameters;
        const offsets=[[-.26,0,.42],[.22,0,.42],[0,.25,.42],[0,-.22,.42],[0,0,.00]]
        return {id:p.userData.id,center:[(q.x*.5+.5)*width,(.5-q.y*.5)*height],candidates:offsets.map(([x,y,z])=>{
          const t=p.position.clone().add(v(x*g.width,y*g.height,z*g.depth)).project(camera);
          return [(t.x*.5+.5)*width,(.5-t.y*.5)*height];
        })};
      }),
    };},
    dispose(){cancelAnimationFrame(animation);observer.disconnect();anchors.forEach(a=>a.el.remove());
      scene.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments){o.geometry?.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];for(const mat of mats)mat?.dispose();}});
      renderer.dispose();canvas.remove();},
  };
}
