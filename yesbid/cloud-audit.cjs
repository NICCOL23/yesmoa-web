'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {validPurchase}=require('./purchase-rules.cjs');
const {runStages}=require('./audit-stages.cjs');
const site='https://yesmoabid.cafe24.com/index.html';
const base='https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/';
const report={checkedAt:new Date().toISOString(),trigger:process.env.GITHUB_EVENT_NAME||'manual',checks:[],errors:[]};
const end=n=>Date.parse(n.deadline.replace(' ','T')+':00+09:00');
const kst=t=>new Date(t+32400000).toISOString().slice(0,16).replace('T',' ');
const usable=n=>validPurchase(n)&&!/모니터링|실험용\s*마우스|CrlOri|네트워크\s*분석기|3D\s*프린터|3차원\s*프린터|소프트웨어\s*유지\s*및\s*지원/.test(n.title+' '+n.items);
async function json(url,headers={}){const r=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status+' '+new URL(url).pathname);return r.json()}
async function loaded(page){await page.waitForFunction(()=>/건$/.test(document.querySelector('#ym-custom-result-title')?.textContent||''),null,{timeout:45000})}
async function state(page){return page.locator('#ym-custom-search').evaluate(e=>({stamp:e.dataset.renderedAt,page:e.dataset.page,values:[...e.querySelectorAll('input,select')].map(x=>[x.name,x.value]),position:document.getElementById('ym-custom-result-section').previousElementSibling.id}))}
async function allRows(page,selector,navSelector){let rows=[];for(let i=0;i<100;i++){rows.push(...await page.locator(selector).evaluateAll(es=>es.map(e=>({id:e.dataset.noticeId,publishedAt:e.dataset.published,deadline:e.dataset.deadline,title:e.querySelector('h3')?.textContent}))));const next=page.locator(navSelector).getByRole('button',{name:'다음',exact:true});if(!(await next.isVisible())||!(await next.isEnabled()))return rows;await next.click()}throw Error('Page loop limit')}
async function refreshed(page,locator,before){await page.waitForFunction(({locator,before})=>document.querySelector(locator)?.dataset.renderedAt!==before,{locator,before},{timeout:75000})}

async function noDuplicateLabels(page){const duplicates=await page.locator('article').evaluateAll(es=>es.flatMap(e=>{const title=e.querySelector('h3,h4')?.textContent.trim()||'';return [...e.querySelectorAll('small,p,.ym-directory-description,.ym-directory-number')].filter(n=>n.getBoundingClientRect().height>0&&n.textContent.trim().length>2&&title.includes(n.textContent.trim())).map(n=>({title,label:n.textContent.trim()}))}));assert.deepEqual(duplicates,[],'Repeated small institution/title labels');}
async function verifySalePopup(page,width){const searchRows=await allRows(page,'#ym-custom-results article','#ym-custom-pagination');await page.locator('[data-yb-date-list="new"]').click();const dialog=page.locator('#yb-date-notices-dialog'),counts=[],ids=[];for(let i=0;i<100;i++){const cards=dialog.locator('article');const count=await cards.count();assert(count<=10,'Sale popup exceeds ten notices');counts.push(count);ids.push(...await cards.evaluateAll(es=>es.map(e=>e.dataset.noticeId)));await noDuplicateLabels(page);const next=dialog.locator('nav').getByRole('button',{name:'다음',exact:true});if(!await next.isVisible()||!await next.isEnabled())break;await next.click()}assert.equal(ids.length,new Set(ids).size);assert.deepEqual(ids.slice().sort(),searchRows.map(n=>n.id).sort(),'Sale search and popup must use identical eligibility');const previous=dialog.locator('nav').getByRole('button',{name:'이전',exact:true});if(await previous.isVisible()&&await previous.isEnabled())await previous.click();const before=await dialog.getAttribute('data-page'),stamp=await dialog.getAttribute('data-rendered-at');await refreshed(page,'#yb-date-notices-dialog',stamp);assert.equal(await dialog.getAttribute('data-page'),before);await noDuplicateLabels(page);await dialog.getByRole('button',{name:'닫기',exact:true}).click();report.checks.push({type:'sale-popup',width,pageCounts:counts,duplicates:0,refreshPagePreserved:true});}

