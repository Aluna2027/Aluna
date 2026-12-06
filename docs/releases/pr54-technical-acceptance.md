# PR #54 technical acceptance

**GO 2 remains open. Staging migration execution recommendation: NO-GO.** [Draft PR #54](https://github.com/Aluna2027/Aluna/pull/54) targets the approved staging baseline `fdf6152361c563a046417c2f9a44673dce56dce3`. See the migration plan and remaining release prerequisites below.

## Official Phase 3 evidence

| # | Official Roadmap checklist | Status and evidence |
|---:|---|---|
| 1 | Permanent account deletion. | PASS · Local browser and SQL verified closure, session revocation and hard deletion for eligible accounts, including before onboarding. |
| 2 | Account deletion confirmation procedure. | PASS · Typed confirmation, password reauthentication and wrong-password rejection tested. |
| 3 | Processing of personal data following account deletion. | PARTIAL · Local SQL verifies scrubbing and Storage retry. Retention and redaction decisions for payment contact fields and historical evidence are open. |
| 4 | Preservation of necessary financial and verification records. | PASS · Synthetic checkout, donation amount/currency, partial refund, proof snapshot and verification event survived deletion. The hard-deleted donor's profile FK was detached. |
| 5 | Privacy Policy. | PARTIAL · Public route verified with local fixtures. Preview `/legal/privacy-policy` currently returns 500. Final owner confirmation and legal review pending. |
| 6 | Terms of Service. | PARTIAL · Public document and versioned acceptance flow verified locally. Final owner confirmation and legal review pending. |
| 7 | Community Guidelines. | PARTIAL · Public document and versioned acceptance flow verified locally. Final owner confirmation and legal review pending. |
| 8 | GDPR compliance. | PENDING · Owner and legal review depend on approved texts, contact channel and retention decisions. |
| 9 | Transparency regarding personal data processing. | PARTIAL · Dedicated public deletion route is linked from the Privacy Policy in local testing. The Preview document route returns 500; final privacy text and support contact remain open. |
| 10 | Block users. | PASS · Mobile browser and direct API verified blocking and restricted interactions. |
| 11 | Unblock users. | PASS · Mobile Settings and direct API verified restoration. |
| 12 | Report users. | PASS · Local SQL verified member reports with a required category. |
| 13 | Report posts. | PASS · Mobile browser verified the menu, form and moderation queue; local SQL verified duplicate denial. |
| 14 | Report comments. | PASS · Local SQL verified a comment report; the existing comment menu exposes the action. |
| 15 | Respect blocking in messages and feeds. | PASS · Direct message, conversation, private attachment, feed, search and profile scenarios verified locally. |
| 16 | Central moderation environment. | PASS · Super Admin access and ordinary member/organization admin denial verified in local browser and SQL. |
| 17 | Reports overview. | PASS · Desktop queue verified; status queries cover all four queues. |
| 18 | Review reports. | PASS · SQL exercised review transitions and desktop verified the report detail flow. |
| 19 | Remove or hide content. | PASS · Browser and direct requests verified hiding posts and attachments. Preventive filtering remains separate. |
| 20 | Suspend accounts. | PASS · Local Auth closed existing sessions, denied old tokens and required a fresh session after reactivation. |
| 21 | Moderation decision audit trail. | PASS · Local SQL verified protected history and recording of reviewer, decision, reason and timestamp. |
| 22 | Authorization checks. | PARTIAL · Local mission totals authorization and finance trigger checks pass. The broad PR #33 ACL check flags a different historical local function. Hosted Staging already denies anon EXECUTE on both mission totals and mission update. |
| 23 | Supabase RLS checks. | PASS · Local RLS checks and private Realtime invalidation passed. An unrelated authenticated subscriber received neither rows nor deletion metadata. |
| 24 | Personal data protection. | PARTIAL · Old sessions, private media and unqualified cleanup/finalization were denied in tests. Legal retention decisions remain open. |
| 25 | Abuse prevention. | PARTIAL · Blocking, deduplication, rate limits and initial server-side text filtering were tested. Moderation operating rules and broader detection remain open. |
| 26 | Migration register verification. | PASS · Verified through the approved read-only Staging connector. Ledger has 83 registrations, latest 20261124130000, and zero PR54 versions. |
| 27 | GitHub and Supabase alignment. | PARTIAL · Historical reconciliation reproduces 30 exact and 26 renumbered matches. Twenty Git files need existing mappings or further equivalence evidence. Selected live prerequisites verified. PostgREST hook remains unverified. |
| 28 | No unauthorized historical migration execution. | PASS · Git shows only forward-only additions; prior history was replayed only in disposable local databases. |
| 29 | Development and testing in Staging workflow. | PASS · Draft PR #54 targets staging. Development and migration rehearsals use disposable local Supabase. |
| 30 | Automated tests. | PASS · Prior accepted suites reused. Targeted Storage recovery, deletion retention and Realtime checks executed locally. |
| 31 | Security tests. | PARTIAL · Mission totals, payment ACLs, membership ACLs, profile privacy and referral dedup pass locally. The broad PR #33 ACL scan stops at update_mission_v3. |
| 32 | Regression tests. | PASS · Prior accepted regression evidence reused and new targeted finance, Storage and notification cases exercised. |
| 33 | Desktop functional acceptance. | PENDING · Local automated desktop checks passed; Gate 3 owner acceptance remains pending. |
| 34 | Mobile functional acceptance. | PENDING · Local automated mobile checks passed; Gate 3 owner acceptance remains pending. |
| 35 | Final GO / NO-GO. | NO-GO · Backup and restore rehearsal, effective Preview project identity, deployed Staging compatibility and the hosted PostgREST hook remain open. GO 2 awaits technical acceptance. |
| 36 | Merge PR #54 release into main after explicit GO 4. | DEFERRED · Explicit GO 4 and authorized release are required. |
| 37 | Verify Vercel Production. | DEFERRED · Production verification belongs to an explicitly approved release. |
| 38 | Update migration register. | PARTIAL · Twelve forward files and SHA-256 checksums recorded. No hosted registration has been made. |

## Verification

- The unchanged application source passed a clean production build, typecheck and lint with 26 existing warnings. The local migration runner applied the new mission totals migration. The revised notification publication guard passed in a transaction with the table absent and then present.

- Local Chromium mobile at 375 × 812 and desktop at 1366 × 900. Recorded blocking, unblocking, report submission, admin authorization, moderating a post, direct and ranged private media, reacceptance and account deletion. Reserved fixture accounts and local media only.
- PR54 SQL passed in two separate disposable local databases, including hidden posts, ordinary member and organization admin authorization, duplicate reporting, audit and role preservation, account deletion retry, hard deletion, and revoked sessions.
- The mission finance integration test passes locally for an active signed-in member, denial for anonymous and suspended users, missing and removed missions, unchanged public campaign totals, the existing finance trigger and preserved donation records.
- The unchanged PR33 security suite passes payment permissions, membership helpers, own-profile privacy and referral dedup. The broad SECURITY DEFINER ACL scan stops at historical `update_mission_v3` on local replay. Its ownership guard checks `can_act_as` before updating and returns no financial data. Hosted Staging also has this guard and denies anon EXECUTE. No historical ACLs or tests were changed.
- Existing PR33 real-token test uses the helper-verified local Auth API. No payment creation, financial webhook or live transaction was executed.
- Desktop and mobile owner acceptance remains a separate Gate 3 decision.

## Owner-approved follow-up

- **Realtime.** Notification rows were removed from the Postgres Changes publication. A private Broadcast per live Auth session tells the client to refetch its unread count under the existing RLS rules. INSERT, mark-as-read UPDATE and DELETE use the same event without a notification identifier or action type. Supabase adds a separate broadcast envelope identifier. Database dispatch checks recipient ownership or active organization administrator membership, blocking, active sessions and required legal acceptance. Local multi-user testing confirms valid refreshes, blocked update/delete suppression, rejection of unrelated private subscriptions and no raw notification records.
- **Finance.** The new migration revokes direct EXECUTE on `public.sync_campaign_mission_finances()` from PUBLIC, anon and authenticated. Its installed mission trigger still synchronizes authorized mission and campaign totals. The local fixture preserves a donation and rejects currency changes after the donation. The mission totals RPC is covered by the separate forward migration below.
- **Mission totals.** The new forward migration removes PUBLIC and anon EXECUTE and retains authenticated execution. Inside the privileged aggregate it requires an active account and a mission that has not been removed, matching the signed-in mission page. Missing and removed missions return no rows. The calculation still sums donations net of refunds across all associated campaigns and counts distinct donors with positive net donations. Public campaign totals use a different RPC. Hosted Staging already denies anon EXECUTE on mission totals, but still needs the in-function visibility guard. The original source and local default grants explain the PR33 finding.
- **Deletion.** The public `/delete-account` page is linked from Privacy Policy. A fixed, allowlisted `/settings?intent=delete` destination survives sign-in and displays the deletion card first, including before onboarding. Password recovery uses the existing mailed proof, generic account-independent response and provider rate limits. The fallback for people who cannot access that mailbox appears when the owner-approved privacy contact is configured. No unauthenticated deletion action is exposed. [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en-EN)
- **Filtering.** Database write-time rules cover post creation and edits, scheduled posts, comments, fundraiser comments and direct-message text. This first set focuses on explicit English threats and targeted incitement. It normalizes Unicode compatibility characters, invisible separators and whitespace. Local authenticated database tests exercise a legitimate humanitarian example, direct prohibited text and normalized bypasses. The rules are intentionally narrow. Longer discourse, other languages, richer obfuscation, attachments and media require further moderation coverage. Reports and moderation evidence remain available. [Apple App Review Guidelines 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)
- **Retention and resilience.** The previous local checks still verify fixture donation and refund amounts, verification history, account cleanup retry and Storage outage behavior. Donor contact data in retained checkouts and legacy proof text remain subject to the owner/legal retention decision.

## Staging migration execution proposal

**Target:** Supabase Staging `djqeobultuhpknunqgyc`. **Execution requires separate owner authorization for the reviewed commit and the twelve files below.**

1. Recheck the authorized target and the recorded ledger immediately before execution. The verified ledger has 83 rows through `20261124130000`, with no PR54 version. In the 76-file Git baseline, 30 entries match by version and name, 26 match by name at another version, and 20 need historical mappings or further evidence. There are 27 hosted rows left after the 56 direct matches. The [Issue #44 record](pr45-issue44-full-ledger-inventory.md) identifies renamed and split scripts, including PR40 finance, scheduling, media and the earlier PostgREST hook. Its SQL comparisons describe their original audited environment. Live Staging has PR33 referral dedup and service-only three-argument referral RPCs despite the older Demo inventory. That confirms selected live effects. The other no-direct-name matches requiring further Staging evidence are campaign referral performance, onboarding demographics v4 and PR43 evidence metadata integrity. For these and the split migrations, verify the live functions, policies and prerequisites on a restored Staging copy against the tracked definitions. Full historical schema equivalence remains unverified.
2. Confirm schema and runtime prerequisites on Staging before execution. Catalog checks found Auth users, identities and sessions, the main social, finance, proof and First 340 relations, existing moderation and permission helpers, both private media buckets, the finance trigger, and `realtime.send(jsonb,text,text,boolean)`. The read-only catalog did not show an effective PostgREST pre-request setting for the existing gate function. Confirm it through the provider or an authorized isolated fixture, including an authenticated session denied access when suspended or missing legal acceptance. Verify role grants, Storage access and existing data independently in a restored Staging copy. Notification publication membership is already absent on Staging. The revised, unapplied PR54 migration handles both membership states and still installs the same private Broadcast. Its publication guard passed local checks for both states.
3. Confirm a current Staging backup or point-in-time recovery marker, and rehearse restoring database, Auth and Storage metadata with separate verification of private object bytes. Vercel shows the latest READY `staging` branch deployment at the approved baseline SHA `fdf6152361c563a046417c2f9a44673dce56dce3` (`dpl_DgrPcKKdg83GDbYHyQ7MGgkWGaDA`). Confirm its active alias just before the change, then record its rollback deployment, baseline row counts for payment and verification records, and a way to pause writes. Rehearse the twelve exact files and both application versions in a restored Staging copy. The older app can lose signed-media access or live notification counts after the new policies and Broadcast take effect. Verify those paths, public campaign rendering and synthetic checkout handling on the copy, and plan a maintenance window for the cutover.
4. During the separately approved window, pause writes and use an administrator-controlled runner whose input directory contains only the twelve manifest files. Verify SHA-256 and exact order beforehand. Use a migration runner that executes and records only those explicit versions and can stop on the first failure. Rehearse its behavior against the restored copy first. Preserve existing ledger entries. Stop if the target or filenames differ, an unexpected version is scheduled, or a file and its registration disagree. The SQL files carry explicit transactions. Track successful files individually and check the ledger before resuming after any failure. A full-repository push or a ledger repair could replay historical SQL.
5. Apply the database changes during maintenance before directing traffic to the reviewed PR54 app. Keep legal record publication separate. Before reopening writes, verify exact ledger entries, session enforcement, read-only Preview connection, private media and notification behavior, public fundraising and unchanged payment and verification counts. On failure, hold traffic and writes, record the last committed version and use the rehearsed snapshot recovery plan if schema or data must be reverted. The old application alone cannot restore its former policy and Realtime behavior. Confirm recovered data and ledger before reopening traffic.

## Preview runtime

The earlier immutable Preview returned 200 for `/delete-account` and 500 for `/legal/privacy-policy`. The Privacy Policy selects `public.aluna_legal_documents`, which is absent on verified Staging. Using a campaign ID obtained through the read-only Staging connector, an unauthenticated GET at the immutable Preview application returned 200 and rendered that campaign and its donation section. This confirms a successful runtime read of data observed on Staging and supports the owner-confirmed configuration. A sanitized upstream trace with project ref `djqeobultuhpknunqgyc` is still needed for independent project identity, and a separate read-only privileged path would be needed to prove service-role runtime binding. No donation was initiated.

## Owner acceptance walkthrough

1. Use synthetic member A and B plus a Super Admin on disposable local Supabase or a separately authorized isolated Preview. Use test-mode fixtures for any transaction-related checks.
2. On desktop and mobile, open the legal links while signed out. Sign up or sign in with synthetic required versions. Confirm both terms and guidelines are mandatory, the Privacy Policy remains a read link, and a material version bump prompts a new acceptance. Verify Settings still provides access to privacy and account controls.
3. As A, use B’s profile options to report and then block B. Confirm B’s profile, feed posts, direct URLs, search results, messages and attachments are unavailable in both directions. Unblock in Settings and recheck normal access. Submit a post and comment report and repeat an identical report.
4. Sign in as an ordinary member and try the moderation URL. As Super Admin, inspect a case, mark it under review, hide or restore content, and resolve or dismiss it with a reason. Check that the event timeline records the reviewer and timestamp. Use existing User Profiles to suspend and reactivate while checking an old session on another browser.
5. Attempt to delete a sole administrator or active owner. Test an unencumbered account with a wrong password and then the right password plus `DELETE`. Verify its sign-in stops, personal files are removed, retained organizations/records remain and all browser sessions end. Repeat with a simulated Storage failure and use pending-account cleanup under Community Moderation.

Approved Privacy Policy, Terms of Service, Community Guidelines, the privacy rights contact and retention decisions are owner dependencies. GO 2 requires owner technical acceptance, GO 3 requires owner desktop and mobile acceptance, and GO 4 requires approval for the exact Production release. This report does not authorize hosted migrations, database writes, merging or Production changes.

## Local verification commands

From the checkout created by the approved helper, start disposable Supabase with `/workspace/.aluna-cloud/start-db.sh`. Start the app separately with `ALUNA_ENABLE_LEGAL_DRAFTS=1 /workspace/.aluna-cloud/start-app.sh`. Use the printed local port for Chromium. Run SQL and browser checks only after the installed context helper verifies the container.

```bash
tools_dir=/workspace/.aluna-cloud
source "$tools_dir/dev-env.sh"
source "$tools_dir/task-context.sh"
set -o pipefail
verify_local_db && local_psql < tests/pr54/trust-safety.integration.sql
verify_local_db && local_psql < tests/pr54/mission-finance-trigger.integration.sql
node --test tests/pr54/storage-recovery.test.mjs
verify_local_db && local_psql < tests/pr54/content-filter.integration.sql
bash tests/pr54/run-realtime.local.sh

export PR54_LOCAL_API_ORIGIN="http://127.0.0.1:$(python3 -c 'import sys,tomllib; print(tomllib.load(open(sys.argv[1],"rb"))["api"]["port"])' "$db_dir/supabase/config.toml")"
export PR54_LOCAL_APP_ORIGIN="http://127.0.0.1:$(cat "$db_dir/supabase/app-port")"
verify_local_db && supabase --workdir "$db_dir" status -o json | node tests/pr54/browser.local.mjs
```

## Ordered migration checksums

| File | SHA-256 |
|---|---|
| `20261205090000_pr54_legal_documents.sql` | `1744efc95b05f72256d73ad23c906179c59a1642491d6e3eecf742736b60b8a0` |
| `20261205091000_pr54_community_safety.sql` | `58c80d4c99de57e7c43fca35e5ed545074582fec9f5cf7e4a4f226364728ed57` |
| `20261205092000_pr54_community_moderation.sql` | `578f6269431e8c90e385d24eec827602f13c1b7a86cd60b8c86140f388e79576` |
| `20261205093000_pr54_account_lifecycle.sql` | `ea75ef9d76a0e29a31bbb6d6c8142b449f3f11cf5dd5545405884a78c2b56ddc` |
| `20261205094000_pr54_safety_access_boundaries.sql` | `cc1d648ec01fc028ec07ab5fa6fab4245799d101034351f0eef2b65a4ba9d5a2` |
| `20261205095000_pr54_private_message_media.sql` | `6c4974e1283eed9c3e490f8b1b02572f18f859f3701b2bc0bafcc6688fe4ff71` |
| `20261205100000_pr54_legal_acceptance_gate.sql` | `f1831cf2678b8159ef3d4b22839959a5d8e9df722ced81de0871ae0525e50457` |
| `20261205101000_pr54_account_deletion_finalize.sql` | `9bbe55b097a0708bf9869ac287ae8d290b750e68c7e6a4688b9bd0d6ec4be9e7` |
| `20261205102000_pr54_private_notification_realtime.sql` | `eb0bdb500167fd3e8597332bfd94812b56c05f9bfaff818ea2e4e3f7ab810484` |
| `20261205103000_pr54_finance_trigger_execute.sql` | `36469b0d67d6293949dcb6b17860f2926261f280688757a49a9335b81a28ec21` |
| `20261205104000_pr54_preventive_content_filter.sql` | `8e8fff15aa8eb24e47c5b11cf49e2695bddad432494f64bf9da69968612da87f` |
| `20261205105000_pr54_mission_fundraising_authorization.sql` | `ab74acfe7e2dac1139cb50c34a3196a3aaca3430eb1447bf2f49965abdc68bcb` |
