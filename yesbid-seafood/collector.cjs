'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {client,apiDate}=require('../yesbid/collector.cjs');
const {apiFetch}=require('../yesbid/api-transport.cjs');
const {regionFromAddress}=require('../yesbid/notice-policy.cjs');
const {enrichRegions}=require('../yesbid/institution-regions.cjs');
const base='https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/';
const keywords=['수산물','수산품','어패류','수산식품','식자재','급식품','농수공','부식','납품업체'];
const stamp=n=>new Date(n+32400000).toISOString().slice(0,16).replace('T',' ');
const compact=s=>s.replace(/[- :]/g,'');
const seafood=/수산물|수산품|수산식품|어패류|생선류|냉동어류/;
const rejected=/사료|먹이생물|동물원|수족관|수조|수질|분석기|연구장비|가공설비|비늘제거기|탈각기|어패류세척기|건조기|도시락|위탁급식|운반위탁|급식\s*위탁|수산물\s*(?:검사|검역|운송|배송|가공)\s*용역|폐기물|매각|매도|불하/;
function unrelated(title){return rejected.test(title)||(!seafood.test(title)&&/김치류|축산물류|육류\s*구매|가금류\s*구매|양곡\s*구매|쌀\s*구매/.test(title));}
function valid(n,now=Date.now()){return n&&!n.cancelled&&!/취소|철회/.test(n.title||'')&&Date.parse(n.deadline.replace(' ','T')+':00+09:00')>now;}
function kind(n){const t=n.bidNtceNm||'';if(/(?:납품|공급|식자재).{0,24}(?:업체|업자).{0,12}(?:모집|선정|선발)|(?:납품|공급)\s*업체\s*등록/.test(t))return 'supplier';return /수의|견적/.test([t,n.cntrctCnclsMthdNm,n.bidMethdNm,n.sucsfbidMthdNm].join(' '))?'quote':'bid';}
function normalize(n,now){
 if(!n.bidNtceNo||!n.bidClseDt||/취소|철회/.test(n.ntceKindNm||'')||unrelated(n.bidNtceNm||''))return null;
 let u;try{u=new URL(n.bidNtceDtlUrl||n.bidNtceUrl)}catch{return null}if(u.protocol!=='https:'||u.hostname!=='www.g2b.go.kr'||u.username||u.password)return null;
 const row={id:String(n.bidNtceNo)+'-'+String(n.bidNtceOrd||'000'),number:String(n.bidNtceNo),order:String(n.bidNtceOrd||'000'),title:String(n.bidNtceNm||''),organization:String(n.dminsttNm||n.ntceInsttNm||''),institutionCode:String(n.dminsttCd||n.ntceInsttCd||''),publishedAt:apiDate(n.bidNtceDt,true),deadline:apiDate(n.bidClseDt),url:u.href,source:'g2b',kind:kind(n),cancelled:false,documents:[],locationAddress:String(n.dminsttAddr||n.dminsttAdrs||''),regionBasis:'unknown',disability:{status:'unverified',clauses:[]}};
 row.region=regionFromAddress(row.locationAddress);if(row.region)row.regionBasis='institution-address';
 const itemText=[n.purchsObjPrdctList,n.dtilPrdctClsfcNoNm,n.prdctClsfcNoNm].filter(Boolean).join(' · ');row.items=itemText.slice(0,1900);
 row.scope=seafood.test(row.title)?'title-confirmed':seafood.test(itemText)?'api-items-confirmed':'attachment-required';
 row.scopeEvidence=row.scope==='title-confirmed'?{text:row.title,source:row.url}:row.scope==='api-items-confirmed'?{text:itemText.slice(0,1900),source:row.url}:null;
 for(let i=1;i<=10;i++){try{const v=new URL(n['ntceSpecDocUrl'+i]);if(v.protocol==='https:'&&v.hostname==='www.g2b.go.kr'&&v.searchParams.get('bidPbancNo')===row.number&&v.searchParams.get('bidPbancOrd')===row.order)row.documents.push({url:v.href,name:String(n['ntceSpecFileNm'+i]||'')})}catch{}}
 row.documentsPossiblyTruncated=Boolean(n.ntceSpecDocUrl10);
 row.contractMethod=String(n.cntrctCnclsMthdNm||'');row.bidMethod=String(n.bidMethdNm||'');
 return valid(row,now)?row:null;
}
function excerpts(text,term,radius=180){const out=[];let p=0;while(out.length<4&&(p=text.indexOf(term,p))>=0){out.push(text.slice(Math.max(0,p-radius),p+term.length+radius).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,' ').replace(/\s+/g,' ').trim());p+=term.length}return out;}
function proofScore(text,name){let score=0;if(/납\s*품\s*품\s*목|품\s*명|품\s*목/.test(text))score+=7;if(/농산물|축산물|공산품|가금류|곡류/.test(text))score+=2;if(/공고|규격|내역/.test(name))score+=3;if(/원산지|냉장온도|냉동온도|국내산/.test(text))score+=2;if(/신청서|신청\s*서류|입찰서류|별지/.test(name))score-=7;if(/현황|㎡|인증확인서류|해당\s*업체/.test(text))score-=8;if(/농수산물품질관리법|농수산물의\s*원산지|확인요령/.test(text))score-=5;return score;}
async function inspect(row,cache,readDoc,fetchImpl=fetch){
 const fingerprint=JSON.stringify(['raw-food-v3',row.title,row.deadline,row.documents]);const old=cache[row.id];
 if(old?.fingerprint===fingerprint&&Date.now()-old.checkedAt<4*3600000)return {...row,...old.result};
 const reports=[],clauses=[];let scope=row.scope,evidence=row.scopeEvidence,best=-Infinity;let delivery=null;
 for(const d of row.documents){try{
  const response=await fetchImpl(d.url,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('Document HTTP');const b=Buffer.from(await response.arrayBuffer());if(b.length>16e6)throw Error('Document size');
  const text=await readDoc(b,d.name,{ocr:false});if(text.trim().length<80)throw Error('Unreadable document');
  reports.push({name:d.name,url:d.url,status:'read',characters:text.length});
  const proof=excerpts(text,'수산물',110).concat(excerpts(text,'어패류',110));
  if(row.scope==='attachment-required')for(const quote of proof){const score=proofScore(quote,d.name);if(score>=3&&score>best){best=score;scope='attachment-confirmed';evidence={text:quote,source:d.url};}}
  const conditionText=text.replace(/중[·ㆍ․\s]*소기업[·ㆍ․\s]*소상공인\s*및\s*장애인기업\s*확인요령/g,'중소기업 확인요령');
  for(const quote of excerpts(conditionText,'장애인기업',260))clauses.push({text:quote,source:d.url,name:d.name,review:'automatic-excerpt-not-eligibility-decision'});
  const address=text.replace(/[\x00-\x1f]/g,' ').match(/납\s*품\s*장\s*소\s*[:：\-]?\s*(?:[①-⑳\d.)\s]*)(부산광역시|울산광역시|경상남도|서울특별시|경기도|대구광역시|경상북도|전라남도|전라북도|충청남도|충청북도|인천광역시|대전광역시|광주광역시|강원특별자치도|제주특별자치도)[^\n\r]{0,120}/);
  if(address&&!delivery){const value=address[0].replace(/^납\s*품\s*장\s*소\s*[:：\-]?\s*/,'').replace(/\s+/g,' ').trim();delivery={address:value,region:regionFromAddress(address[1]),source:d.url};}
 }catch{reports.push({name:d.name,url:d.url,status:'unreadable'})}}
 const result={scope,scopeEvidence:evidence,...(delivery?{deliveryLocation:delivery}:{}),documentReview:{checkedAt:stamp(Date.now()),reports,complete:reports.length>0&&reports.every(r=>r.status==='read')&&!row.documentsPossiblyTruncated},disability:{status:clauses.length?'source-text-found':'unverified',clauses}};
 cache[row.id]={fingerprint,checkedAt:Date.now(),result};return {...row,...result};
}
function carryConditions(notices,previous){const byId=new Map((previous.notices||[]).map(n=>[n.id,n]));for(const n of notices){const old=byId.get(n.id);if(old?.conditions&&JSON.stringify([n.title,n.deadline,n.documents])===JSON.stringify([old.title,old.deadline,old.documents]))for(const k of ['conditions','attachmentReview','attachmentReviewAttempt','conditionCollection'])if(old[k]!==undefined)n[k]=old[k];}return notices;}
async function collect(key,previous,cache={},now=Date.now(),options={}){
 const call=options.call||client(key,apiFetch),raw=[];
 async function pages(op,params){const rows=[];let total;for(let pageNo=1;pageNo<=50;pageNo++){const r=await call(base+op,{...params,type:'json',numOfRows:100,pageNo});if(total!==undefined&&total!==r.total)throw Error('Changing API result');total=r.total;rows.push(...r.rows);if(rows.length===total)return rows;if(rows.length>total)throw Error('Invalid count')}throw Error('Pagination limit')}
 const since=previous.checkedAt?Math.min(now-6*86400000,Date.parse(previous.checkedAt.replace(' ','T')+':00+09:00')-86400000):now-30*86400000;
 for(let from=Math.max(now-30*86400000,since);from<now;from+=6*86400000){for(const keyword of keywords){raw.push(...await pages('getBidPblancListInfoThngPPSSrch02',{inqryDiv:1,inqryBgnDt:compact(stamp(from).slice(0,10))+'0000',inqryEndDt:compact(stamp(Math.min(now,from+6*86400000))),bidNtceNm:keyword}));}}
 // Re-query every live number independently of title, so cancellation/changed lots disappear.
 const missing=new Set();for(const n of (previous.notices||[]).filter(n=>valid(n,now))){const exact=(await pages('getBidPblancListInfoThng02',{inqryDiv:2,bidNtceNo:n.number})).filter(x=>String(x.bidNtceNo)===n.number);if(!exact.length)missing.add(n.number);else raw.push(...exact);}
 const latest=new Map();for(const n of raw){if(!n.bidNtceNo)continue;const old=latest.get(n.bidNtceNo);if(!old||Number(n.bidNtceOrd)>=Number(old.bidNtceOrd))latest.set(n.bidNtceNo,n)}
 const normalized=[...latest.values()].map(n=>normalize(n,now)).filter(Boolean);
 console.log('Seafood search completed: '+normalized.length+' open food candidates; '+(call.callsUsed?.()||0)+' API calls');
 let {readDocument}=options.readDocument?{readDocument:options.readDocument}:await import('../yesbid/disability-documents.mjs');
 const docs=cache.documents||(cache.documents={}),checked=[];let processed=0,pending=0;
 // Resume least recently reviewed candidates first, rather than starving rows beyond the batch.
 normalized.sort((a,b)=>(docs[a.id]?.checkedAt||0)-(docs[b.id]?.checkedAt||0));
 const reviewStart=Date.now();for(const n of normalized){if(missing.has(n.number))continue;
  const fresh=docs[n.id]?.fingerprint===JSON.stringify(['raw-food-v3',n.title,n.deadline,n.documents])&&Date.now()-docs[n.id].checkedAt<4*3600000;
  if(!fresh&&(processed>=60||Date.now()-reviewStart>360000)){pending++;if(n.scope!=='attachment-required')checked.push(n);continue}
  checked.push(await inspect(n,docs,readDocument,options.documentFetch));if(!fresh)processed++;
 }
 console.log('Seafood original attachments: '+processed+' candidates reviewed; '+pending+' pending');
 const notices=checked.filter(n=>n.scope!=='attachment-required'&&valid(n,Date.now()));
 const location=await enrichRegions(notices,call,cache.regions||(cache.regions={}),now,Math.min(80,call.remaining?.()??80));
 for(const n of notices)if(n.deliveryLocation?.region){n.institutionAddress=n.locationAddress;n.institutionRegion=n.region;n.locationAddress=n.deliveryLocation.address;n.region=n.deliveryLocation.region;n.regionBasis='delivery-address';}
 carryConditions(notices,previous);
 notices.sort((a,b)=>Number(!['부산','울산','경남'].includes(a.region))-Number(!['부산','울산','경남'].includes(b.region))||a.deadline.localeCompare(b.deadline));
 return {schemaVersion:1,domain:'seafood-supply-notices',checkedAt:stamp(Date.now()),run:{id:process.env.GITHUB_RUN_ID||null,attempt:process.env.GITHUB_RUN_ATTEMPT||null,event:process.env.GITHUB_EVENT_NAME||'local'},coverage:{g2b:'completed',eat:'not-integrated',s2b:'not-integrated',regionalBoards:'route-links-only'},location,review:{candidates:normalized.length,documentsProcessed:processed,pending,unconfirmedScope:checked.filter(n=>n.scope==='attachment-required').length},notices};
}
async function main(){const dir=__dirname,read=async(name,fallback)=>{try{return JSON.parse(await fs.readFile(path.join(dir,name),'utf8'))}catch{return fallback}};
 const previous=await read('notices.json',{schemaVersion:1,domain:'seafood-supply-notices',checkedAt:null,notices:[]}),cache=await read('cache.json',{}),status={at:stamp(Date.now()),runId:process.env.GITHUB_RUN_ID,event:process.env.GITHUB_EVENT_NAME,attempt:process.env.GITHUB_RUN_ATTEMPT,status:'failed',lastSuccessAt:previous.checkedAt};
 try{if(!process.env.G2B_SERVICE_KEY)throw Error('Missing approved API secret');const feed=await collect(process.env.G2B_SERVICE_KEY,previous,cache);await fs.writeFile(path.join(dir,'notices.json.tmp'),JSON.stringify(feed,null,2)+'\n');await fs.rename(path.join(dir,'notices.json.tmp'),path.join(dir,'notices.json'));status.status='completed';status.lastSuccessAt=feed.checkedAt;status.count=feed.notices.length;console.log('Seafood official collection completed: '+feed.notices.length+' notices');}
 catch(e){status.error=String(e.message).replace(/https?:\S+/g,'[endpoint]').slice(0,160);console.error('Seafood collection failed; previous feed retained');process.exitCode=1;}
 finally{await fs.writeFile(path.join(dir,'cache.json'),JSON.stringify(cache));await fs.writeFile(path.join(dir,'status.json'),JSON.stringify(status,null,2)+'\n');}
}
if(require.main===module)main();module.exports={carryConditions,normalize,valid,kind,excerpts,inspect,collect,unrelated};