async function live(browser,width,purchases){const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();try{
 await page.goto(site+'?cloudAudit='+Date.now(),{waitUntil:'domcontentloaded'});await loaded(page);
 await noDuplicateLabels(page);await verifySalePopup(page,width);
 assert.equal(await page.locator('#ym-custom-form [name=kind]').inputValue(),'sale');
 assert.equal((await state(page)).position,'ymab-category-boards');
 for(const kind of ['purchase','sale']){await page.locator('#ym-custom-form [name=kind]').selectOption(kind);assert.equal((await state(page)).position,kind==='sale'?'ymab-category-boards':'ym-purchase-bids');const rows=await allRows(page,'#ym-custom-results article','#ym-custom-pagination');assert.equal(rows.length,new Set(rows.map(n=>n.id)).size);assert(rows.every(n=>end(n)>Date.now()));assert(rows.every((n,i)=>!i||rows[i-1].publishedAt>=n.publishedAt));if(kind==='purchase')assert(rows.every(n=>!/매각|불용|취소|철회/.test(n.title)))}
 await page.locator('#ym-custom-form button[type=reset]').click();await page.waitForTimeout(50);assert.equal(await page.locator('#ym-custom-form [name=kind]').inputValue(),'sale');
 for(const selector of ['#ymab-category-boards>.ym-clean-cards>a','#ym-purchase-bids [data-purchase-category]']){const cards=page.locator(selector),count=await cards.count();for(let i=0;i<count;i++){const card=cards.nth(i),href=await card.getAttribute('href');assert.equal(await card.evaluate(e=>getComputedStyle(e.querySelector('.ym-card-toggle')||e,'::after').content),'"▼"');await card.click();assert.equal(await card.getAttribute('aria-expanded'),'true');assert.equal(await card.evaluate(e=>getComputedStyle(e.querySelector('.ym-card-toggle')||e,'::after').content),'"▲"');await card.click();assert.equal(await card.getAttribute('aria-expanded'),'false');assert.equal(await card.getAttribute('href'),href)}}
 await page.locator('[data-yb-purchase-list]').click();const all=await allRows(page,'#yb-purchase-notices-dialog article','#yb-purchase-notices-dialog nav');if(purchases){const expected=purchases.notices.filter(usable).map(n=>n.id).sort();assert.deepEqual(all.map(n=>n.id).sort(),expected)}await page.locator('[data-purchase-close]').click();
 await page.locator('[data-yb-purchase-closing]').click();const closing=await allRows(page,'#yb-purchase-notices-dialog article','#yb-purchase-notices-dialog nav');assert(closing.every(n=>end(n)>Date.now()&&end(n)<=Date.now()+72*3600000));assert(closing.every((n,i)=>!i||closing[i-1].deadline<=n.deadline));if(purchases)assert.deepEqual(closing.map(n=>n.id).sort(),purchases.notices.filter(n=>usable(n)&&end(n)<=Date.now()+72*3600000).map(n=>n.id).sort());await page.locator('[data-purchase-close]').click();
 await page.locator('#ym-custom-form [name=kind]').selectOption('purchase');await page.locator('#ym-custom-form [name=query]').fill('구매');await page.locator('#ym-custom-form [name=category]').selectOption('network');await page.locator('#ym-custom-form [name=period]').selectOption('week');await page.locator('#ym-custom-form [name=sort]').selectOption('closing');if(await page.locator('#ym-custom-pagination').isVisible()&&await page.locator('#ym-custom-pagination').getByRole('button',{name:'다음',exact:true}).isEnabled())await page.locator('#ym-custom-pagination').getByRole('button',{name:'다음',exact:true}).click();const before=await state(page);await refreshed(page,'#ym-custom-search',before.stamp);const after=await state(page);assert.deepEqual(after.values,before.values);assert.equal(after.page,before.page);assert.equal(after.position,'ym-purchase-bids');
 await noDuplicateLabels(page);const layout=await page.locator('#ym-custom-results article').evaluateAll(es=>es.map(e=>({height:e.getBoundingClientRect().height,top:e.getBoundingClientRect().top})));if(layout.length){assert(Math.abs(layout[0].height-(width>800?65:63))<=1);const inRow=layout.filter(e=>e.top===layout[0].top).length;assert.equal(inRow,Math.min(width>800?5:2,layout.length))}
 report.checks.push({type:'live',width,purchaseCount:all.length,closingCount:closing.length,defaultSale:true,resetSale:true,arrows:true,resultsPosition:true,filtersPreserved:true,pagePreserved:true,layout});
 return await page.evaluate(()=>({salePolicy:document.getElementById('ym-notice-rules').textContent,saleFeed:document.getElementById('ym-independent-notice-feed').textContent,script:document.getElementById('ym-purchase-feed').textContent,html:document.querySelector('.yb-hero-contact-cards').outerHTML+document.getElementById('ym-purchase-bids').outerHTML+document.getElementById('yb-purchase-notices-dialog').outerHTML,css:['yb-date-list-style','ym-institution-component','ym-all-box-components'].map(id=>document.getElementById(id)?.textContent||'').join('\n')}));
 }catch(e){await page.screenshot({path:path.join(__dirname,'audit-output','live-'+width+'.png'),fullPage:true}).catch(()=>{});throw e}finally{await context.close()}}
