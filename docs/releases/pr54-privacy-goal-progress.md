# PR54 privacy goal progress · 15 December 2026

This addendum tracks the official 38-item acceptance matrix. The current count is **29/38 PASS (76.3%)**. Criteria 9 and 17 are restored to PASS after accepted local technical regression evidence and Frank’s formal 46/46 desktop/mobile dashboard acceptance. Hosted automated browser access remained unavailable and is not claimed. The owner separately confirmed desktop and mobile functional acceptance and actual confirmation-email receipt, address confirmation and login. Earlier hosted browser checks were blocked and are excluded from hosted acceptance evidence. The twelve originally applied PR54 migrations remain unchanged. Owner-approved `20261214090000_pr54_privacy_requests.sql` was applied to Staging; at that checkpoint the ledger had 96 registrations, all 95 previous registrations preserved. The latest verified Staging ledger has **110 registrations** after the five owner-approved 16 December retention and protection migrations; see the latest reconciliation below.

New migration SHA-256: `77b4acda2fbfac95ee3c2b819e08e48c889e0e3d67be265074e032269c9e3be3`.

| # | Roadmap criterion | Status |
|---:|---|---|
| 1 | Permanent account deletion | PASS · existing self-service flow |
| 2 | Deletion confirmation | PASS · password and typed confirmation |
| 3 | Personal data after deletion | PARTIAL · five retention and protection migrations installed on Staging; local expiry, handover and exact proof minimization passed. Hosted synthetic workflows, historical reidentification, funded/no-successor cases, fiscal classes and provider verification remain open. |
| 4 | Financial and verification retention | PASS · existing synthetic evidence |
| 5 | Privacy Policy | PARTIAL · temporary Staging draft; final legal text pending |
| 6 | Terms of Service | PARTIAL · temporary Staging draft; final legal text pending |
| 7 | Community Guidelines | PARTIAL · temporary Staging draft; final legal text pending |
| 8 | GDPR compliance | PENDING · owner/legal review and hosted workflows pending |
| 9 | Processing transparency | PASS · corrected filtered privacy counts, dossiers and navigation passed local regression and owner desktop/mobile acceptance |
| 10 | Block users | PASS |
| 11 | Unblock users | PASS |
| 12 | Report users | PASS |
| 13 | Report posts | PASS |
| 14 | Report comments | PASS |
| 15 | Respect blocking in messages and feeds | PASS |
| 16 | Central moderation environment | PASS |
| 17 | Reports overview | PASS · corrected moderation status, category counts and navigation passed local regression and owner desktop/mobile acceptance |
| 18 | Review reports | PASS |
| 19 | Remove or hide content | PASS |
| 20 | Suspend accounts | PASS · hosted same-token test previously accepted |
| 21 | Moderation decision audit | PASS |
| 22 | Authorization checks | PASS · existing hosted suspension and access evidence |
| 23 | Supabase RLS checks | PASS · existing evidence; new privacy RLS passed isolated local test |
| 24 | Personal data protection | PARTIAL · Staging proof-field grants and supplementary RPC installation verified; local authorized access and external text/JSON delivery passed. Hosted synthetic delivery, vulnerable-community cohort risk, eligible binary originals and processor/legal decisions remain open. |
| 25 | Abuse prevention | PASS · intentional reporting, deduplication, delivery retries, honeypot, validation and denials; distributed automation remains a documented Production risk |
| 26 | Migration register verification | PASS · 110 registrations, original 105 fingerprint preserved |
| 27 | GitHub and Supabase alignment | PASS · all 27 PR54 registrations byte-match GitHub in the accepted Issue44 scope; older historical equivalence remains limited |
| 28 | No historical migration replay | PASS · new migration is forward-only |
| 29 | Staging development and testing workflow | PASS · existing Preview evidence |
| 30 | Automated tests | PASS · existing suite and targeted new local tests |
| 31 | Security tests | PASS · hosted RLS, roles, cross-user denials, suspension, official delivery, export and deletion checks; owner confirmed real email and login |
| 32 | Regression tests | PASS · existing accepted evidence, new local build and auth tests |
| 33 | Desktop functional acceptance | PASS · owner confirmed |
| 34 | Mobile functional acceptance | PASS · owner confirmed |
| 35 | Final GO / NO-GO | NO-GO · final legal and separately authorized release decisions pending |
| 36 | Merge after GO 4 | DEFERRED |
| 37 | Vercel Production verification | DEFERRED · separate release only |
| 38 | Migration register update | PASS · all 27 PR54 Staging migrations registered |

## Six Phase 3 components

