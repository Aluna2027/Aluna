# Aluna Master task prompt v2.0

Date: 2026-12-08. Repository: Aluna2027/Aluna. Default integration target: main; existing PRs retain their approved baseline until an authorized transition.
Use this template in Codex Cloud with the published Aluna environment. Select Goal mode for linked multi-step work or a regular task for focused work, and replace all bracketed placeholders with owner-approved details before submitting. This document is a template, not authorization to start work or release changes.

## Prompt

### Required Codex Cloud environment (every PR, starting with #54)
- **CODEX CLOUD ENVIRONMENT: Aluna** — default for all regular development, implementation, local tests and PR preparation.
- **CODEX CLOUD ENVIRONMENT: Aluna Staging Operator** — only for a separately authorized, scoped hosted Staging verification requiring the Operator's published secure bindings.
- Every owner-facing Codex task prompt MUST begin with exactly one explicit `CODEX CLOUD ENVIRONMENT: <name>` line, including for follow-ups and resumed tasks. Never leave selection implicit or assume credentials transfer between environments.
- Do not use the Operator for normal feature development. Missing bindings in Aluna are not a reason to copy Operator secrets into the general development environment.
- Verify the selected environment when possible. If it cannot be verified or required bindings are unavailable, report BLOCKED rather than switching contexts or handling secrets ad hoc.

### Mandatory workflow and release rules
Follow ALUNA-DEVELOPMENT-001, ALUNA-DEVELOPMENT-002, ALUNA-MIGRATION-001 and ALUNA-RELEASE-001 in AGENTS.md. Every task explicitly states CODEX MODE, recommended MODEL and THINKING LEVEL, deliverables, autonomy, migration checks, approvals and stop conditions. GitHub is the source of code and migration truth; Vercel Preview is a build of a specific commit, not a database copy. Verify test database isolation including privileged bindings. Web, Android and iOS share one Production backend.

### Goal and approved scope
- PR title / identifier: [title / next available PR number]
- Functional specifications: [approved scope]
- Acceptance criteria: [explicit desktop, mobile, automated, security and regression criteria]
- Exclusions: [out of scope]
- Gate 1 owner approval: [explicit approval reference]
- Baseline: latest approved Production commit on origin/main, or [explicit owner-approved commit for existing work or integration exception].

Do not begin implementation without Gate 1 approval. Follow the repository AGENTS.md and all applicable nested instructions. Stop on conflicts rather than silently overriding them.

### Cloud startup (v2.1 — verified fallback)
Prefer the installed, accepted direct-helper workflow for a new task when available:

```bash
task_repo=$(/workspace/.aluna-cloud/start-task.sh) && cd "$task_repo"
```

Verify the actual checkout, repository identity, approved branch and exact baseline, and read applicable AGENTS.md instructions before development. Resume an existing verified task checkout where possible, preserving all ongoing work.

If helpers are missing, invalid or fail, follow the safe startup fallback in ALUNA-DEVELOPMENT-001 and the independent-work principle in ALUNA-DEVELOPMENT-002. Verify the authorized Cloud environment, remote repository identity, approved branch and exact baseline; inspect the working tree; fetch the approved remote ref and use a separate non-destructive Git worktree or equivalent checkout if needed. Preserve existing branches, uncommitted changes and local data. No additional approval is needed for this scoped routine Git fallback when all prerequisites are verified. Stop affected work on unverified identity, authorization, baseline or preservation; never silently change baselines.

Prefer installed start-db.sh and start-app.sh helpers for local services when available. Without helpers, use only an existing supported workflow with independently verified disposable local isolation, correct public and privileged bindings and exact target verification before every database operation. If isolation is unverified, block database-dependent work and continue independent code, static checks and non-database tests. Never use hosted or Production services as fallback. Do not reconstruct, modify or republish the Cloud environment, transfer secrets, bypass deployment protection, reset existing data or weaken security without applicable separate authorization. All migration, recovery and release gates remain mandatory. Report the fallback used, verified context, limitations and blocked checks accurately.

### Autonomous development
Within approved scope, investigate, implement, test, diagnose failures, repair and retest autonomously. Reuse established components and architecture; avoid unrelated refactors, repeated investigations and unnecessary reruns. Use targeted tests during development and complete mandatory acceptance checks before requesting technical approval.
Use Standard speed where available and the model preferences in AGENTS.md. Escalate only when justified. Never purchase additional credits, upgrade plans or activate paid services without explicit approval.
Stop affected work for unresolved blockers, security-sensitive changes outside scope, scope expansion or actions requiring approval; continue independent authorized work safely. Do not weaken controls or tests.

