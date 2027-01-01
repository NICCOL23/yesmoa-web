'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {apiDate,responseItems,client,mergeBoard,onbid,g2b,computerItem}=require('./collector.cjs');
test('manufacturer names, audio model numbers, tablets and chemical PCB are not computer goods',()=>{
 for(const name of ['한성컴퓨터 인터랙티브화이트보드','인터엠 카세트덱 PC-9335AD','태블릿컴퓨터','태블릿PC','PCBs 함유 폐변압기','로봇청소기'])assert.equal(computerItem(name),false,name);
 for(const name of ['데스크톱컴퓨터','컴퓨터19대','삼보컴퓨터 액정모니터','폐노트북','폐회로기판 PCB','컴퓨터 부품 CPU'])assert.equal(computerItem(name),true,name);
});
test('legacy item URL and API notice URL resolve to one sale notice',()=>{
 const fields={publishedAt:'2026-12-24',deadline:'2026-12-30 17:00'};
 const old={...fields,id:'legacy',url:'https://www.onbid.co.kr/item?onbidCltrno=3&onbidPbancNo=1&pbctNo=2'};
 const fresh={...fields,id:'official',url:'https://www.onbid.co.kr/notice?onbidPbancNo=1&pbctNo=2'};
 assert.deepEqual(mergeBoard({notices:[old]},'onbid',[fresh],'2026-12-24 12:00').notices,[fresh]);
});
test('official date conversion rejects invalid dates and missing deadlines',()=>{
 assert.equal(apiDate('202612301700'),'2026-12-30 17:00');
 assert.equal(apiDate('2026-12-24 10:00:00',true),'2026-12-24');
 assert.throws(()=>apiDate('202602301700'));assert.throws(()=>apiDate(''));
});
test('API error and incomplete pages cannot masquerade as no notices',()=>{
 assert.throws(()=>responseItems({header:{resultCode:'30'},body:{totalCount:0}}));
 assert.throws(()=>responseItems({'nkoneps.com.response.ResponseError':{header:{resultCode:'07',resultMsg:'입력범위값 초과 에러'}}}),/^Error: API response code 07$/);
 assert.throws(()=>responseItems({header:{resultCode:'00'},body:{totalCount:2,items:''}}));
 assert.deepEqual(responseItems({response:{header:{resultCode:'00'},body:{totalCount:0,items:''}}}),{rows:[],total:0});
});
test('network errors never expose credential in diagnostic',async()=>{
 const call=client('private-test-value',async url=>{throw Error(String(url));});
 await assert.rejects(call('https://apis.data.go.kr/example',{}),e=>!e.message.includes('private-test-value'));
});
test('access denial reports only a known provider reason and never an echoed key',async()=>{
 const key='private-access-test-key';
 const call=client(key,async()=>({ok:false,status:403,text:async()=>'<returnAuthMsg>SERVICE_ACCESS_DENIED_ERROR</returnAuthMsg><request>'+key+'</request>'}));
 await assert.rejects(call('https://apis.data.go.kr/example',{}),e=>e.message==='API HTTP 403 (SERVICE_ACCESS_DENIED_ERROR)'&&!e.message.includes(key));
});
test('revised/cancelled IDs remove old rows while unrelated history is kept',()=>{
 const old={notices:[{id:'a'},{id:'b'}]};
 assert.deepEqual(mergeBoard(old,'onbid',[],'2026-12-24 12:00',new Set(['a'])).notices,[{id:'b'}]);
});
test('Onbid generic notice inspects item names, excludes unrelated goods and cancelled notices',async()=>{
 const original=global.fetch;
 const wrap=rows=>({ok:true,json:async()=>({header:{resultCode:'00'},body:{items:{item:rows},totalCount:rows.length}})});
 global.fetch=async url=>url.pathname.includes('getPbancList2')?wrap([
  {pbancMngNo:'a',pbancKindCd:'0001',pbancYmd:'20261224',onbidPbancNm:'불용물품 매각',orgNm:'학교',onbidPbancNo:'1',pbctNo:'2'},
  {pbancMngNo:'cancelled',pbancKindCd:'0005'}
 ]):wrap([
  {dspsMthodCd:'0001',onbidCltrNm:'데스크톱컴퓨터 10대',pbctStatCd:'0002',cltrBidEndDt:'202612301700',cltrAdr:'부산광역시 영도구 청학동'},
  {dspsMthodCd:'0001',onbidCltrNm:'로봇청소기',pbctStatCd:'0002',cltrBidEndDt:'202612301700'}
 ]);
 try{const b=await onbid('test',null,Date.parse('2026-12-24T12:00:00+09:00'));assert.equal(b.notices.length,1);assert.equal(b.notices[0].items,'데스크톱컴퓨터 10대');assert.equal(b.notices[0].region,'부산');assert.equal(b.notices[0].regionBasis,'asset-address');}finally{global.fetch=original;}
});
test('G2B purchases and sales without actual closing time are excluded',async()=>{
 const original=global.fetch;
 const base={bidNtceOrd:'000',bidNtceDt:'2026-12-24 09:00',ntceInsttNm:'기관',bidClseDt:'2026-12-30 17:00',bidNtceDtlUrl:'https://www.g2b.go.kr/link/test'};
 global.fetch=async()=>({ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{totalCount:3,items:[
  {...base,bidNtceNo:'buy',bidNtceNm:'컴퓨터 구매'},
  {...base,bidNtceNo:'nodate',bidNtceNm:'컴퓨터 매각',bidClseDt:''},
  {...base,bidNtceNo:'sale',bidNtceNm:'폐컴퓨터 매각'}
 ]}}})});
 try{const b=await g2b('test',null,Date.parse('2026-12-24T12:00:00+09:00'));assert.equal(b.notices.length,1);assert.equal(b.notices[0].id,'sale-000');}finally{global.fetch=original;}
});
test('unchanged computer items refresh after one hour without repeating every page load',async()=>{
 const original=global.fetch,cache={};let itemCalls=0;
 const wrap=rows=>({ok:true,json:async()=>({header:{resultCode:'00'},body:{items:{item:rows},totalCount:rows.length}})});
 global.fetch=async url=>{
  if(url.pathname.includes('getPbancList2'))return wrap([{pbancMngNo:'a',pbancKindCd:'0001',pbancYmd:'20261224',onbidPbancNm:'컴퓨터 매각',orgNm:'학교',onbidPbancNo:'1',pbctNo:'2'}]);
  itemCalls++;return wrap([{dspsMthodCd:'0001',onbidCltrNm:'데스크톱컴퓨터',pbctStatCd:'0002',cltrBidEndDt:'202612301700'}]);
 };
 try{
  const now=Date.parse('2026-12-24T12:00:00+09:00');
  await onbid('test',null,now,cache);
  await onbid('test',null,now+59*60000,cache);
  assert.equal(itemCalls,1);
  await onbid('test',null,now+61*60000,cache);
  assert.equal(itemCalls,2);
 }finally{global.fetch=original;}
});

