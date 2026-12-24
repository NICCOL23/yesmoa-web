import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from './app.mjs';
import { PASS } from './policy.mjs';
const t=Date.parse('2026-12-24T18:00:00+09:00'),id='d47bf86e-180a-4dfb-9acf-689eec64fd09';
const n={id,title:'컴퓨터 매각',organization:'부산 기관',items:'비공개 상세정보',url:'https://www.onbid.co.kr/private-original',publishedAt:'2026-12-24',deadline:'2027-01-10 18:00',cancelled:false,disposition:'sale',categories:['pc']};
let tick=t,session=null,grant=null,providerDown=false;
const app=createService({db:{async notices(){return Array.from({length:27},(_,i)=>({...n,id:String(i)}));},async notice(key){return key===id?n:null;},async replaceFeed(){}},auth:{async session(){return session;},async handle(){return new Response(null,{status:302,headers:{Location:'https://yesmoabid.cafe24.com/member/login.html'}});}},async verifyPurchase(){if(providerDown)throw Error('offline');return grant;},ingestToken:'test-ingest-token',publicOrigin:'https://yesmoabid.cafe24.com',now:()=>tick});
const req=(path,options)=>new Request('https://access.example'+path,options);
test('public listing exposes no detail fields and pages contain 10, 10 and 7 rows',async()=>{
  for(const [page,size] of [[1,10],[2,10],[3,7]]) {const r=await app(req('/api/notices?page='+page)),body=await r.json();assert.equal(body.page,page);assert.equal(body.notices.length,size);assert.deepEqual(Object.keys(body.notices[0]),['id','title','publishedAt','deadline']);assert(!JSON.stringify(body).includes('private-original'));}
});
test('direct detail API and original link require both current login and payment; expiration and refund deny immediately',async()=>{
  session=null;grant={startsAt:t,expiresAt:t+PASS.milliseconds};
  assert.equal((await app(req('/api/notices/'+id))).status,401);
  assert(!(await (await app(req('/notice/'+id+'/original'))).text()).includes('private-original'));
  session={subject:'verified-user',expiresAt:t+PASS.milliseconds+1000};grant=null;
  assert.equal((await app(req('/api/notices/'+id))).status,402);
  grant={startsAt:t,expiresAt:t+PASS.milliseconds};
  assert.equal((await app(req('/api/notices/'+id))).status,200);
  const redirect=await app(req('/notice/'+id+'/original'));assert.equal(redirect.status,302);assert.equal(redirect.headers.get('location'),n.url);assert.match(redirect.headers.get('cache-control'),/no-store/);
  grant=null;assert.equal((await app(req('/api/notices/'+id))).status,402);
  grant={startsAt:t,expiresAt:t+PASS.milliseconds};tick=grant.expiresAt;
  assert.equal((await app(req('/api/notices/'+id))).status,402);tick=t;
});
test('provider outage fails closed and browser-forged payment posts cannot grant access',async()=>{
  providerDown=true;assert.equal((await app(req('/api/notices/'+id))).status,503);providerDown=false;
  assert.equal((await app(req('/api/payment',{method:'POST',body:JSON.stringify({paid:true,days:7})}))).status,404);
  assert.equal((await app(req('/internal/feeds/onbid-sale',{method:'POST',body:JSON.stringify({confirmed:true,notices:[n]})}))).status,401);
});
