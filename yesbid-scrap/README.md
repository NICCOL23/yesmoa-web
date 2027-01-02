# YESBID scrap metal

Independent feed for https://yesmoabid.cafe24.com/scrap-metal.html. Computer feeds, estimates, customer values, photos, URLs and common card styles are not read or modified.

## Deployed
- Separate collector, policy, network probe, tests, public notices/status files and cached detail state.
- main workflow .github/workflows/yesbid-scrap.yml; independent concurrency/cache; KST 08:20 through 18:20 hourly.
- A workflow uses up to four fresh Windows workers sequentially. A 15-second credential-free official HTTPS check skips unreachable networks. Once this runId/runAttempt has completed, remaining workers skip duplicate collection. An explicit rerun performs a new collection. The final verification requires actual API completion/publication from the same run and attempt.
- HTTPS and certificate verification remain enabled. Healthy connections are reused. Error logging omits keys and full API URLs.
- The page reads only this public feed every 60 seconds, excludes expired notices every 15 seconds, preserves region/search/page and uses PC 5 / mobile 2 columns. Raw CDN propagation may lag the API commit; browser loadedAt is not API checkedAt.
- Official ordinary metal sale lots only. Computer, purchase, cancelled, closed, awarded, expired and weapon/ammunition lots are excluded. Busan/Ulsan/Gyeongnam priority uses official addresses; unknown location remains unknown.
- Up to 200 new detail queries / 300 seconds per source iteration. Deferred details resume using a cache cursor. A failed individual query does not suppress other confirmed lots. Matching-current-header cache: positive 30 minutes, negative 6 hours, original detail verification time retained.

## Verified recovery, 2027-01-02 08:58 KST
Seven isolated tests passed locally and in Actions. Run 53219205438 inspected 719 Onbid notice headers and 178 new detail lists with 0 pending; G2B rechecked three exact notice numbers. Final run 53219585424 automatically skipped its first worker after API_HTTPS_UNREACHABLE; worker 164806795269 then completed collection and publication. Later workers skipped redundant work and the final verification passed. Both runs concluded success.

Current feed: four active ordinary Onbid metal sale lots, G2B zero active matching sale notices, checkedAt=2027-01-02 08:58, collectionStatus=completed. All four are official, unexpired, unique, separate from computers and priority ordered. Source headers are not counted as sale lots. This verifies manual recovery and automatic page feed reading; event=schedule execution success remains a separate next-run check.

PC/mobile grids and existing 72px directory card height were checked without changing Cafe24 HTML/CSS. Busan original notice link was opened and its active sale/deadline compared. Local exact evidence and final UI snapshots: work/scrap-metal/recovery-*.json and AUTO-FEED-DEPLOYMENT.md.

## Remove only scrap
Disable only .github/workflows/yesbid-scrap.yml, remove this directory, remove /scrap-metal.html, and strip only the marked BEGIN/END YESBID SCRAP NAV header block from the latest live header. Preserve shared API Secrets and all computer workflows/files. Do not restore an old full index/header. Original backups and exact deployment/removal records are in work/scrap-metal/.
