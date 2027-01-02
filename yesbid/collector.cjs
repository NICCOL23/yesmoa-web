'use strict';
const fs=require('node:fs/promises');
const {apiFetch}=require('./api-transport.cjs');
const path=require('node:path');
require('node:dns').setDefaultResultOrder('ipv4first');
const {validate,date}=require('./client.cjs');
const {regionFromAddress}=require('./notice-policy.cjs');
const related=/컴퓨터|데스크[톱탑]|모니터|노트북|전산장비|정보화기기|컴퓨터\s*부품|전자스크랩|폐회로|회로카드|메인보드|메모리|\b(?:PCB|CPU|HDD|SSD|RAM|PC)\b/i;
const sale=/매각|매도|불하/;
const rejected=/구매|구입|임차|임대|용역|유지보수|로봇청소기/;
const floor='2026-12-18';
function computerItem(value){
  const s=String(value??'').replace(/(?:태블릿|테블릿)\s*(?:컴퓨터|PC)?/gi,'');
  if(/폴리염화|PCBs|PCB\s*함유/i.test(s))return false;
  return /폐컴퓨터|불용컴퓨터|컴퓨터\s*본체|(?<![가-힣])컴퓨터(?![가-힣])|데스크[톱탑]|모니터|노트북|서버|전산장비|전자스크랩|폐회로|회로카드|메인보드|메모리|스토리지|\b(?:PCB|CPU|HDD|SSD|RAM)\b|(?<![A-Za-z0-9가-힣])PC(?![-_A-Za-z0-9])/i.test(s);
}
const kst=(now)=>new Date(now+32400000).toISOString().slice(0,16).replace('T',' ');
const compact=(s)=>s.replace(/[- :]/g,'');
function apiDate(v,dayOnly=false){
  let s=String(v??'').trim();
  if(/^\d{8}(\d{4})?$/.test(s))s=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+(s.length===12?' '+s.slice(8,10)+':'+s.slice(10,12):'');
  s=s.slice(0,dayOnly?10:16);date(s,dayOnly);return s;
}
function responseItems(raw){
  const r=raw.response??raw['nkoneps.com.response.ResponseError']??raw;
  if(String(r.header?.resultCode)!=='00')throw Error('API response code '+String(r.header?.resultCode??'missing'));
  const b=r.body;
  if(!b||!Number.isSafeInteger(Number(b.totalCount))||Number(b.totalCount)<0)throw Error('Missing count');
  const list=b.items?.item??b.items;
  const rows=Array.isArray(list)?list:list&&typeof list==='object'?[list]:[];
  if(Number(b.totalCount)>0&&!rows.length)throw Error('Incomplete API page');
  return {rows,total:Number(b.totalCount)};
}
function client(key,fetchImpl=fetch){
  let calls=0;
  const decoded=key.includes('%')?decodeURIComponent(key):key;
  const call=async(base,params)=>{
    const url=new URL(base);Object.entries({...params,serviceKey:decoded}).forEach(([k,v])=>url.searchParams.set(k,String(v)));
    let resp;
    for(let attempt=0;attempt<3;attempt++){
      if(calls>=Math.min(200,Math.max(1,Number(process.env.COLLECTOR_MAX_CALLS)||80))){const error=Error('Per-run API budget exhausted; checkpoint resumes next run');error.code='API_BUDGET_EXCEEDED';throw error}calls++;
      try{
        resp=await fetchImpl(url,{signal:AbortSignal.timeout(25000)});
        if(![429,500,502,503,504].includes(resp.status)||attempt===2)break;
        await resp.body?.cancel();
      }catch(e){
        if(attempt===2){
          const code=e?.cause?.code;
          throw Error('API network failure'+(typeof code==='string'&&/^[A-Z_0-9]+$/.test(code)?' ('+code+')':''));
        }
      }
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
    if(!resp.ok){
      let reason='';
      try{const body=await resp.text();reason=body.match(/\b(?:SERVICE_ACCESS_DENIED_ERROR|SERVICE_KEY_IS_NOT_REGISTERED_ERROR|SERVICE_KEY_IS_NOT_REGISTERED|NOT_REGISTERED_SERVICE_KEY|SERVICE_KEY_IS_NOT_REGISTERED_IN_PROVIDER|SERVICE_KEY_IS_NOT_REGISTERED_IN_PORTAL)\b/)?.[0]||''}catch{}
      throw Error('API HTTP '+resp.status+(reason?' ('+reason+')':''));
    }
    let json;try{json=await resp.json();}catch{throw Error('API returned non-JSON');}
    return responseItems(json);
  };
  call.remaining=()=>Math.max(0,Math.min(200,Math.max(1,Number(process.env.COLLECTOR_MAX_CALLS)||80))-calls);
  call.callsUsed=()=>calls;
  return call;
}
async function pages(call,url,params){
  let rows=[],total;
  for(let pageNo=1;pageNo<=50;pageNo++){
    const r=await call(url,{...params,pageNo,numOfRows:100});
    if(total!==undefined&&r.total!==total)throw Error('API changed while paging');
    total=r.total;rows.push(...r.rows);
    if(rows.length>=total){if(rows.length!==total)throw Error('API count mismatch');return rows;}
  }
  throw Error('Pagination limit');
}
function official(value,host){const u=new URL(value);if(u.protocol!=='https:'||u.hostname!==host||u.username||u.password)throw Error('Nonofficial URL');return u.href;}
function mergeBoard(previous,source,rows,checkedAt,seen=new Set()){
  const next=new Map((previous?.notices??[]).filter(n=>!seen.has(n.id)).map(n=>[n.id,n]));
  for(const n of rows)next.set(n.id,n);
  const unique=new Map();
  for(const n of next.values()){
    let key=n.id;
    if(source==='onbid'&&n.url){const u=new URL(n.url);if(u.searchParams.get('onbidPbancNo')&&u.searchParams.get('pbctNo'))key=u.searchParams.get('onbidPbancNo')+':'+u.searchParams.get('pbctNo');}
    unique.set(key,n);
  }
  return {source,checkedAt,notices:[...unique.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.id.localeCompare(b.id))};
}
async function onbid(key,previous,now,cache={},fetchImpl=fetch){
  const call=client(key,fetchImpl),checkedAt=kst(now),today=checkedAt.slice(0,10);
  const notices=await pages(call,'https://apis.data.go.kr/B010003/OnbidPbancListSrvc2/getPbancList2',{
    resultType:'json',cltrTypeCd:'0003',prptDivCd:'0007,0010,0005,0004,0002,0003,0006,0008,0011,0013',dspsMthodCd:'0001',
    opbdDtStart:compact(today),opbdDtEnd:compact(kst(now+90*86400000).slice(0,10)),pbancYmdStart:compact(floor),pbancYmdEnd:compact(today)
  });
  const result=[],seen=new Set();let negativeRefreshes=0;
  notices.sort((a,b)=>Number(Boolean(cache[String(a.pbancMngNo)]))-Number(Boolean(cache[String(b.pbancMngNo)])));
  console.log('onbid: '+notices.length+' notice records; '+Object.keys(cache).length+' cached item lists');
  for(const n of notices){
    const id=String(n.pbancMngNo??'');if(!id)throw Error('Missing Onbid ID');
    seen.add(id);
    if(String(n.pbancKindCd)==='0005')continue;
    const publishedAt=apiDate(n.pbancYmd,true);if(publishedAt<floor)continue;
    // Inspect generic disuse/equipment notices too, even when the title omits computers.
    const title=String(n.onbidPbancNm??'');
    if(n.cltrBidEndDt&&date(apiDate(n.cltrBidEndDt))<=now)continue;
    if(!related.test(title)&&!/불용|물품|장비|전자|폐기|고철|잡품/.test(title))continue;
    const fingerprint=JSON.stringify(n),old=cache[id];
    let items;
    const same=old?.fingerprint===fingerprint;
    const positive=same&&old.items.some(i=>computerItem(i.onbidCltrNm));
    const age=same?now-old.checked:Infinity;
    const deferNegative=same&&!positive&&age>=7*86400000&&negativeRefreshes>=20;
    if(same&&(age<(positive?3600000:7*86400000)||deferNegative))items=old.items;
    else {
      if(same&&!positive)negativeRefreshes++;
      items=await pages(call,'https://apis.data.go.kr/B010003/OnbidPbancCltrDtlSrvc2/getPbancCltrInf2',{resultType:'json',pbancMngNo:id});
      cache[id]={fingerprint,checked:now,items};
    }
    const match=items.filter(i=>String(i.dspsMthodCd)==='0001'&&computerItem(i.onbidCltrNm)&&i.cltrBidEndDt&&['0001','0002','0009'].includes(String(i.pbctStatCd)));
    if(!match.length)continue;
    const deadline=match.map(i=>apiDate(i.cltrBidEndDt)).filter(d=>date(d)>now).sort()[0];
    if(!deadline)continue;
    if(!/^\d+$/.test(String(n.onbidPbancNo))||!/^\d+$/.test(String(n.pbctNo)))throw Error('Missing official link identifiers');
    const addresses=[...new Set(match.map(i=>String(i.cltrAdr||'')).filter(Boolean))];
    const regions=[...new Set(addresses.map(regionFromAddress).filter(Boolean))];
    result.push({id,region:regions.join(' '),locationAddress:addresses.join(' · ').slice(0,1900),regionBasis:regions.length?'asset-address':'unknown',publishedAt,organization:String(n.orgNm??''),title,items:[...new Set(match.map(i=>i.onbidCltrNm))].join(' · ').slice(0,1900),deadline,
      url:'https://www.onbid.co.kr/op/cltrpbancinf/pbanc/pbancdtlinf/PbancDtlInqController/mvmnPbancDtl.do?onbidPbancNo='+n.onbidPbancNo+'&pbctNo='+n.pbctNo,disposition:'sale',cancelled:false});
  }
  return mergeBoard(previous,'onbid',result,checkedAt,seen);
}
async function g2b(key,previous,now,cache={},fetchImpl=fetch){
  const call=client(key,fetchImpl),checkedAt=kst(now),rows=[],seen=new Set();
  // Seven calendar days per API request; rescan overlapping recent days for revisions.
  const start=Math.max(date(floor,true),now-6*86400000);
  for(const op of ['getBidPblancListInfoThngPPSSrch02','getBidPblancListInfoEtcPPSSrch02']){
   for(const keyword of ['매각','매도','불하']){
    const data=await pages(call,'https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/'+op,{type:'json',inqryDiv:1,inqryBgnDt:compact(kst(start).slice(0,10))+'0000',inqryEndDt:compact(checkedAt),bidNtceNm:keyword});
    for(const n of data){
      const id=String(n.bidNtceNo??'')+'-'+String(n.bidNtceOrd??'');if(!n.bidNtceNo)throw Error('Missing G2B ID');seen.add(id);
      const title=String(n.bidNtceNm??'');if(!computerItem(title)||!sale.test(title)||rejected.test(title)||/취소/.test(String(n.ntceKindNm)))continue;
      if(!n.bidClseDt)continue; // Never invent a closing time from opening time.
      const publishedAt=apiDate(n.bidNtceDt,true),deadline=apiDate(n.bidClseDt);
      if(publishedAt<floor||date(deadline)<=now)continue;
      rows.push({id,region:'',publishedAt,organization:String(n.ntceInsttNm??''),title,items:title,deadline,url:official(n.bidNtceDtlUrl||n.bidNtceUrl,'www.g2b.go.kr'),disposition:'sale',cancelled:false});
    }
   }
  }
  return mergeBoard(previous,'g2b',rows,checkedAt,seen);
}
async function run(){
  const dir=__dirname,now=Date.now(),file=path.join(dir,'notices.json');
  const feed=JSON.parse(await fs.readFile(file,'utf8'));
  let cache={};try{cache=JSON.parse(await fs.readFile(path.join(dir,'collector-cache.json'),'utf8'));}catch{}
  const failures=[];
  for(const [source,collect,key] of [['onbid',onbid,process.env.ONBID_SERVICE_KEY],['g2b',g2b,process.env.G2B_SERVICE_KEY]]){
    if(!key){failures.push(source+': missing secret');continue;}
    try{
      const board=await collect(key,feed.boards.find(b=>b.source===source),now,cache,apiFetch);
      validate({schemaVersion:1,boards:[board]},now);
      feed.boards=feed.boards.filter(b=>b.source!==source).concat(board);
      console.log(source+': collection completed, '+board.notices.length+' stored notices');
    }catch(e){failures.push(source+': '+e.message);}
  }
  validate(feed,now);
  await fs.writeFile(file+'.tmp',JSON.stringify(feed,null,2)+'\n');await fs.rename(file+'.tmp',file);
  await fs.writeFile(path.join(dir,'collector-cache.json'),JSON.stringify(cache));
  if(failures.length){console.error(failures.join('\n'));process.exitCode=1;}
}
if(require.main===module)run().catch(()=>{console.error('Collector failed; existing feed retained');process.exitCode=1;});
module.exports={apiDate,responseItems,client,mergeBoard,onbid,g2b,run,computerItem};

