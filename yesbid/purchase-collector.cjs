'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {client,apiDate}=require('./collector.cjs');
const {classifyPurchase,validPurchase}=require('./purchase-rules.cjs');
const {regionFromAddress}=require('./notice-policy.cjs');
const {enrichRegions}=require('./institution-regions.cjs');
const kst=n=>new Date(n+32400000).toISOString().slice(0,16).replace('T',' ');
const compact=s=>s.replace(/[- :]/g,'');
const keywords=['컴퓨터','노트북','모니터','전자칠판','전산','정보화','워크스테이션','키보드','마우스','웹캠','헤드셋','프린터','복합기','스캐너','토너','잉크','소프트웨어','라이선스','라이센스','사용권','메모리','SSD','GPU','서버','스토리지','네트워크','스위치','일체형','터치','주변기기'];
const base='https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/';
async function pages(call,op,params){let rows=[],total;for(let pageNo=1;pageNo<=100;pageNo++){const result=await call(base+op,{...params,type:'json',numOfRows:100,pageNo});if(total!==undefined&&total!==result.total)throw Error('Changing API result');total=result.total;rows.push(...result.rows);if(rows.length===total)return rows;if(rows.length>total)throw Error('Invalid API count')}throw Error('Pagination limit')}
function normalize(n,now){
 const title=String(n.bidNtceNm||''),items=[n.purchsObjPrdctList,n.dtilPrdctClsfcNoNm,n.prdctClsfcNoNm].filter(Boolean).join(' · ')||title;
 if(!n.bidNtceNo||/취소/.test(String(n.ntceKindNm))||!n.bidClseDt)return null;
 const categories=classifyPurchase(title,items);if(!categories.length)return null;
 const url=new URL(n.bidNtceDtlUrl||n.bidNtceUrl);if(url.protocol!=='https:'||url.hostname!=='www.g2b.go.kr')throw Error('Invalid official URL');
 const row={id:n.bidNtceNo+'-'+String(n.bidNtceOrd||'000'),number:String(n.bidNtceNo),order:String(n.bidNtceOrd||'000'),source:'g2b',organization:String(n.dminsttNm||n.ntceInsttNm||''),title,items:items.slice(0,1900),publishedAt:apiDate(n.bidNtceDt,true),deadline:apiDate(n.bidClseDt),url:url.href,disposition:'purchase',cancelled:false,categories};
 row.institutionCode=String(n.dminsttCd||n.ntceInsttCd||'');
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
 const call=options.call||client(key),checkedAt=kst(now),end=checkedAt,begin=kst(now-6*86400000).slice(0,10)+' 00:00';
 const raw=[];
 for(const word of keywords)raw.push(...await pages(call,'getBidPblancListInfoThngPPSSrch02',{inqryDiv:1,inqryBgnDt:compact(begin),inqryEndDt:compact(end),bidNtceNm:word}));
 // Re-read active IDs independently of their title so a renamed cancellation removes the old listing.
 const active=(previous.notices||[]).filter(n=>validPurchase(n,now));const rechecked=new Set();
 for(const n of active){const number=n.number||n.id.replace(/-\d+$/,'');if(rechecked.has(number))continue;rechecked.add(number);raw.push(...await pages(call,'getBidPblancListInfoThng02',{inqryDiv:2,bidNtceNo:number}));}
 const notices=merge(previous,raw,now);
 if(options.regionCache)await enrichRegions(notices,options.regionCall||client(key),options.regionCache,now);
 return {schemaVersion:1,checkedAt,recheckCursor:0,recheckedCount:rechecked.size,notices};
}
async function run(){
 if(!process.env.G2B_SERVICE_KEY)throw Error('Missing G2B secret');
 const file=path.join(__dirname,'purchases.json');let previous={notices:[]};try{previous=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 const cacheFile=path.join(__dirname,'institution-cache.json');let regionCache={};try{regionCache=JSON.parse(await fs.readFile(cacheFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 const feed=await collect(process.env.G2B_SERVICE_KEY,previous,Date.now(),{regionCache});
 await fs.writeFile(file+'.tmp',JSON.stringify(feed,null,2)+'\n');await fs.rename(file+'.tmp',file);
 await fs.writeFile(cacheFile,JSON.stringify(regionCache));
 console.log('Verified active purchase notices: '+feed.notices.length+'; rechecked active IDs: '+feed.recheckedCount+'; verified locations: '+feed.notices.filter(n=>n.region).length);
}
if(require.main===module)run().catch(e=>{console.error('Purchase collection failed; previous feed retained: '+e.message);process.exitCode=1});
module.exports={normalize,merge,collect};

