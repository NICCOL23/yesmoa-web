const {test}=require('node:test'),assert=require('node:assert/strict');
const {collect,merge}=require('./purchase-collector.cjs');
const now=Date.parse('2026-12-24T12:00:00+09:00');
const raw=i=>({bidNtceNo:'CYCLE'+i,bidNtceOrd:'000',bidNtceNm:'컴퓨터 구매',ntceInsttNm:'검증기관',bidNtceDt:'2026-12-24 10:00',bidClseDt:'2026-12-30 17:00',bidNtceDtlUrl:'https://www.g2b.go.kr/link/'+i});
test('zero detail result is withheld and a later authoritative result restores it',async()=>{
 const previous={checkedAt:'2026-12-24 11:00',notices:merge({notices:[]},[raw(1)],now)},state={};
 const missing=await collect('test',previous,now,{state,call:async()=>({rows:[],total:0})});
 assert.equal(missing.notices.length,0);assert.equal(missing.verification.unverifiedCount,1);assert.equal(state.quarantined.length,1);
 const restored=await collect('test',missing,now+60000,{state,call:async(url)=>url.endsWith('/getBidPblancListInfoThng02')?{rows:[raw(1)],total:1}:{rows:[],total:0}});
 assert.equal(restored.notices.length,1);assert.equal(state.quarantined.length,0);assert.equal(restored.notices[0].url,previous.notices[0].url);
});
test('171 active IDs resume from serialized progress within 200 calls and publish only a complete snapshot',async()=>{
 const rows=Array.from({length:171},(_,i)=>raw(i));const previous={checkedAt:'2026-12-24 11:00',notices:merge({notices:[]},rows,now)};
 let state={},calls=0;const seen=[];
 const call=async(url,p)=>{calls++;if(url.endsWith('/getBidPblancListInfoThng02')){seen.push(p.bidNtceNo);return {rows:[rows.find(r=>r.bidNtceNo===p.bidNtceNo)],total:1}}return {rows:[],total:0}};
 const first=await collect('test',previous,now,{state,call,maxCalls:200});assert(first.pending);assert.equal(first.notices,undefined);assert.equal(calls,200);assert.equal(previous.notices.length,171);
 state=JSON.parse(JSON.stringify(state));calls=0;
 const complete=await collect('test',previous,now+3600000,{state,call,maxCalls:200});
 assert(!complete.pending);assert.equal(complete.notices.length,171);assert.equal(complete.recheckedCount,171);assert.equal(calls,1);assert.equal(new Set(seen).size,171);assert.equal(seen.length,171);assert.equal(state.checkpoint,null);
});
test('multi-page search resumes without refetching completed pages',async()=>{
 const state={},pages=[];const call=async(url,p)=>{if(url.endsWith('/getBidPblancListInfoThngPPSSrch02')&&p.bidNtceNm==='컴퓨터'){pages.push(p.pageNo);return {rows:p.pageNo===1?Array.from({length:100},(_,i)=>raw(i)):[raw(100)],total:101}}return {rows:[],total:0}};
 assert((await collect('test',{notices:[]},now,{state,call,maxCalls:1})).pending);
 const done=await collect('test',{notices:[]},now+60000,{state,call,maxCalls:200});assert.deepEqual(pages,[1,2]);assert.equal(done.notices.length,101);
});
test('region denial stays separate from a completed purchase collection',async()=>{
 const n={...raw(1),dminsttCd:'X'},previous={notices:merge({notices:[]},[n],now)};
 const result=await collect('test',previous,now,{regionCache:{},call:async(url)=>url.endsWith('/getBidPblancListInfoThng02')?{rows:[n],total:1}:{rows:[],total:0},regionCall:async()=>{throw Error('API HTTP 403 (SERVICE_KEY_IS_NOT_REGISTERED_ERROR)')}});
 assert.equal(result.collection.status,'completed');assert.equal(result.location.status,'blocked');assert.equal(result.location.errorCode,'SERVICE_KEY_IS_NOT_REGISTERED_ERROR');assert.equal(result.location.total,1);assert.equal(result.location.verified,0);assert.equal(result.notices.length,1);
});
test('a deadline passing between batches does not restart completed queries',async()=>{
 const rows=[{...raw(1),bidClseDt:'2026-12-24 12:30'},raw(2)],previous={checkedAt:'2026-12-24 11:00',notices:merge({notices:[]},rows,now)},state={};let calls=0;
 const call=async(url,p)=>{calls++;return url.endsWith('/getBidPblancListInfoThng02')?{rows:[rows.find(r=>r.bidNtceNo===p.bidNtceNo)],total:1}:{rows:[],total:0}};
 assert((await collect('test',previous,now,{state,call,maxCalls:31})).pending);calls=0;
 const done=await collect('test',previous,now+3600000,{state,call,maxCalls:200});assert.equal(calls,1);assert.deepEqual(done.notices.map(n=>n.number),['CYCLE2']);
});
test('temporary network failure retains completed detail checks for retry',async()=>{
 const rows=[raw(1),raw(2)],previous={notices:merge({notices:[]},rows,now)},state={};
 const first=async(url,p)=>{if(!url.endsWith('/getBidPblancListInfoThng02'))return {rows:[],total:0};if(p.bidNtceNo==='CYCLE2')throw Error('API network failure');return {rows:[rows[0]],total:1}};
 await assert.rejects(collect('test',previous,now,{state,call:first}),/network failure/);assert.equal(state.checkpoint.detailIndex,1);
 let calls=0;const done=await collect('test',previous,now+60000,{state,call:async()=>{calls++;return {rows:[rows[1]],total:1}}});assert.equal(calls,1);assert.equal(done.notices.length,2);
});

