(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.YBDisabilityEvidence=api})(typeof window==='object'?window:globalThis,function(){
'use strict';
function verified(n,records,now=Date.now()){
 if(n.disposition!=='purchase'||n.cancelled||/취소|철회|매각|불용|불하/.test(n.title||''))return false;
 const end=Date.parse(String(n.deadline||'').replace(' ','T')+':00+09:00');
 if(!Number.isFinite(end)||end<=now)return false;
 return (Array.isArray(records)?records:[]).some(e=>{
  if(e.status!=='verified'||!['eligibility','preference'].includes(e.kind)||e.noticeId!==n.id||e.noticeUrl!==n.url||e.title!==n.title||e.deadline!==n.deadline||e.publishedAt!==n.publishedAt)return false;
  const checked=Date.parse(e.verifiedAt),until=Date.parse(e.validUntil);
  if(!Number.isFinite(checked)||!Number.isFinite(until)||checked>now||until<=now||until-checked>7*86400000||!e.reviewer||!/^[a-f0-9]{64}$/.test(e.documentSha256||''))return false;
  let u;try{u=new URL(e.sourceUrl)}catch{return false}
  if(u.protocol!=='https:'||u.hostname!=='www.g2b.go.kr')return false;
  const quote=String(e.quote||'');
  if(quote.length<15||quote.length>1500||!quote.includes('장애인기업')||/장애인기업.{0,30}(?:제외|참여\s*불가|해당\s*없음|가점\s*없음|우대\s*없음)/.test(quote))return false;
  return e.kind==='eligibility'?/참가자격|참여자격|참가\s*가능|참여\s*가능|견적.{0,20}자격/.test(quote):/가점|가산점|우대|우선\s*구매/.test(quote);
 });
}
return {verified};
});

