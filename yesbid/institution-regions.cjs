'use strict';
const {regionFromAddress}=require('./notice-policy.cjs');
const endpoint='https://apis.data.go.kr/1230000/ao/UsrInfoService02/getDminsttInfo02';
async function enrichRegions(notices,call,cache={},now=Date.now(),limit=100){
 let lookups=0,unavailable=false,budgetPending=false,errorCode=null;
 const inqryEndDt=new Date(now+32400000).toISOString().slice(0,16).replace(/[-T:]/g,'');
 for(const n of notices){
  const code=n.institutionCode;if(!code)continue;
  let saved=cache[code];
  if(!saved||now-saved.checkedAt>7*86400000){
   if(unavailable||lookups>=limit)continue;
   if(typeof call.remaining==='function'&&call.remaining()<=0){budgetPending=true;continue}lookups++;
   try{
    // Official reference: inquiry 1/2 requires both date bounds; code is an optional exact filter.
    const result=await call(endpoint,{inqryDiv:1,inqryBgnDt:'199001010000',inqryEndDt,dminsttCd:code,type:'json',pageNo:1,numOfRows:100});
    const exact=result.rows.filter(r=>String(r.dminsttCd)===String(code)&&r.dltYn!=='Y');
    if(exact.length!==1)continue;
    const row=exact[0],address=[row.adrs,row.dminsttAddr,row.dminsttAdrs,row.addr].find(v=>regionFromAddress(v))||'';
    const region=regionFromAddress(address);saved={checkedAt:now,region,address};cache[code]=saved;
   }catch(e){
    if(e.code==='API_BUDGET_EXCEEDED'){budgetPending=true;continue}
    unavailable=true;errorCode=/SERVICE_KEY_IS_NOT_REGISTERED_ERROR/.test(e.message)?'SERVICE_KEY_IS_NOT_REGISTERED_ERROR':/API response code (20|30)|API HTTP 403/.test(e.message)?'ACCESS_DENIED':'LOOKUP_UNAVAILABLE';
    console.warn('Institution location lookup unavailable; unverified locations retained ('+errorCode+')');continue;
   }
  }
  if(saved?.region){n.region=saved.region;n.locationAddress=saved.address;n.regionBasis='institution-address'}
 }
 const verified=notices.filter(n=>n.region).length;
 const status=unavailable?(['SERVICE_KEY_IS_NOT_REGISTERED_ERROR','ACCESS_DENIED'].includes(errorCode)?'blocked':'unavailable'):verified===notices.length?'complete':budgetPending?'pending':'partial';
 const lastSuccess=notices.map(n=>cache[n.institutionCode]).filter(n=>n?.region).reduce((latest,n)=>Math.max(latest,n.checkedAt),0);
 const stamp=t=>new Date(t+32400000).toISOString().slice(0,16).replace('T',' ');
 return {status,checkedAt:lookups?stamp(now):null,lastSuccessAt:lastSuccess?stamp(lastSuccess):null,lookups,unavailable,errorCode,verified,total:notices.length};
}
module.exports={enrichRegions};

