# Aluna mobile foundation

Based on PR 57. Release blocked pending native acceptance and owner approval.

## Build and trust boundary

Use Node 24, npm ci, npx cap sync and Android Studio (JDK 21, API 36) or Xcode with Swift Package Manager. Run node --test tests/mobile/*.mjs. The Actions debug artifact always targets the branch Preview. Its alias moves with the branch. Verify the SHA and binding before testing. Remove the debug app before switching targets. Never distribute it publicly.

The App Router uses dynamic SSR, Server Components, actions, API routes, cookie refresh and RLS. A static export loses those services. This proof of concept uses Capacitor server.url with only one hosted HTTPS origin, no navigation wildcard and only the App plugin. This setting is intended for development. Treat hosted code as privileged and review the remote-content model, origin control and store policies before distribution. The offline page carries no data. No second auth store or native service keys. The existing cookie model still requires WebView persistence, revocation and XSS review. Use native OS input pickers and delegated still capture, without broad media permissions. Test camera cancellation, HEIC rejection and external checkout on hardware.

## iOS TestFlight upload

The signed upload is deliberately opt-in. The `ios-testflight` job runs only when the exact label `upload-testflight` is applied to the same-repository `mobile/phase4` pull request. It builds against the protected Phase 4 Preview and uploads the signed build to App Store Connect for TestFlight processing. It does not add testers, submit the app for App Review, or release it publicly.

Before applying the label, create a GitHub Actions environment named `ios-testflight` under repository Settings → Environments. Add these environment secrets:
- `APPLE_API_KEY_ID`: the Key ID for the Aluna iOS TestFlight Team Key.
- `APPLE_API_ISSUER_ID`: the Issuer ID shown on the App Store Connect API page.
- `APPLE_API_PRIVATE_KEY`: the complete contents of the downloaded `.p8` private key.

Keep the `.p8` file out of Git and chat. If available, require an environment reviewer so applying the label alone cannot release signing credentials to a run. The job uses Xcode automatic signing for `network.aluna.app` and the Apple Team ID configured for this app.

## App Links and Universal Links

The debug app targets the Phase 4 branch Preview by default. An immutable Preview override changes the Android host at Capacitor sync. For signed candidates, set `ALUNA_MOBILE_ASSOCIATION_HOST` to the owner-approved hostname on the associated deployment and at Capacitor sync. This configures one HTTPS origin and the Android intent-filter host. Pass the same hostname as Xcode's `ALUNA_DOMAIN` for the signed iOS build. Both platforms use `network.aluna.app` as their application identifier. The ordinary debug build keeps the protected Preview alias.

- Android needs the SHA-256 fingerprint of the certificate that signs the APK installed for that host. Use the Play App Signing certificate for a Play-distributed build. Set the uppercase, colon-separated value as `ALUNA_ANDROID_CERT_SHA256` for the corresponding deployment. Keep release and debug identities separate.
- iOS needs the signed `application-identifier` prefix for `network.aluna.app`, normally the Team ID, and a provisioning profile with Associated Domains for `applinks:<approved-host>`. Set the verified prefix as `ALUNA_APPLE_TEAM_ID` for that deployment.
- Both `/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association` must return anonymous HTTPS 200 JSON on the approved host without a redirect. Preserve Vercel Deployment Protection on Preview. Its protected alias is used for app testing. OS verification requires an approved host that can serve the association documents publicly.
- Without an explicit approved hostname and the corresponding signing metadata, each association document returns 404. Other aliases return 404 even when signing metadata is configured.
- On a signed Android test build, confirm `adb shell pm get-app-links network.aluna.app` reports the approved host as verified. On iOS, inspect the signed entitlement and confirm Apple has fetched the intended association document. On each platform, open an allowed resource and the supported authentication callback from outside the app with the app closed and open. Use a synthetic account. An unverified host should open in the browser. Confirm the Supabase email allowlist uses the approved hostname before issuing synthetic callbacks.

When iOS native inputs require a new simulator check and a hosted macOS runner is available, apply the `verify-ios` label to the Phase 4 PR. A later check requires a fresh label application. Once the workflow exists on the default branch, manual dispatch also supports `ios=true`. Reuse existing simulator evidence when the native source, Capacitor configuration, assets, dependencies and simulator script match.

The Phase 4 Vercel Preview build checks that it uses the established Staging project djqeobultuhpknunqgyc. Production uses zujkasvuxrleisbsnrxv. Recheck before any fixture operation. Use role and storage tests to verify effective access. The read-only snapshot had 121 ledger entries, 113 SQL files and 67 exact version/name matches. Historical mappings include renamed timestamps. The ledger also has 20261218114000_pr54_retention_worker_endpoint_guard without a matching file. Resolve provenance separately before release. Never replay, repair or push the historical set.

## Interrupted operations

- The native shell restores the online indicator and refreshes the current page on reconnect or foreground. It never replays a mutation automatically.
- After an interrupted evidence upload, reselect the same file for the same contribution. Storage and evidence metadata are reconciled through the authenticated account. The original object is immutable. If a contribution was saved but some files failed, use the retry for the original attachments.
- The native donation form saves only the checkout attempt ID for the same browser, account and campaign or fundraiser. Reopen the campaign and enter the original details to recover an interrupted checkout. A signed-in donor can also use My donations for a linked checkout. Check the original payment state before clearing the attempt. Use Stripe test mode for acceptance.

## Acceptance tracker

The current 22-item matrix and the consolidated owner acceptance tests are recorded on [Phase 4 PR #58](https://github.com/Aluna2027/Aluna/pull/58).

## Owner checks and recovery

- Desktop web on isolated data — log in, confirm legal and age gates, test feed, private posts, proofs and logout.
- Mobile web — check portrait feed, timeline, search, people, communities, scrolling, keyboard and upload errors.
- Android — install verified artifact, inspect splash, system back, photo, capture, proof, denial, restart, revoked session, links and reconnect.
- iOS — start with unsigned simulator in Xcode. Use a provisioned device for camera and Universal Links. Repeat Android cases with gestures and safe areas.
- Both platforms — confirm registration, recovery, suspended and deleted accounts, link authorization and no duplicate publication after a drop. Only use isolated synthetic fixtures and mocked payments. Confirm no secrets in logs.
- Before merge, withdraw artifacts and close the draft to abandon the change. After an approved release, revert the PR through review, restore the prior approved deployment and withdraw affected builds. No SQL rollback. Recheck sessions and link associations.
