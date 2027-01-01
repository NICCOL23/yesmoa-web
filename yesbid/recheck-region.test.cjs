const {test}=require('node:test'),assert=require('node:assert/strict');const {collect,merge}=require('./purchase-collector.cjs');const {enrichRegions}=require('./institution-regions.cjs');
const now=Date.parse('2026-12-24T12:00:00+09:00');
test('every active purchase ID is rechecked including a renamed cancellation after the first twenty',async()=>{const raw=Array.from({length:27},(_,i)=>({bidNtceNo:'RTEST'+i,bidNtceOrd:'000',bidNtceNm:'컴퓨터 구매',ntceInsttNm:'기관',bidNtceDt:'2026-12-24 10:00',bidClseDt:'2026-12-30 17:00',bidNtceDtlUrl:'https://www.g2b.go.kr/link/'+i}));const previous={notices:merge({notices:[]},raw,now)};const seen=[];const call=async(url,p)=>{if(!url.endsWith('/getBidPblancListInfoThng02'))return {rows:[],total:0};seen.push(p.bidNtceNo);const i=raw.findIndex(x=>x.bidNtceNo===p.bidNtceNo);return {rows:[{...raw[i],...(i===26?{bidNtceOrd:'001',bidNtceNm:'취소',ntceKindNm:'취소공고'}:{})}],total:1}};const result=await collect('test',previous,now,{call});assert.equal(seen.length,27);assert.equal(result.recheckedCount,27);assert.equal(result.notices.length,26);assert(!result.notices.some(n=>n.number==='RTEST26'))});
test('official institution code match enriches and caches location',async()=>{const rows=[{institutionCode:'X',organization:'지역명없는기관'}],cache={};let calls=0;const call=async()=>{calls++;return {rows:[{dminsttCd:'X',adrs:'부산광역시 연제구'}],total:1}};await enrichRegions(rows,call,cache,now);assert.equal(rows[0].region,'부산');assert.equal(rows[0].regionBasis,'institution-address');await enrichRegions([{institutionCode:'X'}],call,cache,now+60000);assert.equal(calls,1)});
test('missing permission or wrong institution never fabricates a region',async()=>{const rows=[{institutionCode:'X'},{institutionCode:'Y'}];let calls=0;await enrichRegions(rows,async()=>{calls++;throw Error('API response code 30')},{},now);assert.equal(calls,1);assert(rows.every(n=>!n.region));await enrichRegions(rows,async()=>({rows:[{dminsttCd:'wrong',adrs:'서울특별시 종로구'}],total:1}),{},now);assert(rows.every(n=>!n.region))});
test('institution lookup supplies annual change bounds and skips deleted institutions',async()=>{
 let params;const rows=[{institutionCode:'X'}];
 await enrichRegions(rows,async(url,p)=>{params=p;return {rows:[{dminsttCd:'X',adrs:'부산광역시 연제구',dltYn:'Y'}],total:1}},{},now,1);
 assert.equal(params.inqryDiv,2);assert.equal(params.dminsttCd,'X');assert.equal(params.inqryBgnDt,'202601010000');assert.equal(params.inqryEndDt,'202612241200');assert(!rows[0].region);
});

test('empty annual windows resume for unique institutions across scheduled runs',async()=>{
 const cache={},seen=[];
 const call=async(url,p)=>{seen.push(p);return {rows:p.dminsttCd==='X'&&p.inqryBgnDt==='202501010000'?[{dminsttCd:'X',adrs:'부산광역시 영도구',dltYn:'N'}]:[],total:0}};
 const a=[{institutionCode:'X'},{institutionCode:'X'},{institutionCode:'Y'}];
 const first=await enrichRegions(a,call,cache,now,2);
 assert.equal(first.status,'pending');assert.equal(seen.length,2);assert.equal(cache.X.scan.year,2025);assert.equal(cache.Y.scan.year,2025);
 const second=await enrichRegions(a,call,cache,now+60000,2);
 assert.equal(second.verified,2);assert.equal(a[0].region,'부산');assert.equal(a[1].region,'부산');assert(!a[2].region);
 assert.equal(seen[2].inqryBgnDt,'202501010000');assert.equal(seen[2].inqryEndDt,'202512312359');
});

test('lookup budget and provider errors keep previously verified addresses',async()=>{
 const cache={X:{region:'부산',address:'부산광역시 연제구',checkedAt:now-8*86400000}},rows=[{institutionCode:'X'}];
 const result=await enrichRegions(rows,async()=>{throw Error('API response code 07')},cache,now);
 assert.equal(result.errorCode,'QUERY_RANGE_ERROR');assert.equal(rows[0].region,'부산');assert.equal(cache.X.address,'부산광역시 연제구');
 let calls=0;const call=async()=>{calls++;return {rows:[],total:0}};call.remaining=()=>0;
 const budget=await enrichRegions([{institutionCode:'Y'}],call,cache,now);
 assert.equal(budget.status,'pending');assert.equal(calls,0);
});
