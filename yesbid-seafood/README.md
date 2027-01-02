# Seafood supply notices

Independent source/data folder for /seafood-supply.html. The main-branch workflow is .github/workflows/yesbid-seafood.yml (KST 08–18 hourly at :05). G2B_SERVICE_KEY remains in Actions Secrets, never in browser code or this feed.

Current automatic coverage: G2B goods notices only. eaT, S2B and regional education boards remain separate official search/registration links, not integrated individual-notice feeds. Seafood-containing mixed food contracts are distinguished from seafood-only deliveries. Exclude processing machinery, feed, prepared-meal outsourcing, expired/canceled notices and unrelated lots. Every previously active notice number is rechecked independently of its title. Failed collection retains the previous successful feed.

Disability-enterprise source excerpts are not automatic eligibility decisions. Unknown or unreadable clauses remain unverified. Ordinary SME certificate-rule wording and welfare-facility names do not establish disability-enterprise eligibility. Generic blank HACCP forms do not prove seafood scope. Source URLs and address provenance are retained.

notices.json contains actual API checkedAt and run event/id/attempt. status.json is collection status, not screen refresh time. Page checks the public feed every 60 seconds; GitHub raw CDN can add several minutes. workflow_dispatch success is not proof of schedule success.

2027-01-02 11:09 KST: manual run 53233616411 collection/publication/verify succeeded, 30 notices (bid 13, quote 0, supplier 17); 44 candidates reviewed, 14 withheld for insufficient seafood scope. 30 official institution addresses, 2 Gyeongnam notices. No verified disability-enterprise qualification clause. Native schedule not confirmed as of 11:15 KST.

Removal: remove this folder and its dedicated main workflow, the dedicated /seafood-supply.html page and only BEGIN/END YESBID SEAFOOD NAV in the latest header. Never delete shared API Secrets, yesbid/ computer data, scrap data or restore a historical entire index/header. For removing only the live-notice UI, remove BEGIN/END YESBID SEAFOOD LIVE plus sf-notice-dialog/sf-live-seed/sf-live-client, retaining the 15 official route cards.
