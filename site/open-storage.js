import {createOpenEngine} from './open-core.js?v=5';
import {publicRecord,combineHistory,expectedHistory,hasDetails} from './open-history.js?v=5';
const ROOT='https://red-envelope-lucky-draw-2026-default-rtdb.asia-southeast1.firebasedatabase.app';
const LIVE=ROOT+'/liveState.json',HISTORY=ROOT+'/publicDrawHistory.json';
const publicHistory=new Map();
let historyLoaded=false,historyError='',historyReading=false,historyVersion=0;
const listeners=new Set(),archived=new Set();
let engine=null,live=null,loading=null,connecting=false,mutating=false,archiving=false,readOnly=false,lastError='',archivePending=false,archiveError='',lastSuccess=0,pendingEnqueue=null,generation=0;
const emit=()=>listeners.forEach(fn=>{try{fn();}catch(e){console.error(e);}});
const request=(url,init={})=>fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000),...init});
const fail=e=>{lastError=e?.message||String(e);emit();};
const requireOK=(r,label)=>{if(!r.ok)throw Error(label+'（HTTP '+r.status+'）');};
const valid=s=>s&&typeof s.revision==='string'&&s.activity&&s.remainingStock&&Array.isArray(s.names);
function accept(s){
 if(!valid(s))throw Error('雲端資料格式異常，已停止操作');
 live=s;lastError='';lastSuccess=Date.now();emit();
}
export const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
export const connectionStatus=()=>({ready:!!live&&!lastError&&Date.now()-lastSuccess<12000,error:lastError||((live&&Date.now()-lastSuccess>=12000)?'連線逾時':''),connecting,archivePending,archiveError});
export function snapshot(){
 if(!engine||!live)return null;
 const d=engine.view(live),history=combineHistory(Object.fromEntries(publicHistory),d.records);
 return {...d,history,historyExpected:expectedHistory(d),historyLoaded,historyError,historyVersion};
}
function rememberPublic(r){if(!r?.id||publicHistory.has(r.id))return;publicHistory.set(r.id,publicRecord(r));historyVersion++;}
async function readHistory(){
 if(historyReading)return;historyReading=true;
 try{const r=await request(HISTORY);requireOK(r,'完整歷史同步失敗');const data=await r.json();
  for(const entry of Object.values(data||{}))rememberPublic(entry);
  const changed=!historyLoaded||historyError;historyLoaded=true;historyError='';if(changed)historyVersion++;emit();
 }catch(e){if(historyError!==e.message){historyError=e.message;historyVersion++;emit();}}
 finally{historyReading=false;}
}
async function readLive(){
 if(connecting||mutating)return;
 connecting=true;const started=generation;
 try{
  const r=await request(LIVE);requireOK(r,'同步失敗');
  const next=await r.json();
  if(!mutating&&started===generation)accept(next);
 }catch(e){if(!mutating&&started===generation)fail(e);}
 finally{connecting=false;}
 if(!readOnly&&connectionStatus().ready&&!mutating)void syncArchives();
}
export async function boot(options={}){
 if(loading)return loading;
 readOnly=!!options.readOnly;
 loading=(async()=>{
  const response=await request(new URL('../data/initial.json?v=5',import.meta.url));requireOK(response,'名單載入失敗');
  engine=createOpenEngine(await response.json());await readHistory();await readLive();
  setInterval(()=>void readLive(),1200);setInterval(()=>void readHistory(),12000);
 })();
 return loading;
}
async function conditionalUpdate(action,payload){
 for(let attempt=0;attempt<8;attempt++){
  const get=await request(LIVE,{headers:{'X-Firebase-ETag':'true'}});
  requireOK(get,'取得抽獎資料失敗');
  const etag=get.headers.get('ETag');if(!etag)throw Error('資料庫未提供交易鎖，已停止操作');
  const current=await get.json();if(!valid(current))throw Error('雲端資料異常');
  const currentView=engine.view(current);
  if(action==='enqueue'&&[...currentView.queue,...currentView.records].some(r=>r?.id===payload.id)){accept(current);return currentView;}
  if(action==='draw')await archiveRecords(currentView.records);
  const modified=engine.apply(current,action,payload);
  const put=await request(LIVE,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify(modified)});
  if(put.status===412)continue;
  requireOK(put,'雲端存檔失敗');accept(await put.json());return engine.view(live);
 }
 throw Error('其他裝置正在操作，請重試');
}
const OLD_OUTBOX='red-envelope-private-draw-outbox-v1';
function oldOutbox(){try{return JSON.parse(localStorage.getItem(OLD_OUTBOX)||'[]');}catch{return [];}}
function clearOld(id){try{const remaining=oldOutbox().filter(r=>r?.id!==id);if(remaining.length)localStorage.setItem(OLD_OUTBOX,JSON.stringify(remaining));else localStorage.removeItem(OLD_OUTBOX);}catch{}}
function cleanRecord(r){return {id:r.id,name:r.name,zone:r.zone,zoneLabel:r.zoneLabel,prize:Number(r.prize),createdAt:r.createdAt};}
async function archiveRecords(records){
 for(const record of records.filter(r=>r?.id&&!archived.has(r.id))){
  const r=cleanRecord(record),full=publicRecord(record);
  if(publicHistory.has(r.id)){archived.add(r.id);clearOld(r.id);continue;}
  const res=await request(ROOT+'/protectedDraws/'+encodeURIComponent(r.id)+'.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(r)});
  requireOK(res,'開獎紀錄補存失敗');
  if(!hasDetails(full))throw Error('歷史明細不完整，請重新整理後重試');
  const saved=await request(ROOT+'/publicDrawHistory/'+encodeURIComponent(r.id)+'.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(full)});
  requireOK(saved,'完整歷史補存失敗');rememberPublic(full);archived.add(r.id);clearOld(r.id);
 }
}
async function syncArchives(){
 if(readOnly||!live||archiving||!connectionStatus().ready)return;
 const records=[...oldOutbox(),...engine.view(live).records].filter(r=>r?.id&&!archived.has(r.id));
 const unique=[...new Map(records.map(r=>[r.id,r])).values()];
 if(!unique.length){archivePending=false;archiveError='';emit();return;}
 archivePending=true;archiving=true;emit();
 try{
  await archiveRecords(unique);
  archivePending=false;archiveError='';
 }catch(e){archiveError=e.message;archivePending=true;}
 finally{archiving=false;emit();}
}
function validateNote(payload){
 const product=String(payload.product||'').trim(),handReceipt=Number(payload.handReceipt||0),bonusAmount=Number(payload.bonusAmount||0);
 if(!product||product.length>80||!Number.isFinite(handReceipt)||!Number.isFinite(bonusAmount)||[handReceipt,bonusAmount].some(n=>n<0||n>10000000000))throw Error('請確認商品及金額');
 return {name:payload.name,zone:payload.zone,product,handReceipt,bonusAmount};
}
async function enqueue(payload){
 const details=validateNote(payload);
 // Validate against the current cloud view before storing a private submission.
 const signature=JSON.stringify(details);
 if(!pendingEnqueue||pendingEnqueue.signature!==signature){
  engine.apply(live,'enqueue',{...details,id:'validation-only'});
  pendingEnqueue={signature,body:{id:crypto.randomUUID(),...details,createdAt:new Date().toISOString()}};
 }
 const body=pendingEnqueue.body;
 const res=await request(ROOT+'/protectedSubmissions/'+encodeURIComponent(body.id)+'.json',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 requireOK(res,'內部明細存檔失敗');
 const result=await conditionalUpdate('enqueue',{id:body.id,name:body.name,zone:body.zone,product:body.product,handReceipt:body.handReceipt,bonusAmount:body.bonusAmount});
 pendingEnqueue=null;return result;
}
export async function change(action,payload={}){
 if(readOnly||!engine||!connectionStatus().ready)throw Error('尚未連線，無法操作');
 if(mutating)throw Error('正在處理，請勿重複操作');
 if(action==='draw'&&(archivePending||archiving))throw Error('上一筆紀錄尚待補存');
 mutating=true;generation++;
 try{
  if(action==='enqueue')return await enqueue(payload);
  if(action==='draw'){
   const result=await conditionalUpdate(action,payload);
   archivePending=true;emit();return result;
  }
  return await conditionalUpdate(action,payload);
 }catch(e){
  if(/HTTP|fetch|network|timeout|abort|連線|交易鎖/i.test(e.message||''))fail(e);
  throw e;
 }finally{mutating=false;void syncArchives();}
}
export function exportBackup(){
 if(!connectionStatus().ready)throw Error('尚未連線');
 const d=snapshot();if(!d.historyLoaded||d.history.length!==d.historyExpected)throw Error('完整歷史尚未同步，請稍候再匯出');
 const blob=new Blob([JSON.stringify({format:'red-envelope-public-control-v2',exportedAt:new Date().toISOString(),state:live,records:d.history},null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='red-envelope-history-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money=n=>Number(n||0).toLocaleString('zh-TW');
export const formatted=s=>s?new Date(s).toLocaleString('zh-TW'):'';
export const shortTime=s=>s?new Date(s).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';

// Keep missing legacy fields distinct from a genuine zero amount.
export function noteMarkup(entry,hero=false){
 const values=[['商品',(typeof entry?.product==='string'?entry.product.trim():'')||'—'],['手收',typeof entry?.handReceipt==='number'?entry.handReceipt.toLocaleString('zh-TW',{maximumFractionDigits:10}):'—'],['獎金',typeof entry?.bonusAmount==='number'?entry.bonusAmount.toLocaleString('zh-TW',{maximumFractionDigits:10}):'—']];
 return '<div class="note-values '+(hero?'note-hero':'note-compact')+'">'+values.map(([label,value])=>'<div><span>'+label+'</span><strong>'+safe(value)+'</strong></div>').join('')+'</div>';
}
