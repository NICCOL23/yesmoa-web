'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {verified}=require('./disability-evidence.cjs');
const now=Date.parse('2026-12-24T15:00:00Z');
const n={id:'R26-test-000',url:'https://www.g2b.go.kr/link/test',title:'컴퓨터 구매',publishedAt:'2026-12-24',deadline:'2026-12-28 10:00',disposition:'purchase'};
const e={noticeId:n.id,noticeUrl:n.url,title:n.title,publishedAt:n.publishedAt,deadline:n.deadline,status:'verified',kind:'eligibility',sourceUrl:n.url,quote:'입찰 참가자격: 유효한 장애인기업 확인서를 보유한 업체는 참가 가능',verifiedAt:'2026-12-24T14:00:00Z',validUntil:'2026-12-25T14:00:00Z',reviewer:'fixture-only',documentSha256:'a'.repeat(64)};
test('requires reviewed original evidence; title and general eligibility do not qualify',()=>{assert.equal(verified(n,[],now),false);assert.equal(verified({...n,title:'장애인기업 컴퓨터 구매'},[],now),false);assert.equal(verified(n,[{...e,status:'pending'}],now),false);assert.equal(verified(n,[e],now),true);assert.equal(verified(n,[{...e,kind:'preference',quote:'신인도 평가에서 장애인기업은 가산점을 부여한다.'}],now),true)});
test('revisions, expired/revoked evidence and excluded notices fail closed',()=>{for(const change of [{id:'R26-test-001'},{title:'컴퓨터 구매 정정'},{deadline:'2026-12-29 10:00'},{publishedAt:'2026-12-25'},{cancelled:true},{disposition:'sale'},{deadline:'2026-12-24 10:00'}])assert.equal(verified({...n,...change},[e],now),false);for(const change of [{validUntil:'2026-12-24T14:30:00Z'},{verifiedAt:'2026-12-25T14:00:00Z'},{validUntil:'2027-01-25T14:00:00Z'},{sourceUrl:'https://example.org/test'},{documentSha256:''},{quote:'장애인표준사업장 참가자격을 보유하여야 함.'},{quote:'입찰 참가자격에서 장애인기업은 제외합니다.'},{quote:'장애인기업활동 촉진법에 따른 기업입니다.'}])assert.equal(verified(n,[{...e,...change}],now),false)});

