// Real local Playwright pointer input. SwiftShader is functional smoke, not physical GPU performance.
const {chromium}=require('playwright');
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const report={environment:'Headless Chromium / SwiftShader (software GPU); 1440x900 DPR 1 seed 71',checks:[],captures:[],snapshots:{},errors:[],http:[],pointerEvidence:[]};
const target='file://'+path.resolve('dist/Network-Atlas-V2-Offline.html');
const write=()=>fs.writeFileSync('qa/physical-pick-B-20261228.json',JSON.stringify(report,null,2));
const check=(name)=>{report.checks.push(name);console.log('PASS',name);write()};
(async()=>{
 const runtime=process.env.ATLAS_SOFTWARE_CHROMIUM==='1'?(await import('@sparticuz/chromium')).default:null;
 const browser=await chromium.launch({...(runtime?{executablePath:await runtime.executablePath()}:{}),headless:true,args:[...(runtime?runtime.args:[]),'--enable-unsafe-swiftshader','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 page.on('pageerror',e=>report.errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))report.http.push(r.url())});
 const qa=()=>page.evaluate(()=>window.__atlasQA());
 const waitScene=async(id)=>page.waitForFunction(i=>{const q=window.__atlasQA?.();return q?.selection===i&&q.scene?.frameCount>0&&q.scene.cameraSettled},id,{timeout:180000});
 const shot=async(name)=>{await page.screenshot({path:'qa/'+name+'.png',timeout:180000});report.captures.push(name+'.png');write()};
 const snap=async(name)=>{report.snapshots[name]=await qa();write();return report.snapshots[name]};
 const clickGeometry=async(id,parent)=>{
   await waitScene(parent);const q=await qa();
   const hint=q.scene.pickTargets.find(p=>p.id===id);A.ok(hint,'missing projection '+id);
   // Physical canvas pointer events; projection only supplies coordinates. No
   // direct selection functions or DOM buttons for the successful drill.
   for(const [x,y] of [hint.center,...hint.candidates]){
     if(x<2||y<2||x>1438||y>898)continue;
     await page.mouse.move(x,y);
     if(!await page.evaluate(([a,b])=>document.elementFromPoint(a,b)?.tagName==='CANVAS',[x,y]))continue;
     await page.mouse.click(x,y);const after=await qa();
     report.pointerEvidence.push({requested:id,selected:after.selection,lastPointerPick:after.scene.lastPointerPick,x,y});
     if(after.selection===id&&after.scene.lastPointerPick===id){await waitScene(id);return;}
     if(after.selection!==parent){
       if(parent==='all')await page.locator('#home').click();
       else await page.locator('#breadcrumbs button').filter({hasText:parent==='B'?'Hall B':parent==='B-R09'?'Rack 09':'Switch 3'}).first().click();
       await waitScene(parent);
     }
   }
   throw new Error('No geometry pointer target '+id+' from '+parent);
 };
 const start=Date.now();
 try{
   await page.goto(target,{timeout:180000,waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__atlasQA?.().scene?.frameCount>0,{timeout:180000});
   report.firstRenderedMs=Date.now()-start;
   if(!(await qa()).paused)await page.locator('#pause').click();
   await waitScene('all');
   await clickGeometry('B','all');report.firstPhysicalHallMs=Date.now()-start;
   await page.mouse.move(12,12);await shot('physical-B-hall-20261228');await snap('hall');
   check('Campus hall B through canvas raycast; matched camera capture');
   await clickGeometry('B-R09','B');await page.mouse.move(12,12);await shot('physical-B-rack-20261228');await snap('rack');
   check('Hall rack 09 through geometric canvas pointer');
   await clickGeometry('B-R09-SW3','B-R09');await page.mouse.move(12,12);await shot('physical-B-device-20261228');await snap('device');
   check('Rack switch 3 through geometric canvas pointer');
   await clickGeometry('B-R09-SW3-P12','B-R09-SW3');
   const before=await snap('port');A.equal(before.selection,'B-R09-SW3-P12');A.ok(before.scene.selectedPortLED);
   check('Port 12 physical socket through raycaster');
   A.equal(before.scene.deviceStatusColor,'66df9e');
   await page.locator('#view-incidents').click();
   await page.locator('#simulate-device').selectOption('B-R09-SW3');
   await page.locator('#simulate-offline').click();
   await page.locator('#view-overview').click();
   await waitScene('B-R09-SW3-P12');
   const offline=await snap('offline');
   A.equal(offline.snapshot.online,95); A.equal(offline.scene.deviceStatusColor,'e28670');
   A.equal(offline.scene.selectedPortLED,'e28670');A.equal(offline.scene.deviceOutlineColor,'cc7464');
   A.equal(offline.ports[11].status,'offline');
   A.equal(offline.displayedChart.at(-1),0);
   A.deepEqual(offline.chartHistory.slice(0,-1),before.chartHistory.slice(0,-1));
   A.deepEqual(offline.unrelated,before.unrelated);
   A.ok(offline.alerts.some(x=>x.id==='B-R09-SW3'&&x.type==='offline'));
   await shot('physical-B-offline-20261228');
   check('Instanced status color, physical port LED, outline and chart agree on offline state');
   await page.locator('#view-incidents').click();await page.locator('#simulate-recover').click();
   await page.locator('#view-overview').click();await waitScene('B-R09-SW3-P12');
   const recovery=await snap('recovery');A.equal(recovery.snapshot.online,96);
   A.equal(recovery.scene.deviceStatusColor,'66df9e');A.equal(recovery.scene.selectedPortLED,before.scene.selectedPortLED);
   A.equal(recovery.alerts.length,0);A.deepEqual(recovery.chartHistory,before.chartHistory);
   check('Recovery restores selected port, status batch and history');
   A.deepEqual(report.errors,[]);A.deepEqual(report.http,[]);check('No page errors or remote requests');
 }catch(e){report.failure=e.stack||String(e);console.error(report.failure);process.exitCode=1;}
 finally{write();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
