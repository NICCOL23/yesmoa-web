'use strict';
// Independent namespace: never imports or writes the computer collector or feeds.
const fs=require('node:fs/promises'),path=require('node:path'),https=require('node:https');
const policy=require('./policy.cjs');
require('node:dns').setDefaultResultOrder('ipv4first');
const agent=new https.Agent({keepAlive:true,maxSockets:2,family:4});
const kst=t=>new Date(t+32400000).toISOString().slice(0,16).replace('T',' '),compact=s=>s.replace(/[- :]/g,'');
function date(v,day=false){let s=String(v??'').trim();if(/^\d{8}(\d{4})?$/.test(s))s=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+(s.length===12?' '+s.slice(8,10)+':'+s.slice(10,12):'');s=s.slice(0,day?10:16);const t=policy.time(day?s+' 00:00':s);if(!Number.isFinite(t)||kst(t).slice(0,10)!==s.slice(0,10))throw Error('Invalid API date');return s}
let connectionAttempt=0;
async function request(url){
 // Select only addresses returned by public DNS; preserve the original TLS hostname.
 const addresses=await require('node:dns/promises').lookup(url.hostname,{all:true,family:4});
 const address=addresses[(connectionAttempt++)%addresses.length];
 return new Promise((resolve,reject)=>{let timer;const req=https.get(url,{agent:false,family:4,lookup:(host,opts,cb)=>{if(opts.all)cb(null,[address]);else cb(null,address.address,address.family)}},res=>{let body='',size=0;res.setEncoding('utf8');res.on('data',c=>{size+=c.length;if(size>16000000)req.destroy(Error('Response too large'));else body+=c});res.on('end',()=>{clearTimeout(timer);resolve({status:res.statusCode,body})});res.on('error',()=>{clearTimeout(timer);reject(Error('API response interrupted'))})});timer=setTimeout(()=>{const e=Error('API deadline');e.code='API_CONNECT_DEADLINE';req.destroy(e)},30000);req.on('error',e=>{clearTimeout(timer);reject(Error('API network '+String(e.code||'failure').replace(/[^A-Z_0-9]/g,'')))})});
}
function items(raw){const r=raw.response??raw['nkoneps.com.response.ResponseError']??raw;if(String(r.header?.resultCode)!=='00')throw Error('API result '+String(r.header?.resultCode||'missing'));const b=r.body,total=Number(b?.totalCount);if(!Number.isSafeInteger(total)||total<0)throw Error('API count missing');const a=b.items?.item??b.items,rows=Array.isArray(a)?a:a&&typeof a==='object'?[a]:[];if(total&&!rows.length)throw Error('Incomplete API response');return {rows,total}}
function api(key,fetcher=request){let calls=0;return async(base,params)=>{if(++calls>400)throw Error('API request budget exceeded');const url=new URL(base);for(const [k,v]of Object.entries({...params,serviceKey:key.includes('%')?decodeURIComponent(key):key}))url.searchParams.set(k,String(v));let error;for(let a=0;a<3;a++){try{const r=await fetcher(url);if(r.status!==200)throw Error('API HTTP '+r.status);let json;try{json=JSON.parse(r.body)}catch{const reason=r.body.match(/SERVICE_ACCESS_DENIED_ERROR|SERVICE_KEY_IS_NOT_REGISTERED_ERROR/)?.[0];throw Error(reason||'API non-JSON response')}return items(json)}catch(e){error=e;if(a<2)await new Promise(r=>setTimeout(r,800*(a+1)))}}throw error}}
async function pages(call,url,params){const rows=[];let total;for(let p=1;p<=100;p++){const r=await call(url,{...params,pageNo:p,numOfRows:100});if(total!==undefined&&total!==r.total)throw Error('API changed during paging');total=r.total;rows.push(...r.rows);if(rows.length===total)return rows;if(rows.length>total)throw Error('API count mismatch')}throw Error('API paging limit')}
function onbidRow(n,i,now){
 if(String(n.pbancKindCd)==='0005'||/취소|철회/.test(String(n.onbidPbancNm))||String(i.dspsMthodCd)!=='0001'||!['0001','0002'].includes(String(i.pbctStatCd)))return null;
 const item=String(i.onbidCltrNm||''),title=policy.related(item)?item:String(n.onbidPbancNm||'');if(!policy.related(item)||!i.cltrBidEndDt)return null;
 const pbanc=String(i.onbidPbancNo||n.onbidPbancNo||''),pbct=String(i.pbctNo||n.pbctNo||''),number=String(i.cltrMngNo||i.onbidCltrno||'');if(!/^\d+$/.test(pbanc)||!/^\d+$/.test(pbct)||!number)throw Error('Official identifiers missing');
 const address=String(i.cltrAdr||i.cltrRadr||''),row={id:'onbid:'+n.pbancMngNo+':'+number,domain:'scrap-metal',source:'onbid',noticeId:String(n.pbancMngNo),itemNumber:number,title,items:item,organization:String(n.orgNm||''),publishedAt:date(n.pbancYmd,true),deadline:date(i.cltrBidEndDt),locationAddress:address,region:policy.region(address),regionBasis:address?'asset-address':'unknown',url:'https://www.onbid.co.kr/op/cltrpbancinf/pbanc/pbancdtlinf/PbancDtlInqController/mvmnPbancDtl.do?onbidPbancNo='+pbanc+'&pbctNo='+pbct,disposition:'sale',cancelled:false,verifiedAt:kst(now)};
 return policy.active(row,now)?row:null;
}
async function onbid(call,previous,now,cache){
 const today=kst(now).slice(0,10),start=kst(now-60*86400000).slice(0,10),rows=await pages(call,'https://apis.data.go.kr/B010003/OnbidPbancListSrvc2/getPbancList2',{resultType:'json',cltrTypeCd:'0003',prptDivCd:'0007,0010,0005,0004,0002,0003,0006,0008,0011,0013',dspsMthodCd:'0001',opbdDtStart:compact(today),opbdDtEnd:compact(kst(now+90*86400000).slice(0,10)),pbancYmdStart:compact(start),pbancYmdEnd:compact(today)});
 console.log('onbid discovery: '+rows.length+' notice headers');
 const out=[],known=new Set(previous.filter(n=>policy.active(n,now)).map(n=>n.noticeId));let inspected=0;
 for(const n of rows){const id=String(n.pbancMngNo||'');if(!id)throw Error('Onbid notice ID missing');if(String(n.pbancKindCd)==='0005')continue;const title=String(n.onbidPbancNm||'');if(!policy.related(title)&&!/불용|폐자재|폐자원|잡품|재활용|폐기물|철거|발생품/.test(title)&&!known.has(id))continue;
  const fingerprint=JSON.stringify(n),old=cache[id];let list;
  // Cache only negative, unchanged notices; positive lots are rechecked every run.
  if(old?.fingerprint===fingerprint&&old.negative&&now-old.checkedAt<6*3600000)list=old.items;
  else{list=await pages(call,'https://apis.data.go.kr/B010003/OnbidPbancCltrDtlSrvc2/getPbancCltrInf2',{resultType:'json',pbancMngNo:id});cache[id]={fingerprint,checkedAt:now,negative:!list.some(i=>policy.related(i.onbidCltrNm)),items:list};inspected++}
  for(const i of list){const v=onbidRow(n,i,now);if(v)out.push(v)}
 }
 // Full replacement: absent/cancelled/unverified former lots are not carried forward.
 console.log('onbid: '+rows.length+' notices scanned; '+inspected+' detailed; '+out.length+' active metal lots');return [...new Map(out.map(n=>[n.id,n])).values()];
}
function g2bRow(n,now,kind){const title=String(n.bidNtceNm||'');if(!/매각|매도|불하/.test(title)||/취소|철회/.test(String(n.ntceKindNm))||!policy.related(title)||!n.bidClseDt)return null;let url;try{url=new URL(n.bidNtceDtlUrl||n.bidNtceUrl)}catch{throw Error('G2B official URL missing')};const address=String(n.dminsttAddr||n.dminsttAdrs||''),row={id:'g2b:'+n.bidNtceNo+'-'+String(n.bidNtceOrd||'000'),domain:'scrap-metal',source:'g2b',apiKind:kind,number:String(n.bidNtceNo),order:String(n.bidNtceOrd||'000'),title,items:title,organization:String(n.dminsttNm||n.ntceInsttNm||''),publishedAt:date(n.bidNtceDt,true),deadline:date(n.bidClseDt),locationAddress:address,region:policy.region(address),regionBasis:address?'institution-address':'unknown',url:url.href,disposition:'sale',cancelled:false,verifiedAt:kst(now)};if(!policy.official(row))throw Error('G2B nonofficial URL');return policy.active(row,now)?row:null}
async function g2b(call,previous,now){const base='https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/',raw=[],queue=new Map(previous.filter(n=>policy.active(n,now)).map(n=>[n.number,n.apiKind]));
 for(const kind of ['Thng','Etc'])for(const word of ['매각','매도','불하'])for(let age=0;age<30;age+=7){const list=await pages(call,base+'getBidPblancListInfo'+kind+'PPSSrch02',{type:'json',inqryDiv:1,inqryBgnDt:compact(kst(now-(age+6)*86400000).slice(0,10))+'0000',inqryEndDt:compact(kst(now-age*86400000).slice(0,10))+'2359',bidNtceNm:word});for(const n of list)if(policy.related(n.bidNtceNm))queue.set(String(n.bidNtceNo),kind)}
 // Query each exact number without the title filter, so a cancellation or revision wins.
 for(const [id,kind]of queue){if(!id)throw Error('G2B ID missing');const list=await pages(call,base+'getBidPblancListInfo'+kind+'02',{type:'json',inqryDiv:2,bidNtceNo:id});const same=list.filter(n=>String(n.bidNtceNo)===id).sort((a,b)=>Number(b.bidNtceOrd)-Number(a.bidNtceOrd));if(same.length){const row=g2bRow(same[0],now,kind);if(row)raw.push(row)}}
 console.log('g2b: '+queue.size+' exact notices rechecked; '+raw.length+' active metal notices');return raw;
}
async function read(name,fallback){try{return JSON.parse(await fs.readFile(path.join(__dirname,name),'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;return fallback}}
async function write(name,value){const f=path.join(__dirname,name);await fs.writeFile(f+'.tmp',JSON.stringify(value,null,2)+'\n');await fs.rename(f+'.tmp',f)}
async function run(){const now=Date.now(),feed=await read('notices.json',{schemaVersion:1,domain:'scrap-metal',notices:[],sources:{}}),cache=await read('cache.json',{}),status={domain:'scrap-metal',startedAt:kst(now),event:process.env.GITHUB_EVENT_NAME||'local',runId:process.env.GITHUB_RUN_ID||null,sources:{}};let failed=false;
 for(const [source,collect,key]of [['onbid',onbid,process.env.ONBID_SERVICE_KEY],['g2b',g2b,process.env.G2B_SERVICE_KEY]]){try{if(!key)throw Error('Missing API secret');const result=await collect(api(key),feed.notices.filter(n=>n.source===source),now,cache);feed.notices=feed.notices.filter(n=>n.source!==source).concat(result);feed.sources[source]={checkedAt:kst(Date.now()),status:'completed',count:result.length};status.sources[source]={...feed.sources[source]}}catch(e){failed=true;const safe=String(e.message).replace(/https?:\/\/\S+/g,'[url]').slice(0,200);status.sources[source]={status:'failed',attemptedAt:kst(Date.now()),error:safe};console.error(source+': '+safe)}}
 feed.notices=feed.notices.filter(n=>policy.active(n,Date.now())).sort(policy.compare);policy.validate(feed);status.status=failed?'partial':'completed';status.finishedAt=kst(Date.now());if(!failed)feed.checkedAt=status.finishedAt;feed.collectionStatus=status.status;await write('notices.json',feed);await write('status.json',status);await write('cache.json',cache);console.log('scrap-metal: '+feed.notices.length+' active notices published; '+status.status);if(failed)process.exitCode=1;
}
if(require.main===module)run().catch(()=>{console.error('Scrap collector failed; previous public feed retained');process.exitCode=1});
module.exports={api,items,pages,date,onbidRow,onbid,g2bRow,g2b,run};
