# YESBID 공고 수집·게시 운영

운영 홈페이지: https://yesmoabid.cafe24.com/index.html
저장소: NICCOL23/yesmoa-web
실행 정의: main 브랜치 .github/workflows
수집 코드·공개 데이터·점검 보고서: yesbid-notice-feed 브랜치 yesbid/

## 현재 구성

- 매각: yesbid-notices.yml → collector.cjs → notices.json
- 구매: yesbid-purchases.yml → purchase-collector.cjs → purchases.json
- 점검: yesbid-audit.yml → cloud-audit.cjs → audit-latest.json / audit-latest.md
- 정규 예약은 한국시간 매일 08~18시, 매각 정각·구매 15분·점검 35분이다. cron은 UTC 23,0-9시를 사용한다.
- 실행은 GitHub Actions에서 하므로 카페24 로그인이나 사용자 PC 실행에 의존하지 않는다. 예약 설정 존재·수동 성공·실제 schedule 성공은 구분한다.
- 공식 API 키는 승인·연결된 Actions Secrets로 제공한다. 키를 출력하거나 공개 파일·화면 코드에 넣지 않는다.
- 홈페이지는 보이는 동안 60초마다 피드를 읽는다. renderedAt은 화면 시각, checkedAt은 API 수집 시각이다. GitHub raw CDN 지연도 구분한다.
- 매각 검색·신규/마감 팝업·기관별 피드 표시는 동일한 ym-notice-rules 판정을 사용한다. 서버·스토리지도 포함하며 마감·취소는 제외한다.
- 매각 피드는 마지막 유효 자료와 최초 삽입된 표를 보관하고, 통신 성공 여부와 별개로 15초마다 마감시간을 확인한다. 통신 실패 중 만료 자료를 제거해도 checkedAt은 바꾸지 않는다.
- 구매 취소는 수집 주기마다 기존 유효·원문 보류 공고의 모든 공고번호를 제목과 무관하게 다시 조회한다. 한 실행의 API 상한은 최대 200회다. 한도에 닿으면 purchase-state.json에 완료 페이지·번호·다음 조회를 저장하고 다음 실행에서 이어간다. 전체 주기가 끝나기 전에는 새 구매 목록을 게시하지 않는다. 일부 번호만 확인하고 전체 확인 완료로 표시하지 않는다.
- 원문 번호 재조회가 정상 0건이면 해당 공고를 원문 미확인으로 보류한다. 완료된 공개 피드에서 제외하고 Actions 캐시의 purchase-state.json에 보관하며 이 파일은 공개 피드 브랜치에 커밋하지 않는다. 이후 정확한 번호의 원문이 다시 확인되면 공개 목록으로 복귀한다. 마감된 보류 자료는 제외한다.
- purchase-status.json은 수집 진행·완료·실패와 마지막 성공 시각을 기록하며 상태만 바뀌는 실행에도 게시한다. purchases.json은 전체 주기 완료 시에만 교체한다. 두 파일의 확인 시각을 혼동하지 않는다.
- 지역은 온비드 물건 주소, 구매는 확인된 수요기관 코드의 공식 기관 주소를 사용한다. 참가 제한 지역을 소재지로 대신 사용하지 않는다. 주소 미확인은 지역 미확인으로 남기며 기관명 보조 검색보다 확인된 소재지를 우선한다. 기관정보 API 권한과 실제 응답은 별도 검증한다.
- 구매 피드와 상태 파일의 location은 소재지 조회 상태(status), 시도 시각(checkedAt), 마지막 주소 확인(lastSuccessAt), 확인 건수·전체 건수·오류코드를 별도로 기록한다. blocked는 권한/키 등록 문제이며 구매 공고 수집 completed와 다르다.
- 기관정보 API는 inqryDiv=1(등록일)와 필수 시작·종료일, 정확한 기관코드를 함께 보낸다. 공식 참고문서 확인 결과 기존 날짜 누락을 수정했다. 주소 adrs와 삭제 여부 dltYn을 사용하며 캐시 유효기간은 7일이다. HTTP 오류의 전체 본문이나 인증키는 로그로 남기지 않는다. 2026-12-24 21:06 수동 진단에서도 SERVICE_KEY_IS_NOT_REGISTERED_ERROR가 발생했으므로 포털 계정의 서비스 활용 승인·키 등록 확인이 필요하다.

## 실패 및 게시 충돌

