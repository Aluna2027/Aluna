# PR #54 technical acceptance

**Gate 2 recommendation: NO-GO.** [Draft PR #54](https://github.com/Aluna2027/Aluna/pull/54) targets `staging` from `fdf6152361c563a046417c2f9a44673dce56dce3`. The tested implementation was published at `6e9b4ca9cf4b06046fc032d885847a643503225a`. Its Vercel Preview is `READY`; effective Staging runtime binding and the hosted migration ledger remain unverified.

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
| 22 | Authorization checks. | PARTIAL · Core moderation, block, media and account permissions passed. The approved finance trigger EXECUTE correction passed. The wider PR #33 suite flags anonymous access to the separate `mission_fundraising_totals(uuid)` RPC. |
| 23 | Supabase RLS checks. | PASS · Local RLS checks and private Realtime invalidation passed. An unrelated authenticated subscriber received neither rows nor deletion metadata. |
| 24 | Personal data protection. | PARTIAL · Old sessions, private media and unqualified cleanup/finalization were denied in tests. Legal retention decisions remain open. |
| 25 | Abuse prevention. | PARTIAL · Blocking, deduplication, rate limits and initial server-side text filtering were tested. Moderation operating rules and broader detection remain open. |
| 26 | Migration register verification. | BLOCKED · The approved connector exposes no independently verifiable binding to hosted Staging project `djqeobultuhpknunqgyc`. Its ledger was not read. The local register was verified. |
| 27 | GitHub and Supabase alignment. | BLOCKED · Git `staging` has 76 SQL migrations; this PR adds exactly eleven forward-only files, with no historical edits. Hosted ledger and live prerequisites remain unverified. |
| 28 | No unauthorized historical migration execution. | PASS · Git shows only forward-only additions; prior history was replayed only in disposable local databases. |
| 29 | Development and testing in Staging workflow. | PASS · Preserved the approved Staging-based checkout and disposable local Supabase workflow. Draft PR #54 targets `staging` and its automatic Preview is `READY`. |
| 30 | Automated tests. | PASS · Prior accepted suites reused. Targeted Storage recovery, deletion retention and Realtime checks executed locally. |
| 31 | Security tests. | PARTIAL · Targeted auth, privacy and SQL assertions passed. The broad PR #33 ACL check stops at pre-existing anon EXECUTE on `mission_fundraising_totals(uuid)`. Local role-level invocation confirms the grant. |
| 32 | Regression tests. | PASS · Prior accepted regression evidence reused and new targeted finance, Storage and notification cases exercised. |
| 33 | Desktop functional acceptance. | PENDING · Local automated desktop checks passed; Gate 3 owner acceptance remains pending. |
| 34 | Mobile functional acceptance. | PENDING · Local automated mobile checks passed; Gate 3 owner acceptance remains pending. |
| 35 | Final GO / NO-GO. | NO-GO · Staging connector binding and ledger, Preview runtime data access, the separate finance RPC exposure, and owner/legal dependencies remain open. |
| 36 | Merge PR #54 release into main after explicit GO 4. | DEFERRED · Explicit GO 4 and authorized release are required. |
| 37 | Verify Vercel Production. | DEFERRED · Production verification belongs to an explicitly approved release. |
| 38 | Update migration register. | PARTIAL · Local register and forward order are documented below. Hosted register changes require a verified target, reconciliation and separate migration authorization. |

## Verification

- Local Chromium mobile at 375 × 812 and desktop at 1366 × 900. Recorded blocking, unblocking, report submission, admin authorization, moderating a post, direct and ranged private media, reacceptance and account deletion. Reserved fixture accounts and local media only.
- PR54 SQL passed in two separate disposable local databases, including hidden posts, ordinary member and organization admin authorization, duplicate reporting, audit and role preservation, account deletion retry, hard deletion, and revoked sessions.
- Existing PR33 SQL checks cover media controls, membership permissions, organization ownership, payment function ACLs, profile privacy and suspension. The original broad `pr33_security_definer_acl.sql` failure on `sync_campaign_mission_finances()` reproduced on the untouched baseline. The approved PR54 forward migration removes that direct privilege; the same unchanged check now stops at pre-existing anon EXECUTE on `mission_fundraising_totals(uuid)`.
- Existing PR33 real-token test uses the helper-verified local Auth API. No payment creation, financial webhook or live transaction was executed.
- Desktop and mobile owner acceptance remains a separate Gate 3 decision.

## Owner-approved follow-up

- **Realtime.** Notification rows were removed from the Postgres Changes publication. A private Broadcast per live Auth session tells the client to refetch its unread count under the existing RLS rules. INSERT, mark-as-read UPDATE and DELETE use the same event without a notification identifier or action type. Supabase adds a separate broadcast envelope identifier. Database dispatch checks recipient ownership or active organization administrator membership, blocking, active sessions and required legal acceptance. Local multi-user testing confirms valid refreshes, blocked update/delete suppression, rejection of unrelated private subscriptions and no raw notification records.
- **Finance.** The new migration revokes direct EXECUTE on `public.sync_campaign_mission_finances()` from PUBLIC, anon and authenticated. Its installed mission trigger still synchronizes authorized mission and campaign totals. The local fixture preserves a donation and rejects currency changes after the donation. The unchanged broad PR #33 ACL check now stops at pre-existing anon EXECUTE on `mission_fundraising_totals(uuid)`. That separate scope requires review before further privilege changes.
- **Separate mission totals finding.** PR40 introduced `public.mission_fundraising_totals(uuid)` as a `STABLE SECURITY DEFINER` aggregate of net donations and distinct donor references across all campaigns for a mission, including historical and archived campaigns. The migration revoked PUBLIC and granted authenticated, but Supabase's direct default `anon` grant remained. In the verified disposable local database its ACL is `{postgres,anon,authenticated,service_role}=EXECUTE`, and `SET LOCAL ROLE anon` successfully returned the aggregate for a nonexistent UUID. The function has no caller, mission-visibility or blocking check. Its two application calls are on authenticated mission/campaign pages; unlike the separately documented public campaign totals, no anonymous application use was found. The exposed result is an amount and donor count, not donor identities or payment records. A caller who knows a mission UUID can query nonpublic or archived mission totals and infer donation activity. No hosted privilege or data exposure was tested. Decide separately whether anonymous mission aggregates are intended before changing grants or PR33's allowed exceptions; privileges remain unchanged in this PR.
- **Deletion.** The public `/delete-account` page is linked from Privacy Policy. A fixed, allowlisted `/settings?intent=delete` destination survives sign-in and displays the deletion card first, including before onboarding. Password recovery uses the existing mailed proof, generic account-independent response and provider rate limits. The fallback for people who cannot access that mailbox appears when the owner-approved privacy contact is configured. No unauthenticated deletion action is exposed. [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en-EN)
- **Filtering.** Database write-time rules cover post creation and edits, scheduled posts, comments, fundraiser comments and direct-message text. This first set focuses on explicit English threats and targeted incitement. It normalizes Unicode compatibility characters, invisible separators and whitespace. Local authenticated database tests exercise a legitimate humanitarian example, direct prohibited text and normalized bypasses. The rules are intentionally narrow. Longer discourse, other languages, richer obfuscation, attachments and media require further moderation coverage. Reports and moderation evidence remain available. [Apple App Review Guidelines 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)
- **Retention and resilience.** The previous local checks still verify fixture donation and refund amounts, verification history, account cleanup retry and Storage outage behavior. Donor contact data in retained checkouts and legacy proof text remain subject to the owner/legal retention decision.

## Migrations and Preview

The proposed order is the eleven files below by ascending version. The legal acceptance tables precede the acceptance gate. Social blocking and the hidden-content table precede reports and moderation. Account deletion follows the reporting schema and depends on existing PR33 role controls, PR43/PR45 verification grants and PR50 First 340 records. Media restrictions replace signed post and message attachment reads, so coordinate the migration and app rollout in an isolated environment to prevent interruption for callers of the old media flow. Existing bearer URLs can remain usable until expiry.

The original eight files were applied with `migration up --local` after a clean replay of the approved staging baseline in a second disposable Supabase instance. The three follow-up migrations were exercised on the verified existing disposable Supabase instance. The Git `staging` baseline contains 76 SQL files; the PR contains 87, with eleven new versioned files and no historical edits. This is a repository comparison, not a hosted ledger reconciliation. [Issue #44](https://github.com/Aluna2027/Aluna/issues/44) requires comparing the hosted ledger and live prerequisites before any release, including Auth/Storage grants, PostgREST hooks, the schema of tracked role/verification objects, and a verified restore. The approved read-only connector's earlier SQL identity probe showed an active read-only transaction but no verifiable match to project `djqeobultuhpknunqgyc`. Its available tool and permission metadata also supplies no project ref. The hosted ledger was left unread. Required evidence is an independently verifiable connector target/project ref matching `djqeobultuhpknunqgyc`; only then may its read-only ledger be compared with the approved hosted baseline and eleven PR54 versions. The disposable local ledger contains those eleven versions.

The owner confirmed separate Preview and Production scopes, the absence of applicable overrides, the Staging public URL and matching public key, and replacement of the Preview service-role value with the Staging credential. The connector confirmed the variable metadata update. The immutable [PR54 Preview deployment](https://vercel.com/frank-7164/aluna-global-network-demo/86m51SAiKXrwN4Tk73Tw9g9Y6hhz) is `READY`, tagged `preview`, and linked to the published SHA. An authenticated, read-only GET to `/delete-account` returned 200. A read-only GET to `/legal/privacy-policy`, whose server component selects `aluna_legal_documents`, returned 500; Preview runtime logs show only `Could not load the legal document.` The error could reflect the unapplied PR54 table migration or another Supabase error; it does not identify the upstream project or verify a successful data read. Effective Staging runtime binding therefore remains BLOCKED. Required evidence is a non-sensitive runtime trace showing the effective Supabase project ref `djqeobultuhpknunqgyc` and a successful read-only query against an existing Staging object. No credential value, hosted migration or Production change is needed for that evidence.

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
| `20261205102000_pr54_private_notification_realtime.sql` | `393b1f853b3416c66c50de7f24c66d198fe9c02b492b6801dd205067dc400916` |
| `20261205103000_pr54_finance_trigger_execute.sql` | `36469b0d67d6293949dcb6b17860f2926261f280688757a49a9335b81a28ec21` |
| `20261205104000_pr54_preventive_content_filter.sql` | `8e8fff15aa8eb24e47c5b11cf49e2695bddad432494f64bf9da69968612da87f` |