| Component | Current state |
|---|---|
| 3.1 Account Management | Seven-card settings and owner desktop/mobile acceptance confirmed; linked disposable deletion, scrubbing and minimal audit pass. Owner retention policy is registered; lifecycle enforcement and legal classification remain. |
| 3.2 Privacy | Thirteen request types, dossiers, responses, deadline extensions, notifications and one-time export checks pass. Owner UI acceptance confirmed; disclosure and retention implementation remains open. |
| 3.3 User Safety | Existing accepted blocking, reporting and moderation evidence reused. |
| 3.4 Moderation & Super Admin | Hosted six-category reports, response delivery, extension, assignment, private notes and status queries pass. Owner desktop/mobile acceptance confirmed. |
| 3.5 Technical Security | Hosted RLS and role denials, scoped official delivery, single-use export, private media and linked deletion pass. Owner confirmed real email confirmation and login. |
| 3.6 Testing & Release | Typecheck, targeted lint and unit tests pass; direct Next production build passes. Owner desktop/mobile acceptance confirmed. Final legal GO and separate Production release remain open. |

## Acceptance boundary

The new on-demand JSON or CSV export includes curated data owned or authored by the requesting account. Eligible owner uploads are listed with existing authenticated media download paths; their bytes are not bundled. Shared messages, restricted organization/community data and financial provider details require individual legal review. The one-time download requires a fresh password and MFA assurance where configured, expires after 15 minutes, and stores no temporary export file. Signed-out requesters can obtain a new one-time email proof and view status for 15 minutes. Sensitive account responses still require sign-in; manually verified responses can be delivered by email. Manual verification requires operator review; no identity document is mandatory. The former three-per-hour privacy request submission limit was removed; resend of an existing request's status link retains a three-per-hour per-request limit. A honeypot remains, but distributed source-based abuse control is unverified. Hosted export and object download passed; the other untested paths are not claimed PASS.

The previously identified age, fee and refund policy discrepancies were not changed in this goal. Final legal documents and those policy decisions remain with Frank and counsel.

## Earlier hosted acceptance checkpoint

The protected PR54 Preview reached the application with a short-lived, project-scoped development OIDC token. The stable alias resolved to deployment `dpl_7sPeEFsh7TsWEqVmbaG2UBqzrpwr` at commit `cf54adbeebac29ba5adcc26736971386a21cdaca`. Desktop and 390 px mobile browser sessions displayed all seven Account Settings cards and all eight privacy-right forms. The synthetic super_admin reached the Privacy Dashboard after accepting the Staging legal drafts; the synthetic member was redirected away from it. Direct Staging Auth confirmed the three synthetic account identities and effective super_admin role. A temporary member_a request was visible only to member_a; internal notes and verification-token tables denied all three synthetic users. The test request and audit event were removed. Privacy acknowledgement persisted. A synthetic download token was service-role-only, single-use, and rejected after expiry; its request and audit event were removed. Authenticated private media returned HTTP 200 with object bytes, while a fresh unauthenticated browser was redirected to login.

An earlier hosted export attempt returned 503 because source code selected a nonexistent `profiles.country` field. The deployed fix uses actual profile columns. The later one-time JSON export returned HTTP 200 with account, content and legal scopes, one eligible owner-upload link, and HTTP 200 object bytes at that link; reuse returned HTTP 403. The fixture was removed. A public honeypot submission returned HTTP 303 and created zero rows. The removed three-per-hour submission limit is not claimed as active abuse protection. Read-only Staging Auth configuration confirmed the protected Preview Site URL, a narrow allowlist containing the Preview and localhost development confirmation paths, token-hash confirmation template, email verification enabled and SMTP configured. The explicit confirmation page and resend flow were deployed. Real email receipt and confirmation were not independently observed at this checkpoint; the owner subsequently confirmed them. No Production Auth setting was accessed.

## Staging execution and acceptance update · 15 December 2026

The owner-approved official message delivery migration `20261215095000_pr54_official_message_delivery.sql` was applied and registered atomically on authorized Staging. Ledger **101 → 102**; its registered SQL has the approved SHA-256 `86116e75fdf108d1da7f8f804797e64960f0f8f381f9b4933c9dfc7ad2fad27a`. The five preceding PR54 entries matched their source files and the 96 historical registrations retained fingerprint `3c71f5d885df2a9e084956e2b2ee6f67`. The four replaced installed function bodies exactly match the approved file. No historical replay or further ledger correction occurred. Detailed synthetic delivery, notification, retry, extension, multipart and authorization results are in `pr54-dossier-migration-package.md`.

At this checkpoint the count was **23/38 PASS (60.5%)**. Later technical checks and owner confirmations are reflected in the current matrix above. Production was not accessed.

## Remaining hosted acceptance · 15 December 2026

The Staging ledger remains 102; no migration or ledger mutation was performed in this acceptance pass. All new writes targeted verified synthetic fixtures in `djqeobultuhpknunqgyc`.

