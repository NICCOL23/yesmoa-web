# YESBID notice feed
Production consumer: https://yesmoabid.cafe24.com/index.html
Repository: NICCOL23/yesmoa-web
Branch: yesbid-notice-feed
Writable data path: yesbid/notices.json
Public read URL: https://raw.githubusercontent.com/NICCOL23/yesmoa-web/yesbid-notice-feed/yesbid/notices.json

## Production behavior
Cafe24 index contains the inline validated client tagged ym-independent-notice-feed.
Only the two notice tbody elements and their pre-existing status/check timestamp are replaced.
All other HTML, layout, original links and the PC 5-column/mobile 2-column card CSS remain untouched.
The JSON has no credentials. GitHub writes use the connected GitHub tool, never an exposed browser token.
No Cafe24 login is needed for routine data publication.
The public page checks data every minute while visible; raw GitHub CDN may lag several minutes.
If feed loading or validation fails the last embedded/current rows are retained.
Deadline filtering uses Korea timezone on every successful refresh. New/closing modals retain their existing date sorting.

## Update procedure
1. Read this file and notices.json with GitHub fetch_file on the exact branch. Keep the fetched blob SHA and complete content.
2. Search official public Onbid and G2B notices. Use their own visible search forms with posted date from 2026-12-18, sale only. No login to Cafe24. No browser/internal API or security bypass.
3. Onbid: nationwide movables/disposal sale; inspect notices and underlying item details for computers, components, scrap. PCB must be electronic circuit boards, not PCBs-contaminated material.
4. G2B: inspect sale, disuse, computer components, PCB/circuit/폐전산/전자스크랩 terms. Exclude purchase, construction, ordinary services and news clipping. An unrelated sale is not a computer sale.
5. Only verified originals: ID, exact posted date, organization, title, items/quantity, closing time and official HTTPS detail URL. Never substitute scrape time or deadline for posted date.
6. Per-source board, preserve all fields on search failure. On success merge/deduplicate verified notices, update checkedAt in KST, keep cancelled:true for confirmed cancellations or remove confirmed cancellations. Do not invent a cancellation.
7. Update notices.json only via GitHub update_file using the fetched SHA. If the SHA conflicts, refetch and merge.
8. Fetch the file again and verify records/counts. Check public read URL and website rendering when browser access is available. Do not change index.html per run.
9. Never claim a failed publication is a successful update. Keep old data on upstream failure.

## Schema
schemaVersion = 1. boards contains at most one entry per source (onbid/g2b).
Each board: source, checkedAt (YYYY-MM-DD HH:mm, KST), notices array.
Each notice: id, region, publishedAt (YYYY-MM-DD), organization, title, items, deadline (YYYY-MM-DD HH:mm, KST), url, disposition:"sale", cancelled:boolean.
No HTML in strings. Dates must be original posting/closing dates, not collection dates.
Official hosts: www.onbid.co.kr and www.g2b.go.kr.
An omitted board retains that source's existing website data. Never send an empty array merely because search failed.
The initial feed contains the nine verified Onbid notices, including the December 24 JCIA 85-item sale. G2B is omitted until a fresh, successful search can validate its computer-related records.

## Execution limits
Existing schedule is local Codex, daily 08:00–18:00 KST hourly. It requires the local runner/connected tools to be available.
This removes Cafe24 session dependence, not all source/runner outages.
Official API keys have not yet been requested. Do not claim a server API collector or laptop-off cloud collection exists.
Future API migration must verify source access, especially G2B other/private sale coverage, before replacing public-page collection.

Legacy HTML modal sync is disabled when ym-independent-notice-feed exists, so stale index.html rows cannot overwrite the JSON feed.
