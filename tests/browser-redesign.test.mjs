// Browser integration test: all cloud reads and writes intercepted; never touches live Firebase.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createOpenEngine} from '../site/open-core.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const req=createRequire(import.meta.url);
const {chromium}=req(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=createOpenEngine(JSON.parse(readFileSync(path.join(root,'data/initial.json'),'utf8')));
let state=engine.initial(),version=1,offline=false,conflict=true,updates=0,projectorWrites=0;
const notes=new Map(),draws=new Map(),errors=[],history=new Map();
for(let i=0;i<12;i++){const id='legacy-'+i;history.set(id,{id,name:engine.names[i%engine.names.length],zone:'ruby',zoneLabel:'第一區',prize:500,createdAt:new Date(2026,0,i+1).toISOString(),product:'歷史商品 '+i,handReceipt:100+i,bonusAmount:10+i});state.remainingStock.ruby['500']--;}
const server=createServer((request,response)=>{
 let url=new URL(request.url,'http://localhost'),file=path.join(root,decodeURIComponent(url.pathname));
 if(url.pathname.endsWith('/'))file=path.join(file,'index.html');
 try{let ext=path.extname(file);response.writeHead(200,{'Content-Type':({'.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8'})[ext]||'text/plain'});response.end(readFileSync(file));}catch{response.writeHead(404);response.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
async function context(viewport,role){
 const c=await browser.newContext({viewport});
 await c.route('**/red-envelope-lucky-draw-2026-default-rtdb.asia-southeast1.firebasedatabase.app/**',async route=>{
  const req=route.request(),method=req.method(),pathname=new URL(req.url()).pathname;
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,OPTIONS','Access-Control-Allow-Headers':'content-type,if-match,x-firebase-etag','Access-Control-Expose-Headers':'ETag','ETag':'"v'+version+'"','Content-Type':'application/json'};
  const send=(status,body)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if(method==='OPTIONS')return send(200,{});
  if(offline)return send(503,{error:'offline'});
  if(method==='PUT'&&role==='projection')projectorWrites++;
  if(pathname==='/liveState.json'){
   if(method==='GET')return send(200,state);
   if(method==='PUT'){
    if(conflict){conflict=false;version++;return send(412,state);}
    if(req.headers()['if-match']!=='"v'+version+'"')return send(412,state);
    state=req.postDataJSON();version++;updates++;return send(200,state);
   }
  }
  if(method==='GET'&&pathname==='/publicDrawHistory.json')return send(200,Object.fromEntries(history));
  const match=pathname.match(/^\/(protectedSubmissions|protectedDraws|publicDrawHistory)\/([^/]+)\.json$/);
  if(match&&method==='PUT'){
   const map=match[1]==='protectedSubmissions'?notes:match[1]==='protectedDraws'?draws:history;const entry=req.postDataJSON();
   if(map.has(entry.id)&&JSON.stringify(map.get(entry.id))!==JSON.stringify(entry))return send(401,{error:'immutable'});
   map.set(entry.id,entry);return send(200,entry);
  }
  return send(401,{error:'denied'});
 });
 const page=await c.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message)});page.on('console',m=>{if(m.type()==='error')console.error('CONSOLE',m.text())});page.on('requestfailed',r=>console.error('REQUEST FAILED',r.url(),r.failure()));return page;
}
const wait=async(fn,description)=>{for(let i=0;i<80;i++){if(await fn())return;await new Promise(r=>setTimeout(r,150));}throw Error('Timed out: '+description);};
try{
 const desk=await context({width:1440,height:900},'control'),phone=await context({width:390,height:844},'control'),screen=await context({width:1600,height:900},'projection');
 await Promise.all([desk.goto(base+'/control/'),phone.goto(base+'/control/'),screen.goto(base+'/projection/')]);
 await wait(async()=>await phone.locator('[data-name]').count()===16,'16 names').catch(async e=>{console.error('control status',await phone.locator('body').innerText());throw e});
 await wait(async()=>await screen.locator('#connection').textContent()==='已同步','projector connected');
 for(const [page,list] of [[desk,'#history'],[phone,'#history'],[screen,'#records']]){await wait(async()=>await page.locator(list+' .entry').count()===12,'all 12 archived records');assert.match(await page.locator('#historyCount').textContent(),/12/);}
 await desk.locator('#historyFilter').selectOption(engine.names[0]);assert.equal(await desk.locator('#history .entry').count(),1);await desk.locator('#historyFilter').selectOption('');
 assert.equal(await desk.locator('[data-name]').count(),16);
 await desk.locator('[data-name]').nth(1).click();
 await phone.locator('[data-name="經理"]').click();
 await phone.locator('[data-zone="ruby"]').click();
 assert.equal(await desk.locator('[data-name].selected').textContent(),engine.names[1],'selection independent by device');
 await phone.locator('[name=product]').fill('模擬基金');
 await phone.locator('[name=handReceipt]').fill('12,345');
 await phone.locator('[name=bonusAmount]').fill('1,234');
 await phone.locator('#enqueueButton').dblclick({force:true});
 await wait(()=>state.queue?.length===1,'queued once after version conflict');
 assert.equal(state.queue[0].name,'經理');assert.equal(notes.size,1);assert.equal([...notes.values()][0].handReceipt,12345);assert.equal(state.queue[0].product,'模擬基金');assert.equal(state.queue[0].handReceipt,12345);assert.equal(state.queue[0].bonusAmount,1234);
 await wait(async()=>await screen.locator('#queueCount').textContent()==='1','cross device queue');
 for(const page of [desk,phone,screen])await wait(async()=> (await page.locator('#queue').textContent()).includes('模擬基金')&&(await page.locator('#queue').textContent()).includes('12,345')&&(await page.locator('#queue').textContent()).includes('1,234'),'queue notes on all screens');
 await wait(async()=>await desk.locator('#drawButton').isEnabled(),'draw available');
 const stockBefore=Object.values(state.remainingStock.ruby).reduce((a,b)=>a+b,0);
 await desk.locator('#drawButton').click();
 await wait(()=>state.records?.length===1,'draw complete');
 assert.equal(Object.values(state.remainingStock.ruby).reduce((a,b)=>a+b,0),stockBefore-1);
 await wait(()=>draws.size===1&&history.size===13,'archive saved');
 for(const [page,list] of [[desk,'#history'],[phone,'#history'],[screen,'#records']])await wait(async()=>await page.locator(list+' .entry').count()===13,'new record appended without losing old records');
 await wait(async()=>await screen.locator('#stage .result-amount').count()===1,'projection reveal');
 assert.equal(state.records[0].name,'經理');assert.equal(state.records[0].product,'模擬基金');assert.equal(state.records[0].handReceipt,12345);assert.equal(state.records[0].bonusAmount,1234);
 for(const [page,hero,history] of [[desk,'#ready','#history'],[phone,'#ready','#history'],[screen,'#stage','#records']])for(const selector of [hero,history])await wait(async()=>{const t=await page.locator(selector).textContent();return ['模擬基金','12,345','1,234'].every(v=>t.includes(v));},'all note fields in '+selector);
 assert.equal(projectorWrites,0);
 for(const page of [desk,phone,screen]){
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow');
 }
 const output=process.env.TEST_SCREENSHOTS;
 if(output){mkdirSync(output,{recursive:true});await desk.screenshot({path:path.join(output,'control-desktop.png'),fullPage:true});await phone.screenshot({path:path.join(output,'control-mobile.png'),fullPage:true});await screen.screenshot({path:path.join(output,'projection.png'),fullPage:true});}
 offline=true;
 await wait(async()=>await phone.locator('#connection').textContent()==='連線中斷','offline status');
 assert.equal(await phone.locator('#enqueueButton').isDisabled(),true);assert.equal(await phone.locator('#drawButton').isDisabled(),true);assert.equal(await desk.locator('#resetButton').isDisabled(),true);
 const writesBefore=updates;await new Promise(r=>setTimeout(r,1300));assert.equal(updates,writesBefore);
 offline=false;await wait(async()=>await phone.locator('#connection').textContent()==='已同步','reconnection');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browserTest:'PASS',mobileDesktopProjection:true,participants:16,fullHistory:history.size,queuedOnce:true,concurrencyRetry:true,stockDeductedOnce:true,archive:true,offlineGuard:true,reconnect:true,projectionWrites:projectorWrites,horizontalOverflow:false,errors},null,2));
}finally{await browser.close();server.close();}
