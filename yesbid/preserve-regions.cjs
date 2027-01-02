'use strict';
const {regionFromAddress}=require('./notice-policy.cjs');
function seedPublishedRegions(notices,cache,snapshot){
 const activeCodes=new Set(notices.map(n=>String(n.institutionCode||'')));
 for(const n of [...notices,...(snapshot.notices||[])]){const code=String(n.institutionCode||''),region=regionFromAddress(n.locationAddress);if(!code||!activeCodes.has(code)||cache[code]?.region||n.regionBasis!=='institution-address'||!region||region!==n.region)continue;cache[code]={...(cache[code]||{}),region,address:n.locationAddress,checkedAt:0,source:'previously-published-institution-address',preservedFrom:snapshot.snapshotAt||null};}
 return cache;
}
module.exports={seedPublishedRegions};
