'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {client,apiDate}=require('./collector.cjs');
const {classifyPurchase,validPurchase}=require('./purchase-rules.cjs');
const {regionFromAddress}=require('./notice-policy.cjs');
const {enrichRegions}=require('./institution-regions.cjs');

const https=require('node:https');
const purchaseAgent=new https.Agent({keepAlive:true,maxSockets:2,family:4});
// Keep TLS verification enabled; use IPv4 and the caller's full request deadline,
// rather than fetch's shorter independent connection timer. Buffering here also
// makes interrupted bodies eligible for the existing bounded client retries.
function purchaseFetch(url,{signal}={},request=https.request){
 return new Promise((resolve,reject)=>{
  let settled=false,req;
  const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);error?reject(error):resolve(value)};
  const abort=()=>{const e=Error('API request deadline');e.cause={code:'API_REQUEST_TIMEOUT'};req?.destroy();finish(e)};
  if(signal?.aborted){abort();return}
  signal?.addEventListener('abort',abort,{once:true});
  try{
   req=request(url,{agent:purchaseAgent,family:4},res=>{
    const chunks=[];let size=0;
    res.on('data',chunk=>{size+=chunk.length;if(size>16*1024*1024){res.destroy();req.destroy();finish(Error('API response exceeds limit'))}else chunks.push(Buffer.from(chunk))});
    res.on('aborted',()=>finish(Error('API response interrupted')));
    res.on('error',e=>finish(e));
    res.on('end',()=>{const body=Buffer.concat(chunks).toString('utf8');finish(null,{status:res.statusCode,ok:res.statusCode>=200&&res.statusCode<300,text:async()=>body,json:async()=>JSON.parse(body),body:{cancel:async()=>{}}})});
   });
   req.on('error',e=>finish(e));req.end();
  }catch(e){finish(e)}
 });
}

