# Aluna mobile foundation

Based on PR 57. Release blocked pending native acceptance and owner approval.

## Build and trust boundary

Use Node 24, npm ci, npx cap sync and Android Studio (JDK 21, API 36) or Xcode with Swift Package Manager. Run node --test tests/mobile/*.mjs. The Actions debug artifact always targets the branch Preview. Its alias moves with the branch. Verify the SHA and binding before testing. Remove the debug app before switching targets. Never distribute it publicly.

The App Router uses dynamic SSR, Server Components, actions, API routes, cookie refresh and RLS. A static export loses those services. This proof of concept uses Capacitor server.url with only one hosted HTTPS origin, no navigation wildcard and only the App plugin. This setting is intended for development. Treat hosted code as privileged and review the remote-content model, origin control and store policies before distribution. The offline page carries no data. No second auth store or native service keys. The existing cookie model still requires WebView persistence, revocation and XSS review. Use native OS input pickers and delegated still capture, without broad media permissions. Test camera cancellation, HEIC rejection and external checkout on hardware.

## App Links and Universal Links

The debug app targets the Phase 4 branch Preview by default. An immutable Preview override changes the Android host at Capacitor sync. For any pinned or signed iOS build, pass the same approved hostname as Xcode's `ALUNA_DOMAIN`. Both platforms use `network.aluna.app` as their application identifier. The Preview alias and the Production candidate `aluna-global-network-demo.vercel.app` are build configurations. Association setup requires an approved hostname.

- Android needs the SHA-256 fingerprint of the certificate that signs the APK installed for that host. Use the Play App Signing certificate for a Play-distributed build. Set the uppercase, colon-separated value as `ALUNA_ANDROID_CERT_SHA256` for the corresponding deployment. Keep release and debug identities separate.
- iOS needs the signed `application-identifier` prefix for `network.aluna.app`, normally the Team ID, and a provisioning profile with Associated Domains for `applinks:<approved-host>`. Set the verified prefix as `ALUNA_APPLE_TEAM_ID` for that deployment.
- Both `/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association` must return anonymous HTTPS 200 JSON on the approved host without a redirect. Preserve Vercel Deployment Protection on Preview. Its protected alias is used for app testing. OS verification requires an approved host that can serve the association documents publicly.
- On a signed Android test build, confirm `adb shell pm get-app-links network.aluna.app` reports the approved host as verified. On iOS, inspect the signed entitlement and confirm Apple has fetched the intended association document. On each platform, open an allowed resource and the supported authentication callback from outside the app with the app closed and open. Use a synthetic account. An unverified host should open in the browser. Confirm the Supabase email allowlist uses the approved hostname before issuing synthetic callbacks.

When iOS native inputs require a new simulator check and a hosted macOS runner is available, apply the `verify-ios` label to the Phase 4 PR. A later check requires a fresh label application. Once the workflow exists on the default branch, manual dispatch also supports `ios=true`. Reuse existing simulator evidence when the native source, Capacitor configuration, assets, dependencies and simulator script match.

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
