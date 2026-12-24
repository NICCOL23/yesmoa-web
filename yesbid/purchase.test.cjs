const {test}=require('node:test'),assert=require('node:assert/strict');
const {categories,classifyPurchase}=require('./purchase-rules.cjs');const {merge}=require('./purchase-collector.cjs');
const now=Date.parse('2026-12-24T15:00:00+09:00');
const base={bidNtceNo:'R26TEST1',bidNtceOrd:'000',bidNtceNm:'컴퓨터 구매',ntceInsttNm:'기관',bidNtceDt:'2026-12-24 10:00',bidClseDt:'2026-12-30 17:00',bidNtceDtlUrl:'https://www.g2b.go.kr/link/test'};
test('all ten purchase categories and synonyms classify',()=>{
 const names=['올인원 컴퓨터 구매','노트북 구입','액정모니터 구매','터치스크린 전자칠판 구매','SSD RAM 증설 구매','USB 허브 키보드 구매','복합기 구매','전산소모품 토너 단가계약','상용소프트웨어 라이선스 갱신 구매','네트워크 스위치 구매'];
 categories.forEach(([id],i)=>assert.ok(classifyPurchase(names[i]).includes(id),id));
 assert.ok(classifyPurchase('교육기자재 확충','일체형컴퓨터').includes('pc'));
});
test('sale rental construction services unrelated goods excluded',()=>{for(const title of ['불용 컴퓨터 매각','컴퓨터 임차','컴퓨터실 건축공사','방과후 컴퓨터 위탁 운영','전산장비 유지보수 용역','소프트웨어 개발용역','백신접종 구매'])assert.deepEqual(classifyPurchase(title),[])});
test('latest cancellation, expiry and sale revisions remove earlier purchase; deduplicate',()=>{
 const first=merge({notices:[]},[base,base],now);assert.equal(first.length,1);
 for(const patch of [{ntceKindNm:'취소공고'},{bidClseDt:'2026-12-24 14:00'},{bidNtceNm:'컴퓨터 매각'}])assert.equal(merge({notices:first},[{...base,...patch,bidNtceOrd:'001'}],now).length,0);
 const revised=merge({notices:first},[{...base,bidNtceOrd:'001',bidNtceNm:'노트북 구매'}],now);assert.equal(revised.length,1);assert.equal(revised[0].order,'001');assert.equal(revised[0].disposition,'purchase');
});

test('homonyms and equipment categories stay separate',()=>{for(const title of ['실험용 마우스 연간 구매','CrlOri:CD1(ICR) 마우스','모니터링 시스템 구매','전류량 모니터링 분전반','네트워크분석기 구매','3D프린터 구매','구조해석 소프트웨어 유지 및 지원서비스'])assert.deepEqual(classifyPurchase(title),[]);assert.ok(!classifyPurchase('AI 딥러닝 서버 구매','컴퓨터서버').includes('pc'));assert.ok(classifyPurchase('AI 딥러닝 서버 구매','컴퓨터서버').includes('network'))});