- 매각·구매·점검은 서로 다른 concurrency 그룹을 사용한다. 다른 종류의 대기 작업이 서로 교체되지 않도록 한다.
- 게시 시 fetch/rebase 후 push를 최대 3회 시도한다. 실패를 성공으로 기록하지 않는다.
- API 요청 재시도 외에 구매 전체 수집을 최대 3회 재시도한다. 실패하면 기존 구매 파일을 덮어쓰지 않는다.
- 매각은 소스별 성공만 반영하고 실패 소스는 기존 자료를 유지한다. 부분 성공은 게시하더라도 실행 실패로 보고한다.
- API 오류와 정상 조회 결과 0건을 구분한다. 실패를 빈 목록으로 게시하거나 원문 게시일·마감일을 만들어 넣지 않는다.

## 예약 검증 절차

cloud-audit.cjs는 schedule·collection·location·website 네 영역을 독립 실행한다. 예약 확인이 실패해도 PC·모바일 및 분리된 화면 테스트를 실행한다. 일부만 성공하면 전체 결과는 partial이며 모든 검증이 통과한 것으로 보고하지 않는다. 수동 점검에서 예약 기록이 없어도 별도 실패로 기록한다.

1. Actions event=schedule인지 확인한다. workflow_dispatch는 수동 복구·검증이다.
2. 수집과 게시 단계가 모두 성공했는지 확인한다. 점검 보고서 passed만으로 수집 성공을 추정하지 않는다.
3. notices.json 소스별 checkedAt, purchases.json checkedAt과 최신 커밋을 확인한다.
4. 익명 홈페이지와 피드의 시각·공고·원문 주소를 대조하고 마감·취소 제외를 확인한다.
5. 수집 시각 정체·연속 실패는 운영 문제로 기록한다. 화면에 과거 자료가 표시된다는 이유로 정상이라고 하지 않는다.

2026-12-24 조사 당시 기존 기록에 schedule 이벤트가 없었다. 정규 예약을 다시 저장하고 동시 실행·재시도·게시 충돌 처리를 보강했다. 같은 날 20:12 KST 임시 점검 예약을 추가했으나 구매 schedule 이벤트는 확인되지 않아 제거했다. 매각 schedule 성공과 구매 수동 수집·게시 성공을 확인했다. 구매 정규 예약의 실제 실행은 다음 점검에서 별도로 확인한다. 결과는 outputs/홈페이지-5가지-수정기록-2026-12-24.md에 기록한다. 확인되지 않은 원인이나 예약 성공을 단정하지 않는다.

## 화면 유지 규칙

2026-12-24 22:07 KST 추가 검토: 임시 21:05 구매 점검 cron은 실제 실행 기록이 없어 제거했고 정규 예약만 유지했다. 구매 schedule 성공은 여전히 미확인이다. 당시 추가 검토 결과는 outputs/홈페이지-추가검토-3차-2026-12-24.md에 기록했다. 이후 네 항목의 코드 수정·32개 테스트·독립 화면 점검 8개를 완료했으며 현재 증거는 outputs/홈페이지-3차-4가지-수정기록-2026-12-24.md를 따른다. 외부 API 통신·소재지 승인·실제 예약 성공은 코드 수정 완료와 구분한다.

2026-12-24 23:17 KST 모바일 스크롤 비교 검증 51602780606 통과. PC·모바일 모두 20회 스크롤 중 메뉴 위치/크기 조회 60회에서 0회로 감소했고 고정 전후 페이지 높이 및 메뉴 위치를 유지했다. /index.html의 스크롤 스크립트와 해당 CSS를 교체·저장했다. 상세 기록은 outputs/모바일-스크롤-수정-2026-12-24.md를 따른다.

2026-12-24 2차 보강 후 매각 수집 20:36 KST 성공, 구매 수동 재실행 20:52 KST 성공(74건·74개 번호 재확인), PC·모바일 점검 8개와 로컬 테스트 22개 통과. 구매 기관정보 API 주소 조회는 HTTP 403으로 미완료이며 소재지를 추정하지 않는다. 구매 실제 schedule 이벤트는 여전히 미확인이다. 상세 증거는 outputs/홈페이지-2차-5가지-수정기록-2026-12-24.md를 따른다.

