# Aluna permanent development instructions

These rules are mandatory for all new Aluna PRs.

## Development workflow
- Start new work from the latest approved Production commit on `main`, unless the owner explicitly approves another baseline.
- Use a dedicated feature branch and Vercel Preview for review/testing. A Preview is a build of a Git commit; it is not a database copy.
- Web and mobile share the same Production backend. Preserve compatibility during releases.
- Every Codex prompt must explicitly name the Codex Cloud environment. Default: `Aluna`. Use `Aluna Staging Operator` only for separately authorized hosted checks.
- Use Goal mode for linked multi-step work; use a regular task for focused work.
- Missing optional helper scripts must not block safe independent work when repository identity, branch, baseline and isolation can be verified non-destructively.
- Temporary fixtures/content may be used only in isolated or explicitly authorized test environments. Never transfer test data, draft legal acceptance events or test credentials to Production.

## ALUNA-MIGRATION-001 — Issue #44 prevention
- GitHub migration files are the source of truth for reviewed database changes.
- Every durable database change gets exactly one appropriate new, uniquely versioned, forward-only SQL migration per logical change.
- Never edit, rename, delete, renumber or replay an accepted historical migration.
- Never use unapproved remote `db push`, broad `migration repair`, ad-hoc hosted SQL or fabricated ledger registrations.
- Before any hosted migration, verify the exact target and reconcile the repository migration set with that target's migration ledger. Stop on unexpected drift.
- Hosted writes and hosted migrations require separate explicit authorization.
- Execute only the explicitly approved ordered new migration files, verify checksums where applicable, then verify the postflight ledger/schema/security state.
- Staging/test records are never copied to Production.
- Run the repository forward-only migration CI guard on PRs. A passing static guard does not authorize hosted SQL.

See `docs/policies/forward-only-migrations.md`.

## ALUNA-RELEASE-001 — Release traceability
- Production merge/deploy requires explicit owner GO for the exact reviewed release candidate.
- After verified Production release, create/read back an immutable release tag `aluna-production-pr<NUMBER>` at the exact released commit when applicable.
- Never move, overwrite, reuse or delete permanent release tags.
- Maintain release evidence: released SHA, Production deployment identity, acceptance evidence, migration manifest/checksums and ledger preflight/postflight when database changes exist, plus recovery/cutover evidence when applicable.
- A Git tag is a source-code reference, not a database/Storage backup.
- Production rollback, hosted migrations and repository protection changes retain separate authorization boundaries.

## Verification
Run relevant typecheck, lint, build, automated/security/regression and desktop/mobile acceptance checks. Report PASS/FAIL/SKIPPED/BLOCKED accurately. Never weaken security, RLS, authorization or tests to obtain a PASS.
