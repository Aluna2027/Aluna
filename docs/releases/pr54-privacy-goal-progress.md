# PR54 privacy goal progress · 14 December 2026

This addendum tracks the current 38-item owner baseline. The official count remains **23/38 PASS (60.5%)**. Source completion and local tests do not make a hosted or owner-acceptance item PASS. The twelve previously applied PR54 migrations remain unchanged. Owner-approved `20261214090000_pr54_privacy_requests.sql` was applied to Staging; the ledger now has 96 registrations, all 95 previous registrations preserved, and the registered file checksum matches the approved SHA-256.

New migration SHA-256: `77b4acda2fbfac95ee3c2b819e08e48c889e0e3d67be265074e032269c9e3be3`.

| # | Roadmap criterion | Status |
|---:|---|---|
| 1 | Permanent account deletion | PASS · existing self-service flow |
| 2 | Deletion confirmation | PASS · password and typed confirmation |
| 3 | Personal data after deletion | PARTIAL · new request scrub passes locally; retention decisions pending |
| 4 | Financial and verification retention | PASS · existing synthetic evidence |
| 5 | Privacy Policy | PARTIAL · temporary Staging draft; final legal text pending |
| 6 | Terms of Service | PARTIAL · temporary Staging draft; final legal text pending |
| 7 | Community Guidelines | PARTIAL · temporary Staging draft; final legal text pending |
| 8 | GDPR compliance | PENDING · owner/legal review and hosted workflows pending |
| 9 | Processing transparency | PARTIAL · draft and new request flows need hosted acceptance |
| 10 | Block users | PASS |
| 11 | Unblock users | PASS |
| 12 | Report users | PASS |
| 13 | Report posts | PASS |
| 14 | Report comments | PASS |
| 15 | Respect blocking in messages and feeds | PASS |
| 16 | Central moderation environment | PASS |
| 17 | Reports overview | PASS |
| 18 | Review reports | PASS |
| 19 | Remove or hide content | PASS |
| 20 | Suspend accounts | PASS · hosted same-token test previously accepted |
| 21 | Moderation decision audit | PASS |
| 22 | Authorization checks | PASS · existing hosted suspension and access evidence |
| 23 | Supabase RLS checks | PASS · existing evidence; new privacy RLS passed isolated local test |
| 24 | Personal data protection | PARTIAL · retention and hosted export verification pending |
| 25 | Abuse prevention | PARTIAL · broader moderation coverage pending |
| 26 | Migration register verification | PASS · 96 registrations, previous 95 preserved |
| 27 | GitHub and Supabase alignment | PARTIAL · historical equivalence limits remain |
| 28 | No historical migration replay | PASS · new migration is forward-only |
| 29 | Staging development and testing workflow | PASS · existing Preview evidence |
| 30 | Automated tests | PASS · existing suite and targeted new local tests |
| 31 | Security tests | PARTIAL · new hosted privacy authorization tests pending |
| 32 | Regression tests | PASS · existing accepted evidence, new local build and auth tests |
| 33 | Desktop functional acceptance | PENDING · Frank |
| 34 | Mobile functional acceptance | PENDING · Frank |
| 35 | Final GO / NO-GO | NO-GO · hosted privacy and owner acceptance pending |
| 36 | Merge after GO 4 | DEFERRED |
| 37 | Vercel Production verification | DEFERRED · separate release only |
| 38 | Migration register update | PASS · all thirteen PR54 Staging migrations registered |

## Six Phase 3 components

| Component | Current state |
|---|---|
| 3.1 Account Management | Existing deletion works; seven-card settings source implemented; new public request and legal acknowledgement require hosted functional verification. |
| 3.2 Privacy | Eight request workflows, support, deadlines and export schema installed; final legal text, retention decisions and hosted tests remain. |
| 3.3 User Safety | Existing accepted blocking, reporting and moderation evidence reused. |
| 3.4 Moderation & Super Admin | Existing moderation accepted; new privacy dashboard and admin audit pass local checks but await hosted role tests. |
| 3.5 Technical Security | Existing session and media evidence reused; privacy RLS, single-use verification and download tests pass isolated local PostgreSQL. Hosted privacy and export checks remain. |
| 3.6 Testing & Release | Typecheck, lint, local SQL and production compilation pass. Desktop/mobile owner acceptance, hosted tests, GO and merge remain open. |

## Acceptance boundary

The new on-demand JSON or CSV export includes curated data owned or authored by the requesting account. Eligible owner uploads are listed with existing authenticated media download paths; their bytes are not bundled. Shared messages, restricted organization/community data and financial provider details require individual legal review. The one-time download requires a fresh password and MFA assurance where configured, expires after 15 minutes, and stores no temporary export file. Signed-out requesters can obtain a new one-time email proof and view status for 15 minutes. Sensitive account responses still require sign-in; manually verified responses can be delivered by email. Manual verification requires operator review; no identity document is mandatory. The request limiter is per submitted email, not a distributed IP limit. None of these untested hosted paths is claimed PASS.

The previously identified age, fee and refund policy discrepancies were not changed in this goal. Final legal documents and those policy decisions remain with Frank and counsel.

## Hosted acceptance update

The protected PR54 Preview reached the application with a short-lived, project-scoped development OIDC token. The stable alias resolved to deployment `dpl_7sPeEFsh7TsWEqVmbaG2UBqzrpwr` at commit `cf54adbeebac29ba5adcc26736971386a21cdaca`. Desktop and 390 px mobile browser sessions displayed all seven Account Settings cards and all eight privacy-right forms. The synthetic super_admin reached the Privacy Dashboard after accepting the Staging legal drafts; the synthetic member was redirected away from it. Direct Staging Auth confirmed the three synthetic account identities and effective super_admin role. A temporary member_a request was visible only to member_a; internal notes and verification-token tables denied all three synthetic users. The test request and audit event were removed. Privacy acknowledgement persisted. A synthetic download token was service-role-only, single-use, and rejected after expiry; its request and audit event were removed. Authenticated private media returned HTTP 200 with object bytes, while a fresh unauthenticated browser was redirected to login.

The first hosted export attempt returned 503. It exposed a nonexistent `profiles.country` selection; the deployed source fix uses actual profile columns. A subsequent one-time JSON export returned HTTP 200 with the account, content and legal scopes, one eligible owner-upload link, and HTTP 200 object bytes at that link. The second use returned HTTP 403; the fixture was removed. A public honeypot submission returned HTTP 303 and created zero rows. The per-email limiter and honeypot do not establish distributed source-based abuse control. Staging signup confirmation cannot be end-to-end accepted yet: the Auth Site URL is `http://localhost:3000`, its redirect allowlist is empty, and its confirmation template uses the immediately consumed `ConfirmationURL`. The owner approved changing these three Staging settings, but the available Management API credential received HTTP 403 with `Missing required permission(s): project_admin_write`; no Auth settings were changed. The new confirmation page and resend flow are deployed, while receipt and consumption of a real confirmation email remain unverified. No Production Auth setting was accessed.
