(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.YBScrapPolicy=api})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const metals=/고철|고재|철스크랩|철\s*스크랩|비철|폐전선|폐케이블|폐동|폐구리|폐알루미늄|폐스테인리스|폐레일|폐차륜|폐계량기|철캔|금속캔|구리\s*스크랩|알루미늄\s*스크랩|스테인리스\s*스크랩/;
 const computers=/컴퓨터|노트북|모니터|서버|전산장비|정보화기기|전자스크랩|회로기판|메인보드|\b(?:PCB|CPU|HDD|SSD|RAM|PC)\b/i;
 function time(s){if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(s)))return NaN;return Date.parse(s.replace(' ','T')+':00+09:00')}
 function related(s){return metals.test(String(s))&&!computers.test(String(s))}
 function active(n,now=Date.now()){return n?.domain==='scrap-metal'&&n.disposition==='sale'&&!n.cancelled&&!n.closed&&!/취소|철회|매각\s*중단/.test(n.title||'')&&related((n.title||'')+' '+(n.items||''))&&!/구매|구입|매입|임대|임차|처리\s*용역|수집.*운반.*용역/.test(n.title||'')&&time(n.deadline)>now}
 const names=[['부산','부산광역시'],['울산','울산광역시'],['경남','경상남도'],['서울','서울특별시'],['대구','대구광역시'],['인천','인천광역시'],['광주','광주광역시'],['대전','대전광역시'],['세종','세종특별자치시'],['경기','경기도'],['강원','강원특별자치도','강원도'],['충북','충청북도'],['충남','충청남도'],['전북','전북특별자치도','전라북도'],['전남','전라남도'],['경북','경상북도'],['제주','제주특별자치도']];
 function region(address){const s=String(address||'').trim();for(const a of names)if(a.some(v=>s===v||s.startsWith(v+' ')))return a[0];return ''}
 function priority(n){return ({'부산':0,'울산':1,'경남':2})[n.region]??3}
 function compare(a,b){return priority(a)-priority(b)||b.publishedAt.localeCompare(a.publishedAt)||a.deadline.localeCompare(b.deadline)||a.id.localeCompare(b.id)}
 function official(n){try{const u=new URL(n.url);return u.protocol==='https:'&&!u.username&&!u.password&&({'onbid':'www.onbid.co.kr','g2b':'www.g2b.go.kr'})[n.source]===u.hostname}catch{return false}}
 function validate(feed){if(feed?.schemaVersion!==1||feed.domain!=='scrap-metal'||!Array.isArray(feed.notices)||feed.notices.length>10000)throw Error('Invalid scrap feed');const ids=new Set();for(const n of feed.notices){if(!n.id||ids.has(n.id)||!official(n)||!related(n.title+' '+n.items)||!Number.isFinite(time(n.deadline))||n.domain!=='scrap-metal'||n.disposition!=='sale')throw Error('Invalid scrap notice');ids.add(n.id)}return feed}
 return {related,active,time,region,priority,compare,official,validate};
});
