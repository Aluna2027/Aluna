# PR #54+ database migration contract (Issue #44 prevention)

**Effective scope:** PR #54 and every subsequent Aluna feature/release PR. This document complements `AGENTS.md` and `ALUNA-MASTER-GOAL.md`. It does not retroactively repair or certify historical migrations.

## Immutable source of reviewed database changes

1. Any durable database schema, policy, function, grant, trigger, or data transformation must have a uniquely identified, forward-only SQL migration in `supabase/migrations/`. Use one migration file per **logical** database change (several related statements can share one file). Never overwrite, rename, delete, or renumber a previously accepted/applied migration.
2. Use a unique fourteen-digit UTC timestamp prefix followed by an explanatory snake_case filename. Do not reuse migration versions. For corrective changes, add a new forward migration; never rewrite history.
3. Each PR with migrations must declare its ordered filenames, SHA-256 checksums, target prerequisites, affected data, rollback/recovery strategy, tests, and whether it is backward compatible with the currently deployed application. Track the exact Git commit.
4. Never execute hosted schema changes from an untracked Dashboard SQL Editor script, a generated alternate migration name, or an ad-hoc tool call. Any approved exceptional emergency change must have a separately approved plan and a contemporaneous GitHub record of the exact executed SQL and effective remote ledger mapping. Do not disguise an unregistered change as an applied migration.

## Required gates for each destination

1. **Local**: test forward migration execution on disposable local Supabase and test affected authorization, RLS, data integrity, and application compatibility. Verify no earlier migration would be replayed.
2. **Before hosted Staging**: read-only verify the exact target project and current ledger; compare intended SQL against actual target definitions and the Issue #44 exception mappings. On unresolved material drift, stop. Verify backup/restore and coordinated app/DB cutover when needed. Hosted writes and migrations always require *separate owner approval*.
3. **Staging execution**: a narrowly scoped, administrator-controlled runner shall accept ONLY the individually approved, ordered, checksum-verified new files. Apply/record each exact version with transaction and failure handling that was rehearsed. No `db push` of the full historical repository, historical replay, broad `migration repair`, or ledger edits.
4. **Post-Staging**: read-only verify the newly registered versions and effective definitions, grants/RLS, application behavior, and preservation of records. Keep an evidence ledger linking PR, commit, file, checksum, target, executed version, timestamp and result. A file being present in GitHub is not proof of remote execution.
5. **Before Production**: independently establish Production's baseline, compare target history and current schema, require separate Production release approval and recoverable rollback plan, execute only the separately approved forward-only files, and verify post-release parity for the *new* changes. Staging test data must never be copied over Production records.

## Parallel work and temporary content (ALUNA-DEVELOPMENT-002)

This rule never overrides ALUNA-MIGRATION-001. Keep temporary test fixtures, draft legal documents and test acceptance events separate from permanent migration SQL and the migration ledger. Verify test target isolation and obtain separate owner approval for hosted fixture writes; record scope and cleanup. Do not copy test records to Production or register fixture operations as migrations. Normal authorized versioned content publication is an application operation, not a schema migration; durable schema, authorization or data-transformation changes require new uniquely versioned forward-only SQL with the same checksum, target reconciliation and approval requirements. Never edit or replay historical/accepted migrations to replace temporary content. Stop on unexpected drift. Verify final approved content and denial of draft publication paths before Production GO, and verify deployed versions after release. Preserve distinct document versions and acceptance evidence under approved retention rules; draft acceptance is not final acceptance. Record release evidence under ALUNA-RELEASE-001.

## Enforced repository guard and limits

The `Aluna forward-only migration policy` workflow checks pull requests into `staging` and `main` for newly added files in `supabase/migrations`, immutable previously tracked migration files, unique 14-digit versions and naming. It is a static Git check: it **cannot** validate that a file corresponds to precisely one logical change, verify live Supabase ledger parity, protect against changes made outside GitHub, or authorize hosted execution. Those require the documented preflight and owner gates.

For real merge enforcement, an authorized GitHub admin must add the new workflow job (`migration-policy`) as a **required status check** in both Aluna Staging Protection and Aluna Production Protection/Release Control rulesets once the workflow has run successfully. Until then the CI check is advisory, not a fully enforced merge gate. Do not weaken existing protections to make it pass.

**Historical exception:** Staging's 76 tracked source files and 83 historical ledger entries are not proven globally equivalent. Preserve and document the existing Issue #44 mapping. Unmatched old migrations are **not** a queued execution list. PR #54's twelve unexecuted new migrations require their separate controlled rollout; this policy does not approve their execution.
