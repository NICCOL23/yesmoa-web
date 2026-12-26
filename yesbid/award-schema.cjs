'use strict';
function monthStart(now){const d=new Date(now+32400000),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-1);d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.getTime()-32400000}
function inMonth(c,now){const n=Date.parse(c.openedAt);return Number.isFinite(n)&&n>=monthStart(now)&&n<=now}
const cpu=/^(?:I[3579]-\d{4,5}[A-Z]{0,2}|G\d{4})$/;
function specValid(kind,spec){return kind==='cpu'?typeof spec==='string'&&cpu.test(spec):kind==='monitor'&&Number.isFinite(spec)&&spec>=10&&spec<=100}
function positive(n,max=1e12){return Number.isFinite(n)&&n>0&&n<=max}
function validSource(s){try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='www.onbid.co.kr'&&!u.username&&!u.password&&/^\d+$/.test(u.searchParams.get('onbidPbancNo'))&&/^\d+$/.test(u.searchParams.get('pbctNo'))}catch{return false}}
function validateCase(c){
 if(!c||typeof c!=='object'||typeof c.id!=='string'||c.id.length>120||!positive(c.amount)||!Number.isSafeInteger(c.quantity)||!positive(c.quantity,1e6)||!Number.isFinite(Date.parse(c.openedAt))||!validSource(c.source)||typeof c.title!=='string'||c.title.length>1000)throw Error('Invalid award evidence');
 if(c.type==='single'){if(!specValid(c.kind||'cpu',c.spec??c.cpu))throw Error('Invalid homogeneous specification')}
 else if(c.type==='mixed'){
  if(!Array.isArray(c.items)||!c.items.length||c.items.length>500)throw Error('Missing complete mixed composition');const keys=new Set();let q=0;
  for(const r of c.items){if(!Array.isArray(r)||r.length!==4||!specValid(r[0],r[1])||!Number.isSafeInteger(r[2])||!positive(r[2],1e6)||!positive(r[3],1e8))throw Error('Invalid allocation assumption');const k=r[0]+':'+r[1];if(keys.has(k))throw Error('Duplicate allocation group');keys.add(k);q+=r[2]}
  if(q!==c.quantity)throw Error('Mixed quantity mismatch');
 }else throw Error('Invalid award evidence type');
 return c;
}
function validateFeed(feed,now=Date.now()){
 if(!feed||feed.schemaVersion!==1||!['seed','completed'].includes(feed.status)||!Array.isArray(feed.records)||feed.records.length>2000||!Number.isFinite(Date.parse(feed.checkedAt))||Date.parse(feed.checkedAt)>now+300000)throw Error('Invalid award feed');
 const ids=new Set();for(const c of feed.records){validateCase(c);if(ids.has(c.id))throw Error('Duplicate evidence id');ids.add(c.id)}return feed;
}
module.exports={monthStart,inMonth,specValid,validSource,validateCase,validateFeed};
