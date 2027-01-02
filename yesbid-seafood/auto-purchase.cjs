'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const awardEstimate=function estimate(n,awards,now=Date.now()){
 const base=n.budget?.amount,cutoff=new Date(now);cutoff.setUTCMonth(cutoff.getUTCMonth()-1);const from=cutoff.toISOString().slice(0,10),to=new Date(now).toISOString().slice(0,10);
 if(!Number.isFinite(base)||base<=0||n.contractType!=='총액계약'||!['included','excluded'].includes(n.budget.vat))return {status:'unconfirmed',reason:'공개 총액·부가세·계약방식 대조 미완료'};
 let eligible=awards.filter(a=>a.id!==n.id&&a.awardDate>=from&&a.awardDate<=to&&a.scope===n.budget.scope&&a.vat===n.budget.vat&&a.contractType===n.contractType&&a.method===n.method&&a.baseAmount>=base/3&&a.baseAmount<=base*3&&a.ratioToPublishedBase>=0.7&&a.ratioToPublishedBase<=1.1);
 const tiers=[['동일 기관',a=>a.organization===n.organization],[(n.region||'')+' 지역',a=>!!n.region&&a.region===n.region],['부산·울산·경남',a=>['부산','울산','경남'].includes(a.region)],['전국',()=>true]];
 let chosen=[],regionBasis='';for(const [label,predicate]of tiers){const pool=eligible.filter(predicate);if(pool.length>=3){chosen=pool;regionBasis=label;break;}}
 if(!chosen.length){chosen=eligible;regionBasis='전국 · 사례 부족';}
 if(!chosen.length)return {status:'unconfirmed',reason:'동일 계약방식·부가세·금액 범위의 최근 사례 없음',from,to};
 const ratios=chosen.map(a=>a.ratioToPublishedBase),ratio=quantile(ratios,.5),round=x=>Math.round(x);
 return {status:'estimated',amount:round(base*ratio),low:round(base*quantile(ratios,.25)),high:round(base*quantile(ratios,.75)),ratio,base,vat:n.budget.vat,scope:n.budget.scope,regionBasis,caseCount:chosen.length,from,to,method:'공개 기초가격 대비 실제 최종 낙찰총액 비율 중앙값 환산 가정',confidence:'낮음 · 동일 어종·규격·수량 대조 아님',cases:[...chosen].sort((a,b)=>Number(b.organization===n.organization)-Number(a.organization===n.organization)||Math.abs(Math.log(a.baseAmount/base))-Math.abs(Math.log(b.baseAmount/base))||b.awardDate.localeCompare(a.awardDate)).slice(0,5).map(a=>({id:a.id,title:a.title,organization:a.organization,region:a.region,awardDate:a.awardDate,amount:a.amount,baseAmount:a.baseAmount,ratio:a.ratioToPublishedBase,vat:a.vat,source:a.source})),unitPrices:null};
};
const quantile=function quantile(values,q){const a=[...values].sort((a,b)=>a-b),i=(a.length-1)*q,l=Math.floor(i);return a[l]+(a[Math.ceil(i)]-a[l])*(i-l);};
const marketEstimate=(()=>{
// Official public market observations, not contract award unit prices.
const source='https://www.geumsan.go.kr/nongup/index.html',date='2027-01-02';
const refs=[
 ['새우젓',22410,'소매',1,/새우젓|젓\(새우/,null],
 ['국산 냉동 고등어 필렛',18906,'소매',1,/고등어.*(?:필렛|포)|(?:필렛|포).*고등어/,/국산|국내산/],
 ['수입 냉동 고등어 필렛',21481,'소매',1,/고등어.*(?:필렛|포)|(?:필렛|포).*고등어/,/수입|노르웨이/],
 ['국산 냉동 고등어',43920,'도매',10,/고등어/,/국산|국내산/],
 ['수입 냉동 고등어',180200,'도매',20,/고등어/,/수입|노르웨이/],
 ['국산 냉동 갈치',20600,'도매',1,/갈치/,/국산|국내산/],
 ['절단 명태',6432,'소매',1,/명태|동태/,/절단|토막/],
 ['냉동 명태',58040,'도매',20,/명태|동태/,null],
 ['원양 냉동 오징어',11180,'도매',1,/오징어/,/원양|수입|페루|칠레/],
 ['연근해 냉동 오징어',14640,'도매',1,/오징어/,/국산|국내산|연근해/],
 ['마른멸치',14460,'도매',1.5,/멸치/,/말린|건조|마른/],
 ['마른미역',14700,'도매',1,/미역/,/말린|건조|마른/],
 ['건다시마 완도산',13540,'도매',1,/다시마/,/말린|건조|마른/],
 ['국산 냉장 굴',12880,'도매',1,/^굴(?:\(|\/|$)/,/국산|국내산/],
 ['국산 냉장 전복',32380,'도매',1,/전복/,/국산|국내산/],
 ['수입 냉동 흰다리새우',27620,'도매',2,/흰다리.*새우|새우.*흰다리/,/수입|에콰도르|베트남/],
 ['국산 냉장 홍가리비',4648,'도매',1,/홍가리비|해만가리비/,/국산|국내산/],
 ['국산 냉장 안깐홍합',1790,'도매',1,/홍합/,/안깐|피홍합|껍질/],
 ['국산 냉동 삼치',6006,'도매',1,/삼치/,/국산|국내산/],
 ['국산 냉장 바지락',10761,'소매',1,/바지락/,/국산|국내산/],
 ['수입 냉동 낙지',23220,'소매',1,/낙지/,/수입|베트남|중국/],
 ['국산 냉동 꽃게',16214,'소매',1,/꽃게/,/국산|국내산/]
];
function estimateItem(row){const t=[row.name,row.spec,row.origin,row.attributes].join(' ');if(/소스|분말|액젓|젓갈|까스|가스|튀김|완자|맛살|어묵|캔|유지파우치|참치|자반/.test(t)&&!/새우젓|젓\(새우/.test(row.name))return{status:'unconfirmed',reason:'가공제품 별도 단가 필요'};
 const ref=refs.find(r=>r[4].test(row.name)&&(!r[5]||r[5].test(t)));if(!ref)return{status:'unconfirmed',reason:'대응 공개 시세 미확인'};
 if(/필렛|순살|새우살|조개살|홍합살/.test(t)&&!ref[0].includes('필렛'))return{status:'unconfirmed',reason:'손질·수율 반영 단가 필요'};
 if((ref[0].includes('냉동')&&/냉장/.test(t)&&!/냉동/.test(t))||(ref[0].includes('냉장')&&/냉동/.test(t)&&!/냉장/.test(t)))return{status:'unconfirmed',reason:'냉장·냉동 조건 상이'};
 let kg;if(/^(kg|㎏|킬로그램)$/i.test(row.unit?.trim()))kg=1;else if(/^(g|그램)$/i.test(row.unit?.trim()))kg=.001;else{const m=(row.spec||'').replaceAll(',','').match(/^(\d+(?:\.\d+)?)\s*(kg|g|㎏)/i);if(m)kg=Number(m[1])*(/^(g)$/i.test(m[2])?.001:1);}
 if(!kg||!Number.isFinite(row.quantity)||row.quantity<0)return{status:'unconfirmed',reason:'포장 중량·수량 대조 필요',reference:ref[0],referencePrice:ref[1],referenceKg:ref[3]};
 const unit=Math.round(ref[1]/ref[3]*kg),amount=Math.round(unit*row.quantity);return{status:'market-assumption',unit,amount,kgPerUnit:kg,reference:ref[0],referencePrice:ref[1],referenceKg:ref[3],market:ref[2],date,source,region:'전국 참고 · 부산 납품가 미확인',basis:'시세 환산 가정 · 규격·인증·가공비·배송비 별도 검증',awardUnitPrice:false};}
return estimateItem;
})();
const refsRules=[['damda-335',/멸치\(큰멸치|대멸/],['damda-336',/멸치.*지리/],['damda-337',/멸치.*가이리/],['damda-338',/황태채|북어채/],['damda-175',/미역줄기/,t=>!/말린|건조/.test(t)],['damda-339',/미역/,t=>!/줄기/.test(t)&&/말린|건조/.test(t)],['damda-240',/다시마/,t=>/말린|건조/.test(t)],['damda-322',/보리새우/,t=>/말린|건조/.test(t)],['damda-318',/포\(일미포\)|백진미|일미/,t=>!/홍진미/.test(t)],['damda-727',/멸치액젓/],['damda-728',/까나리액젓/],['damda-713',/참치통조림/,t=>!/고추|꽁치/.test(t)],['tongyeong-mussel',/홍합/,t=>/말린|건조/.test(t)],['busan-kodari',/코다리살/,t=>/강정|깍둑/.test(t)]];
const marine=/고등어|갈치|명태|동태|북어|황태|대구|가자미|임연수|삼치|참치|꽁치|연어|멸치|새우|오징어|낙지|문어|주꾸미|쭈꾸미|홍합|조개|바지락|전복|굴\(|굴\/|꽃게|대게|미역|다시마|파래|매생이|톳|김\(|김\/|수산|해물|새우젓|젓\(/;
function kgSize(r){if(/^(kg|㎏|킬로그램)$/i.test(r.unit?.trim()))return 1;if(/^(g|그램)$/i.test(r.unit?.trim()))return .001;const m=(r.spec||'').replaceAll(',','').match(/^(\d+(?:\.\d+)?)\s*(kg|g|㎏)$/i);return m?Number(m[1])*(m[2].toLowerCase()==='g'?.001:1):null;}
const same=(n,r)=>r&&n.title===r.title&&JSON.stringify(n.budget)===JSON.stringify(r.budget);
function costRecord(n,r,references){const rows=[],refs={...references.refs};for(const [index,x] of r.items.rows.entries()){const kg=kgSize(x),t=[x.name,x.spec,x.origin,x.attributes].join(' '),rule=kg&&Number.isFinite(x.quantity)&&x.quantity>=0?refsRules.find(([id,re,test])=>refs[id]&&re.test(x.name)&&(!test||test(t))):null;let v;
if(rule){const ref=refs[rule[0]],unit=Math.round(ref.price/ref.kg*kg);v={unit,amount:Math.round(unit*x.quantity),ref:ref.id,kind:'public-offer-assumption'};}
else if(x.price?.status==='market-assumption'&&Number.isFinite(x.price.unit)&&Number.isFinite(x.price.amount)){const id='market-'+x.price.reference;refs[id]||={id,title:x.price.reference,price:x.price.referencePrice,kg:x.price.referenceKg,source:x.price.source,region:x.price.region,checkedAt:x.price.date,verification:'이전 기록 자료 · 이번 실거래 미확인',application:'기존 시세 원가 가정',actualTransaction:false,schoolQuote:false,conditions:x.price.basis};v={unit:x.price.unit,amount:x.price.amount,ref:id,kind:'previous-market-assumption'};}
if(v)rows.push({index,name:x.name,spec:x.spec,origin:x.origin,quantity:x.quantity,unitName:x.unit,...v});}
const dates=[...new Set(r.items.rows.map(x=>x.date).filter(x=>/^\d{8}$/.test(x||'')))].sort(),oldVisits=references.records?.[n.id]?.visits;const visits=dates.length?{count:dates.length,dates,basis:'원문 현품내역 급식일 '+dates.length+'일 → 1일 1회 납품 가정'}:oldVisits||{count:1,basis:'납품 횟수 미확인 · 1회 시나리오 가정'};
return {refs,record:{id:n.id,title:n.title,budget:n.budget,selectedRows:r.items.rows.length,totalRows:r.items.totalRows,rows,materialSubtotal:rows.reduce((s,x)=>s+x.amount,0),missingRows:Math.max(0,(r.items.totalRows||0)-rows.length),complete:false,visits,actualQuoteCount:0,publicOfferRows:rows.filter(x=>x.kind==='public-offer-assumption').length}};}
async function readItems(n,call,now){const day=t=>new Date(t+32400000).toISOString().slice(0,10).replaceAll('-',''),list=await call('/nm/ep/600/selectTmBidMBidPbancList.do','ds_searchParam',{P_ELCTRN_BID_NO:n.id,P_BID_BGNG_DT:day(now-365*86400000),P_BID_END_DT:day(now),P_PRGRS_STAT_CD:'ing2',JSP_YN:'Y'}),exact=list.ds_list?.find(x=>x.ETN_BID_NO===n.id);if(!exact)throw Error('Exact active notice missing');const d=await call('/nm/ep/600/selectBidDtl.do','ds_searchParam',{ELCTRN_BID_ID:exact.ETN_BID_ID,ACT_TYPE:'',SUCBID_RSN:''});if(d.ds_info?.[0]?.ELCTRN_BID_NO!==n.id)throw Error('Official ID mismatch');const rows=[];let missing=0;for(const doc of d.ds_itemList||[]){if(doc.RENEW_YN!=='Y'){missing++;continue;}const info=await call('/nm/ep/600/selectMlfdinfoNew.do','ds_searchParam',{MESG_SN:doc.MESG_SN});if(!Array.isArray(info.ds_grid))throw Error('Invalid item response');for(const x of info.ds_grid)rows.push({name:x.FOOD_NM||'',quantity:/^\d+(\.\d+)?$/.test(String(x.QTY??''))?Number(x.QTY):null,unit:x.UNT_NM||'',spec:x.STD_NM||'',origin:x.ORG_NM||'',attributes:[x.ATTR_INFO,x.ENV_EDUFINE_INFO,x.QLT_INFO,x.GAP_INFO].filter(Boolean).join(' · '),date:x.MEAL_DT||'',source:n.url});}return{rows,missing,checkedAt:new Date(now).toISOString()};}
async function build(feed,previous,costs,reference,options={}){const now=options.now||Date.now(),call=options.read||((...args)=>require('./eat-public.cjs').read(...args)),records={},outCosts={},states={},start=Date.now();let attempted=0;const active=feed.notices.filter(n=>n.status==='open'&&!n.cancelled&&Date.parse(n.deadline.replace(' ','T')+':00+09:00')>now);const candidates=[...active].sort((a,b)=>Number(same(a,previous.records[a.id]))-Number(same(b,previous.records[b.id])));let allRefs={...reference.refs,...costs.refs};for(const n of candidates){const old=previous.records[n.id];let r=same(n,old)&&old.autoPurchase?.retry!==true?structuredClone(old):null;
if(!r){if(attempted>=(options.limit||12)||Date.now()-start>(options.budgetMs||150000)){states[n.id]='pending';}else{attempted++;try{const items=await readItems(n,call,now),selected=n.budget.scope==='seafood-total'?items.rows:items.rows.filter(x=>marine.test(x.name));r={id:n.id,title:n.title,region:n.region,locationAddress:n.locationAddress,deadline:n.deadline,budget:n.budget,source:n.url,estimate:awardEstimate(n,reference.awards.records,now),items:{status:items.missing?'partial':items.rows.length?'public-quantity-spec-read':'unconfirmed',totalRows:items.rows.length,selectedRows:selected.length,displayLimit:null,scope:n.budget.scope==='seafood-total'?'수산물 품목':'명칭으로 확인된 수산품 일부 · 전체 계약과 별도',rows:selected.map(x=>({...x,price:marketEstimate(x)})),unitPriceStatus:'실제 품목별 낙찰단가 미공개·미확인',checkedAt:items.checkedAt,missingDocuments:items.missing}};for(const item of r.items.rows){const prior=old?.items?.rows?.find(x=>x.name===item.name&&x.spec===item.spec&&x.quantity===item.quantity&&x.unit===item.unit&&x.origin===item.origin);if(prior?.photos)item.photos=structuredClone(prior.photos);if(prior?.price&&same(n,old))item.price=structuredClone(prior.price);}r.autoPurchase={retry:!items.rows.length||items.missing>0};if(same(n,old))r.estimate=old.estimate;states[n.id]=items.rows.length?'official-items-read':'items-unconfirmed';}catch{states[n.id]='read-failed';}}}
if(!r){r={id:n.id,title:n.title,region:n.region,locationAddress:n.locationAddress,deadline:n.deadline,budget:n.budget,source:n.url,estimate:awardEstimate(n,reference.awards.records,now),autoPurchase:{retry:true},items:{status:'unconfirmed',totalRows:0,rows:[],unitPriceStatus:'공식 품목 조사 대기·미확인'}};}else if(!states[n.id])states[n.id]='existing-price-preserved';records[n.id]=r;
const oldCost=costs.records[n.id],sameRows=same(n,oldCost)&&oldCost.rows.every(x=>{const v=r.items.rows[x.index];return v&&v.name===x.name&&v.spec===x.spec&&v.quantity===x.quantity&&v.unit===x.unitName;});if(sameRows&&same(n,old)&&JSON.stringify(r.items.rows)===JSON.stringify(old.items.rows))outCosts[n.id]=structuredClone(oldCost);else{const result=costRecord(n,r,{...reference,refs:allRefs,records:costs.records});outCosts[n.id]=result.record;allRefs={...allRefs,...result.refs};}}
const run={id:process.env.GITHUB_RUN_ID||null,event:process.env.GITHUB_EVENT_NAME||'local',attempt:process.env.GITHUB_RUN_ATTEMPT||null};const checkedAt=new Date(now).toISOString(),status={checkedAt,run,sourceCheckedAt:feed.checkedAt,records:active.length,attempted,states,pending:Object.values(states).filter(x=>x==='pending').length,failed:Object.values(states).filter(x=>x==='read-failed').length};return{prices:{...previous,checkedAt,sourceCheckedAt:feed.checkedAt,run,records},costs:{schemaVersion:1,domain:'seafood-cost-references',checkedAt,sourceCheckedAt:feed.checkedAt,run,refs:allRefs,operations:reference.operations,records:outCosts,limitations:reference.limitations},status};}
async function main(){const dir=__dirname,read=async(file,fallback)=>{try{return JSON.parse(await fs.readFile(path.join(dir,file),'utf8'));}catch(e){if(e.code==='ENOENT'&&fallback)return fallback;throw e;}};const feed=await read('busan-open-quotes.json'),prices=await read('estimates.json'),reference=await read('purchase-reference.json'),costs=await read('purchase-costs.json',{refs:{},records:{}});const output=await build(feed,prices,costs,reference);for(const [file,obj]of [['estimates.json',output.prices],['purchase-costs.json',output.costs],['purchase-status.json',output.status]]){await fs.writeFile(path.join(dir,file+'.tmp'),JSON.stringify(obj));await fs.rename(path.join(dir,file+'.tmp'),path.join(dir,file));}console.log(JSON.stringify(output.status));if(output.status.failed)process.exitCode=1;}
if(require.main===module)main().catch(e=>{console.error('Seafood purchase enrichment failed: '+e.message);process.exitCode=1;});
module.exports={build,costRecord,kgSize,readItems};
