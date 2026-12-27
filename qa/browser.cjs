// Local artifact integration QA; software renderer is not a physical-GPU benchmark.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const target='file://'+path.resolve('dist/Network-Atlas-V2-Offline.html');
(async()=>{
 const software=process.env.ATLAS_SOFTWARE_CHROMIUM==='1';
 const runtime=software?(await import('@sparticuz/chromium')).default:null;
 const browser=await chromium.launch({...(runtime?{executablePath:await runtime.executablePath()}:{}),headless:true,args:[...(runtime?runtime.args:[]),'--enable-unsafe-swiftshader','--disable-dev-shm-usage',...(software?['--use-gl=angle','--use-angle=swiftshader']:[])]});
 const result={environment:software?'headless Chromium / SwiftShader software WebGL (not hardware FPS)':'headless Chromium (no hardware FPS claim)',checks:[],errors:[],remoteRequests:[],captures:[],snapshots:{}};
 const capture=async(page,name)=>{await page.screenshot({path:'qa/'+name+'.png',timeout:60000});result.captures.push(name+'.png')};
 const record=(name)=>{result.checks.push(name);console.log('PASS',name)};
 const read=page=>page.evaluate(()=>window.__atlasQA());
 const select=async(page,id)=>{
   const item=page.locator('.drill-item[data-id="'+id+'"]');
   if(await item.count())await item.first().click({timeout:15000});
   else {
    const label=page.locator('.scene-label[data-scene-id="'+id+'"]');
    assert((await label.count())>0,'missing selection '+id);
    await label.first().click({timeout:15000});
   }
   await page.waitForFunction(i=>window.__atlasQA?.().selection===i,id,{timeout:15000});
 };
 const hooks=(p)=>{p.on('pageerror',e=>result.errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))result.remoteRequests.push(r.url())})};
 try{
   const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
   hooks(page);
   const initialAt=Date.now();
   await page.goto(target,{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(()=>document.documentElement.dataset.renderer==='three-webgl'&&window.__atlasQA?.().scene,{timeout:90000});
   result.softwareReadyMs=Date.now()-initialAt;
   await page.locator('#pause').click();
   await page.waitForTimeout(700);
   const state=await read(page);
   assert.equal(state.selection,'all');assert.equal(state.snapshot.total,96);
   result.snapshots.campus=state;
   await capture(page,'actual-campus');
   record('offline 3D campus rendering, 96 switches');
   await select(page,'A');await page.waitForTimeout(800);
   let q=await read(page);assert.equal(q.detail.total,48);
   result.snapshots.hall=q;await capture(page,'actual-hall');record('hall drilldown');
   await select(page,'A-R07');await page.waitForTimeout(700);
   q=await read(page);assert.equal(q.detail.total,4);
   await capture(page,'actual-rack');record('rack drilldown');
   await select(page,'A-R07-SW2');await page.waitForTimeout(700);
   q=await read(page);assert.equal(q.detail.total,1);
   assert.equal(await page.locator('[data-port]').count(),24);
   await capture(page,'actual-device');result.snapshots.device=q;record('device detail and 24 real port buttons');
   const port=page.locator('[data-port]').first();await port.click();await page.waitForTimeout(300);
   result.snapshots.port=await read(page);assert.ok(result.snapshots.port.selection.startsWith('A-R07-SW2-P') || result.snapshots.port.selectedPort!=null || result.snapshots.port.port!=null,'port selection not surfaced in QA');
   record('port selection');
   await page.locator('#view-incidents').click();
   await page.locator('#simulate-device').selectOption('A-R07-SW2');
   await page.locator('#simulate-congestion').click();
   q=await read(page);assert.ok(q.alerts.some(x=>x.id==='A-R07-SW2'&&x.type==='congestion'));
   await page.locator('#simulate-offline').click();
   q=await read(page);assert.equal(q.snapshot.online,95);assert.ok(q.alerts.some(x=>x.id==='A-R07-SW2'&&x.type==='offline'));
   result.snapshots.offline=q;await capture(page,'actual-incident');record('congestion -> offline propagates global count');
   await page.locator('#simulate-recover').click();q=await read(page);assert.equal(q.snapshot.online,96);assert.equal(q.alerts.length,0);record('recovery');
   await page.locator('#view-network').click();await page.waitForTimeout(400);
   assert.equal(await page.locator('#topology').isVisible(),true);await capture(page,'actual-network');record('2D network view');
   await page.locator('#home').click();await page.waitForFunction(()=>window.__atlasQA().selection==='all');
   await page.setViewportSize({width:390,height:844});await page.waitForTimeout(700);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await capture(page,'actual-mobile');record('390px mobile no horizontal overflow');
   assert.equal(result.errors.length,0,result.errors.join(';'));assert.equal(result.remoteRequests.length,0);record('no page errors or external requests');
   await page.close();
   const fallback=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});hooks(fallback);
   await fallback.addInitScript(()=>{const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){if(type.startsWith('webgl'))return null;return old.call(this,type,...rest)}});
   await fallback.goto(target,{waitUntil:'domcontentloaded'});
   await fallback.waitForFunction(()=>document.documentElement.dataset.renderer==='topology-fallback');
   assert.equal(await fallback.locator('#topology').isVisible(),true);await select(fallback,'A');await select(fallback,'A-R01');await select(fallback,'A-R01-SW1');
   assert.equal(await fallback.locator('[data-port]').count(),24);await capture(fallback,'actual-fallback');
   assert.equal(result.errors.length,0,result.errors.join(';'));record('WebGL denied fallback preserves drilldown and metrics');
   await fallback.close();
 }catch(e){result.failure=String(e.stack||e);throw e}
 finally{fs.writeFileSync('qa/browser-results.json',JSON.stringify(result,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