- **Dashboard scenarios:** a synthetic privacy request reached Completed, and a synthetic moderation report reached Resolved through the authenticated Super Admin review RPC. A member's same review call was denied `403/42501`. Temporary overdue deadlines were visible to both modules' overdue queries and then restored. Completed and overdue scenario query checks passed; the browser presentation remains unverified.
- **Privacy workflows:** all 13 request types exist in Staging, each with a deadline and audit event; follow-up requests have parents. A verified synthetic privacy deadline extension was persisted, delivered to member_a as a private message and notification, and applied only after delivery. Retry remained idempotent and exactly one extension audit event was recorded.
- **Dossiers and authorization:** the synthetic Super Admin is active and eligible. Assignment and internal notes persisted on synthetic privacy and moderation records. A member could neither read nor overwrite those notes. Combined privacy filters for user ID, email, type, status, verification and assignee returned the expected synthetic request. Moderation status/category filtering and distinct ordered pagination pages passed. The administrator fixture has first name, last name and display name; the dossier source uses the full name when available. Response history and independent message/notification markers were verified in stored records, while their rendered appearance remains unverified.
- **Deletion audit:** one new disposable Staging Auth account was created, authenticated with a fresh session and deleted via the existing deletion RPC. An unlinked completion audit with empty requester email, no name, no user ID and no request details appeared; the deleted account could not sign in. The ten-minute verification window contained one deleted account and one unlinked audit. Existing member_a and super_admin fixtures were not deleted.
- **Security and export:** prior hosted one-time JSON export, owner-object retrieval, reuse denial, private-media and legal-acceptance evidence remains valid. This pass additionally confirmed private notes and moderation review denial. Amsterdam winter/summer and status-proof unit tests passed.
- **Signup configuration:** read-only Staging Auth settings show the protected Preview Site URL, narrow Preview/localhost confirmation redirect allowlist, token-hash email template, email verification enabled and SMTP configured. No Auth or Resend setting changed. The connected Zoho inbox operation returned `Tool not found`; real receipt and confirmation were not independently observed then. The owner later confirmed receipt, confirmation and login. Resend remains unverified.
- **Browser boundary:** the cloud browser reached the official Vercel SSO login without sending Preview credentials to it. A shell Playwright attempt with a short-lived OIDC token encountered a local proxy CA trust error; automatic approval review rejected the proposed shell browser continuation as bypassing the required cloud-browser controls. The secure cloud-browser sign-in request then failed to load its feature gates; automatic approval review rejected a retry without a new user-requested recovery instruction. No TLS check was disabled, no credentials were entered, and no further browser workaround was attempted. New hosted desktop/mobile dossier and signup UI checks remain blocked pending an approved secure browser sign-in recovery or Frank's independent acceptance.

At that checkpoint the count stayed **23/38 PASS (60.5%)**. Subsequent owner confirmation and the final technical checks are reflected in the current matrix above. Production was not accessed.

## Final technical acceptance · 15 December 2026

The owner confirmed desktop and mobile functional acceptance and actual confirmation-email receipt, address confirmation and login. Those are owner observations, separate from the automated browser checks blocked in the prior checkpoint. Confirmation-email resend has no completed acceptance evidence and is not claimed PASS.

### Six-criterion decision

| Criterion | Result | Technical evidence and remaining boundary |
|---|---|---|
| 3 · Personal data after deletion | PARTIAL | Hosted disposable deletion passed twice. A linked disposable fixture also proved privacy request identifier/details/notes/response scrubbing, moderation reporter/explanation/notes scrubbing, removal of both official responses and their messages/notifications, a new unlinked minimal audit and sign-in denial. Existing synthetic finance/proof retention evidence is preserved. The policy governing retained financial, verification and historical records still requires legal approval. |
| 9 · Processing transparency | PASS | All 13 request types have hosted deadlines and events; linked follow-ups have parents. Hosted Completed/Overdue queries, assignments, response and extension delivery, independent message/notification markers and audit events passed. Amsterdam winter/summer tests passed. The privacy dossier and assignment list now prefer the administrator's first and last names; a Staging synthetic fixture demonstrated that display name alone was insufficient. Owner desktop/mobile acceptance is confirmed. Final document wording is tracked in criteria 5–8. |
| 24 · Personal data protection | PARTIAL | Hosted owner-only message and notification reads, member denial of internal notes, private media access, one-time export download/object retrieval, reuse and expiry denial, service-only export token access, fresh-password/MFA checks in the route, and linked deletion scrubbing pass. The legal scope for retention and third-party data disclosure still requires approval. |
| 25 · Abuse prevention | PASS for protected PR54 Staging | Hosted six-category intentional report submission, distinct intentional repeats, exact-retry deduplication, one-message/one-notification delivery and idempotent retries pass. Public honeypot, server-side validation, authenticated role restrictions, blocking and unauthorized RPC denial are evidenced. The removed three-per-hour privacy request quota and removed moderation quotas were not restored. Distributed automated submissions could still consume public-form email and database capacity after Production exposure; this is a documented Production release risk for the owner to assess with the existing Vercel protection controls. No new infrastructure was added. |
| 27 · GitHub and Supabase alignment | PASS within the accepted Issue44 scope | Read-only Staging reconciliation found exactly 102 ledger rows and all 19 PR54 registrations byte-identical to current GitHub SQL. The six most recent SHA-256 values match the approved manifest. The original 96-row fingerprint remains `3c71f5d885df2a9e084956e2b2ee6f67`. The owner-approved one-row migration-2 registration correction is documented in `pr54-dossier-migration-package.md`; no migration was replayed. Full equivalence of older historical migrations remains unproven and is not claimed. |
| 31 · Security tests | PASS for PR54 scope | Hosted RLS and role checks, same-token suspension, cross-user message/notification denial, private notes, official-sender impersonation denial, scoped service-only delivery, export and deletion checks pass. Owner-confirmed real email confirmation and login complement the local token-format and explicit-confirmation tests. Blocked automated browser checks and unverified resend are not represented as executed security tests. |

