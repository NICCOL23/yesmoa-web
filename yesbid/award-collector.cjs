'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {monthStart,inMonth,validateCase,validateFeed}=require('./award-schema.cjs');
const API={list:'https://apis.data.go.kr/B010003/OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2',result:'https://apis.data.go.kr/B010003/OnbidCltrBidRsltDtlSrvc2/getCltrBidRsltDtl2',spec:'https://apis.data.go.kr/B010003/OnbidMvastDtlSrvc2/getMvastDtlInf2'};
const format=d=>new Date(d+32400000).toISOString().slice(0,10).replaceAll('-','');
function amount(v){const s=String(v??'').trim();if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s))return null;const n=Number(s.replaceAll(',',''));return Number.isSafeInteger(n)&&n>0&&n<=1e12?n:null}
function iso(v){const s=String(v??'');if(!/^\d{12}$/.test(s))return null;const t=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':00+09:00';return Number.isFinite(Date.parse(t))?t:null}
function rowsOf(raw){const r=raw.response??raw;if(String(r.header?.resultCode)==='03'&&r.header?.resultMsg==='NODATA_ERROR')return {rows:[],total:0};if(!r.header)console.warn('Award API shape '+JSON.stringify(Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v&&typeof v==='object'?Object.keys(v).slice(0,15):typeof v]))));if(String(r.header?.resultCode)!=='00')throw Error('API_CODE_'+String(r.header?.resultCode??'MISSING'));const b=r.body,n=Number(b?.totalCount);if(!Number.isSafeInteger(n)||n<0)throw Error('INVALID_API_COUNT');const a=b.items?.item??b.items;const rows=Array.isArray(a)?a:a&&typeof a==='object'?[a]:[];if(n>0&&!rows.length)throw Error('INCOMPLETE_API_PAGE');return {rows,total:n}}
function client(key,fetchImpl=fetch,max=120){let calls=0;return Object.assign(async(kind,params)=>{
 const u=new URL(API[kind]);for(const[k,v]of Object.entries({serviceKey:key.includes('%')?decodeURIComponent(key):key,resultType:'json',pageNo:1,numOfRows:100,...params}))u.searchParams.set(k,String(v));
 for(let attempt=0;attempt<3;attempt++){
  if(calls++>=max){const e=Error('API_BUDGET_EXCEEDED');e.code=e.message;throw e}
  let r,text;try{r=await fetchImpl(u,{signal:AbortSignal.timeout(45000)});text=await r.text()}catch(e){
   if(attempt<2){await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));continue}
   const cause=String(e.cause?.code||e.code||'FAILURE').replace(/[^A-Z_0-9]/g,'');throw Error('API_NETWORK_'+cause);
  }
  if(text.length>8e6)throw Error('API_RESPONSE_TOO_LARGE');
  if(!r.ok){const code=text.match(/SERVICE_KEY_IS_NOT_REGISTERED_ERROR|SERVICE_ACCESS_DENIED_ERROR|LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR/)?.[0];
   if(r.status>=500&&attempt<2){await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));continue}
   throw Error(code||'API_HTTP_'+r.status)}
  let raw;try{raw=JSON.parse(text)}catch{throw Error(text.match(/SERVICE_KEY_IS_NOT_REGISTERED_ERROR|SERVICE_ACCESS_DENIED_ERROR/)?.[0]||'NON_JSON_API_RESPONSE')}
  if(raw.result&&!raw.header&&!raw.response){if(String(raw.result.resultCode)==='03'&&raw.result.resultMsg==='NODATA_ERROR')return {rows:[],total:0};const message=String(raw.result.resultMsg||'').replaceAll(key,'[redacted]').replace(/[A-Za-z0-9%+/=]{32,}/g,'[redacted]').slice(0,250);console.warn('Award API result '+String(raw.result.resultCode).replace(/[^A-Za-z0-9_-]/g,'')+' '+message);throw Error('API_RESULT_'+String(raw.result.resultCode).replace(/[^A-Za-z0-9_-]/g,''));}
  return rowsOf(raw);
 }
 },{remaining:()=>max-calls})}
