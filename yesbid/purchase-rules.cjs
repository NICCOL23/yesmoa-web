'use strict';
const categories=[
 ['pc','컴퓨터·일체형 PC',/컴퓨터|데스크[톱탑]|일체형|올인원|워크스테이션|미니\s*PC|\b(?:PC|workstation|desktop|all.in.one)\b/i],
 ['laptop','노트북·휴대용 PC',/노트북|휴대용컴퓨터|랩[톱탑]|\b(?:laptop|notebook|2.in.1)\b/i],
 ['monitor','모니터',/모니터(?!링)|액정디스플레이|\bmonitor\b/i],
 ['touch','터치모니터·전자칠판',/터치\s*(?:모니터|스크린|패널|디스플레이)|전자칠판|인터랙티브\s*화이트보드|\btouch\s*(?:monitor|screen|panel)|interactive\s*whiteboard/i],
 ['parts','컴퓨터 부품',/컴퓨터\s*부품|전산\s*부품|메인보드|그래픽카드|메모리|전원공급장치|솔리드스테이트|하드디스크|\b(?:CPU|GPU|SSD|HDD|RAM|DIMM|DDR[345])\b/i],
 ['peripheral','주변기기·액세서리',/키보드|마우스|웹캠|헤드셋|USB\s*허브|도킹스테이션|전산\s*주변기기|컴퓨터\s*주변기기|HDMI|디스플레이포트|\b(?:keyboard|webcam|mouse|KVM)\b/i],
 ['printer','프린터·복합기·스캐너',/프린터|복합기|문서\s*스캐너|\b(?:printer|scanner)\b/i],
 ['supplies','전산 소모품',/전산\s*소모품|토너|잉크|카트리지|프린터.*드럼|드럼.*(?:구매|구입)|유지보수키트|\btoner\b/i],
 ['software','소프트웨어·라이선스',/소프트웨어|라이[선센]스|사용권|서브스크립션|운영체제|백신\s*(?:프로그램|소프트웨어)|\b(?:S\s*\/\s*W|software|license|licence|Windows|Microsoft|OVS|Office|Adobe|Redhat)\b/i],
 ['network','서버·저장장치·네트워크',/서버|스토리지|저장장치|백업장치|네트워크|스위치|공유기|무선\s*AP|방화벽|트랜시버|\b(?:NAS|SAN|server|storage|router|GBIC|UTM|VPN)\b/i]
];
function classifyPurchase(title,items=''){
 const s=String(title)+' '+String(items);
 if(/실험용\s*마우스|CrlOri|생쥐|실험동물|모니터링\s*(?:시스템|분전반)|전류량\s*모니터링|네트워크\s*분석기|3D\s*프린터|3차원\s*프린터|소프트웨어\s*유지\s*및\s*지원/.test(s))return [];
 if(/매각|매도|불하|불용|폐기|임차|임대|리스|건축공사|전기공사|통신공사|위탁|방과후|늘봄학교|교육프로그램/.test(title))return [];
 if(/유지보수|유지관리|운영용역|개발용역/.test(title)&&!/라이[선센]스|사용권|구독|서브스크립션/.test(title))return [];
 if(/의약품|예방접종|백신접종|식용|인쇄잉크/.test(title))return [];
 const matched=categories.filter(([, ,re])=>re.test(s)).map(([id])=>id);
 if(/서버|클러스터|스토리지/.test(s)&&!/데스크[톱탑]|일체형|올인원|워크스테이션|개인용컴퓨터/.test(s)){const i=matched.indexOf('pc');if(i>=0)matched.splice(i,1)}
 if(matched.includes('laptop')&&!/데스크[톱탑]|일체형|올인원|워크스테이션/.test(s))return matched.filter(id=>id!=='pc');
 return matched;
}
function validPurchase(n,now=Date.now()){
 if(n.disposition!=='purchase'||n.cancelled||!n.deadline)return false;
 const end=Date.parse(n.deadline.replace(' ','T')+':00+09:00');
 return Number.isFinite(end)&&end>now&&classifyPurchase(n.title,n.items).length>0;
}
module.exports={categories,classifyPurchase,validPurchase};
