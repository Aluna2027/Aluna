# PR54 privacy goal progress · 14 December 2026

This addendum tracks the current 38-item owner baseline. The official count remains **23/38 PASS (60.5%)**. Source completion and local tests do not make a hosted or owner-acceptance item PASS. The twelve previously applied PR54 migrations remain unchanged. Owner-approved `20261214090000_pr54_privacy_requests.sql` was applied to Staging; at that checkpoint the ledger had 96 registrations, all 95 previous registrations preserved, and the registered file checksum matched the approved SHA-256. The latest Staging ledger has 102 registrations; see the execution update below.

New migration SHA-256: `77b4acda2fbfac95ee3c2b819e08e48c889e0e3d67be265074e032269c9e3be3`.

| # | Roadmap criterion | Status |
|---:|---|---|
| 1 | Permanent account deletion | PASS · existing self-service flow |
| 2 | Deletion confirmation | PASS · password and typed confirmation |
| 3 | Personal data after deletion | PARTIAL · disposable hosted deletion and unlinked audit pass; retention decisions pending |
| 4 | Financial and verification retention | PASS · existing synthetic evidence |
| 5 | Privacy Policy | PARTIAL · temporary Staging draft; final legal text pending |
| 6 | Terms of Service | PARTIAL · temporary Staging draft; final legal text pending |
| 7 | Community Guidelines | PARTIAL · temporary Staging draft; final legal text pending |
| 8 | GDPR compliance | PENDING · owner/legal review and hosted workflows pending |
| 9 | Processing transparency | PARTIAL · all thirteen hosted request types recorded; final legal and UI acceptance pending |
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
| 24 | Personal data protection | PARTIAL · hosted one-time export and object retrieval passed; retention decisions pending |
| 25 | Abuse prevention | PARTIAL · intentional reports and exact-retry protection passed; distributed public-request protection pending |
| 26 | Migration register verification | PASS · 102 registrations, previous 101 preserved |
| 27 | GitHub and Supabase alignment | PARTIAL · historical equivalence limits remain |
| 28 | No historical migration replay | PASS · new migration is forward-only |
| 29 | Staging development and testing workflow | PASS · existing Preview evidence |
| 30 | Automated tests | PASS · existing suite and targeted new local tests |
| 31 | Security tests | PARTIAL · hosted privacy, delivery and notes denials passed; remaining signup and UI security checks pending |
| 32 | Regression tests | PASS · existing accepted evidence, new local build and auth tests |
| 33 | Desktop functional acceptance | PENDING · Frank |
| 34 | Mobile functional acceptance | PENDING · Frank |
| 35 | Final GO / NO-GO | NO-GO · hosted privacy and owner acceptance pending |
| 36 | Merge after GO 4 | DEFERRED |
| 37 | Vercel Production verification | DEFERRED · separate release only |
| 38 | Migration register update | PASS · all nineteen PR54 Staging migrations registered |

## Six Phase 3 components

| Component | Current state |
|---|---|
| 3.1 Account Management | Existing seven-card settings evidence reused; disposable hosted deletion and privacy-preserving audit pass. Owner UI acceptance remains. |
| 3.2 Privacy | All thirteen dashboard types have hosted requests and events. Hosted privacy response, extension, notification and one-time export checks pass; final legal text and remaining UI acceptance remain. |
| 3.3 User Safety | Existing accepted blocking, reporting and moderation evidence reused. |
| 3.4 Moderation & Super Admin | Hosted six-category reports, response delivery, extension, assignment, private notes and dashboard status queries pass. New dossier presentation still awaits browser acceptance. |
| 3.5 Technical Security | Hosted role denials, scoped official delivery, private notes, single-use export and private media checks pass. Full signup and remaining UI checks remain. |
| 3.6 Testing & Release | Typecheck, lint, local SQL and build evidence reused; Amsterdam time tests pass. Desktop/mobile owner acceptance, browser checks, GO and merge remain open. |

## Acceptance boundary

The new on-demand JSON or CSV export includes curated data owned or authored by the requesting account. Eligible owner uploads are listed with existing authenticated media download paths; their bytes are not bundled. Shared messages, restricted organization/community data and financial provider details require individual legal review. The one-time download requires a fresh password and MFA assurance where configured, expires after 15 minutes, and stores no temporary export file. Signed-out requesters can obtain a new one-time email proof and view status for 15 minutes. Sensitive account responses still require sign-in; manually verified responses can be delivered by email. Manual verification requires operator review; no identity document is mandatory. The former three-per-hour privacy request submission limit was removed; resend of an existing request's status link retains a three-per-hour per-request limit. A honeypot remains, but distributed source-based abuse control is unverified. Hosted export and object download passed; the other untested paths are not claimed PASS.

The previously identified age, fee and refund policy discrepancies were not changed in this goal. Final legal documents and those policy decisions remain with Frank and counsel.

## Hosted acceptance update

The protected PR54 Preview reached the application with a short-lived, project-scoped development OIDC token. The stable alias resolved to deployment `dpl_7sPeEFsh7TsWEqVmbaG2UBqzrpwr` at commit `cf54adbeebac29ba5adcc26736971386a21cdaca`. Desktop and 390 px mobile browser sessions displayed all seven Account Settings cards and all eight privacy-right forms. The synthetic super_admin reached the Privacy Dashboard after accepting the Staging legal drafts; the synthetic member was redirected away from it. Direct Staging Auth confirmed the three synthetic account identities and effective super_admin role. A temporary member_a request was visible only to member_a; internal notes and verification-token tables denied all three synthetic users. The test request and audit event were removed. Privacy acknowledgement persisted. A synthetic download token was service-role-only, single-use, and rejected after expiry; its request and audit event were removed. Authenticated private media returned HTTP 200 with object bytes, while a fresh unauthenticated browser was redirected to login.

