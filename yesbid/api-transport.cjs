'use strict';
const https=require('node:https');
const apiAgent=new https.Agent({keepAlive:true,maxSockets:2,family:4});
// Keep TLS verification enabled; use IPv4 and the caller's full request deadline,
// rather than fetch's shorter independent connection timer. Buffering here also
// makes interrupted bodies eligible for the existing bounded client retries.
function apiFetch(url,{signal}={},request=https.request){
 return new Promise((resolve,reject)=>{
  let settled=false,req;
  const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);error?reject(error):resolve(value)};
  const abort=()=>{const e=Error('API request deadline');e.cause={code:'API_REQUEST_TIMEOUT'};req?.destroy();finish(e)};
  if(signal?.aborted){abort();return}
  signal?.addEventListener('abort',abort,{once:true});
  try{
   req=request(url,{agent:apiAgent,family:4},res=>{
    const chunks=[];let size=0;
    res.on('data',chunk=>{size+=chunk.length;if(size>16*1024*1024){res.destroy();req.destroy();finish(Error('API response exceeds limit'))}else chunks.push(Buffer.from(chunk))});
    res.on('aborted',()=>finish(Error('API response interrupted')));
    res.on('error',e=>finish(e));
    res.on('end',()=>{const body=Buffer.concat(chunks).toString('utf8');finish(null,{status:res.statusCode,ok:res.statusCode>=200&&res.statusCode<300,text:async()=>body,json:async()=>JSON.parse(body),body:{cancel:async()=>{}}})});
   });
   req.on('error',e=>finish(e));req.end();
  }catch(e){finish(e)}
 });
}

module.exports={apiFetch};