### Database and migration safety
Default to disposable local Supabase. Verify the exact target before every database command; use only the validated per-task local context. No Production credentials or development tests against Production. Hosted Staging read-only access is permitted only if separately authorized and verified as scoped. Hosted writes and hosted migrations each require separate explicit authorization; Gate 1 is not that authorization.
For PR #54 and all subsequent PRs, follow the mandatory `docs/releases/pr54-forward-migration-policy.md` contract: one uniquely versioned, immutable forward-only SQL file per logical database change, plus ordered file/checksum manifest and verified Staging/Production ledger preflight/postflight. Run the `Aluna forward-only migration policy` CI check. CI passing does not authorize remote execution.
Follow Issue #44 and docs/releases/ migration inventory and reconciliation. Compare tracked migrations and target ledger before proposing hosted execution. Prevent historical replay; preserve historical SQL and ledger. Test new migrations locally. Document divergences; do not claim native CLI alignment without evidence. Never run unapproved remote db push, migration repair, or hosted reset. Never reset local data without the required explicit confirmation and verified local target.
The local startup ACL correction for campaign execution is a local test-environment safeguard, not proof that historical migration replay independently reproduces hosted privileges. Do not silently modify historical migrations; any durable forward correction requires separate approved scope.

### Parallel development and temporary content (ALUNA-DEVELOPMENT-002)
Do not block independent engineering or functional tests on missing final content. Use clearly marked, environment-scoped temporary fixtures only in isolated test environments with distinct draft versions and authorized hosted writes; never transfer test records or acceptance events to Production. Keep fixtures out of permanent SQL migrations and their ledger. Normal authorized versioned content publication is an application operation; any durable schema, authorization or data-transformation change requires a new unique forward-only migration, checksum and target-specific preflight/postflight under ALUNA-MIGRATION-001. Never change or replay historical migrations or fabricate ledger entries. Migration safety takes precedence over speed.
Keep legal, privacy, retention and content-dependent criteria open until approved. Publish final approved documents as new immutable versions via an authorized auditable process; verify required reacceptance and retest affected behavior. Before Production GO, verify approved final content and that draft publication paths are disabled or denied in Production; run targeted negative checks where feasible and verify runtime content and versions after release. Record evidence under ALUNA-RELEASE-001. No release on missing mandatory evidence.

### Security, testing and preview
Maintain authorization, RLS, ownership, verification, data integrity and private-media boundaries. Keep secrets out of source, logs and reports. Use payment mocks or explicitly authorized Stripe Staging test-mode credentials only; no real transactions.
Run typecheck, lint, build, relevant existing and new automated tests and appropriate regression tests. Record failures, skips and blockers accurately. Check desktop/mobile requirements and report evidence for subsequent owner acceptance; do not claim owner acceptance.
Prepare a draft PR targeting main by default, or the explicitly approved target for existing work, with the exact reviewed head SHA. Deliver a safe working Preview early; owner desktop/mobile acceptance and Codex technical checks may proceed in parallel on a pinned build using separate fixtures. Obtain hosted migration authorization before enabling database-dependent Preview features; retest affected criteria after changes. Verify Preview isolation and target configuration before using hosted Preview; check historical branch-specific overrides when relevant. Report required CI/Preview status and any checks not executed. Never bypass protection, merge autonomously into main, deploy/promote/rollback Production or change hosted infrastructure without explicit approval.

### Completion and stop conditions
Goal is complete only when approved technical criteria are met, required checks pass, and a reviewable draft PR and concise evidence report are ready for Gate 2. If blocked, stop and report NO-GO instead of claiming goal achievement.
Report:
- PR link, exact head SHA and baseline; summary of changes and exclusions.
- Tests PASS / FAIL / SKIPPED / BLOCKED, typecheck, lint, build and regression evidence.
- Security, database target, migration reconciliation and Preview evidence; remaining risks.
- GO / NO-GO recommendation for Gate 2.
Stop at Gate 2. No autonomous merge to staging under this template. Gate 2 technical acceptance, Gate 3 functional acceptance (desktop/mobile), and Gate 4 Production release each require separate explicit owner approval. Production release is performed by an authorized administrator for the exact approved commit and release scope. No approval is inferred from silence, test results or an earlier gate.

### Production release record (separately approved release task only)
After successful Production verification, create and read back the permanent tag aluna-production-pr<NUMBER> at the exact released commit and update docs/releases/production-release-register.md per ALUNA-RELEASE-001. First priority is aluna-production-pr51 at e52b1d7d6fae6d4c7d2127dc9830d03f5ed1a0ca. Never move or overwrite tags. Git tags do not restore database or Storage data; record verified recovery and migration evidence separately. Tag protections require separate administrator approval. Do not claim completion until verified.

## Version record
v2.1 startup procedure: owner-approved verified non-destructive Git fallback; safe independent work continues when optional helpers are unavailable. Runtime verification of the fallback is not implied by this policy update.
v2.0: owner-approved simplified workflow, parallel acceptance and permanent release recovery policy; technical enforcement and existing PR transition require verification.
v1.1: S9.1 fresh-instance acceptance passed using direct helpers on 2026-11-28. Automatic Start skill discovery remains BLOCKED; the explicit helper workflow is the accepted alternative. S9.3 hosted Staging scoped access and S9.9 integrated autonomous goal execution remain separate verification gates. This template does not certify those checks.
