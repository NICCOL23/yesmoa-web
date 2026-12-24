'use strict';
const negative=/장애인기업[^\n。]{0,100}(?:참가할\s*수\s*없|참여할\s*수\s*없|참여\s*불가|참가\s*불가|인정하지|적용하지|우대\s*없|가점\s*없|비대상|제외)|(?:미적용|해당\s*없음|가점\s*없음|우대\s*없음)[^\n。]{0,60}장애인기업/;
function clause(text){
 const body=String(text).normalize('NFKC').replace(/장\s*애\s*인\s*기\s*업/g,'장애인기업').replace(/[\t \u00a0]+/g,' ');
 if(/계약대상자[^\n]{0,40}(?:아닌|외)[^\n]{0,40}참가[^\n]{0,20}(?:없|불가)|본\s*공고[^\n]{0,50}(?:수의시담|다자간수의시담)/.test(body))return {status:'restricted'};
 const lines=body.split(/[\r\n]+/).map(s=>s.trim()).filter(Boolean),hits=[];let ambiguous=false;
 for(let i=0;i<lines.length;i++){
  if(!lines[i].includes('장애인기업'))continue;
  // Regulation titles and templates are not eligibility clauses.
  if(/(?:소상공인\s*및\s*)?장애인기업\s*확인요령/.test(lines[i]))continue;
  const text=lines[i];if(negative.test(text)||/예시|작성예|참고용|해당\s*시\s*제출|적용\s*예정|우대\s*검토/.test(text)){ambiguous=true;continue}
  const context=lines.slice(Math.max(0,i-1),Math.min(lines.length,i+2)).join('\n');
  const eligibility=/장애인기업(?:\s*확인서|[^\n。]{0,90}확인서)[^\n。]{0,90}(?:소지한|보유한|발급받은|갖춘)/.test(text)&&/참가자격|참여자격|견적[^\n]{0,20}자격|입찰에\s*참가|입찰\s*참가|참가\s*가능|참여\s*가능/.test(context);
  const preference=/(?:장애인기업[^\n。]{0,70}(?:가산점|가점|우대점수|우대하여|우대한다|우대함|우대\s*적용)|(?:가산점|가점|우대점수)[^\n。]{0,70}장애인기업)/.test(text)&&/평가|신인도|배점|[0-9]+(?:\.[0-9]+)?\s*점|부여|적용/.test(context);
  if(eligibility||preference){if(context.length>1400){ambiguous=true;continue}hits.push({kind:preference?'preference':'eligibility',quote:context})}else ambiguous=true;
 }
 if(ambiguous)return {status:'needs-review'};
 return hits.length?{status:'confirmed',...hits[0]}:{status:'no-direct-evidence'};
}
module.exports={clause};