The linked deletion fixture retained only anonymized request/report records and the minimal unlinked audit after its disposable account was deleted. Its synthetic privacy request was `c015961c-557b-4c28-9a84-e121e12146e2` and its synthetic report was `b59e675c-36cd-4e0b-9262-f09ee3cbcdaf`.

The administrator-name correction passed TypeScript, targeted ESLint, privacy/confirmation/Amsterdam unit tests and a direct optimized Next build. The standard build wrapper could not fetch existing remote landing images because `images.unsplash.com` DNS failed; this did not affect the direct Next build. The protected stable Preview alias points to READY deployment `dpl_AH5aqm6oSybw4Qfdk9Y7jZvXmBfc` of commit `357a4e29a67c99a60050b773ee8e7e2866b92896` in the expected project. No SQL or hosted configuration changed for this correction.

Final legal work remains on the Privacy Policy, Terms, Community Guidelines, GDPR review, age policy, fundraising fees, VAT, refunds and statutory classification of the approved retention/disclosure policy. Production release, merge and Production verification remain separately approval-gated. The official total is **29/38 PASS (76.3%)**; criterion 35 stays NO-GO until the legal and release decisions. No Production project was accessed.

## Owner-approved retention and disclosure reconciliation · 15 December 2026

Frank approved all 54 B/D/P decisions. The internal [retention and disclosure register](pr54-retention-disclosure-policy.md) records each decision, source, purpose, start event, limit, current mechanism, legal hold treatment and verification status. Policy approval did not change database behavior. The self-service export and administrator dossier now state that access under Article 15 can include received and inferred personal data beyond authored records and needs a redacted supplementary review; Article 20 portability has a narrower eligibility test. The on-demand security boundary remains unchanged. Targeted typecheck, lint and privacy unit tests pass.

Criteria 3 and 24 remain **PARTIAL**. Account deletion is verified for disposable fixtures, but actor/proof/project narratives and metadata can still identify people; no hold-aware expiry mechanism, completed-case expiry, unconfirmed-account purge or verified provider backup/processor lifecycle exists. The self-service export is a curated first pass, and the secure inactive-account supplementary disclosure route is not yet demonstrated. No hosted migration, cleanup or Production action occurred. The official matrix remains **29/38 PASS (76.3%)**, not the conditional 31/38 target.

## Data Retention & Protection candidate · 15 December 2026

The existing Super Admin navigation now includes a Data Retention & Protection page. It reads versioned B01–B24 metadata, completed-case expiration candidates, case-specific holds, the existing account-media cleanup queue and minimal hold audit directly from the central database. Filters and pagination operate on server queries. The Privacy Dashboard also has supplementary scope/redaction/basis and delivery-decision history. Two new forward-only migrations are prepared locally; neither has Staging execution approval. The page identifies the missing migration before exposing hold actions.

Disposable PostgreSQL tests passed policy count, exact case-expiry calculation, ordinary-user denial, Super Admin hold creation/reassessment/release, deletion guard, selective evidence preservation during account closure, deferred scrub on hold release, and disclosure metadata/response binding. TypeScript, lint and build results accompany the migration approval package. The 102 hosted registrations remain unchanged. Other retention categories, provider lifecycles, financial classification, indirect anonymization, inactive-account file delivery and actual hosted behavior remain open. Criteria 3 and 24 stay **PARTIAL**; the official matrix remains **29/38 PASS (76.3%)**.

## Hosted retention and disclosure execution · latest checkpoint

On authorized Staging `djqeobultuhpknunqgyc`, approved source commit `3e4efd3d1072a0426dee9b3985dff014cb5b8500` was checked before execution. The two exact, unchanged files were applied and atomically registered in order: `20261215220000_pr54_retention_administration.sql` (`db7f249bae1475cf38b2cf3c426b1552bb9d479239826d8ede53e6b0e8202c9b`), then `20261215221000_pr54_disclosure_decisions.sql` (`ee736e3d2585bce7288a0376eee23bf523d56f2c6e84d4f5c218ea8e7f5d32c4`). Ledger **102 → 103 → 104**. The first 102 registrations retained fingerprint `81377b0139c456b3db42f1cecfc692ca`; all 21 PR54 registrations match source bytes. The second execution waited for a transient competing query to finish and passed renewed preflight. There was no historical replay or ledger correction.

