# PR #54 technical acceptance

**Gate 2 recommendation: NO-GO.** The feature branch targets `staging` from `fdf6152361c563a046417c2f9a44673dce56dce3`. The branch is available for local review. Remote draft creation awaits verification of the effective Preview database and credential binding.

## Official Phase 3 evidence

| # | Official Roadmap checklist | Status and evidence |
|---:|---|---|
| 1 | Permanent account deletion. | PASS · Local browser and SQL verified closure, session revocation and hard deletion for eligible accounts, including before onboarding. |
| 2 | Account deletion confirmation procedure. | PASS · Typed confirmation, password reauthentication and wrong-password rejection tested. |
| 3 | Processing of personal data following account deletion. | PARTIAL · Local SQL verifies scrubbing and Storage retry. Retention and redaction decisions for payment contact fields and historical evidence are open. |
| 4 | Preservation of necessary financial and verification records. | PASS · Synthetic checkout, donation amount/currency, partial refund, proof snapshot and verification event survived deletion. The hard-deleted donor's profile FK was detached. |
| 5 | Privacy Policy. | PARTIAL · Public route verified with local fixtures. Final owner confirmation and legal review pending. |
| 6 | Terms of Service. | PARTIAL · Public document and versioned acceptance flow verified locally. Final owner confirmation and legal review pending. |
| 7 | Community Guidelines. | PARTIAL · Public document and versioned acceptance flow verified locally. Final owner confirmation and legal review pending. |
| 8 | GDPR compliance. | PENDING · Owner and legal review depend on approved texts, contact channel and retention decisions. |
| 9 | Transparency regarding personal data processing. | PARTIAL · Public privacy-rights route and deletion disclosure exist. Final privacy text, contact channel and public deletion discovery remain open. |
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
| 22 | Authorization checks. | PARTIAL · Core moderation, block, media and account permissions passed. Pre-existing finance trigger has broad client EXECUTE; owner approval for a targeted correction is pending. |
| 23 | Supabase RLS checks. | PARTIAL · Local row checks and Realtime INSERT/UPDATE isolation passed. Unrelated subscribers received a notification DELETE primary key. |
| 24 | Personal data protection. | PARTIAL · Old sessions, private media and unqualified cleanup/finalization were denied in tests. Realtime DELETE metadata and retention policy require decisions. |
| 25 | Abuse prevention. | PARTIAL · Blocking, report duplicate protection and server-side rate limits are present. Preventive objectionable-content filtering and operational review rules remain open. |
| 26 | Migration register verification. | BLOCKED · Read-only probe succeeded but did not prove the exact hosted Staging project ref. The local register was verified. |
| 27 | GitHub and Supabase alignment. | BLOCKED · Local migrations match Git and their checksums. Hosted alignment awaits Staging target and ledger verification. |
| 28 | No unauthorized historical migration execution. | PASS · Git shows only eight new migration files; prior history was replayed only in disposable local databases. |
| 29 | Development and testing in Staging workflow. | PASS · Preserved the approved Staging-based checkout, isolated feature branch and disposable local Supabase workflow. |
| 30 | Automated tests. | PASS · Prior accepted suites reused. Targeted Storage recovery, deletion retention and Realtime checks executed locally. |
| 31 | Security tests. | PARTIAL · Targeted auth, privacy and SQL assertions passed. The existing broad ACL check still reports the baseline EXECUTE finding. |
| 32 | Regression tests. | PASS · Prior accepted regression evidence reused and new targeted finance, Storage and notification cases exercised. |
| 33 | Desktop functional acceptance. | PENDING · Local automated desktop checks passed; Gate 3 owner acceptance remains pending. |
| 34 | Mobile functional acceptance. | PENDING · Local automated mobile checks passed; Gate 3 owner acceptance remains pending. |
| 35 | Final GO / NO-GO. | NO-GO · Effective Preview binding, Staging ledger, outstanding security/privacy findings and owner/legal dependencies remain open. |
| 36 | Merge PR #54 release into main after explicit GO 4. | DEFERRED · Explicit GO 4 and authorized release are required. |
| 37 | Verify Vercel Production. | DEFERRED · Production verification belongs to an explicitly approved release. |
| 38 | Update migration register. | PARTIAL · The local register and forward order are documented below. Hosted register update requires a verified target and separate migration authorization. |

## Verification

- Local Chromium mobile at 375 × 812 and desktop at 1366 × 900. Recorded blocking, unblocking, report submission, admin authorization, moderating a post, direct and ranged private media, reacceptance and account deletion. Reserved fixture accounts and local media only.
- PR54 SQL passed in two separate disposable local databases, including hidden posts, ordinary member and organization admin authorization, duplicate reporting, audit and role preservation, account deletion retry, hard deletion, and revoked sessions.
- Existing PR33 SQL checks cover media controls, membership permissions, organization ownership, payment function ACLs, profile privacy and suspension. The broader PR33 `pr33_security_definer_acl.sql` fails on unexpected anon EXECUTE for `sync_campaign_mission_finances()`; the same failure reproduced on the untouched approved baseline. That function is a historical trigger helper from PR40. This change leaves its grants in place and preserves the failing check.
- Existing PR33 real-token test uses the helper-verified local Auth API. No payment creation, financial webhook or live transaction was executed.
- Desktop and mobile owner acceptance remains a separate Gate 3 decision.

## Targeted follow-up findings

