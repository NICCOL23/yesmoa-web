'use strict';
// No API key is loaded or transmitted by this connectivity check.
const https=require('node:https');
const deadline=setTimeout(()=>{console.error('API_HTTPS_UNREACHABLE');process.exit(1)},15000);
const req=https.get('https://apis.data.go.kr/B010003/OnbidPbancListSrvc2/getPbancList2',{family:4,agent:false},res=>{
 clearTimeout(deadline);res.destroy();console.log('API_HTTPS_REACHABLE HTTP '+res.statusCode);
});
req.on('error',()=>{clearTimeout(deadline);console.error('API_HTTPS_UNREACHABLE');process.exitCode=1});