Hosted disposable synthetic transactions, rolled back after assertion, passed B14/B15 completed-case expiry review, service-only policy reads and ordinary-role denial, Super Admin hold creation/review/release, direct deletion denial while held, account closure with held evidence and unheld scrub, deferred scrub on release, minimal audit, disclosure decision bound to an existing delivered response, impersonation denial, cross-request response denial and existing private message/notification delivery. Post-rollback checks found no new synthetic fixture or case rows. No real user was used. This is sequential hosted evidence, not a hosted concurrency PASS.

A race remains in the installed hold RPC: it checks case existence without a row lock before inserting the hold. A concurrent direct DELETE could leave an orphan hold. The smallest forward-only correction is `20261215222000_pr54_retention_hold_race_guard.sql`; local PostgreSQL tests, including competing transactions, pass. **It has not been applied to Staging and requires separate exact owner GO.** Do not treat the hosted hold guarantee as complete until that correction and hosted retest. Criteria 3 and 24 remain PARTIAL; official progress remains **29/38 PASS (76.3%)**. No cleanup, scheduled deletion, Production access or merge occurred.

## Owner acceptance and hold guard · latest checkpoint

Frank confirmed **22/22** targeted Data Retention & Protection checks: desktop **11/11**, mobile **11/11**. This is owner acceptance, not automated browser evidence. Later owner-reported Privacy Dashboard and Community Moderation filtering/navigation defects are separate targeted failures; unaffected accepted checks need no repetition. Because the current privacy counts and moderation overview contradict criteria 9 and 17, those two criteria move from PASS to PARTIAL. The official matrix is **27/38 PASS (71.1%)** pending application corrections and targeted acceptance.

Owner-approved `20261215222000_pr54_retention_hold_race_guard.sql` (source commit `21921d9b748f4f85dd8104b8565eaf51de12880a`, SHA-256 `b6ca640a7a4cb57e9d8324d52f02f0e5055e7ea608b7dc9e2848012f56a97d82`) passed controlled Staging preflight and atomic registration. Ledger **104 → 105**. The first 104 registrations retained fingerprint `8ea5e5a800425e2e607e66ab0f53742b`; the registered SQL and installed function body match source. Service-role access remains and ordinary-role execution remains denied. Hosted disposable B14 and B15 concurrent delete-first and hold-first tests passed: the losing operation waited and failed, with consistent case/hold/audit state. All four disposable cases and their audit/hold rows were cleaned up. A subsequent rolled-back hosted synthetic test passed account closure with and without a hold, deferred scrub, reassessment, release and audit. No Production access or historical replay occurred.

Criteria 3 and 24 remain PARTIAL. Shortest remaining work: implement and verify other retention categories and recurring expiry; obtain financial classification and legal basis decisions; prove genuine project/proof anonymization and shared-project continuity; verify provider and backup lifecycle; provide secure supplementary delivery to inactive requesters; and resolve vulnerable-community safeguards. Final legal and Production release gates remain separate.

## Super Admin dashboard corrections

| Criterion | Technical correction | Owner acceptance |
|---|---|---|
| 9 · Processing transparency | Privacy filters drive status, category and request-type counts, the matching list and pagination. Four categories and thirteen types remain visible, including zero counts. Navigation and dossier returns preserve normalized search. Local regression passed. | PASS · Frank confirmed desktop 14/14 and mobile 14/14 on 16 December 2026. |
| 17 · Reports overview | Community Moderation uses consistent filter and count rules across four statuses and six categories. Pagination, dossier returns and reset preserve report scope. Local regression passed. | PASS · Frank confirmed desktop 7/7 and mobile 7/7 on 16 December 2026. |

Both dashboards use exact server-side counts and deterministic 25-record pages. Each request uses one time reference for Overdue. Privacy date filters use Europe/Amsterdam day boundaries. All ten directly subordinate Super Admin pages link back to `/aluna-admin`.

The Staging read-only migration listing returned **105 registrations**, ending with `20261215222000_pr54_retention_hold_race_guard.sql`. This dashboard correction changed only application, test and documentation files. Production and hosted database writes were outside the task scope.

### Technical verification

TypeScript, repository ESLint, production compilation and 15 targeted unit and security regression checks passed. ESLint reported 26 existing warnings and zero errors. The local browser regression passed with desktop and mobile viewports against a synthetic loopback Auth/PostgREST fixture. It exercised the dashboard and dossier access gates before private data reads, filter application, overlapping Overdue counts, category and type counts, pagination, dossier return after saving, reset, invalid filters and query failures. Hosted automated browser verification was unavailable in the Operator environment. Frank subsequently confirmed the targeted desktop/mobile acceptance; see final checkpoint below.

### Targeted desktop and mobile acceptance

