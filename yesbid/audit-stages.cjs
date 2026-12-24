'use strict';
async function runStages(stages){
 const sections={},errors=[];
 for(const [name,run] of Object.entries(stages)){
  try{const result=await run();sections[name]={status:'passed',...result};if(!['passed','complete','completed'].includes(sections[name].status))errors.push(name+': '+sections[name].status)}
  catch(error){sections[name]={status:'failed',error:error.message};errors.push(name+': '+error.message)}
 }
 const good=Object.values(sections).filter(s=>['passed','complete','completed'].includes(s.status)).length;
 return {sections,errors,status:errors.length?(good?'partial':'failed'):'passed'};
}
module.exports={runStages};

