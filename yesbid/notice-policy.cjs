(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.YBNoticeRules=api})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const saleItems=/컴퓨터|데스크[톱탑]|모니터|노트북|서버|전산장비|정보화기기|전자스크랩|폐회로|회로기판|회로카드|메인보드|마더보드|그래픽카드|중앙처리장치|저장장치|메모리|스토리지|\b(?:PCB|CPU|HDD|SSD|RAM|PC)\b/i;
 const regionNames=[['서울','서울특별시'],['부산','부산광역시'],['대구','대구광역시'],['인천','인천광역시'],['광주','광주광역시'],['대전','대전광역시'],['울산','울산광역시'],['세종','세종특별자치시'],['경기','경기도'],['강원','강원특별자치도','강원도'],['충북','충청북도'],['충남','충청남도'],['전북','전북특별자치도','전라북도'],['전남','전라남도'],['경북','경상북도'],['경남','경상남도'],['제주','제주특별자치도','제주도']];
 function deadline(n){if(typeof n.deadline==='number')return n.deadline;return Date.parse(String(n.deadline||n.end||'').replace(' ','T')+':00+09:00')}
 function activeSale(n,now=Date.now()){return (!n.disposition||n.disposition==='sale')&&!n.cancelled&&!n.closed&&!/취소|철회/.test(n.title||'')&&deadline(n)>now&&saleItems.test((n.title||'')+' '+(n.items||''))}
 function regionFromAddress(value){const s=String(value||'').trim();if(/^전남광주통합/.test(s))return '전남 광주';for(const names of regionNames)for(const name of names.slice(1).concat(names[0]))if(s===name||s.startsWith(name+' '))return names[0];return ''}
 function matchesRegion(n,selected){if(!selected)return true;const known=String(n.region||'').trim();if(selected==='unknown')return !known;if(known)return known.split(/[\s,·|]+/).includes(selected);const names=regionNames.find(a=>a[0]===selected)||[selected];return names.some(name=>String(n.organization||'').includes(name))}
 return {activeSale,deadline,regionFromAddress,matchesRegion};
});

