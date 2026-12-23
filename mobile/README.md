# Aluna mobile foundation

Based on PR 57. Release blocked pending native acceptance and owner approval.

## Build and trust boundary

Use Node 24, npm ci, npx cap sync and Android Studio (JDK 21, API 36) or Xcode with Swift Package Manager. Run node --test tests/mobile/*.mjs. The Actions debug artifact always targets the branch Preview. Its alias moves with the branch. Verify the SHA and binding before testing. Remove the debug app before switching targets. Never distribute it publicly.

The App Router uses dynamic SSR, Server Components, actions, API routes, cookie refresh and RLS. A static export loses those services. This proof of concept uses Capacitor server.url with only one hosted HTTPS origin, no navigation wildcard and only the App plugin. This setting is intended for development. Treat hosted code as privileged and review the remote-content model, origin control and store policies before distribution. The offline page carries no data. No second auth store or native service keys. The existing cookie model still requires WebView persistence, revocation and XSS review. Use native OS input pickers and delegated still capture, without broad media permissions. Test camera cancellation, HEIC rejection and external checkout on hardware.

Production preparation only after approval: sync with ALUNA_MOBILE_TARGET=production and set Xcode ALUNA_DOMAIN to aluna-global-network-demo.vercel.app. Android derives its host from the synced config. Confirm network.aluna.app availability and domain ownership. Register Associated Domains and the Apple application identifier prefix (normally Team ID) as ALUNA_APPLE_TEAM_ID. Set ALUNA_ANDROID_CERT_SHA256 to the uppercase colon-separated signing fingerprint for the corresponding environment only. Never associate debug keys with Production. Verify anonymous HTTPS 200 JSON without redirects for both well-known routes. Check Apple CDN and adb shell pm get-app-links network.aluna.app. Unverified links stay in the browser. Confirm Supabase email allowlists and templates per host. No signing material belongs in Git.

Preview uses djqeobultuhpknunqgyc and Production uses zujkasvuxrleisbsnrxv. Recheck before any fixture operation. Do not rely on URL separation alone. No migration needed. The read-only snapshot had 121 ledger entries, 113 SQL files and 67 exact version/name matches. Historical mappings include renamed timestamps. The ledger also has 20261218114000_pr54_retention_worker_endpoint_guard without a matching file. Resolve provenance separately before release. Never replay, repair or push the historical set.

## Acceptance tracker

Initial review after sync. Implemented means code exists, including reused server functionality. Partial indicates an outstanding engineering or provisioning dependency. Update final evidence in the PR.

|Item|Stream|Implementation|Test|Evidence and dependency|
|---|---|---|---|---|
|4.01|A|Implemented|BLOCKED|Cap sync, hosted launch pending|
|4.02|A|Implemented|PASS|Shared hosted origin and existing authorization, no static export|
|4.03|A|Implemented|BLOCKED|Next build, WebView auth and uploads pending|
|4.04|A|Implemented|BLOCKED|SPM sync, needs Xcode|
|4.05|A|Implemented|PASS|Debug APK build verified in Actions|
|4.06|B|Implemented|NOT RUN|Logo-derived icon sets, inspect launcher masks|
|4.07|B|Implemented|NOT RUN|Navy splash, inspect cold start|
|4.08|B|Implemented|NOT RUN|Existing shell, keyboard, insets and back need devices|
|4.09|C|Implemented|BLOCKED|Auth contracts, needs synthetic native accounts|
|4.10|C|Partial|BLOCKED|Foreground refresh, persistence and revocation unverified|
|4.11|C|Implemented|BLOCKED|URL tests, needs cold and warm opens|
|4.12|C|Partial|BLOCKED|Entitlements and AASA, needs Apple identity|
|4.13|C|Partial|BLOCKED|Intent filters and DAL, needs signing fingerprint|
|4.14|D|Implemented|NOT RUN|System camera, needs hardware|
|4.15|D|Implemented|NOT RUN|Photo picker, needs devices|
|4.16|D|Implemented|BLOCKED|Post composer, needs isolated publication|
|4.17|D|Implemented|BLOCKED|Proof form and RLS, needs isolated roles|
|4.18|D|Implemented|BLOCKED|Manifest and usage strings, verify denial and revocation|
|4.19|E|Partial|BLOCKED|Offline banner, request abort, test interrupted mutations|
|4.20|E|Partial|BLOCKED|Busy state and ambiguous commit warning, test recovery|
|4.21|F|Partial|BLOCKED|Public endpoints checked, reconcile history and verify effective access|
|4.22|F|Implemented|PASS|Actions artifact, optional unsigned iOS workflow prepared|

## Owner checks and recovery

- Desktop web on isolated data — log in, confirm legal and age gates, test feed, private posts, proofs and logout.
- Mobile web — check portrait feed, timeline, search, people, communities, scrolling, keyboard and upload errors.
- Android — install verified artifact, inspect splash, system back, photo, capture, proof, denial, restart, revoked session, links and reconnect.
- iOS — start with unsigned simulator in Xcode. Use a provisioned device for camera and Universal Links. Repeat Android cases with gestures and safe areas.
- Both platforms — confirm registration, recovery, suspended and deleted accounts, link authorization and no duplicate publication after a drop. Only use isolated synthetic fixtures and mocked payments. Confirm no secrets in logs.
- Before merge, withdraw artifacts and close the draft to abandon the change. After an approved release, revert the PR through review, restore the prior approved deployment and withdraw affected builds. No SQL rollback. Recheck sessions and link associations.
