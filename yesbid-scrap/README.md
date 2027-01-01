# YESBID scrap metal

Independent feed for https://yesmoabid.cafe24.com/scrap-metal.html. Computer feeds, estimates, customer values, photos and URLs are not read or modified.

## Deployed
- Separate collector, policy, tests and public notices/status files in this directory.
- main workflow .github/workflows/yesbid-scrap.yml; independent concurrency/cache; KST 08:20 through 18:20 hourly.
- Page refreshes only this public feed every 60 seconds, filters expired notices every 15 seconds, preserves current region/search/page and uses PC 5 / mobile 2 columns.
- Only official metal sale lots; computer, purchase, cancelled, closed, awarded and expired records excluded. Priority Busan/Ulsan/Gyeongnam derives from official addresses; unknown location remains unknown.
- Bounded per-run detail collection resumes with a cache cursor. A failed individual query does not suppress other confirmed lots. Positive detail cache 30 minutes, negative cache 6 hours, only with matching current headers.

## Verified limits, 2027-01-02 08:32 KST
Six isolated tests passed locally and in Actions. Manual run 53213785767, attempt 4 job 164796782728 published status but failed overall: both official APIs hit API_CONNECT_DEADLINE. An earlier attempt obtained 719 notice headers, then failed on detail requests. Headers are not verified active sale lots.

Public feed currently has 0 notices, checkedAt=null, collectionStatus=partial. This does not establish that no active lots exist. Actual individual-notice publication, subsequent automatic reflection and an event=schedule successful run are not yet verified. Do not report them completed. Page storage/reload and PC/mobile grid layout were verified; real card/link checks await a nonempty verified feed.

## Remove only scrap
Disable only .github/workflows/yesbid-scrap.yml, remove this directory, remove /scrap-metal.html, and strip only the marked BEGIN/END YESBID SCRAP NAV header block from the latest live header. Preserve shared API Secrets and all computer workflows/files. Do not restore an old full index/header. Original backups and exact local deployment records are in work/scrap-metal/.
