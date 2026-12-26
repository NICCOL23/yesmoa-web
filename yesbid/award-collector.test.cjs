const {test}=require('node:test'),assert=require('node:assert/strict');
const {collect,amount,safeResult,compositionItem}=require('./award-collector.cjs');
const weights=require('./award-allocation-weights.json');
test('official no-data response is empty, not an invented award or permission success',async()=>{
 const {client,rowsOf}=require('./award-collector.cjs');
 assert.deepEqual(rowsOf({header:{resultCode:'03',resultMsg:'NODATA_ERROR'}}),{rows:[],total:0});
 const call=client('test',async()=>({ok:true,text:async()=>JSON.stringify({result:{resultCode:'03',resultMsg:'NODATA_ERROR'}})}));
 assert.deepEqual(await call('list',{}),{rows:[],total:0});
 assert.throws(()=>rowsOf({header:{resultCode:'30',resultMsg:'ACCESS_DENIED'}}),/API_CODE_30/);
});
const now=Date.parse('2026-12-26T21:00:00+09:00');
const row={cltrMngNo:'2026-1200-999001',pbctCdtnNo:'123',onbidCltrNm:'데스크톱컴퓨터 i5-6500',pbctStatCd:'0010',pbctStatNm:'낙찰',dspsMthodCd:'0001',totalamtUnpcDivCd:'0001',scfbAmt:'330000',cltrOpbdDt:'202612261000',onbidPbancNo:'999001',pbctNo:'9990001'};
const spec={cltrMngNo:row.cltrMngNo,onbidCltrNm:'데스크톱컴퓨터',mdlNm:'i5-6500',qntyCont:'10대',batcBidYn:'N'};
test('official homogeneous lot preserves total, CPU and quantity',async()=>{const r=await collect({call:async k=>({rows:[k==='spec'?spec:row],total:1}),seeds:[],weights,cache:{},now});assert.equal(r.complete,true);assert.equal(r.feed.records[0].amount,330000);assert.equal(r.feed.records[0].quantity,10);assert.equal(r.feed.records[0].spec,'I5-6500')});
test('cancelled, after-award cancelled, old and unit-price results are excluded',()=>{for(const r of [{...row,pbctStatCd:'0012'},{...row,afsbRtrcnRsnCont:'취소'},{...row,cltrOpbdDt:'202610011000'},{...row,totalamtUnpcDivCd:'0002'}])assert.equal(Boolean(safeResult(r,now)),false);assert.equal(amount('3,300'),3300);assert.equal(amount('3300|4400'),null)});
test('ambiguous quantity/specification never becomes an observed unit price',()=>{assert.equal(compositionItem({...spec,qntyCont:'다수'},weights),null);assert.equal(compositionItem({...spec,onbidCltrNm:'컴퓨터 외 3종'},weights),null)});
test('collection error does not return a replacement evidence feed',async()=>{await assert.rejects(collect({call:async()=>{throw Error('SERVICE_KEY_IS_NOT_REGISTERED_ERROR')},seeds:[],weights,cache:{},now}),/SERVICE_KEY_IS_NOT_REGISTERED_ERROR/)});