function related(r){return /컴퓨터|데스크[톱탑]|모니터|전산|\bPC\b/i.test(String(r.onbidCltrNm))&&!/폴리염화|PCBs/i.test(String(r.onbidCltrNm))}
function safeResult(r,now){return String(r.pbctStatCd)==='0010'&&!String(r.afsbRtrcnRsnCont||'').trim()&&!/취소|유찰/.test(String(r.pbctStatNm||''))&&String(r.dspsMthodCd)==='0001'&&String(r.totalamtUnpcDivCd)==='0001'&&amount(r.scfbAmt)!==null&&iso(r.cltrOpbdDt)&&inMonth({openedAt:iso(r.cltrOpbdDt)},now)}
function quantity(v){const m=String(v??'').trim().match(/^(\d+)\s*(?:대|개|EA)$/i);if(!m)return null;const n=Number(m[1]);return Number.isSafeInteger(n)&&n>0&&n<=1e6?n:null}
function compositionItem(d,weights){
 const q=quantity(d.qntyCont),name=[d.onbidCltrNm,d.mvastCmdtyNm,d.mdlNm].filter(Boolean).join(' '),context=name+' '+(d.cltrEtcCont||'');
 if(q===null||/외\s*\d|외\s*(?:종|건|품목)|혼합|목록|내역.*참조|및|노트북|일체형|서버|태블릿|TV|텔레비|프린터|복합기|제외.*CPU|CPU.*제거/i.test(context))return null;
 const cpus=[...new Set([...name.matchAll(/\bI[3579][ -]?\d{4,5}[A-Z]{0,2}\b|\bG\d{4}\b/gi)].map(m=>m[0].toUpperCase().replace(/\s+/g,'-').replace(/^(I[3579])(\d)/,'$1-$2')))];
 if(/데스크[톱탑]|본체/.test(name)&&!/(?:모니터|액정)/.test(name)&&cpus.length===1){const w=weights.cpu[cpus[0]];return w?['cpu',cpus[0],q,w]:null}
 if(/모니터|LCD패널/.test(name)&&!cpus.length&&!/컴퓨터|본체|데스크[톱탑]/.test(name)){
  const inches=[...new Set([...name.matchAll(/(\d+(?:\.\d+)?)\s*(?:인치|형)/g)].map(m=>Number(m[1])))];
  let size=inches.length===1?inches[0]:null;if(!inches.length){const cm=[...name.matchAll(/(\d+(?:\.\d+)?)\s*cm\b/gi)].map(m=>Math.round(Number(m[1])/2.54*10)/10);if(new Set(cm).size===1)size=cm[0]}
  const w=weights.monitor[String(size)];return w?['monitor',size,q,w]:null;
 }return null;
}
function linked(d){const raw=d.batcBidCltrClgList;return Array.isArray(raw)?raw:Array.isArray(raw?.listItem)?raw.listItem:raw?.listItem?[raw.listItem]:[]}
function grouped(items){const map=new Map();for(const r of items){const k=r[0]+':'+r[1],old=map.get(k);if(old)old[2]+=r[2];else map.set(k,[...r])}return [...map.values()]}
async function evidenceFor(listRow,call,seeds,weights,now,cache){
 const id=String(listRow.cltrMngNo),condition=String(listRow.pbctCdtnNo),base={cltrMngNo:id,pbctCdtnNo:condition};
 const rr=await call('result',base);const r=rr.rows.find(x=>String(x.cltrMngNo)===id&&String(x.pbctCdtnNo)===condition);
 if(!r||!safeResult(r,now))return {rejected:true};
 if(!/^\d+$/.test(String(r.onbidPbancNo))||!/^\d+$/.test(String(r.pbctNo)))return {pending:'MISSING_OFFICIAL_LINK'};
 const source='https://www.onbid.co.kr/op/cltrpbancinf/pbanc/pbancdtlinf/PbancDtlInqController/mvmnPbancDtl.do?onbidPbancNo='+r.onbidPbancNo+'&pbctNo='+r.pbctNo;
 const fingerprint=JSON.stringify([r.onbidCltrNm,r.pbancMngNo,r.onbidPbancNo,r.pbctNo]);
 let d=cache[id]?.fingerprint===fingerprint&&now-cache[id].at<24*3600000?cache[id].detail:null;
 if(!d){const sr=await call('spec',base);d=sr.rows.find(x=>String(x.cltrMngNo)===id);if(!d)return {pending:'MISSING_SPECIFICATION'};cache[id]={at:now,fingerprint,detail:d}}
 const lotKey=d.batcBidYn==='Y'?linked(d).map(x=>String(x.cltrMngNo)).sort().join('|')+':'+condition:id+':'+condition;
 const common={id:id+':'+condition,assetId:id,lotKey,source,amount:amount(r.scfbAmt),openedAt:iso(r.cltrOpbdDt),verifiedAt:new Date(now).toISOString(),title:String(r.orgNm||d.orgNm||r.onbidCltrNm||id).slice(0,1000),resultKey:id+':'+condition,condition:String(d.cltrEtcCont||'원문 상태 확인').slice(0,2000),origin:'official-api'};
 const seed=seeds.find(c=>c.id===id&&c.source===source);
 if(seed){
  const corrections=Array.isArray(d.crtnLstClgList)?d.crtnLstClgList:[];
  if(quantity(d.qntyCont)!==seed.parentQuantity||corrections.some(c=>String(c.crtnYmd)>'20261226'))return {pending:'MANUAL_COMPOSITION_CHANGED'};
  // A manually verified attachment remains explicitly dated; an API result refresh is not an attachment re-review.
  return {case:validateCase({...seed,...common,id:seed.id,title:seed.title,condition:seed.condition,compositionVerifiedAt:seed.compositionVerifiedAt||'2026-12-26T11:40:00Z',compositionBasis:'manually-reviewed-attachment'})};
 }
 let items=[];
 if(d.batcBidYn==='N'){
  const item=compositionItem(d,weights);if(!item)return {pending:'AMBIGUOUS_SPECIFICATION'};
  return {case:validateCase({...common,type:'single',kind:item[0],spec:item[1],cpu:item[0]==='cpu'?item[1]:undefined,quantity:item[2],compositionBasis:'homogeneous-official-detail',compositionVerifiedAt:new Date(cache[id].at).toISOString()})};
 }
 if(d.batcBidYn!=='Y')return {pending:'UNKNOWN_LOT_SCOPE'};
 const members=linked(d);if(!members.length||members.length>40)return {pending:'INCOMPLETE_MIXED_COMPOSITION'};
 const seen=new Set();for(const member of members){const childId=String(member.cltrMngNo||'');if(!childId||seen.has(childId))return {pending:'DUPLICATE_OR_MISSING_MEMBER'};seen.add(childId);
  let spec=childId===id?d:null;if(!spec){const response=await call('spec',{cltrMngNo:childId,pbctCdtnNo:condition});spec=response.rows.find(x=>String(x.cltrMngNo)===childId)}
  if(!spec)return {pending:'MISSING_MIXED_MEMBER'};const item=compositionItem(spec,weights);if(!item)return {pending:'AMBIGUOUS_MIXED_MEMBER'};items.push(item);
 }
 if(!seen.has(id))return {pending:'INCOMPLETE_MIXED_COMPOSITION'};items=grouped(items);
 return {case:validateCase({...common,type:'mixed',quantity:items.reduce((s,r)=>s+r[2],0),items,compositionBasis:'complete-official-batch-members',compositionVerifiedAt:new Date(now).toISOString()})};
}
async function collect({call,seeds,weights,previous,cache={},now}){
 let all=[],total=null;const params={cltrTypeCd:'0003',prptDivCd:'0007,0010,0005,0004,0002,0003,0006,0008,0011,0013',dspsMthodCd:'0001',pbctStatCd:'0010',opbdDtStart:format(monthStart(now)),opbdDtEnd:format(now)};
 for(let pageNo=1;pageNo<=50;pageNo++){const r=await call('list',{...params,pageNo});if(total!==null&&r.total!==total)throw Error('CHANGED_API_PAGINATION');total=r.total;all.push(...r.rows);if(all.length>=total)break;if(pageNo===50)throw Error('API_PAGE_LIMIT')}
 if(all.length!==total)throw Error('INCOMPLETE_API_LIST');
 const candidates=all.filter(related).filter(r=>String(r.pbctStatCd)==='0010'&&!/취소/.test(String(r.pbctStatNm||'')));
 const fingerprint=JSON.stringify(candidates.map(r=>[r.cltrMngNo,r.pbctCdtnNo,r.scfbAmt,r.pbctStatCd]).sort((a,b)=>String(a).localeCompare(String(b))));
 let cycle=cache.cycle?.fingerprint===fingerprint?cache.cycle:{fingerprint,cursor:0,records:[],pending:[],seenLots:[]};cache.cycle=cycle;cache.specs??={};
 for(;cycle.cursor<candidates.length;cycle.cursor++){
  const row=candidates[cycle.cursor],checkpoint=cycle.cursor;
  try{const x=await evidenceFor(row,call,seeds,weights,now,cache.specs);if(x.case){const lot=x.case.lotKey;if(!cycle.seenLots.includes(lot)){cycle.records.push(x.case);cycle.seenLots.push(lot)}}else if(x.pending)cycle.pending.push({id:String(row.cltrMngNo),reason:x.pending});}
  catch(e){if(e.code==='API_BUDGET_EXCEEDED'){cycle.cursor=checkpoint;return {complete:false,cache,status:{state:'collecting',checkedAt:new Date(now).toISOString(),reviewed:cycle.cursor,total:candidates.length}}}throw e;}
 }
 const records=cycle.records.filter(c=>inMonth(c,now));const feed={schemaVersion:1,status:'completed',checkedAt:new Date(now).toISOString(),periodStart:new Date(monthStart(now)).toISOString(),records,pendingCount:cycle.pending.length};validateFeed(feed,now);
 const status={state:'completed',checkedAt:feed.checkedAt,accepted:records.length,pending:cycle.pending,total:candidates.length};delete cache.cycle;return {complete:true,feed,status,cache};
}
async function atomic(file,data){await fs.writeFile(file+'.tmp',JSON.stringify(data,null,2)+'\n');await fs.rename(file+'.tmp',file)}
async function run(){const dir=__dirname,now=Date.now(),statusFile=path.join(dir,'award-status.json');let cache={};try{cache=JSON.parse(await fs.readFile(path.join(dir,'award-cache.json'),'utf8'))}catch{}
 try{const key=process.env.ONBID_SERVICE_KEY;if(!key)throw Error('MISSING_SERVICE_KEY');const seeds=JSON.parse(await fs.readFile(path.join(dir,'award-seed.json'),'utf8')),weights=JSON.parse(await fs.readFile(path.join(dir,'award-allocation-weights.json'),'utf8'));
  const result=await collect({call:client(key,fetch,Math.max(10,Math.min(200,Number(process.env.AWARD_MAX_CALLS)||120))),seeds,weights,cache,now});
  if(result.complete)await atomic(path.join(dir,'award-cases.json'),result.feed);await atomic(statusFile,result.status);await atomic(path.join(dir,'award-cache.json'),result.cache);console.log('Award collector: '+result.status.state+'; accepted '+(result.status.accepted??0));
 }catch(e){const code=/^[A-Z_0-9]+$/.test(e.message)?e.message:'COLLECTION_FAILED';await atomic(statusFile,{state:/REGISTERED|ACCESS_DENIED|MISSING_SERVICE/.test(code)?'blocked':'failed',attemptedAt:new Date(now).toISOString(),code});await atomic(path.join(dir,'award-cache.json'),cache);console.error('Award collector: '+code+'; existing evidence retained');process.exitCode=1;}}
module.exports={API,amount,iso,rowsOf,client,safeResult,quantity,compositionItem,evidenceFor,collect,run};if(require.main===module)run();
