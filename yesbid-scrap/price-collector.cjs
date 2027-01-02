'use strict';
const fs=require('node:fs'),path=require('node:path');
const SOURCE='https://www.directscrap.co.kr/html/scrapiron_main.php';
function parse(html,now=new Date()){
 const date=html.match(/철스크랩 시세\s*<span>\s*(\d{4})\.\s*(\d{2})\.\s*(\d{2})\s*<\/span>/);
 if(!date)throw Error('Source date missing');
 const priceDate=date.slice(1).join('-');
 const age=now-Date.parse(priceDate+'T00:00:00+09:00');
 if(age< -86400000||age>14*86400000)throw Error('Source date out of range');
 const names=[['생철a','생철A'],['중량a','중량A'],['중량b','중량B'],['경량a','경량A']];
 const rows=names.map(([name,label])=>{
  const matches=[...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(x=>x[1]).filter(x=>new RegExp('class="steel_name">\\s*'+name+'\\s*<','i').test(x));
  if(matches.length!==1||!/5,000kg 이상 도착도\(vat별도\)/.test(matches[0]))throw Error('Source grade or terms changed');
  const p=matches[0].match(/class="steel_price">\s*￦\s*([\d,]+)\s*<\/p>/);const price=p?Number(p[1].replaceAll(',','')):NaN;
  if(!Number.isFinite(price)||price<=0||price>10000)throw Error('Invalid quote');
  return{name:label,price,unit:'KRW/kg'};
 });
 return{schemaVersion:1,domain:'scrap-metal-price',priceDate,checkedAt:now.toISOString(),source:{name:'다이렉트스크랩',url:SOURCE},terms:{minimumKg:5000,delivery:'도착도',vat:'별도',transportLoadingExcluded:true},rows};
}
async function run(){const r=await fetch(SOURCE,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('Source HTTP '+r.status);const data=parse(await r.text());
 const extraUrl='https://www.directscrap.co.kr/html2/main.php';try{const a=await fetch(extraUrl,{signal:AbortSignal.timeout(25000)});if(!a.ok)throw Error('Nonferrous HTTP');const h=await a.text(),d=h.match(/비철스크랩 시세\s*<span>\s*(\d{4})\.\s*(\d{2})\.\s*(\d{2})\s*<\/span>/),li=[...h.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(m=>m[1]).find(s=>/class="steel_name">샤시\(A\)</.test(s));const p=li?.match(/class="steel_price">\s*￦\s*([\d,]+)/);if(!d||!p||!/1,000kg 이상 도착도\(vat별도\)/.test(li))throw Error('Aluminium source changed');data.referenceRows=[{name:'샤시A',price:Number(p[1].replaceAll(',','')),unit:'KRW/kg',priceDate:d.slice(1).join('-'),source:extraUrl,minimumKg:1000,vat:'별도',delivery:'도착도'}]}catch{try{data.referenceRows=JSON.parse(fs.readFileSync(path.join(__dirname,'prices.json'),'utf8')).referenceRows||[]}catch{data.referenceRows=[]}}
 const p=path.join(__dirname,'prices.json');fs.writeFileSync(p+'.tmp',JSON.stringify(data,null,2)+'\n');fs.renameSync(p+'.tmp',p);console.log('Price source verified: '+data.priceDate+', four grades');}
if(require.main===module)run().catch(e=>{console.error(e.message+'; previous prices preserved');process.exitCode=1});
module.exports={parse};