An earlier hosted export attempt returned 503 because source code selected a nonexistent `profiles.country` field. The deployed fix uses actual profile columns. The later one-time JSON export returned HTTP 200 with account, content and legal scopes, one eligible owner-upload link, and HTTP 200 object bytes at that link; reuse returned HTTP 403. The fixture was removed. A public honeypot submission returned HTTP 303 and created zero rows. The removed three-per-hour submission limit is not claimed as active abuse protection. Read-only Staging Auth configuration now confirms the protected Preview Site URL, a narrow allowlist containing the Preview and localhost development confirmation paths, token-hash confirmation template, email verification enabled and SMTP configured. The explicit confirmation page and resend flow are deployed. Receipt and use of a real confirmation email remain unverified because the connected inbox tool is unavailable. No Production Auth setting was accessed.

## Staging execution and acceptance update · 15 December 2026

The owner-approved official message delivery migration `20261215095000_pr54_official_message_delivery.sql` was applied and registered atomically on authorized Staging. Ledger **101 → 102**; its registered SQL has the approved SHA-256 `86116e75fdf108d1da7f8f804797e64960f0f8f381f9b4933c9dfc7ad2fad27a`. The five preceding PR54 entries matched their source files and the 96 historical registrations retained fingerprint `3c71f5d885df2a9e084956e2b2ee6f67`. The four replaced installed function bodies exactly match the approved file. No historical replay or further ledger correction occurred. Detailed synthetic delivery, notification, retry, extension, multipart and authorization results are in `pr54-dossier-migration-package.md`.

The 38-item statuses above remain the official matrix. The new evidence strengthens components 3.2 Privacy, 3.4 Moderation & Super Admin and 3.5 Technical Security, but does not close an entire pending roadmap criterion. The count remains **23/38 PASS (60.5%)**. Frank's desktop and mobile acceptance, final legal documents and the remaining unverified hosted workflows remain open; Production was not accessed.

## Remaining hosted acceptance · 15 December 2026

The Staging ledger remains 102; no migration or ledger mutation was performed in this acceptance pass. All new writes targeted verified synthetic fixtures in `djqeobultuhpknunqgyc`.

- **Dashboard scenarios:** a synthetic privacy request reached Completed, and a synthetic moderation report reached Resolved through the authenticated Super Admin review RPC. A member's same review call was denied `403/42501`. Temporary overdue deadlines were visible to both modules' overdue queries and then restored. Completed and overdue scenario query checks passed; the browser presentation remains unverified.
- **Privacy workflows:** all 13 request types exist in Staging, each with a deadline and audit event; follow-up requests have parents. A verified synthetic privacy deadline extension was persisted, delivered to member_a as a private message and notification, and applied only after delivery. Retry remained idempotent and exactly one extension audit event was recorded.
- **Dossiers and authorization:** the synthetic Super Admin is active and eligible. Assignment and internal notes persisted on synthetic privacy and moderation records. A member could neither read nor overwrite those notes. Combined privacy filters for user ID, email, type, status, verification and assignee returned the expected synthetic request. Moderation status/category filtering and distinct ordered pagination pages passed. The administrator fixture has first name, last name and display name; the dossier source uses the full name when available. Response history and independent message/notification markers were verified in stored records, while their rendered appearance remains unverified.
- **Deletion audit:** one new disposable Staging Auth account was created, authenticated with a fresh session and deleted via the existing deletion RPC. An unlinked completion audit with empty requester email, no name, no user ID and no request details appeared; the deleted account could not sign in. The ten-minute verification window contained one deleted account and one unlinked audit. Existing member_a and super_admin fixtures were not deleted.
- **Security and export:** prior hosted one-time JSON export, owner-object retrieval, reuse denial, private-media and legal-acceptance evidence remains valid. This pass additionally confirmed private notes and moderation review denial. Amsterdam winter/summer and status-proof unit tests passed.
- **Signup configuration:** read-only Staging Auth settings show the protected Preview Site URL, narrow Preview/localhost confirmation redirect allowlist, token-hash email template, email verification enabled and SMTP configured. No Auth or Resend setting changed. The connected Zoho inbox operation returned `Tool not found`, so real email receipt, resend and full signup confirmation remain unverified.
- **Browser boundary:** the cloud browser reached the official Vercel SSO login without sending Preview credentials to it. A shell Playwright attempt with a short-lived OIDC token encountered a local proxy CA trust error; automatic approval review rejected the proposed shell browser continuation as bypassing the required cloud-browser controls. The secure cloud-browser sign-in request then failed to load its feature gates; automatic approval review rejected a retry without a new user-requested recovery instruction. No TLS check was disabled, no credentials were entered, and no further browser workaround was attempted. New hosted desktop/mobile dossier and signup UI checks remain blocked pending an approved secure browser sign-in recovery or Frank's independent acceptance.

The official matrix above stays **23/38 PASS (60.5%)**. Technical query, API and local-test evidence does not substitute for the unperformed rendered UI, real-email, owner, legal or Production release checks. Production was not accessed.
