'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const kst=n=>new Date(n+32400000).toISOString().slice(0,16).replace('T',' ');
function complete(kind,feed,status,start){
 if(kind==='sale')return Array.isArray(feed.boards)&&['onbid','g2b'].every(source=>feed.boards.some(b=>b.source===source&&b.checkedAt>=start));
 return status?.collection?.status==='completed'&&feed.collection?.status==='completed'&&feed.checkedAt>=start&&feed.collection.searchCompleted===feed.collection.searchTotal&&feed.collection.rechecked===feed.collection.recheckTotal;
}
function sameRun(status,env=process.env){return status?.status==='completed'&&status.runId===env.GITHUB_RUN_ID&&status.runAttempt===env.GITHUB_RUN_ATTEMPT}
function read(name,fallback){try{return JSON.parse(fs.readFileSync(path.join(__dirname,name),'utf8'))}catch(e){if(e.code==='ENOENT')return fallback;throw e}}
function save(name,value){const p=path.join(__dirname,name);fs.writeFileSync(p+'.tmp',JSON.stringify(value,null,2)+'\n');fs.renameSync(p+'.tmp',p)}
function main(){const [mode,kind]=process.argv.slice(2);if(!['sale','purchase'].includes(kind))throw Error('Invalid collector kind');const file=kind+'-run.json';
 if(mode==='check'){const already=sameRun(read(file,null));if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'already='+already+'\n');console.log('Already completed this run/attempt: '+already);return}
 if(mode==='verify'){const status=read(file,null);if(!sameRun(status))throw Error('No completed API collection published by this run/attempt');const feed=read(kind==='sale'?'notices.json':'purchases.json',{}),ps=read('purchase-status.json',{});if(!complete(kind,feed,ps,status.startedAt))throw Error('Published feed does not match this collection');console.log(kind+': verified '+status.count+' records, '+status.finishedAt+'; event='+status.event);return}
 if(mode!=='collect')throw Error('Invalid mode');const startedAt=kst(Date.now()),child=spawnSync(process.execPath,[path.join(__dirname,kind==='sale'?'collector.cjs':'purchase-collector.cjs')],{stdio:'inherit',env:process.env});
 const feed=read(kind==='sale'?'notices.json':'purchases.json',{}),ps=read('purchase-status.json',{}),ok=child.status===0&&complete(kind,feed,ps,startedAt);
 const result={schemaVersion:1,kind,event:process.env.GITHUB_EVENT_NAME||'local',runId:process.env.GITHUB_RUN_ID||null,runAttempt:process.env.GITHUB_RUN_ATTEMPT||'1',networkAttempt:process.env.NETWORK_ATTEMPT||null,startedAt,finishedAt:kst(Date.now()),status:ok?'completed':'incomplete',exitCode:child.status,count:kind==='sale'?feed.boards?.reduce((a,b)=>a+b.notices.length,0):feed.notices?.length};
 if(kind==='sale')result.sources=feed.boards?.map(b=>({source:b.source,checkedAt:b.checkedAt,count:b.notices.length}));else result.collection=ps.collection;
 save(file,result);if(!ok)process.exitCode=1;
}
if(require.main===module)try{main()}catch{console.error('Collection verification failed; previous feed preserved');process.exitCode=1}
module.exports={complete,sameRun};
