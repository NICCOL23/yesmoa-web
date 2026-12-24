const {test}=require('node:test'),assert=require('node:assert/strict');const {runStages}=require('./audit-stages.cjs');
test('missing schedule and blocked locations do not prevent browser verification',async()=>{
 let browserRan=false;const result=await runStages({schedule:async()=>{throw Error('No scheduled run')},collection:async()=>({status:'completed'}),location:async()=>({status:'blocked',errorCode:'SERVICE_KEY_IS_NOT_REGISTERED_ERROR'}),website:async()=>{browserRan=true;return {checks:8}}});
 assert(browserRan);assert.equal(result.sections.schedule.status,'failed');assert.equal(result.sections.collection.status,'completed');assert.equal(result.sections.location.status,'blocked');assert.equal(result.sections.website.status,'passed');assert.equal(result.status,'partial');
});
test('failed feed loading still attempts website checks and retains both errors',async()=>{
 let attempted=false;const result=await runStages({collection:async()=>{throw Error('Feed unavailable')},website:async()=>{attempted=true;throw Error('UI unavailable')}});assert(attempted);assert.equal(result.errors.length,2);assert.equal(result.status,'failed');
});

