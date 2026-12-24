'use strict';
const {regionFromAddress}=require('./notice-policy.cjs');
const endpoint='https://apis.data.go.kr/1230000/ao/UsrInfoService02/getDminsttInfo02';
async function enrichRegions(notices,call,cache={},now=Date.now(),limit=100){
 let lookups=0,unavailable=false;
 const inqryEndDt=new Date(now+32400000).toISOString().slice(0,16).replace(/[-T:]/g,'');
 for(const n of notices){
  const code=n.institutionCode;if(!code)continue;
  let saved=cache[code];
  if(!saved||now-saved.checkedAt>7*86400000){
   if(unavailable||lookups>=limit)continue;lookups++;
   try{
    // Official reference: inquiry 1/2 requires both date bounds; code is an optional exact filter.
    const result=await call(endpoint,{inqryDiv:1,inqryBgnDt:'199001010000',inqryEndDt,dminsttCd:code,type:'json',pageNo:1,numOfRows:100});
    const exact=result.rows.filter(r=>String(r.dminsttCd)===String(code)&&r.dltYn!=='Y');
    if(exact.length!==1)continue;
    const row=exact[0],address=[row.adrs,row.dminsttAddr,row.dminsttAdrs,row.addr].find(v=>regionFromAddress(v))||'';
    const region=regionFromAddress(address);saved={checkedAt:now,region,address};cache[code]=saved;
   }catch(e){
    unavailable=true;console.warn('Institution location lookup unavailable; unverified locations retained ('+String(e.message).replace(/[^A-Za-z0-9 ()_-]/g,'').slice(0,100)+')');continue;
   }
  }
  if(saved?.region){n.region=saved.region;n.locationAddress=saved.address;n.regionBasis='institution-address'}
 }
 return {lookups,unavailable,verified:notices.filter(n=>n.region).length};
}
module.exports={enrichRegions};

