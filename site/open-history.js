// Full, append-only public draw history; recent live records bridge archive latency.
const list=x=>Array.isArray(x)?x.filter(Boolean):Object.values(x||{}).filter(Boolean);
export function publicRecord(r){
 const out={id:String(r.id),name:r.name,zone:r.zone,zoneLabel:r.zoneLabel,prize:Number(r.prize),createdAt:r.createdAt};
 if(typeof r.product==='string')out.product=r.product;
 for(const k of ['handReceipt','bonusAmount'])if(typeof r[k]==='number'&&Number.isFinite(r[k]))out[k]=r[k];
 return out;
}
export function combineHistory(archive,recent){
 const entries=new Map();
 for(const r of list(recent))if(r?.id)entries.set(r.id,publicRecord(r));
 // An already archived record is authoritative; a current result may supply optional fields.
 for(const r of list(archive))if(r?.id)entries.set(r.id,{...entries.get(r.id),...publicRecord(r)});
 return [...entries.values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id)));
}
export function expectedHistory(view){
 return Object.entries(view.prizeZones).reduce((sum,[zone,def])=>sum+def.prizes.reduce((n,p)=>n+Number(p.count)-Number(view.remainingStock[zone]?.[String(p.amount)]||0),0),0);
}
export function hasDetails(r){return typeof r.product==='string'&&Number.isFinite(r.handReceipt)&&Number.isFinite(r.bonusAmount);}
