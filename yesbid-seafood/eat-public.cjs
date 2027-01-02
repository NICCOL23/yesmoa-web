'use strict';
const {parse}=require('./condition-runner.cjs');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
function dataset(ds,row){return '<Dataset id="'+ds+'"><ColumnInfo>'+Object.keys(row).map(k=>'<Column id="'+k+'" type="STRING" size="256"/>').join('')+'</ColumnInfo><Rows><Row>'+Object.entries(row).map(([k,v])=>'<Col id="'+k+'">'+esc(v)+'</Col>').join('')+'</Row></Rows></Dataset>';}
async function read(op,ds,row,page=1){const xml='<?xml version="1.0" encoding="UTF-8"?><Root xmlns="http://www.nexacroplatform.com/platform/dataset"><Parameters/>'+dataset(ds,row)+dataset('_ds_pagingInfo',{START_PAGE:String(page),PAGE_SIZE:'100'})+'</Root>';let error;for(let retry=0;retry<3;retry++){try{const r=await fetch('https://ns.eat.co.kr'+op,{method:'POST',headers:{'Content-Type':'text/xml; charset=UTF-8'},body:xml,signal:AbortSignal.timeout(20000),redirect:'error'});if(!r.ok)throw Error('Official HTTP '+r.status);return parse(await r.text());}catch(e){error=e;}}throw error;}
module.exports={read};
