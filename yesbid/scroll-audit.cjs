'use strict';
const fs=require('node:fs/promises'),path=require('node:path');const {chromium}=require('playwright');const {verifyScroll}=require('./scroll-check.cjs');
(async()=>{const report={checkedAt:new Date().toISOString(),checks:[],errors:[]};let browser;try{browser=await chromium.launch();for(const width of [1280,390])try{report.checks.push(await verifyScroll(browser,width))}catch(e){report.errors.push({width,error:e.message})}}catch(e){report.errors.push({error:e.message})}finally{await browser?.close();report.status=report.errors.length?'failed':'passed';await fs.writeFile(path.join(__dirname,'scroll-latest.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(report.errors.length)process.exitCode=1}})();

