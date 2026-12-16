# PR54 retention administration · Staging migration approval package

**Historical gate at preparation:** candidate only. The owner subsequently approved and both files were applied to authorized Staging; see latest checkpoint below. Target only authorized Staging `djqeobultuhpknunqgyc`; Production `zujkasvuxrleisbsnrxv` is forbidden. Existing accepted ledger: **102** registrations. Expected after separate exact owner GO: **102 → 103 → 104**. Preserve all prior registrations and Issue44 controls. Never use unrestricted `db push`, migration repair, or historical replay.

| Order | Forward-only file | SHA-256 |
|---:|---|---|
| 1 | `20261215220000_pr54_retention_administration.sql` | `db7f249bae1475cf38b2cf3c426b1552bb9d479239826d8ede53e6b0e8202c9b` |
| 2 | `20261215221000_pr54_disclosure_decisions.sql` | `ee736e3d2585bce7288a0376eee23bf523d56f2c6e84d4f5c218ea8e7f5d32c4` |

The exact PR54 source commit must be supplied with the separate GO and reconfirmed against these hashes before execution. Apply only these two files in order through the previously accepted byte-preserving, transactionally registered procedure. For each file verify Staging target, SQL bytes, ledger baseline, migration result, installed function/view definitions, exact registered statement content and SHA before commit. Stop on mismatch. The previous 102 fingerprints must remain unchanged.

## Migration 1 effects

- Creates a 24-row **policy metadata** catalogue. This is the only immediate data insertion; no existing user, case, payment, Storage, Auth or project row is altered by applying the file.
- Creates service-role-only case-specific `aluna_retention_holds` and minimal `aluna_retention_audit` tables. References identify existing B14/B15 dossiers; no profile, transaction or dossier body is copied.
- Creates a service-role-only direct review view over completed Privacy Requests and Community Moderation events. The view computes calendar-month maximum dates, active-hold state and required review action. It stores no copied dataset.
- Creates a controlled hold create/review/release RPC, exact case-deletion guards, and replaces the three existing account-deletion scrub function bodies forward-only. A hold preserves only its specified case evidence while account credentials and verification tokens are still removed. Releasing a deferred hold scrubs that evidence transactionally.
- Adds no scheduled job and performs no historical cleanup. Case-specific future hold actions are administrative writes requiring authorized Super Admin use after hosted acceptance.

## Migration 2 effects

- Creates service-role-only `aluna_privacy_disclosure_decisions` metadata and an atomic disclosure-decision/audit RPC in the existing Privacy Dashboard. It stores scope, redaction reason, legal assessment, channel and references, never a second copy of the source records or a generated export file.
- Adds account-closure and deferred-hold-release scrubbing for this metadata. Existing secure export, official response and verified status channels remain the delivery mechanisms.
- Inserts **zero** records into existing application tables on installation. No Auth, Storage, payment, provider or temporary legal-document setting changes.

## Verification completed locally

`bash tests/pr54/run-retention-local.sh` passed on disposable PostgreSQL 16: 24 policy rows; calendar-month expired-case identification; ordinary-role denial and restricted service-role grants; authorized hold create, reassess, release and audit; direct deletion denial while held; account closure preserving only held case facts, removing verification tokens, ordinary-case scrub, and deferred scrub on release; disclosure authorization, exact response binding and metadata/audit atomicity. TypeScript, repository lint, targeted existing privacy/auth tests and a direct optimized Next build passed. Local stubs cover the affected definitions; **hosted behavior is not claimed PASS**.

## Approval and hosted execution boundary

The owner would need to approve the exact two files, hashes, source commit, Staging target and expected 102→104 ledger progression. Before execution, the Operator must verify the live 102-row ledger and approved source bytes; ensure the current application continues safely during the two-file cutover; run the two migrations with atomic registration and stop on any mismatch. Afterward, use disposable synthetic cases to verify ordinary-user denial, Super Admin page access, B14/B15 expiry, holds and release, account closure with and without a hold, disclosure decisions, and the 104-row ledger. Do not run any historical cleanup, bulk deletion, new schedule or Production operation. The protected Preview should be checked after the database and application are aligned.

**Residual scope:** this candidate is not a universal retention engine. Financial classification, proof/project indirect identifiers, provider copies and backups, unconfirmed registrations, other record classes, recurring expiry execution, and inactive-account supplementary **file** delivery still require separate evidence and possibly later forward-only changes. Criteria 3 and 24 remain PARTIAL until those material dependencies are resolved. No unperformed hosted test is marked PASS.

## Latest execution checkpoint and new exact approval package

Approved commit `3e4efd3d1072a0426dee9b3985dff014cb5b8500`, Staging target `djqeobultuhpknunqgyc`: both files above **PASS** in order, ledger **102 → 103 → 104**, exact registered SHA-256 values match, all original 102 ledger rows retain fingerprint `81377b0139c456b3db42f1cecfc692ca`. Installed function bodies, triggers, RLS/grants and case metadata matched source. Hosted synthetic sequential retention and disclosure cases passed and were rolled back. The temporary stop before migration 2 was a transient competing query; renewed preflight passed. No historical replay, ledger correction, cleanup or Production action occurred.

**Historical owner GO package, subsequently approved and executed:** `20261215222000_pr54_retention_hold_race_guard.sql`, SHA-256 `b6ca640a7a4cb57e9d8324d52f02f0e5055e7ea608b7dc9e2848012f56a97d82`, candidate source commit `21921d9b748f4f85dd8104b8565eaf51de12880a`, target only Staging `djqeobultuhpknunqgyc`, expected ledger **104 → 105**. This forward-only file replaces only `public.aluna_manage_retention_hold` with the same signature/body except for a `FOR UPDATE` lock on the referenced B14/B15 case before hold insertion. It creates no tables, removes no data and grants no new privilege. Preserve all first 104 registrations and their fingerprint, use the controlled transactional byte-preserving registration procedure, verify installed function body and exact registered SQL/hash before commit, and stop on mismatch. The same lock order is used by direct case DELETE and account-closure scrub, so a delete that wins first makes hold creation fail rather than leaving an orphan hold. Disposable PostgreSQL tests passed both the prior hold/deletion lifecycle and a two-connection delete/hold race. **At this prior checkpoint the candidate was not installed.** The latest execution result follows.

At that prior checkpoint the installed function had a concurrent-delete gap. The latest execution result follows; criteria 3/24 remain PARTIAL for other material dependencies.

## Hold guard execution · latest checkpoint

The owner approved only the exact candidate above. Staging preflight confirmed HEAD compatibility, the candidate commit and SHA-256, 104 ledger rows, all 21 preceding PR54 SQL registrations byte-identical to source, original 102 fingerprint intact, installed prior function body, service-only grant and no active competing query. Controlled transaction replaced the function and registered its exact SQL atomically. Ledger **104 → 105**; first 104 fingerprint remained `8ea5e5a800425e2e607e66ab0f53742b`; installed body and new registration match source. No data rows, grants or other schema changed during installation.

Hosted disposable B14/B15 tests passed both transaction orders. Delete-first made hold creation wait and return record-unavailable, leaving no case, hold or audit. Hold-first made deletion wait and return active-hold denial, preserving the case and one active hold/audit. Authorized release and cleanup completed. Post-install account closure with/without holds, review, release, deferred scrubbing and audit passed in a rolled-back synthetic transaction. Ordinary-role function execution remains denied. The 4 committed disposable test cases, their holds and audit rows were removed and verified absent. No Production access or historical replay occurred.
