(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./notice-policy.cjs'):root.YBNoticeRules);
  if(typeof module==='object'&&module.exports) module.exports=api;
  else api.start(root.document);
})(typeof window==='object'?window:globalThis,function(rules){
  'use strict';
  const sources={onbid:'www.onbid.co.kr',g2b:'www.g2b.go.kr'};
  const related=/컴퓨터|데스크[톱탑]|모니터|노트북|서버|전산장비|전자스크랩|폐회로|회로카드|메인보드|메모리|스토리지|\b(?:PCB|CPU|HDD|SSD|RAM|PC)\b/i;
  function date(value,dayOnly=false){
    const re=dayOnly?/^\d{4}-\d{2}-\d{2}$/:/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
    if(typeof value!=='string'||!re.test(value)) throw Error('Invalid date');
    const iso=value.replace(' ','T')+(dayOnly?'T00:00':'')+':00+09:00';
    const time=Date.parse(iso);
    if(!Number.isFinite(time)||new Date(time+32400000).toISOString().slice(0,10)!==value.slice(0,10)) throw Error('Invalid calendar date');
    return time;
  }
  function text(value){if(typeof value!=='string'||!value.trim()||value.length>2000)throw Error('Invalid text');return value.trim();}
  function validate(feed,now=Date.now()){
    if(feed.schemaVersion!==1||!Array.isArray(feed.boards)||feed.boards.length>2)throw Error('Invalid feed');
    const used=new Set();
    return feed.boards.map(board=>{
      if(!sources[board.source]||used.has(board.source)||!Array.isArray(board.notices)||board.notices.length>5000)throw Error('Invalid board');
      used.add(board.source);
      const checked=date(board.checkedAt);
      if(checked>now+300000)throw Error('Future check time');
      const ids=new Set();
      const notices=board.notices.map(n=>{
        const row={...n,id:text(n.id),organization:text(n.organization),title:text(n.title),items:text(n.items)};
        if(ids.has(row.id))throw Error('Duplicate notice');ids.add(row.id);
        const posted=date(n.publishedAt,true),deadline=date(n.deadline);
        if(posted<date('2026-12-18',true)||posted>checked||deadline<posted)throw Error('Invalid notice dates');
        const url=new URL(n.url);
        if(url.protocol!=='https:'||url.hostname!==sources[board.source]||url.username||url.password)throw Error('Invalid official URL');
        row.url=url.href;row.region=typeof n.region==='string'?n.region:'';
        row.eligible=rules.activeSale(row,now);
        return row;
      }).filter(n=>n.eligible).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.deadline.localeCompare(b.deadline));
      return {...board,notices};
    });
  }
  function start(doc){
    const script=doc.getElementById('ym-independent-notice-feed');
    if(!script||!script.dataset.feedUrl)return;
    const endpoint=new URL(script.dataset.feedUrl);
    if(endpoint.protocol!=='https:'||endpoint.hostname!=='raw.githubusercontent.com')return;
    let busy=false,last='',cachedBoards=null;
function applyBoards(boards){        const changes=boards.map(board=>{
          const section=doc.getElementById('ymab-'+board.source+'-live-board');
          if(!section)return null;
          const current=section.querySelector('.ymab-checked-at')?.textContent.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)?.[0];
          if(current&&board.checkedAt<current)return null;
          const fragment=doc.createDocumentFragment();
          board.notices.forEach(n=>{
            const tr=doc.createElement('tr');tr.dataset.noticeId=n.id;tr.dataset.region=n.region;
            [n.publishedAt,n.organization,n.title,n.items,n.deadline].forEach(value=>{const td=doc.createElement('td');td.textContent=value;tr.append(td)});
            const td=doc.createElement('td'),a=doc.createElement('a');a.href=n.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='입찰정보 보기';td.append(a);tr.append(td);fragment.append(tr);
          });
          if(!board.notices.length){const tr=doc.createElement('tr'),td=doc.createElement('td');td.colSpan=6;td.textContent='등록된 공고 없음';tr.append(td);fragment.append(tr)}
          return {section,fragment,board};
        }).filter(Boolean);
        changes.forEach(({section,fragment,board})=>{
          section.querySelector('tbody').replaceChildren(fragment);
          const checked=section.querySelector('.ymab-checked-at'),status=section.querySelector('.ymab-search-status');
          if(checked)checked.textContent='마지막 확인: '+board.checkedAt+' (한국시간)';
          if(status)status.textContent='매각 공고 '+board.notices.length+'건';
        });
}
function expireCached(){if(!cachedBoards)return;try{const now=Date.now();if(!cachedBoards.some(b=>b.notices.some(n=>date(n.deadline)<=now)))return;cachedBoards=validate({schemaVersion:1,boards:cachedBoards},now);applyBoards(cachedBoards)}catch(error){console.warn('마감 공고 갱신 실패',error.message)}}
function initialBoards(){const boards=['onbid','g2b'].map(source=>{const section=doc.getElementById('ymab-'+source+'-live-board');if(!section)return null;const checkedAt=section.querySelector('.ymab-checked-at')?.textContent.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)?.[0];if(!checkedAt)return null;const notices=Array.from(section.querySelectorAll('tbody tr')).flatMap(tr=>{const c=tr.cells,a=tr.querySelector('a');if(c.length<6||!a)return [];const publishedAt=c[0].textContent.match(/\d{4}-\d{2}-\d{2}/)?.[0],deadline=c[4].textContent.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)?.[0];if(!publishedAt||!deadline)return [];return [{id:tr.dataset.noticeId||a.href,organization:c[1].textContent,title:c[2].textContent,items:c[3].textContent,deadline,publishedAt,url:a.href,disposition:'sale',region:tr.dataset.region||'',cancelled:/취소|철회/.test(c[4].textContent)}]});return {source,checkedAt,notices}}).filter(Boolean);try{cachedBoards=validate({schemaVersion:1,boards});applyBoards(cachedBoards)}catch{cachedBoards=null}}

    async function refresh(){
      if(busy||doc.hidden)return;busy=true;
      try{
        endpoint.searchParams.set('v',String(Math.floor(Date.now()/300000)));
        const response=await fetch(endpoint.href,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error('Feed unavailable');
        const body=await response.text();
        const boards=validate(JSON.parse(body));
        cachedBoards=boards;applyBoards(boards);
        last=body;
      }catch(error){expireCached();console.warn('예스비드 데이터 갱신 실패: 기존 공고 유지',error.message)}finally{busy=false}
    }
    refresh();setInterval(refresh,60000);doc.addEventListener('visibilitychange',refresh);
  }
  return {validate,date,start};
});

