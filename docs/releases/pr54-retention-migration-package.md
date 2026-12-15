# PR54 retention administration · Staging migration approval package

**Gate:** candidate only. No hosted execution is authorized by implementation, tests, or this document. Target only authorized Staging `djqeobultuhpknunqgyc`; Production `zujkasvuxrleisbsnrxv` is forbidden. Existing accepted ledger: **102** registrations. Expected after separate exact owner GO: **102 → 103 → 104**. Preserve all prior registrations and Issue44 controls. Never use unrestricted `db push`, migration repair, or historical replay.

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
