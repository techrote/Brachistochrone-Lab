#!/usr/bin/env node
'use strict';
// Development-only qualification of the real file:// interface and its standalone build.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url'),pw=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),name=process.env.BROWSER||'firefox',out=path.join(root,'evidence/browser');
fs.mkdirSync(out,{recursive:true});
const prefix=name+'-'+process.platform;
const report={browser:name,platform:process.platform,status:'RUNNING',checks:[],pageErrors:[],networkRequests:[],
 sourceFiles:['app.js','app.css','mechanics.js','curves.js','optimiser.js','brachistochrone-lab.html'].map(p=>({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')}))};
let browser,context,page;
async function check(label,fn){let t=Date.now();await fn();report.checks.push({name:label,status:'PASS',milliseconds:Date.now()-t});console.log('PASS: '+label)}
async function state(){return page.evaluate(()=>window.BrachistoLab.getState())}
async function config(){return page.evaluate(()=>window.BrachistoLab.getConfig())}
async function visible(selector){
 const parents=page.locator(selector).locator('xpath=ancestor::details');
 for(let i=0;i<await parents.count();i++){const d=parents.nth(i);if(!await d.evaluate(el=>el.open))await d.locator('summary').first().click()}
}
async function number(selector,value){await visible(selector);await page.locator(selector).fill(String(value));await page.locator(selector).dispatchEvent('change')}
async function preset(id){await page.locator('[data-experiment="'+id+'"]').click();await page.waitForFunction(id=>window.BrachistoLab.getConfig().experiment===id,id);assert.equal(await page.locator('#fatal').isVisible(),false)}
async function download(selector,file){
 await visible(selector);const pending=page.waitForEvent('download');await page.locator(selector).click();
 const d=await pending,p=path.join(out,prefix+'-'+file);await d.saveAs(p);return fs.readFileSync(p,'utf8');
}
(async()=>{
try{
 assert(pw[name],'BROWSER must name a Playwright browser');
 const launch={headless:true};if(process.env.BROWSER_EXECUTABLE)launch.executablePath=process.env.BROWSER_EXECUTABLE;
 browser=await pw[name].launch(launch);report.version=browser.version();
 context=await browser.newContext({viewport:{width:1600,height:1100},reducedMotion:'reduce',acceptDownloads:true});
 await context.route(/^https?:\/\//,r=>{report.networkRequests.push(r.request().url());return r.abort()});
 page=await context.newPage();page.setDefaultTimeout(20000);
 page.on('pageerror',e=>report.pageErrors.push(e.stack||e.message));
 await page.goto(pathToFileURL(path.join(root,'brachistochrone-lab.html')).href);
 await page.waitForFunction(()=>window.BrachistoLab&&window.BrachistoLab.getState().tracks.length===3);
 await check('Modular file opens with correct analytic race times',async()=>{
  const s=await state(),times=s.tracks.map(t=>t.time);
  assert.equal(s.running,false);assert(s.tracks.every(t=>t.valid&&t.time>0));
  assert(Math.abs(Math.min(...times)-1.97322033755756)<.0001);assert(Math.abs(Math.max(...times)-2.47309683414749)<.0001);
  assert.equal(await page.locator('#fatal').isVisible(),false);assert.equal(await page.locator('#arena').getAttribute('tabindex'),'0');
 });
 await check('Race play, pause, reset and time scrub work',async()=>{
  await page.locator('#play').click();await page.waitForFunction(()=>window.BrachistoLab.getState().elapsed>.05);
  await page.locator('#play').click();assert.equal((await state()).running,false);
  await page.locator('#restart').click();assert.equal((await state()).elapsed,0);
  await page.locator('#scrub').evaluate(el=>{el.value=String(Number(el.max)/2);el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert((await state()).elapsed>.5);assert.equal((await state()).running,false);
 });
 await check('Seven experiments preserve physical and geometric semantics',async()=>{
  const rows=[];
  for(const id of ['classic','tautochrone','rolling','friction','constrained','contact','variable']){
   await preset(id);const s=await state();assert.equal(s.tracks.length,3);assert(s.tracks.every(t=>t.status&&t.sampleCount>=1));
   if(id==='tautochrone')assert(Math.max(...s.tracks.map(t=>t.time))-Math.min(...s.tracks.map(t=>t.time))<.0001);
   if(id==='rolling'){const t=s.tracks.map(t=>t.time).sort((a,b)=>a-b);assert(Math.abs(t[1]/t[0]-Math.sqrt(1.4))<.0001);assert(Math.abs(t[2]/t[0]-Math.sqrt(2))<.0001)}
   if(id==='constrained')assert(s.tracks.some(t=>!t.constraintCheck.feasible));
   if(id==='contact')assert(s.tracks.some(t=>t.status==='detached'&&!t.valid));
   rows.push({experiment:id,tracks:s.tracks});
  }report.experiments=rows;
 });
 await check('Coordinate, pointer and keyboard edits change real geometry',async()=>{
  await preset('classic');const before=await config(),sel='#nodeTable input[data-node="3"][data-axis="y"]';
  await number(sel,before.geometry.nodes[3].y+.25);
  assert(Math.abs((await config()).geometry.nodes[3].y-before.geometry.nodes[3].y-.25)<1e-8);
  await page.locator('#arena').scrollIntoViewIfNeeded();
  const s=await state(),v=s.canvasView,q=s.config.geometry.nodes[3],b=await page.locator('#arena').boundingBox();
  const x=b.x+v.ox+q.x*v.scale,y=b.y+v.oy+q.y*v.scale;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+20,{steps:5});await page.mouse.up();
  await page.waitForFunction(y=>Math.abs(window.BrachistoLab.getConfig().geometry.nodes[3].y-y)>.01,q.y);
  let after=await config();assert.deepEqual(after.geometry.nodes[0],{x:0,y:0});assert.deepEqual(after.geometry.nodes.at(-1),{x:12,y:6});
  await page.locator('#arena').focus();const old=after.geometry.nodes[3].y;await page.keyboard.press('ArrowDown');
  assert((await config()).geometry.nodes[3].y>old);
 });
 await check('Freehand drawing produces a bounded monotone editable curve',async()=>{
  await preset('classic');const before=JSON.stringify((await config()).geometry.nodes);
  await page.locator('[data-edit="draw"]').click();await page.locator('#arena').scrollIntoViewIfNeeded();
  const s=await state(),v=s.canvasView,b=await page.locator('#arena').boundingBox();
  for(let i=0;i<=28;i++){const u=i/28,x=12*u,y=6*(u+.8*4*u*(1-u));await page.mouse.move(b.x+v.ox+x*v.scale,b.y+v.oy+y*v.scale);if(i===0)await page.mouse.down()}
  await page.mouse.up();const nodes=(await config()).geometry.nodes;
  assert.notEqual(JSON.stringify(nodes),before);assert(nodes.length>=3&&nodes.length<=65);assert(nodes.slice(1).every((p,i)=>p.x>nodes[i].x));
  assert.deepEqual(nodes[0],{x:0,y:0});assert.deepEqual(nodes.at(-1),{x:12,y:6});
 });
 await check('Progressive optimisation improves a straight path and exports its history',async()=>{
  await preset('classic');await visible('#seedStraight');await page.locator('#seedStraight').click();await number('#maxEvaluations',1200);
  await page.locator('#optimise').click();
  await page.waitForFunction(()=>{const s=window.BrachistoLab.getState();return s.optimiser&&s.optimiser.done&&!s.optimising},null,{timeout:120000});
  const s=await state(),o=s.optimiser;assert(o.feasible&&o.time<o.initialTime-.1);assert(o.history.length>2);
  assert(o.history.slice(1).every((h,i)=>h.time<=o.history[i].time+1e-10));assert(s.tracks.find(t=>t.id==='custom').valid);
  const csv=await download('#exportHistory','history.csv');assert(csv.startsWith('evaluation,iteration,mesh_nodes'));assert(csv.includes('starting_configuration_json_first_row'));
  report.optimisation={initialTime:o.initialTime,time:o.time,evaluations:o.evaluations,reason:o.reason,mesh:o.mesh,refinement:s.refinement};
 });
 await check('Cancellation retains the best curve and restores controls',async()=>{
  await number('#maxEvaluations',20000);await page.locator('#optimise').click();
  await page.waitForFunction(()=>window.BrachistoLab.getState().optimising&&window.BrachistoLab.getState().optimiser.evaluations>8);
  await page.locator('#stopOptimise').click();const s=await state();
  assert.equal(s.optimising,false);assert.equal(s.optimiser.reason,'cancelled');assert.deepEqual(s.config.geometry.nodes,s.optimiser.nodes);
  assert(await page.locator('#optimise').isEnabled());assert(await page.locator('#play').isEnabled());
 });
 await check('Resolution checks compare three meshes and physical event locations',async()=>{
  await page.locator('#refine').click();
  await page.waitForFunction(()=>{const s=window.BrachistoLab.getState();return!s.refining&&s.refinement&&s.refinement.kind==='three-resolution'},null,{timeout:60000});
  let r=(await state()).refinement;assert.equal(r.rows.length,3);assert(r.rows.every(q=>q.times.length===3&&q.statusStable));
  await preset('contact');await page.locator('#refine').click();
  await page.waitForFunction(()=>{const s=window.BrachistoLab.getState();return!s.refining&&s.refinement&&s.refinement.kind==='three-resolution'},null,{timeout:60000});
  r=(await state()).refinement;const detached=r.rows.find(q=>q.statuses.includes('detached'));assert(detached);
  assert(detached.outcomes.every(q=>q.kind==='event'&&q.status==='detached'&&Number.isFinite(q.time)&&Number.isFinite(q.x)&&Number.isFinite(q.y)));
  assert(Number.isFinite(detached.timeDifference)&&Number.isFinite(detached.positionDifference));
  assert(Math.abs(detached.timeDifference-Math.abs(detached.outcomes[1].time-detached.outcomes[2].time))<1e-12);
  assert((await page.locator('#refinementResult').textContent()).includes('Δposition'));
 });
 await check('Saved JSON round trips; malformed imports do not mutate current work',async()=>{
  const original=await config(),text=await download('#exportConfig','experiment.json');assert.deepEqual(JSON.parse(text),original);
  await preset('variable');await page.locator('#configFile').setInputFiles({name:'roundtrip.json',mimeType:'application/json',buffer:Buffer.from(text)});
  await page.waitForFunction(expected=>JSON.stringify(window.BrachistoLab.getConfig())===expected,JSON.stringify(original));
  await page.locator('#configFile').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"schema":"unknown"}')});
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('not loaded'));assert.deepEqual(await config(),original);
  const oversized=Object.assign({},original,{geometry:Object.assign({},original.geometry,{nodes:Array(66).fill({x:1,y:1})})});
  assert(await page.evaluate(data=>{try{window.BrachistoLab.loadConfig(data);return false}catch(_){return true}},oversized));assert.deepEqual(await config(),original);
 });
 await check('Trajectory export carries samples, exact event metadata and configuration',async()=>{
  const csv=await download('#exportTrajectories','trajectories.csv');
  assert(csv.startsWith('track_id,track_name,model_status'));assert(csv.includes('asymptotic,event_type,event_time_s'));assert(csv.includes('configuration_json_first_row'));
  assert(csv.split(/\r?\n/).length>100);assert(!csv.includes('NaN'));
 });
 await check('Sweeps retain failed runs and export statuses for fixed geometry',async()=>{
  await preset('classic');await page.locator('#sweepParameter').selectOption('friction');
  await number('#sweepFrom',0);await number('#sweepTo',.9);await number('#sweepCount',7);await page.locator('#runSweep').click();
  await page.waitForFunction(()=>{const s=window.BrachistoLab.getState();return!s.sweeping&&s.sweep&&s.sweep.done},null,{timeout:60000});
  const s=(await state()).sweep;assert.equal(s.rows.length,7);assert(s.rows.every(r=>r.results.length===3));assert(s.rows.some(r=>r.results.some(t=>!t.feasible)));
  const csv=await download('#exportSweep','sweep.csv');assert(csv.startsWith('parameter,parameter_value,track_id,status'));assert(csv.includes('stalled'));
  report.sweep={rows:s.rows.length,failedRuns:s.rows.flatMap(r=>r.results).filter(r=>!r.feasible).length};
 });
 await check('Guide and responsive desktop/mobile layouts remain usable',async()=>{
  await page.locator('#helpToggle').click();assert(await page.locator('#guide').isVisible());await page.locator('#closeGuide').click();assert.equal(await page.locator('#guide').isVisible(),false);
  await preset('classic');await page.evaluate(()=>{window.scrollTo(0,0);const controls=document.querySelector('.controls');controls.scrollTop=0;controls.querySelectorAll('.table-scroll').forEach(t=>{t.scrollTop=0})});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.screenshot({path:path.join(out,prefix+'-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.documentElement.clientWidth===390);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert(await page.locator('#play').isEnabled());
  const positions=await page.evaluate(()=>({arena:document.querySelector('.arena-panel').getBoundingClientRect().top,controls:document.querySelector('.controls').getBoundingClientRect().top,optimiser:document.querySelector('.optimise-panel').getBoundingClientRect().top}));
  assert(positions.arena<positions.controls&&positions.controls<positions.optimiser);
  await page.screenshot({path:path.join(out,prefix+'-mobile.png'),fullPage:true});await page.setViewportSize({width:1600,height:1100});
 });
 await check('Single-file build works with network disabled and identical mechanics',async()=>{
  const expected=(await state()).tracks.map(t=>({id:t.id,time:t.time,status:t.status}));
  await context.setOffline(true);await page.goto(pathToFileURL(path.join(root,'dist/brachistochrone-lab-offline.html')).href);
  await page.waitForFunction(()=>window.BrachistoLab&&window.BrachistoLab.getState().tracks.length===3);
  assert.deepEqual((await state()).tracks.map(t=>({id:t.id,time:t.time,status:t.status})),expected);
  await page.locator('#play').click();await page.waitForFunction(()=>window.BrachistoLab.getState().elapsed>.02);await page.locator('#play').click();
  await number('#nodeTable input[data-node="3"][data-axis="y"]',2.1);assert.equal((await config()).geometry.nodes[3].y,2.1);
 });
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.networkRequests,[]);report.status='PASS';
}catch(e){
 report.status='FAIL';report.error=e.stack||String(e);process.exitCode=1;
 if(page)try{await page.screenshot({path:path.join(out,prefix+'-failure.png'),fullPage:true});report.lastState=await state()}catch(_){}
 console.error(report.error);
}finally{
 fs.writeFileSync(path.join(out,prefix+'.json'),JSON.stringify(report,null,2)+'\n');
 if(browser)await browser.close();
 console.log(JSON.stringify({status:report.status,browser:name,version:report.version,platform:report.platform,checks:report.checks.length,pageErrors:report.pageErrors.length,networkRequests:report.networkRequests.length},null,2));
}
})();