- Realtime used authenticated local Supabase WebSocket subscriptions on the existing notifications publication. The intended recipient received a normal insert. An unrelated subscriber did not receive that insert; blocking suppressed new pair notifications and stopped updates to old blocked notifications. The unrelated subscription received an old row containing only the notification primary key on DELETE. Treat that metadata exposure as a gap. Review removing notifications DELETE from subscriber delivery without interrupting insert/update refresh, or moving the notification signal to a channel authorized per recipient. This review requires an explicit design decision before changes to Realtime publication or delivery.
- A mocked Storage error kept the failed bucket queued while other files completed. Retrying cleared only pending work. A separate lost-write test verified retry after successful file removal and failed queue acknowledgement. Local SQL confirmed that finalization waits while a media queue entry exists, and succeeds after it clears. A prior browser test verified actual local avatar removal.
- A local synthetic financial fixture preserved checkout amount and state, donation and payment reference, and partial refund. The deleted donor profile link was nulled. Existing donor email remained on the checkout. The proof kept the approved verification level, snapshot and historical event; the original social post became a redacted placeholder. Owners and legal reviewers still decide retention and redaction for contact fields and historical evidence.
- The legacy finance function returns `trigger`. Local SQL denied a direct call by `anon`, and RLS denied mission updates by `anon` and an unrelated member. The owning member's update exercised the installed trigger and synchronized the linked campaign. Catalog checks show both browser roles inherit EXECUTE on the function and TRIGGER on the missions table. Normal application requests cannot run arbitrary SQL or install triggers. This remains a least-privilege issue with a security-definer routine if those roles can reach a general SQL surface. Propose a separate approved forward migration revoking EXECUTE on `public.sync_campaign_mission_finances()` from PUBLIC, `anon` and `authenticated`, while retaining the installed trigger. Then rerun the ACL, owner update and donation/currency protections. Review broader table-trigger grants separately. The historical migration and ACLs were preserved.
- A signed-out local request opened `/legal/privacy-rights`. Its general Account Settings link reached a sign-in redirect without a preserved Settings destination. The page lacks a prominent deletion-specific path for the store listing and a verified fallback for users who cannot sign in. Decide the public deletion URL and approved support channel. In-app deletion through Account Settings was exercised previously. Existing UGC controls include categories, user blocking, reporting, rate limits and hide-after-review. The reviewed publishing paths have no preventive objectionable-content filter. Confirm the filtering and moderation operating rules before store submission. [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en-EN) · [Apple App Review Guidelines 1.2 and 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/)

## Migrations and Preview

The proposed order is the eight files below by ascending version. The legal acceptance tables precede the acceptance gate. Social blocking and the hidden-content table precede reports and moderation. Account deletion follows the reporting schema and depends on existing PR33 role controls, PR43/PR45 verification grants and PR50 First 340 records. Media restrictions replace signed post and message attachment reads, so coordinate the migration and app rollout in an isolated environment to prevent interruption for callers of the old media flow. Existing bearer URLs can remain usable until expiry.

The eight files were applied with `migration up --local` after a clean replay of the approved staging baseline in a second disposable Supabase instance. Historical SQL paths and checksums remain as tracked. [Issue #44](https://github.com/Aluna2027/Aluna/issues/44) requires comparing the hosted ledger and live prerequisites before any release, including Auth/Storage grants, PostgREST hooks, the schema of tracked role/verification objects, and a verified restore. The approved connector read-only identity probe showed an active read-only transaction but exposed no verifiable match to project `djqeobultuhpknunqgyc` in the available database settings. The hosted ledger was left unread pending project verification. The clean local ledger contains all eight PR54 versions.

The owner independently confirmed separate general Preview and Production assignments and found no PR54 branch-specific override or custom environment. The effective Preview Supabase host and credential project binding remain unverified. The feature branch remains local under the push and deployment restriction. Gate 2 requires recorded isolation evidence for the exact branch (or explicit permission to use a documented non-deploying publication path) before remote draft publication.

## Owner acceptance walkthrough

1. Use synthetic member A and B plus a Super Admin on disposable local Supabase or a separately authorized isolated Preview. Use test-mode fixtures for any transaction-related checks.
2. On desktop and mobile, open the legal links while signed out. Sign up or sign in with synthetic required versions. Confirm both terms and guidelines are mandatory, the Privacy Policy remains a read link, and a material version bump prompts a new acceptance. Verify Settings still provides access to privacy and account controls.
3. As A, use B’s profile options to report and then block B. Confirm B’s profile, feed posts, direct URLs, search results, messages and attachments are unavailable in both directions. Unblock in Settings and recheck normal access. Submit a post and comment report and repeat an identical report.
4. Sign in as an ordinary member and try the moderation URL. As Super Admin, inspect a case, mark it under review, hide or restore content, and resolve or dismiss it with a reason. Check that the event timeline records the reviewer and timestamp. Use existing User Profiles to suspend and reactivate while checking an old session on another browser.
5. Attempt to delete a sole administrator or active owner. Test an unencumbered account with a wrong password and then the right password plus `DELETE`. Verify its sign-in stops, personal files are removed, retained organizations/records remain and all browser sessions end. Repeat with a simulated Storage failure and use pending-account cleanup under Community Moderation.

Approved Privacy Policy, Terms of Service, Community Guidelines, and the privacy rights contact are owner dependencies. Publication and retention decisions require separate review. GO 2 requires owner technical acceptance, GO 3 requires owner desktop and mobile acceptance, and GO 4 requires approval for the exact Production release. No hosted migration, database write, deployment or merge is authorized by this report.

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