const kst=n=>new Date(n+32400000).toISOString().slice(0,16).replace('T',' ');
const compact=s=>s.replace(/[- :]/g,'');
const keywords=['컴퓨터','노트북','모니터','전자칠판','전산','정보화','워크스테이션','키보드','마우스','웹캠','헤드셋','프린터','복합기','스캐너','토너','잉크','소프트웨어','라이선스','라이센스','사용권','메모리','SSD','GPU','서버','스토리지','네트워크','스위치','일체형','터치','주변기기'];
const base='https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/';
function normalize(n,now){
 const title=String(n.bidNtceNm||''),items=[n.purchsObjPrdctList,n.dtilPrdctClsfcNoNm,n.prdctClsfcNoNm].filter(Boolean).join(' · ')||title;
 if(!n.bidNtceNo||/취소|철회/.test(String(n.ntceKindNm))||!n.bidClseDt)return null;
 const categories=classifyPurchase(title,items);if(!categories.length)return null;
 const url=new URL(n.bidNtceDtlUrl||n.bidNtceUrl);if(url.protocol!=='https:'||url.hostname!=='www.g2b.go.kr')throw Error('Invalid official URL');
 const row={id:n.bidNtceNo+'-'+String(n.bidNtceOrd||'000'),number:String(n.bidNtceNo),order:String(n.bidNtceOrd||'000'),source:'g2b',organization:String(n.dminsttNm||n.ntceInsttNm||''),title,items:items.slice(0,1900),publishedAt:apiDate(n.bidNtceDt,true),deadline:apiDate(n.bidClseDt),url:url.href,disposition:'purchase',cancelled:false,categories};
 row.institutionCode=String(n.dminsttCd||n.ntceInsttCd||'');
 row.contactPhone=String(n.ntceInsttOfclTelNo||n.bidNtceChrgpsnTelNo||'').trim();row.contactPhoneSource=row.url;
 row.documents=[];for(let i=1;i<=10;i++){const value=n['ntceSpecDocUrl'+i];if(!value)continue;try{const u=new URL(value);if(u.hostname==='www.g2b.go.kr'&&u.protocol==='https:'&&u.searchParams.get('bidPbancNo')===row.number&&u.searchParams.get('bidPbancOrd')===row.order)row.documents.push({url:u.href,name:String(n['ntceSpecFileNm'+i]||'')})}catch{}}
 row.documentsPossiblyTruncated=Boolean(n.ntceSpecDocUrl10);
 row.restrictedToNamedSupplier=/수의시담|다자간수의시담|전자시담/.test([n.bidMethdNm,n.sucsfbidMthdNm,n.sucsfbidMthdDtlNm].join(' '));
 row.locationAddress=String(n.dminsttAddr||n.dminsttAdrs||'');row.region=regionFromAddress(row.locationAddress);row.regionBasis=row.region?'institution-address':'unknown';
 return validPurchase(row,now)?row:null;
}
function merge(previous,raw,now){
 const latest=new Map();for(const n of raw){if(!n.bidNtceNo)continue;const old=latest.get(n.bidNtceNo);if(!old||Number(n.bidNtceOrd)>=Number(old.bidNtceOrd))latest.set(n.bidNtceNo,n)}
 const next=new Map((previous.notices||[]).filter(n=>!latest.has(n.number||n.id.replace(/-\d+$/,''))&&validPurchase(n,now)).map(n=>[n.number||n.id,{...n,categories:classifyPurchase(n.title,n.items)}]));
 for(const [number,n] of latest){const row=normalize(n,now);if(row)next.set(number,row)}
 return [...next.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.deadline.localeCompare(b.deadline));
}
async function collect(key,previous,now=Date.now(),options={}){
 const state=options.state||{},request=options.call||client(key,purchaseFetch);
 const budget=Math.min(200,Math.max(1,options.maxCalls||Number(process.env.COLLECTOR_MAX_CALLS)||200));let used=0;
 const remaining=()=>Math.min(budget-used,typeof request.remaining==='function'?request.remaining():Infinity);
 const call=async(url,params)=>{if(remaining()<=0){const e=Error('API budget exhausted');e.code='API_BUDGET_EXCEEDED';throw e}used++;return request(url,params)};
 call.remaining=remaining;
 const number=n=>n.number||n.id.replace(/-\d+$/,'');
 const known=[...(previous.notices||[]),...(state.quarantined||[])].filter(n=>validPurchase(n,now));
 const unique=new Map(known.map(n=>[number(n),n]));
 const baseKey=(previous.checkedAt||'')+'|'+[...(previous.notices||[]),...(state.quarantined||[])].map(number).sort().join(',');
 if(!state.checkpoint||state.checkpoint.version!==1||state.checkpoint.baseKey!==baseKey||now-state.checkpoint.startedAt>86400000){
  state.checkpoint={version:1,baseKey,startedAt:now,end:kst(now),begin:kst(now-6*86400000).slice(0,10)+' 00:00',searchIndex:0,detailIndex:0,queue:Array.from(unique.keys()),raw:[],unverified:[],task:null};
 }
 const cp=state.checkpoint;
 async function readTask(taskKey,op,params){
  if(!cp.task)cp.task={key:taskKey,pageNo:1,total:null,rows:[]};
  const task=cp.task;if(task.key!==taskKey)throw Error('Checkpoint task mismatch');
  while(task.pageNo<=100){
   if(remaining()<=0)return null;
   const result=await call(base+op,{...params,type:'json',numOfRows:100,pageNo:task.pageNo});
   if(task.total!==null&&task.total!==result.total){cp.task=null;throw Error('Changing API result')}
   task.total=result.total;task.rows.push(...result.rows);
   if(task.rows.length===task.total){const rows=task.rows;cp.task=null;return rows}
   if(task.rows.length>task.total){cp.task=null;throw Error('Invalid API count')}task.pageNo++;
  }
  throw Error('Pagination limit');
 }
 const progress=status=>({status,startedAt:kst(cp.startedAt),checkedAt:kst(now),searchCompleted:cp.searchIndex,searchTotal:keywords.length,rechecked:cp.detailIndex,recheckTotal:cp.queue.length,unverifiedCount:cp.unverified.length,apiCalls:typeof request.callsUsed==='function'?request.callsUsed():used});
 try{
  while(cp.searchIndex<keywords.length){
   const rows=await readTask('search-'+cp.searchIndex,'getBidPblancListInfoThngPPSSrch02',{inqryDiv:1,inqryBgnDt:compact(cp.begin),inqryEndDt:compact(cp.end),bidNtceNm:keywords[cp.searchIndex]});
   if(rows===null)return {pending:true,collection:progress('pending')};cp.raw.push(...rows);cp.searchIndex++;
  }
  while(cp.detailIndex<cp.queue.length){
   const id=cp.queue[cp.detailIndex];
   const rows=await readTask('detail-'+id,'getBidPblancListInfoThng02',{inqryDiv:2,bidNtceNo:id});
   if(rows===null)return {pending:true,collection:progress('pending')};
   const exact=rows.filter(n=>String(n.bidNtceNo)===id);
   if(!exact.length)cp.unverified.push(id);else cp.raw.push(...exact);
   cp.detailIndex++;
  }
 }catch(e){if(e.code==='API_BUDGET_EXCEEDED')return {pending:true,collection:progress('pending')};throw e}
 const missing=new Set(cp.unverified),completionNow=options.completionNow?options.completionNow():now;
 const notices=merge({notices:Array.from(unique.values())},cp.raw,completionNow).filter(n=>!missing.has(number(n)));
 let location={status:'not-checked',checkedAt:null,lastSuccessAt:null,lookups:0,verified:notices.filter(n=>n.region).length,total:notices.length};
 if(options.regionCache)location=await enrichRegions(notices,options.regionCall||call,options.regionCache,completionNow);
 state.quarantined=Array.from(unique.values()).filter(n=>missing.has(number(n))&&validPurchase(n,completionNow)).map(n=>({...n,verificationStatus:'unverified',verificationCheckedAt:kst(completionNow)}));
 const collection={...progress('completed'),checkedAt:kst(completionNow),confirmedCount:notices.length};
 state.checkpoint=null;
 return {schemaVersion:1,checkedAt:kst(completionNow),recheckCursor:0,recheckedCount:cp.detailIndex,verification:{confirmedCount:notices.length,unverifiedCount:missing.size},collection,location,notices};
}
async function readJSON(file,fallback){try{return JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;return fallback}}
async function writeJSON(file,value){await fs.writeFile(file+'.tmp',JSON.stringify(value,null,2)+'\n');await fs.rename(file+'.tmp',file)}
async function run(){
 if(!process.env.G2B_SERVICE_KEY)throw Error('Missing G2B secret');
 const file=path.join(__dirname,'purchases.json'),stateFile=path.join(__dirname,'purchase-state.json'),cacheFile=path.join(__dirname,'institution-cache.json'),statusFile=path.join(__dirname,'purchase-status.json');
 const previous=await readJSON(file,{notices:[]}),state=await readJSON(stateFile,{}),regionCache=await readJSON(cacheFile,{});
 let publish=false;
 try{
  const feed=await collect(process.env.G2B_SERVICE_KEY,previous,Date.now(),{regionCache,state,completionNow:Date.now});
  await writeJSON(stateFile,state);await writeJSON(cacheFile,regionCache);
  const status={schemaVersion:1,checkedAt:kst(Date.now()),collection:{...feed.collection,lastSuccessAt:feed.pending?(previous.checkedAt||null):feed.checkedAt},location:feed.pending?(previous.location||{status:'not-checked',checkedAt:null}):feed.location};
  await writeJSON(statusFile,status);
  if(feed.pending)console.log('Purchase collection pending; checkpoint saved; previous feed retained. Rechecked '+feed.collection.rechecked+'/'+feed.collection.recheckTotal);
  else{await writeJSON(file,feed);publish=true;console.log('Verified active purchase notices: '+feed.notices.length+'; rechecked active IDs: '+feed.recheckedCount+'; unverified withheld: '+feed.verification.unverifiedCount+'; location status: '+feed.location.status+'; verified locations: '+feed.location.verified)}
 }catch(e){
  await writeJSON(stateFile,state);await writeJSON(cacheFile,regionCache);
  await writeJSON(statusFile,{schemaVersion:1,checkedAt:kst(Date.now()),collection:{status:'failed',lastSuccessAt:previous.checkedAt||null,error:e.message},location:previous.location||{status:'not-checked',checkedAt:null}});throw e;
 }finally{if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'publish='+String(publish)+'\n')}
}
if(require.main===module)run().catch(e=>{console.error('Purchase collection failed; previous feed retained: '+e.message);process.exitCode=1});
module.exports={normalize,merge,collect,purchaseFetch};