1. Open each of the ten directly subordinate pages and confirm **← Aluna Admin** returns to the administration home. From a filtered privacy or moderation dossier, use its contextual return link and confirm the same filters and page reappear.
2. On Privacy Dashboard, select New, Under review, Completed and Overdue. Confirm that the gold border and Processing status agree. Click the selected card again and check that only its status clears. Select a status from the form and apply it to check the reverse direction.
3. Filter Privacy Dashboard by a known fixture email plus another field. The status cards should reflect that context even when a status is selected. Compare all four category totals with their request-type counts and verify that zero-count types stay visible. Overdue can overlap open statuses.
4. Use View all, category and request-type links, then refresh and use browser Back and Forward. Verify that compatible filters persist. Use Reset filters and check that all fields, the highlight and page number reset.
5. On Community Moderation, combine a category and status. Check the six category counts, the four status counts, both completed outcomes and the Overdue overlap. Toggle the selected card and reset the form.
6. Where the fixture set exceeds 25 matching records, move to page 2 and back on each dashboard. Verify stable totals and no repeated or skipped records.

## Targeted hosted dashboard acceptance · deployment d8c31cc

The protected deployment `dpl_FKbcTBNB6t6eRB6ay3Yettv1w2x5` is READY at application commit `d8c31cc29204c94819558a16bf8c456bcab767ac` in the expected Vercel project. The specified deployment hostname is absent from this Cloud instance's enforced egress allowlist. One browser navigation to that exact hostname failed with `net::ERR_TUNNEL_CONNECTION_FAILED` before Vercel or the application responded. No alternative alias, share link, authentication recovery or protection change was used. Therefore no hosted rendered UI, desktop/mobile browser, application authorization, filter interaction or query-error behavior is claimed PASS in this checkpoint.

Read-only SQL on authorized Staging `djqeobultuhpknunqgyc` found **105** migration registrations before and after the checks, with the same full ledger fingerprint `b62e6ab98b8e6b2dd80ca399f77156e1`; the first 104 retain fingerprint `8ea5e5a800425e2e607e66ab0f53742b`. Existing authorized synthetic identities have two privacy requests across two of the thirteen types, and seven moderation reports across all six categories. Their current status counts have no Under review or Overdue examples, and neither synthetic set exceeds the 25-row page size. These read-only aggregates establish the available fixture coverage, not dashboard rendering or filter correctness. No hosted record was created, modified or deleted. Prior local synthetic browser, unit, typecheck, lint and build evidence remains valid but is not relabeled hosted evidence.

At this earlier hosted-automation checkpoint, criteria **9** and **17** remained **PARTIAL** at **27/38 PASS (71.1%)**. Frank subsequently completed targeted desktop/mobile acceptance; see the final checkpoint below. Criteria 3 and 24 remain PARTIAL. Production was not accessed.

## Final dashboard owner acceptance · 16 December 2026

Frank formally confirmed **46/46** targeted functional checks on accepted application commit `d8c31cc29204c94819558a16bf8c456bcab767ac`: desktop **23/23**, mobile **23/23**. Super Admin navigation passed desktop **2/2** and mobile **2/2**; Privacy Dashboard passed **14/14** on each; Community Moderation passed **7/7** on each. This is owner functional evidence, separate from the previously passed local synthetic browser and regression tests. No new hosted automated browser pass is claimed; the Operator Cloud network blocked the exact deployment hostname before Vercel or the application responded.

Source inspection found the return-link component on all ten directly subordinate pages. The accepted local browser suite tested the Privacy and Moderation return links, contextual dossier returns, four status filters, combined and invalid filters, accurate status/category/type counts including zeros and Overdue overlap, pagination beyond 25 synthetic records, reset, Amsterdam date boundaries, query errors, and access denial before private reads. TypeScript, repository ESLint, production compilation and 15 targeted unit/security checks passed in the development task. The Vercel deployment `dpl_FKbcTBNB6t6eRB6ay3Yettv1w2x5` was rechecked READY at the exact accepted application commit. Read-only Staging ledger verification remained **105** registrations with full fingerprint `b62e6ab98b8e6b2dd80ca399f77156e1`; no migration or hosted data mutation occurred.

Criteria **9** and **17** are **PASS** on combined technical and owner evidence. Official progress is **29/38 PASS (76.3%)**. Criteria 3 and 24 remain PARTIAL; final legal, merge and Production release gates remain separate. Production was not accessed.

## Final retention and protection candidate · 16 December 2026

