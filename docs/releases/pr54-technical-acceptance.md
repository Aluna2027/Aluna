# PR #54 technical acceptance

**Gate 2 recommendation: NO-GO.** The feature branch targets `staging` from `fdf6152361c563a046417c2f9a44673dce56dce3`. The branch is ready for local review. Remote draft creation is blocked by Vercel Preview isolation. The repository and supplied goal did not include the canonical 38-item checklist from Aluna Master Roadmap v3.2. The table maps the supplied requirements into 38 evidence items pending comparison with that checklist.

## Phase 3 evidence

| # | Requirement from the supplied goal | Status and evidence |
|---:|---|---|
| 1 | Dedicated Delete account card | PASS · Mobile Settings browser flow before and after onboarding |
| 2 | Explain irreversible consequences | PASS · Settings copy reviewed and exercised |
| 3 | Explicit confirmation | PASS · Server action checks `DELETE`; browser submits through the existing Settings form |
| 4 | Secure reauthentication | PASS · Fresh password session checked by Auth and DB; browser rejected the wrong password and SQL rejected an unrelated session. MFA-enrolled browser flow remains untested |
| 5 | Erase personal profile and social content | PASS · Local SQL and browser; unencumbered accounts are hard-deleted |
| 6 | Anonymize necessary retained identifiers | PARTIAL · Local SQL verifies scrubbed Auth/profile state and audit preservation. Retention and redaction for legacy free text and evidence require owner review |
| 7 | Preserve organizations and membership integrity | PASS · Local SQL protects a sole administrator and preserves shared organizations |
| 8 | Preserve Wi-Fi Mesh Communities and stewardship | PASS · Local SQL rejected deletion by a sole Mesh steward and preserved the community and its alternate steward after deletion |
| 9 | Preserve SDG Missions and Fundraising Campaigns | PASS · Local SQL rejected deletion while the member owned an active mission or campaign and verified both records remained after deletion |
| 10 | Protect financial, verification and audit records | PARTIAL · FK protections and moderation audit preservation verified. Full financial and verification fixture coverage remains open |
| 11 | Revoke deleted-account access and sessions | PASS · Real old session denied and password login rejected after browser deletion |
| 12 | Retry deletion and recover from partial cleanup | PARTIAL · SQL retry and browser avatar purge passed. Injected storage-service failure and retry remain untested |
| 13 | Reuse PR #33 suspend and reactivate actions | PASS · Existing Administration action retained; local Auth ban/reactivation against real tokens exercised |
| 14 | Deny previously issued suspended-account tokens | PASS · SQL, PostgREST and Storage actions denied; old tokens stay revoked after reactivation |
| 15 | Public Privacy Policy route | PASS · Anonymous mobile browser fixture |
| 16 | Public Terms of Service route | PASS · Links and versioned view exercised in local consent infrastructure. Approved copy pending |
| 17 | Public Community Guidelines route | PASS · Links and versioned view exercised in local consent infrastructure. Approved copy pending |
| 18 | Link legal documents from Settings and registration | PASS · Link and form checks in code; Settings and account access exercised locally |
| 19 | Version-controlled legal publication | PARTIAL · Versioned schema, historical routes and migration workflow implemented. Approved document migrations are pending |
| 20 | Explicit Terms and Guidelines acceptance | PASS · Desktop acceptance prompts and direct endpoint checks |
| 21 | Privacy presentation without blanket consent | PASS · Read link with no checkbox; SQL rejects Privacy Policy acceptance writes |
| 22 | Record version and timestamp | PASS · Atomic acceptance with the database timestamp and uniqueness; SQL verifies an idempotent retry |
| 23 | Renew acceptance after material changes | PASS · New required versions gated an existing browser session and direct Data API requests |
| 24 | Access privacy information and exercise rights | PARTIAL · Public information and account mechanisms exist. Owner-approved privacy request contact channel is pending |
| 25 | Block from a member profile | PASS · Mobile browser, SQL and direct endpoint denial |
| 26 | Unblock and manage blocks in Settings | PASS · Mobile browser and idempotent RPC |
| 27 | Respect blocks in feeds, profiles, searches and direct reads | PASS · Feed/profile APIs and direct URLs verified; mobile search hid the blocked profile and restored it after unblocking |
| 28 | Respect blocks for follows, connections and messaging | PASS · Local authenticated requests denied follows and connection requests while blocked, allowed them after unblocking, and denied direct conversation and attachment access |
| 29 | Respect blocks for mentions and notifications | PARTIAL · RLS and write guards implemented. Independent Realtime wire testing remains open |
| 30 | Report a member | PASS · SQL submission against a real local profile with category |
| 31 | Report a post | PASS · Mobile menu and form, SQL and Super Admin queue |
| 32 | Report a comment | PASS · SQL submission and UI action in existing comment menu |
| 33 | Require category, keep explanation optional, prevent duplicate abuse | PASS · SQL and browser; rate limit enforced in RPC with transaction-scoped lock. Burst/concurrency load testing remains open |
| 34 | Protect reporter identity and enforce Super Admin access | PASS · SQL denies ordinary members and organization admins; mobile app redirects a member; desktop moderator sees confidential details |
| 35 | Provide report queues, details and moderation decisions | PASS · Desktop review; SQL status and event assertions; all four queue statuses exposed |
| 36 | Hide or restore content and secure direct attachment access | PASS · Browser hides post and attachment, denies raw signed URLs, and verifies message-media isolation. A separate restore browser scenario remains open |
| 37 | Record and protect reviewer, action, reason and timestamp | PASS · Append-only RPC path with database authorization; SQL validates history and denies direct update grants |
| 38 | Reconcile migrations, build and prepare Gate 2 draft | BLOCKED · Fresh local upgrade and local checks completed. Hosted Preview, exact remote draft, hosted ledger and owner approvals remain open |