- 제목과 중복되는 작은 기관명·설명문을 넣지 않는다. 날짜·문의처·버튼을 유지한다.
- 검색·기관별·품목별·신규/마감 임박 공고는 10개씩 이전·다음으로 표시한다. 갱신 시 필터와 유효한 현재 페이지를 유지한다.
- PC 5열·모바일 2열, 기존 카드 크기와 기관 선택 배치를 유지한다. 국방 하위 선택 PC 6열 등 기존 예외도 유지한다.
- 공통 카드 CSS는 index.html의 ym-institution-component로 관리한다. 통합 전 이름 ym-all-box-components, ym-education-compact-layout으로 덮어쓰기 블록을 추가하지 않는다.
- 고정 메뉴는 ym-selector-scroll-offset에서 관리한다. scroll 이벤트에서 getBoundingClientRect/getComputedStyle로 배치를 측정하거나 같은 스타일을 반복 쓰지 않는다. 수동 검증 yesbid-scroll.yml은 PC·모바일에서 이전 코드와 현재 코드를 분리 비교하고 scroll-latest.json에 기록한다. 이 작업에는 정규 예약을 추가하지 않았다.
- 원문 HTTPS 주소·공개 문의처를 임의 변경하지 않는다. 기관 게시판 링크는 현재 공고가 없어도 유지한다.
- 본문 바로가기: /index.html#ymab-category-boards(매각 입찰), #contents.
- 운영 화면 수정은 카페24 /index.html, /layout/basic/header.html, /layout/basic/layout.html에서 저장·검증한다. 수집 때마다 화면 전체를 덮어쓰지 않는다.
- outputs의 index-*·전체소스·교체코드 파일은 복구용 과거 스냅샷이다. 최신 원본으로 재배포하거나 임의 삭제하지 않는다.

## 이용권 보류

1,000원·168시간 이용권은 준비 상태로 보관한다. 서버 신청·로그인/결제 연동·판매 활성화는 개발 완료 후 사용자의 진행 요청까지 보류한다. work/access-service/README.md를 따른다. 공개 상세 비공개 전환도 아직 적용하지 않은 별도 보류 작업이다.

## 공개 피드

- https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/notices.json
- https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/purchases.json
- https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/audit-latest.json
- https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/purchase-status.json
- https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/scroll-latest.json

매각 schemaVersion=1, boards는 소스별 checkedAt·notices를 가진다. 구매 schemaVersion=1, 최상위 checkedAt·notices·recheckCursor를 가진다. 날짜는 KST다.



## 장애인기업 구매 분류

구매 예약 수집 후 공식 원문 첨부를 자동 확인한다. HWP·HWPX·DOCX·PDF·ZIP 및 한국어 OCR을 사용하며 명시적인 참가자격·우대 문장만 disability-evidence.json에 등록한다. 읽기 실패·모호한 내용·일반 규정 인용·수의시담은 등록하지 않는다. 최대 25건·4분씩 새 공고 우선 순환 처리하며 미처리는 다음 실행에서 이어간다. 자동 근거는 최대 4시간이며 마감·취소·정정 시 제외한다. 처리 상태는 disability-scan-status.json으로 분리한다. 상세 정책은 DISABILITY-EVIDENCE.md를 따른다. 화면 CSS·PC 5열·모바일 2열·카드 크기·기존 주소는 변경하지 않는다.

2026-12-24 23:50 KST 기존 구매 schedule 실행 51608429060 성공을 확인했다. 자동 첨부 검증 추가 후 수동 실행 51612239748은 별도 검증하며, 이전 예약 성공을 새 검증기의 예약 성공으로 대체하지 않는다.

첨부 자동 검증 첫 수동 실행 51612239748 성공: 구매 74건 원문 상태 재확인·게시, 첨부 검사 25건·확인 근거 0건·읽기 실패 3건, 대기 52건(미처리49+재검토3). 전체 처리 완료와 구분한다. disability-automation-verification.md를 따른다.

## 대기 52건 검토 완료

전체 실행 51616356234와 PDF 보완 실행 51617613589에서 74건을 재확인했다. 최종 대기 0·실패 0·확인 근거 0건. 72건 직접 근거 없음, 수의시담 제한 2건이다. 공고 외 일반 규정 혜택을 추정 등록하지 않는다. PDF 100쪽까지 제한 내 판독하고 표지·서명처럼 짧은 페이지를 OCR 실패로 오인하지 않도록 수정했다. 수동 실행은 최대 100건·10분 내 미검토/실패/정정/만료 건만 이어 처리하며 정규 예약 25건·4분은 유지한다. disability-pending-review-completed.md와 disability-supplementary-review.json을 따른다. 홈페이지 레이아웃 변경 없음.
