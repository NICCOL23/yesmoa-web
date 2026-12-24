'use strict';
const assert=require('node:assert/strict');
const site='https://yesmoabid.cafe24.com/index.html';
const original=String.raw`(function(){var cards=document.querySelector("#ymab-category-boards>.ym-clean-cards"),header=document.getElementById("header");if(!cards)return;var spacer=document.createElement("div");spacer.setAttribute("aria-hidden","true");spacer.style.cssText="width:100%;height:0;pointer-events:none";cards.before(spacer);function update(){var fixed=header&&/^(sticky|fixed)$/.test(getComputedStyle(header).position),height=fixed?Math.ceil(header.getBoundingClientRect().height):0;var r=spacer.getBoundingClientRect(),h=cards.getBoundingClientRect().height,pinned=r.top<=height;document.documentElement.style.setProperty("--ym-header-offset",height+"px");document.documentElement.style.setProperty("--ym-selector-offset",Math.ceil(height+h+8)+"px");cards.style.setProperty("--ym-pin-left",r.left+"px");cards.style.setProperty("--ym-pin-width",r.width+"px");cards.classList.toggle("ym-selector-pinned",pinned);spacer.style.height=pinned?(h+(Number(getComputedStyle(cards).marginBottom.replace("px",""))||0))+"px":"0px"}update();if(window.ResizeObserver){var observer=new ResizeObserver(update);observer.observe(cards);if(header)observer.observe(header)}window.addEventListener("resize",update,{passive:true});window.addEventListener("scroll",update,{passive:true});})();`;
async function scrollCase(browser,width,html){
 const context=await browser.newContext({viewport:{width,height:width<800?844:650},isMobile:width<800,hasTouch:width<800}),page=await context.newPage();
 try{
  await page.route(site+'?scrollCheck=*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.goto(site+'?scrollCheck='+Date.now(),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>/건$/.test(document.querySelector('#ym-custom-result-title')?.textContent||''));
  await page.evaluate(()=>document.fonts.ready);await page.locator('#ymab-category-boards>.ym-clean-cards>a').first().click();await page.waitForTimeout(700);
  return await page.evaluate(async()=>{
   const frames=n=>new Promise(resolve=>{function step(){if(--n<=0)resolve();else requestAnimationFrame(step)}requestAnimationFrame(step)});
   const cards=document.querySelector('#ymab-category-boards>.ym-clean-cards'),spacer=cards.previousElementSibling,header=document.getElementById('header');
   const threshold=spacer.getBoundingClientRect().top+scrollY-header.getBoundingClientRect().height;
   scrollTo({top:threshold-20,behavior:'instant'});await frames(3);const beforeHeight=document.documentElement.scrollHeight;
   scrollTo({top:threshold+30,behavior:'instant'});await frames(4);const afterHeight=document.documentElement.scrollHeight;
   let reads=0,writes=0;const tracked=new Set([cards,spacer,header]),native=Element.prototype.getBoundingClientRect;
   Element.prototype.getBoundingClientRect=function(){if(tracked.has(this))reads++;return native.call(this)};
   const observer=new MutationObserver(records=>{writes+=records.length});[cards,spacer,document.documentElement].forEach(e=>observer.observe(e,{attributes:true,attributeFilter:['style','class']}));
   const start=scrollY,travel=Math.min(200,document.documentElement.scrollHeight-innerHeight-start-8),positions=[];if(travel<40)throw Error('Insufficient scroll distance');
   for(let i=1;i<=20;i++){scrollTo({top:start+travel*i/20,behavior:'instant'});await frames(2);positions.push(scrollY)}
   observer.disconnect();Element.prototype.getBoundingClientRect=native;
   return {reads,writes,monotonic:positions.every((y,i)=>!i||y>=positions[i-1]-1),heightChange:afterHeight-beforeHeight,pinned:cards.classList.contains('ym-selector-pinned'),menuTop:cards.getBoundingClientRect().top,headerBottom:header.getBoundingClientRect().bottom};
  });
 }finally{await context.close()}
}
async function verifyScroll(browser,width){
 const response=await fetch(site,{signal:AbortSignal.timeout(30000)});assert(response.ok,'Cannot load scroll source');const html=await response.text();
 assert(html.includes('function schedulePosition()'),'Optimized scroll handler not deployed');
 const baseline=html.replace(/<script id="ym-selector-scroll-offset">[\s\S]*?<\/script>/,'<script id="ym-selector-scroll-offset">'+original+'</script>').replace('#yesmoa-home #ymab-category-boards>.ym-clean-cards{position:relative!important;top:auto!important;','#yesmoa-home #ymab-category-boards>.ym-clean-cards{position:sticky!important;top:var(--ym-header-offset,0px)!important;');
 const before=await scrollCase(browser,width,baseline),after=await scrollCase(browser,width,html);
 assert(before.reads>0,'Baseline did not exercise scroll handler');assert.equal(after.reads,0,'Scroll handler still reads geometry');assert.equal(after.writes,0,'Scroll handler still rewrites stable styles');assert(after.monotonic);assert(after.pinned);assert(Math.abs(after.heightChange)<=1);assert(after.menuTop>=after.headerBottom-1);
 return {type:'scroll-stability',width,before,after};
}
module.exports={verifyScroll};