## Verification

- Local Chromium mobile at 375 × 812 and desktop at 1366 × 900. Recorded blocking, unblocking, report submission, admin authorization, moderating a post, direct and ranged private media, reacceptance and account deletion. Reserved fixture accounts and local media only.
- PR54 SQL passed in two separate disposable local databases, including hidden posts, ordinary member and organization admin authorization, duplicate reporting, audit and role preservation, account deletion retry, hard deletion, and revoked sessions.
- Existing PR33 SQL checks cover media controls, membership permissions, organization ownership, payment function ACLs, profile privacy and suspension. The broader PR33 `pr33_security_definer_acl.sql` fails on unexpected anon EXECUTE for `sync_campaign_mission_finances()`; the same failure reproduced on the untouched approved baseline. That function is a historical trigger helper from PR40. This change leaves its grants in place and preserves the failing check.
- Existing PR33 real-token test uses the helper-verified local Auth API. No payment creation, financial webhook or live transaction was executed.
- Desktop and mobile owner acceptance remains a separate Gate 3 decision.

## Migrations and Preview

The proposed order is the eight files below by ascending version. The legal acceptance tables precede the acceptance gate. Social blocking and the hidden-content table precede reports and moderation. Account deletion follows the reporting schema and depends on existing PR33 role controls, PR43/PR45 verification grants and PR50 First 340 records. Media restrictions replace signed post and message attachment reads, so coordinate the migration and app rollout in an isolated environment to prevent interruption for callers of the old media flow. Existing bearer URLs can remain usable until expiry.

The eight files were applied with `migration up --local` after a clean replay of the approved staging baseline in a second disposable Supabase instance. Historical SQL paths and checksums remain as tracked. [Issue #44](https://github.com/Aluna2027/Aluna/issues/44) requires comparing the hosted ledger and live prerequisites before any release, including Auth/Storage grants, PostgREST hooks, the schema of tracked role/verification objects, and a verified restore. No hosted ledger was read or changed. The clean local ledger has all eight PR54 versions; it supplies no evidence that the hosted ledger matches.

GitHub reports a Vercel integration on staging. Vercel metadata exposes separate Preview and Production scopes and historical branch-specific overrides. None of those overrides targets this feature branch. Its effective inherited Preview Supabase host and credential project binding remained unverified, so the feature branch was retained locally before a push could trigger a hosted Preview. Gate 2 requires recorded isolation evidence for the exact branch (or explicit permission to use a documented non-deploying publication path) before remote draft publication.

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
