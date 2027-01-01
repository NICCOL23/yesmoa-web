'use strict';
const {regionFromAddress}=require('./notice-policy.cjs');
const endpoint='https://apis.data.go.kr/1230000/ao/UsrInfoService02/getDminsttInfo02';
const stamp=t=>new Date(t+32400000).toISOString().slice(0,16).replace('T',' ');
async function enrichRegions(notices,call,cache={},now=Date.now(),limit=100){
 let lookups=0,unavailable=false,budgetPending=false,errorCode=null;
 const currentYear=Number(stamp(now).slice(0,4)),floorYear=1990;
 const codes=[...new Set(notices.map(n=>n.institutionCode).filter(Boolean).map(String))];
 // Annual change-date windows avoid provider error 07. Empty-window cursors
 // persist so subsequent scheduled runs resume fairly without fabricated regions.
 const pending=new Set(codes.filter(code=>!cache[code]?.region||now-cache[code].checkedAt>7*86400000));
 while(pending.size&&!unavailable&&!budgetPending){
  for(const code of [...pending]){
   if(lookups>=limit||(typeof call.remaining==='function'&&call.remaining()<=0)){budgetPending=true;break}
   let saved=cache[code]||{};
   if(!saved.scan||(saved.scan.completedAt&&now-saved.scan.completedAt>7*86400000))saved={...saved,scan:{year:currentYear}};
   const year=saved.scan.year;
   if(!Number.isInteger(year)||year<floorYear){pending.delete(code);continue}
   lookups++;
   try{
    const result=await call(endpoint,{inqryDiv:2,inqryBgnDt:year+'01010000',inqryEndDt:year===currentYear?stamp(now).replace(/[- :]/g,''):year+'12312359',dminsttCd:code,type:'json',pageNo:1,numOfRows:100});
    const exact=result.rows.filter(r=>String(r.dminsttCd)===code&&r.dltYn!=='Y');
    const row=exact.length===1?exact[0]:null;
    const address=row&&[row.adrs,row.dminsttAddr,row.dminsttAdrs,row.addr].find(v=>regionFromAddress(v));
    if(address){
     cache[code]={checkedAt:now,region:regionFromAddress(address),address,source:endpoint,sourceInquiry:2,sourceYear:year};
     pending.delete(code);
    }else{
     cache[code]={...saved,scan:{year:year-1,...(year===floorYear?{completedAt:now}:{})}};
     if(year===floorYear)pending.delete(code);
    }
   }catch(e){
    if(e.code==='API_BUDGET_EXCEEDED'){budgetPending=true;break}
    unavailable=true;errorCode=/SERVICE_KEY_IS_NOT_REGISTERED_ERROR/.test(e.message)?'SERVICE_KEY_IS_NOT_REGISTERED_ERROR':/API response code (20|30)|API HTTP 403/.test(e.message)?'ACCESS_DENIED':/API response code 07/.test(e.message)?'QUERY_RANGE_ERROR':'LOOKUP_UNAVAILABLE';
    console.warn('Institution location lookup unavailable; unverified locations retained ('+errorCode+')');break;
   }
  }
 }
 for(const n of notices){const saved=cache[n.institutionCode];if(saved?.region){n.region=saved.region;n.locationAddress=saved.address;n.regionBasis='institution-address'}}
 const verified=notices.filter(n=>n.region).length;
 const status=unavailable?(['SERVICE_KEY_IS_NOT_REGISTERED_ERROR','ACCESS_DENIED'].includes(errorCode)?'blocked':'unavailable'):verified===notices.length?'complete':budgetPending?'pending':'partial';
 const lastSuccess=codes.map(code=>cache[code]).filter(n=>n?.region).reduce((latest,n)=>Math.max(latest,n.checkedAt),0);
 return {status,checkedAt:lookups?stamp(now):null,lastSuccessAt:lastSuccess?stamp(lastSuccess):null,lookups,unavailable,errorCode,verified,total:notices.length};
}
module.exports={enrichRegions};
