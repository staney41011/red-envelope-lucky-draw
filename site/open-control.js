import {boot,snapshot,change,subscribe,exportBackup,safe,money,connectionStatus,noteMarkup,formatted} from './open-storage.js?v=5';
const el=id=>document.getElementById(id);
let selectedName='',selectedZone='',busy=false,lastKey='',noticeTimer,historyFilter='',historyOptions='';
const zones=['ruby','gold','jade','bonus'];
function flash(msg,error=false){const n=el('notice');n.textContent=msg;n.className='toast'+(error?' error':'');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.textContent='',5000);}
function render(force=false){
 const status=connectionStatus(),d=snapshot(),ready=status.ready&&!busy;
 const drawing=d?.activity.phase==='drawing'&&Date.now()<Number(d.activity.animationUntil);
 const key=JSON.stringify([d?.revision,d?.historyVersion,historyFilter,selectedName,selectedZone,busy,status.ready,status.error,status.archivePending,drawing]);
 if(!force&&key===lastKey)return;lastKey=key;
 const conn=el('connection');conn.textContent=status.error?'連線中斷':status.ready?(status.archivePending?'紀錄補存中':'已同步'):'連線中';conn.className='status '+(status.error?'bad':status.ready?'ok':'');conn.title=status.error||status.archiveError||'';
 if(!d){el('counts').textContent='';el('enqueueButton').disabled=true;el('drawButton').disabled=true;el('resetButton').disabled=true;el('exportButton').disabled=true;return;}
 el('counts').textContent=d.names.length+' 人';el('queueCount').textContent=d.queue.length;
 el('people').innerHTML=d.names.map(name=>'<button type="button" data-name="'+safe(name)+'" class="'+(selectedName===name?'selected':'')+'" aria-pressed="'+(selectedName===name)+'" '+(!ready?'disabled':'')+'>'+safe(name)+'</button>').join('');
 el('zones').innerHTML=zones.map(z=>{
 const total=d.remaining[z].reduce((sum,p)=>sum+p.count,0),reserved=d.queue.filter(q=>q.zone===z).length;
 const available=total-reserved;
 return '<button type="button" data-zone="'+z+'" class="'+(selectedZone===z?'selected':'')+'" aria-pressed="'+(selectedZone===z)+'" '+(!ready||available<=0?'disabled':'')+'><strong>'+safe(d.prizeZones[z].label)+'</strong><em>'+total+'</em><small>包'+(reserved?' · 待抽 '+reserved:'')+'</small></button>';
 }).join('');
 const available=selectedZone?d.remaining[selectedZone].reduce((n,p)=>n+p.count,0)-d.queue.filter(q=>q.zone===selectedZone).length:0;
 el('enqueueButton').disabled=!ready||!selectedName||!selectedZone||available<=0;
 el('drawButton').disabled=!ready||drawing||!d.queue.length||status.archivePending;
 el('drawButton').textContent=busy?'處理中…':drawing?'開獎中…':'開出下一包';
 el('resetButton').disabled=!ready||drawing;el('exportButton').disabled=!status.ready||!d.historyLoaded||d.history.length!==d.historyExpected;
 const r=d.activity.result;
 el('ready').className='draw-ready '+(r&&!drawing?'revealed':'');
 el('ready').innerHTML=r?'<span class="result-zone">'+safe(r.zoneLabel)+'</span><h2>'+safe(r.name)+'</h2>'+(drawing?'<span class="balloon" aria-label="開獎中"></span>':'<div class="result-amount">NT$ '+money(r.prize)+'</div>')+noteMarkup(r,true):'<span class="seal">福</span><h2>'+(d.queue.length?'等待開獎':'準備開獎')+'</h2>';
 el('queue').innerHTML=d.queue.length?d.queue.map((q,i)=>'<div class="entry"><span class="muted">'+(i+1)+'</span><div><strong>'+safe(q.name)+'</strong><small>'+safe(q.zoneLabel)+'</small>'+noteMarkup(q)+'</div><button type="button" data-remove="'+safe(q.id)+'" '+(!ready?'disabled':'')+'>移除</button></div>').join(''):'<p class="empty">尚無待抽</p>';
 const names=[...new Set([...d.names,...d.history.map(r=>r.name)])],options=JSON.stringify(names);
 if(options!==historyOptions){historyOptions=options;el('historyFilter').innerHTML='<option value="">全部人員</option>'+names.map(n=>'<option value="'+safe(n)+'">'+safe(n)+'</option>').join('');el('historyFilter').value=historyFilter;}
 const rows=historyFilter?d.history.filter(r=>r.name===historyFilter):d.history;
 el('historyCount').textContent=d.history.length+' 筆';
 el('historyStatus').textContent=d.historyError?'完整歷史同步失敗，正在重試':!d.historyLoaded?'歷史載入中…':d.history.length!==d.historyExpected?'歷史筆數待核對（'+d.history.length+'/'+d.historyExpected+'）':historyFilter?'符合 '+rows.length+' 筆':'';
 el('history').innerHTML=rows.length?rows.map(r=>'<div class="entry"><div><strong>'+safe(r.name)+'</strong><small>'+safe(r.zoneLabel)+' · '+safe(formatted(r.createdAt))+'</small>'+noteMarkup(r)+'</div><span class="amount">'+(drawing&&r.id===d.activity.result?.id?'開獎中':'$'+money(r.prize))+'</span></div>').join(''):'<p class="empty">尚無紀錄</p>';
}
async function run(fn){if(busy||!connectionStatus().ready)return;busy=true;render(true);try{await fn();}catch(e){flash(e.message,true);}finally{busy=false;render(true);}}
function amount(value){const s=String(value||'').trim().replace(/[,，\s]/g,'');if(!s)return 0;const n=Number(s);if(!/^\d+(\.\d+)?$/.test(s)||!Number.isFinite(n)||n<0||n>10000000000)throw Error('請輸入正確金額');return n;}
document.addEventListener('click',e=>{
 const n=e.target.closest('[data-name]'),z=e.target.closest('[data-zone]'),rm=e.target.closest('[data-remove]');
 if(busy||!connectionStatus().ready)return;
 if(n&&!n.disabled){selectedName=n.dataset.name;render(true);}
 if(z&&!z.disabled){selectedZone=z.dataset.zone;render(true);}
 if(rm&&!rm.disabled&&confirm('移除此筆待抽？'))void run(async()=>{await change('removeQueue',{id:rm.dataset.remove});flash('已移除');});
});
el('historyFilter').addEventListener('change',e=>{historyFilter=e.target.value;render(true);});
el('enqueueForm').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget;if(busy||!selectedName||!selectedZone)return;
 void run(async()=>{const details=Object.fromEntries(new FormData(form));details.product=String(details.product).trim();if(!details.product)throw Error('請輸入商品');details.handReceipt=amount(details.handReceipt);details.bonusAmount=amount(details.bonusAmount);
 await change('enqueue',{...details,name:selectedName,zone:selectedZone});selectedName='';selectedZone='';form.reset();flash('已加入待抽');});
});
el('drawButton').addEventListener('click',()=>void run(async()=>{const first=snapshot()?.queue[0];if(!first)return;await change('draw',{expectedId:first.id});flash('開獎完成');}));
el('resetButton').addEventListener('click',()=>{if(confirm('清除待抽及目前畫面？已抽出的紅包不會回復。'))void run(async()=>{await change('clearScreen');flash('已清除');});});
el('exportButton').addEventListener('click',()=>{try{exportBackup();}catch(e){flash(e.message,true);}});
try{subscribe(()=>render());await boot();render(true);setInterval(()=>render(),250);}catch(e){el('connection').textContent='載入失敗';el('connection').className='status bad';flash(e.message,true);}