async function isolated(browser,width,source){const now=Date.now(),context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();let revision=0;const row=(i,p={})=>({id:'cloud-fixture-'+i,title:'컴퓨터 구매 '+i,items:'컴퓨터',organization:'검증기관',publishedAt:kst(now-86400000).slice(0,10),deadline:kst(now+(i+1)*3600000),url:'https://www.g2b.go.kr/link/test-'+i,disposition:'purchase',cancelled:false,categories:['pc'],...p});
 await page.route('https://audit.invalid/feed**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({schemaVersion:1,checkedAt:'isolated-test',notices:[...Array.from({length:26},(_,i)=>row(i,{title:'컴퓨터 구매 '+i+' 갱신 '+(++revision)})),row(90,{deadline:kst(now-3600000)}),row(91,{cancelled:true}),row(92,{disposition:'sale',title:'컴퓨터 매각'}),row(93,{title:'컴퓨터 취소'}),row(94,{deadline:kst(now+74*3600000)}),row(95,{deadline:kst(now+72*3600000)})].reverse()})}));
 try{const script=source.script.replace('https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/purchases.json?v=','https://audit.invalid/feed?v=');await page.setContent('<html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+source.css+'</style><main id="yesmoa-home">'+source.html+'</main><script>'+script+'</script>');await page.waitForFunction(()=>document.querySelector('#ym-purchase-bids')?.dataset.checkedAt==='isolated-test');await page.locator('[data-yb-purchase-closing]').click();let counts=[],ids=[];for(let i=0;i<3;i++){counts.push(await page.locator('#yb-purchase-notices-dialog article').count());ids.push(...await page.locator('#yb-purchase-notices-dialog article').evaluateAll(es=>es.map(e=>e.dataset.noticeId)));if(i<2)await page.locator('#yb-purchase-notices-dialog nav').getByRole('button',{name:'다음',exact:true}).click()}assert.deepEqual(counts,[10,10,7]);assert(ids.includes('cloud-fixture-95'));for(const i of [90,91,92,93,94])assert(!ids.includes('cloud-fixture-'+i));await page.locator('#yb-purchase-notices-dialog nav').getByRole('button',{name:'이전',exact:true}).click();const stamp=await page.locator('#yb-purchase-notices-dialog').getAttribute('data-rendered-at');await refreshed(page,'#yb-purchase-notices-dialog',stamp);assert.equal(await page.locator('#yb-purchase-notices-dialog').getAttribute('data-page'),'2');assert.equal(await page.locator('#yb-purchase-notices-dialog article').count(),10);report.checks.push({type:'isolated',width,pageCounts:counts,excludedExpiredCancelledSale:true,boundary72:true,refreshPagePreserved:true})}finally{await context.close()}}
async function offlineExpiry(browser,width,source){
 const now=Math.floor(Date.now()/60000)*60000+20000,context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
 try{await page.clock.install({time:new Date(now)});await page.route('https://raw.githubusercontent.com/**',r=>r.abort());
 const row=(id,deadline)=>'<tr data-notice-id="'+id+'"><td>'+kst(now).slice(0,10)+'</td><td>검증초등학교</td><td>컴퓨터 매각</td><td>데스크톱컴퓨터</td><td>'+deadline+'</td><td><a href="https://www.onbid.co.kr/test/'+id+'">입찰정보 보기</a></td></tr>';
 const html='<main id="yesmoa-home"><section id="ymab-onbid-live-board"><p class="ymab-checked-at">마지막 확인: '+kst(now)+'</p><table><tbody>'+row('expires',kst(now+60000))+row('kept',kst(now+86400000))+'</tbody></table></section><div id="ym-education-auto-notices"></div></main>';
 await page.setContent(html+'<script>'+source.salePolicy+'</script><script id="ym-independent-notice-feed" data-feed-url="'+base+'notices.json">'+source.saleFeed+'</script>');
 await page.waitForFunction(()=>document.querySelectorAll('#ym-education-auto-notices article').length===2);
 const checked=await page.locator('.ymab-checked-at').textContent();await page.clock.fastForward(65000);
 assert.equal(await page.locator('tr[data-notice-id="expires"]').count(),0);assert.equal(await page.locator('tr[data-notice-id="kept"]').count(),1);assert.equal(await page.locator('#ym-education-auto-notices article').count(),1);assert.equal(await page.locator('.ymab-checked-at').textContent(),checked);
 report.checks.push({type:'offline-expiry',width,initialFetchFailed:true,expiredRemoved:true,validKept:true,checkedAtUnchanged:true});
 }finally{await context.close()}
}
async function schedule(){
 if(!process.env.GITHUB_TOKEN)return {status:'not-checked',reason:'Missing Actions read token'};
 const r=await json('https://api.github.com/repos/NICCOL23/yesmoa-web/actions/workflows/yesbid-purchases.yml/runs?event=schedule&per_page=5',{Authorization:'Bearer '+process.env.GITHUB_TOKEN,'X-GitHub-Api-Version':'2022-11-28'});
 const latest=r.workflow_runs?.[0];report.collectionRun=latest?{url:latest.html_url,status:latest.status,conclusion:latest.conclusion,createdAt:latest.created_at}:null;
 assert(latest,'No scheduled collection run found');assert.equal(latest.conclusion,'success');assert(Date.now()-Date.parse(latest.created_at)<120*60000,'Scheduled collection is stale');
 return {status:'passed',...report.collectionRun};
}
async function run(){
 await fs.mkdir(path.join(__dirname,'audit-output'),{recursive:true});let browser,purchases,source;
 try{
  const result=await runStages({
   schedule,
   collection:async()=>{
    purchases=await json(base+'purchases.json?v='+Date.now());report.feedCheckedAt=purchases.checkedAt;
    const status=await json(base+'purchase-status.json?v='+Date.now());
    return {status:status.collection.status,checkedAt:status.collection.checkedAt||status.checkedAt,lastSuccessAt:status.collection.lastSuccessAt,feedCheckedAt:purchases.checkedAt,count:purchases.notices.length,unverifiedCount:purchases.verification?.unverifiedCount||0};
   },
   location:async()=>purchases?.location||{status:'not-checked',reason:'Location metadata missing'},
   website:async()=>{
    browser=await chromium.launch();const failures=[];
    for(const width of [1280,390])try{source=await live(browser,width,purchases)}catch(e){failures.push('live '+width+': '+e.message)}
    if(source)for(const width of [1280,390]){try{await offlineExpiry(browser,width,source)}catch(e){failures.push('offline '+width+': '+e.message)}try{await isolated(browser,width,source)}catch(e){failures.push('isolated '+width+': '+e.message)}}
    if(failures.length)throw Error(failures.join('; '));return {status:'passed',checks:report.checks.length};
   }
  });
  Object.assign(report,result);if(result.status!=='passed')process.exitCode=1;
 }catch(e){report.errors.push(e.message);report.status='failed';process.exitCode=1}
 finally{
  await browser?.close();await fs.writeFile(path.join(__dirname,'audit-latest.json'),JSON.stringify(report,null,2)+'\n');
  const names={schedule:'예약',collection:'구매 수집',location:'소재지 조회',website:'PC·모바일 화면'};
  const markdown='# 예스비드 서버 점검\n\n- 확인 시각: '+report.checkedAt+'\n- 전체 결과: '+report.status+'\n'+Object.entries(report.sections||{}).map(([name,s])=>'- '+names[name]+': '+s.status+(s.error?' ('+s.error+')':'')+(s.errorCode?' ('+s.errorCode+')':'')).join('\n')+'\n- 화면 통과 항목: '+report.checks.length+'\n'+report.errors.map(e=>'- 확인 필요: '+e).join('\n')+'\n';
  await fs.writeFile(path.join(__dirname,'audit-latest.md'),markdown);if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,markdown);console.log(markdown);
 }
}
run();

