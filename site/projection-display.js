import {boot,snapshot,subscribe,safe,money,connectionStatus,noteMarkup,formatted} from './open-storage.js?v=5';
const el=id=>document.getElementById(id);
const zones=['ruby','gold','jade','bonus'];
let lastKey='';
function refresh(){
 const d=snapshot(),status=connectionStatus();
 const drawing=d?.activity.phase==='drawing'&&Date.now()<Number(d.activity.animationUntil);
 const key=JSON.stringify([d?.revision,d?.historyVersion,status.ready,status.error,drawing]);if(key===lastKey)return;lastKey=key;
 el('connection').textContent=status.error?'連線中斷':status.ready?'已同步':'連線中';el('connection').className='status '+(status.error?'bad':status.ready?'ok':'');
 if(!d)return;
 el('queueCount').textContent=d.queue.length;
 el('queue').innerHTML=d.queue.length?d.queue.map((q,i)=>'<div class="entry"><span class="muted">'+(i+1)+'</span><div><strong>'+safe(q.name)+'</strong><small>'+safe(q.zoneLabel)+'</small>'+noteMarkup(q)+'</div></div>').join(''):'<p class="empty">尚無待抽</p>';
 el('prizes').innerHTML=zones.map(z=>'<div class="stock-card"><div class="stock-row"><span>'+safe(d.prizeZones[z].label)+'</span><strong>'+d.remaining[z].reduce((n,p)=>n+p.count,0)+' <small>包</small></strong></div><div class="denoms">'+d.remaining[z].map(p=>'<span>$'+money(p.amount)+' × '+p.count+'</span>').join('')+'</div></div>').join('');
 el('historyCount').textContent=d.history.length+' 筆';
 el('historyStatus').textContent=d.historyError?'完整歷史同步失敗':!d.historyLoaded?'歷史載入中…':d.history.length!==d.historyExpected?'紀錄待核對（'+d.history.length+'/'+d.historyExpected+'）':'';
 el('records').innerHTML=d.history.length?d.history.map(r=>'<div class="entry"><div><strong>'+safe(r.name)+'</strong><small>'+safe(r.zoneLabel)+' · '+safe(formatted(r.createdAt))+'</small>'+noteMarkup(r)+'</div><span class="amount">'+(drawing&&r.id===d.activity.result?.id?'…':'$'+money(r.prize))+'</span></div>').join(''):'<p class="empty">尚無紀錄</p>';
 const r=d.activity.result;el('stage').className='stage-content '+(r&&!drawing?'revealed':'');
 el('stage').innerHTML=r?'<span class="result-zone">'+safe(r.zoneLabel)+'</span><h2>'+safe(r.name)+'</h2>'+(drawing?'<span class="balloon" aria-label="開獎中"></span>':'<div class="result-amount">NT$ '+money(r.prize)+'</div>')+noteMarkup(r,true):'<span class="seal">福</span><h2>等待開獎</h2>';
}
el('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){console.warn(e);}});
if(!document.documentElement.requestFullscreen)el('fullscreen').hidden=true;
try{subscribe(refresh);await boot({readOnly:true});refresh();setInterval(refresh,250);}catch(e){el('connection').textContent='載入失敗';el('connection').className='status bad';}
