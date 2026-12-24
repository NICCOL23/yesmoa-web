import http from 'node:http';
import { Readable } from 'node:stream';
import { store } from './store.mjs';
import { cafe24 } from './cafe24.mjs';
import { createService } from './app.mjs';
const required=['DATABASE_URL','ACCESS_ORIGIN','CAFE24_CLIENT_ID','CAFE24_CLIENT_SECRET','SESSION_ENCRYPTION_KEY','FEED_INGEST_TOKEN'];
for(const name of required)if(!process.env[name])throw Error('Missing setting: '+name);
if(process.env.FEED_INGEST_TOKEN.length<32)throw Error('Feed token must be at least 32 characters');
const db=await store(process.env.DATABASE_URL);
const auth=await cafe24({db,origin:process.env.ACCESS_ORIGIN,clientId:process.env.CAFE24_CLIENT_ID,clientSecret:process.env.CAFE24_CLIENT_SECRET,encryptionKey:process.env.SESSION_ENCRYPTION_KEY});
const serve=createService({db,auth,verifyPurchase:auth.verifyPurchase,ingestToken:process.env.FEED_INGEST_TOKEN,publicOrigin:'https://yesmoabid.cafe24.com'});
const origin=new URL(process.env.ACCESS_ORIGIN).origin;
http.createServer(async(req,res)=>{
  try {
    const chunks=[];let size=0;
    for await(const chunk of req) {size+=chunk.length;if(size>4*1024*1024){res.writeHead(413);res.end();return;}chunks.push(chunk);}
    // Use configured origin, not an untrusted Host/X-Forwarded-Host header.
    const url=new URL(req.url,origin);if(url.origin!==origin){res.writeHead(400);res.end();return;}
    const request=new Request(url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
    const response=await serve(request);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
  }catch{res.writeHead(503,{'Cache-Control':'no-store'});res.end('Service unavailable');}
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('YESBID access service ready'));
setInterval(()=>db.purge().catch(()=>{}),3600000).unref();