The Aluna Cloud worktree was recovered after the interrupted run. The existing base was `a002c8ef89ffe3edfe427f4c9c49563c61a060f0`. The candidate application commit is `740f63ca6185ea4aaf203c7c1a58b81b811db6e9` and the migration source commit is `cd8f3f02b6b366100d98770da357e0ad68404143` on [PR54](https://github.com/Aluna2027/Aluna/pull/54). The official score remains **29/38 PASS (76.3%)**. Criteria **3 and 24 remain PARTIAL**. The accepted 22/22 retention UI and 46/46 dashboard acceptance, criteria 9 and 17, and prior hosted hold/race evidence remain recorded. The accepted Staging checkpoint remains **105** with fingerprint `b62e6ab98b8e6b2dd80ca399f77156e1`. No hosted SQL, operations against historical records, provider configuration change, merge or Production access occurred in this goal.

| Work package | Delivered and verified locally | Remaining closure |
|---|---|---|
| Retention and disposition | Expanded server-filtered review for B03/B04/B14/B15/B19/B22. Bounded credential preview and disposition; exact B14/B15 preview and controlled disposal with hold, follow-up, active restriction and linked-copy safeguards. | Auth-aware signup disposal, classified non-dossier categories, provider verification and separately approved operations. |
| Anonymization and impact | Private proof details, shared impact graph minimization, exact closed-account legacy proof evidence redaction. Synthetic proof counts, verified counts and project rollup preserved. | Linkable actor/cohort/date/place histories, older shared media and narratives need individual assessment and tested aggregation. Records with residual links remain personal data. |
| Project continuity | Existing account settings, privacy dossiers and membership roles support consent from both parties and administrator execution for Mesh, SDG and unfunded campaign roles. Shared and sole stewardship, handover and subsequent closure passed locally. | Funded campaigns and cases without an eligible steward need individualized resolution. No ownership of funds transfers through this workflow. |
| Financial and legal evidence | Existing booked entries and refund associations preserved; pending or booked payment history defers campaign transfer. Classification and conservative interim handling documented. | Accountant classification of actual statutory record classes and exceptions; counsel review of contracts, consent and disputed claims. |
| Provider lifecycle | Supabase general backup/Storage notes, Vercel general log documentation and account-specific Preview metadata, previous Staging backup checkpoint and repository processor use. | Confirm comparable account-specific data windows, exports and recovery controls. Stripe docs connection required reauthentication. Resend documentation and Dutch authority websites were unavailable from this Cloud network. |
| Supplementary disclosure | Manual external verification, status proof, one-time code, expiry, revocation/reissue, request binding, machine-readable Article 20 JSON, Article 15 text and recorded release. Added individual exceptional refusal and fee history. | Hosted controlled email/download checks and eligible external binary-file delivery. A server release is evidence of release only. |
| Vulnerable communities | SQL-level proof and review-detail restrictions alongside continued authorized access and verification summaries. Direct authenticated proof coordinate and review-rationale queries denied locally. | Review project/location narratives, small-cell cohorts, identifiers, exports and linked media for reidentification. |

All implementation uses the existing central Supabase database and existing retention policies, holds, audit and disclosure decisions. New data is limited to existing schema metadata, an existing response reference, individual decision metadata and record-specific redaction state. The independent database was disposable local verification only.

**Local evidence.** TypeScript and repository ESLint passed. ESLint reported 26 warnings and zero errors. The full `npm run build` succeeded using the Cloud proxy for the existing Unsplash asset preparation step. Twelve targeted unit tests passed. The five migrations and combined synthetic SQL suite passed in a disposable local PostgreSQL database. The targeted Playwright suite passed at 1440 px and 390 px using loopback Auth/PostgREST fixtures, including filters, exact counts, pagination, zero states, query errors, supplementary administration and successful download/denial paths. Database checks ran separately in real PostgreSQL. No hosted browser test in this checkpoint is claimed.

**Protected Preview evidence.** Vercel returned READY for deployment `dpl_DF2AwyvcHEf9DAUeHx2PciwLkrHi`, in the expected project and at application commit `740f63ca6185ea4aaf203c7c1a58b81b811db6e9`. GitHub reported success for the Vercel context at that commit. The Preview still depends on the separately approved Staging migrations for new server-backed functions. This is deployment metadata evidence. [Exact deployment](https://aluna-global-network-demo-6t08r5ddr-frank-7164.vercel.app).

**Additional legacy proof regression.** In local PostgreSQL, authenticated synthetic users created an L1 proof and exercised the existing L2, L3 and L4 verification transitions while authorized owner and reviewer access to the protected evidence remained available. The fixture was rolled back.

**Targeted owner acceptance after approved Staging installation.** Use disposable Staging cases at desktop and mobile widths.

1. Open Data Retention & Protection, check B03/B04/B14/B15/B19/B22 filters, expired counts, empty results and pagination. Open an existing B14/B15 dossier, verify held state and confirm timestamp and administrator name display. Do not execute historical disposition.
2. Open a manually verified external access request, record scope, redaction and basis, and issue a synthetic text supplement. With a separate verified mailbox, confirm the one-time attachment works, replay fails and the history shows release separately from email. Test reissue, expiry and revocation using disposable cases.
3. Review the equivalent portability case for JSON, differing scope and no Article 15 further-copy fee for portability. Use individual exceptional decision documentation where applicable.
4. Sign in as a synthetic ordinary member and an authorized proof owner or reviewer. Confirm the shared proof summary and respective evidence restrictions. Check that the proof still contributes to the same project counts.
5. Review a synthetic transfer with both consenting actors, active membership and no booked campaign activity. Confirm a funded campaign shows the financial review outcome and no payment data changes. Confirm assisted-deletion entry works when a steward is unavailable.

The exact five migrations, approval boundary and Operator continuation prompt are in the [migration package](pr54-retention-migration-package.md). The [54-decision implementation matrix and open decision register](pr54-retention-disclosure-policy.md) and [Article 15/20 field map](pr54-article15-20-field-map.md) give the remaining requirements and evidence. The 38-item official matrix is at the top of this document.

## Owner-approved five-migration Staging installation · 16 December 2026

On Staging `djqeobultuhpknunqgyc`, the exact files at source commit `cd8f3f02b6b366100d98770da357e0ad68404143` were compared byte for byte with PR HEAD `e9cdc8bfc7b37f69748b0209c630a89253841ad7`. Preflight confirmed 105 registrations, original fingerprint `b62e6ab98b8e6b2dd80ca399f77156e1`, absence of all five new versions, the 22 previous PR54 registration texts and no competing active query. Each approved migration ran in its own transaction with an advisory lock, bounded lock and statement timeouts, atomic ledger registration, and before-commit assertions for source bytes, SHA-256, installed objects and grants, ledger progression, previous registrations and stable row counts. The byte-preserving wrapper passed a five-file local dry run before hosted use.

| Version and migration | Registered SHA-256 | Ledger | Result |
|---|---|---:|---|
| `20261216090000_pr54_retention_disposition.sql` | `4fd782b3063a48a5fbebf000dbb33938502367e21b8daf30985c2eab2e4bb4d2` | 105 → 106 | PASS |
| `20261216091000_pr54_supplementary_disclosure.sql` | `59163406dd2d0aa589aabe38d39970ea4e047c47584f9a5410ac796dd606e735` | 106 → 107 | PASS |
| `20261216092000_pr54_private_proof_evidence.sql` | `c02b7a73d122219de58a781b0c67c29e1f9144a431632fe17efb15d309046fa6` | 107 → 108 | PASS |
| `20261216093000_pr54_project_stewardship.sql` | `20c41015f89d52dd7fea6b147e1c868f080103108bc5d3806cb50316250ff5e1` | 108 → 109 | PASS |
| `20261216094000_pr54_proof_evidence_disposition.sql` | `224590a875076861f828848af4df425f71008cda3b1bf75e6b34b7427d67f3b3` | 109 → 110 | PASS |

Independent read-only hosted verification confirmed all five registered SQL hashes, 110 registrations, the unchanged original 105 fingerprint, 24 retention policies and a queryable nine-row retention review. The supplementary offer and consumption RPCs, identity-change revocation trigger, proof evidence RPC, stewardship RPC, proof disposition RPC, redaction constraint and relevant permissions are installed. Authenticated members retain proof summary and the scoped evidence RPC; direct `result_text`, coordinates and verification-reason column reads are denied. Ordinary authenticated access to the retention review and administrative supplementary, stewardship and disposition RPCs is denied. These are structural and privilege checks, not completed hosted workflow tests. There were no existing supplement rows, redacted proofs or operational disposition/transfer audit entries at this checkpoint.

Vercel confirms protected deployment `dpl_DF2AwyvcHEf9DAUeHx2PciwLkrHi` is READY at application commit `740f63ca6185ea4aaf203c7c1a58b81b811db6e9` in project `prj_0I5fRETCTLzSr6XsGN8CvNr0sQIi`. Direct HTTPS from this Cloud instance to the exact deployment host received proxy CONNECT 403 before an application response. Thus live protected Preview compatibility and new desktop/mobile behavior are **unverified** here; no alternate authentication or share link was created. Frank's targeted checklist above remains the owner browser test.

**Separate authorization needed for hosted synthetic writes:** permit disposable synthetic Staging-only cases and rollback or verified cleanup to test (1) B03/B04/B14/B15/B19/B22 retention review and bounded preview, without historical disposition; (2) a manually verified external Article 15 text and Article 20 JSON supplement with fresh mailbox proof, one-time consumption, replay denial, expiry, revocation and recorded release; (3) proof owner/reviewer access versus unrelated-member denial and unchanged impact counts; (4) consented Mesh, mission and unfunded campaign stewardship with a funded-campaign denial; and (5) exact eligible proof redaction in a disposable closed-account case with audit and unchanged verification summary. No real account, historical record, transfer, redaction, operational credential deletion or scheduler may be used under this package without explicit owner GO. Where an operation cannot be rolled back across Auth, email or Storage, use dedicated disposable fixtures and verify cleanup separately.

Criteria **3** and **24** remain **PARTIAL**. The official matrix stays **29/38 PASS (76.3%)**. Their closure still requires the hosted synthetic workflows, residual reidentification and vulnerable-community review, funded/no-successor and legal/financial decisions, eligible binary originals and provider lifecycle evidence. Production was not accessed; there was no merge or additional migration.
