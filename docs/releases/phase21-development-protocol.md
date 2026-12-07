# Phase 2.1 development protocol

## Scope and approvals

Keep PR #55 in draft and PR #54 paused until the owner accepts the applicable gates. Use `phase21/staging-operator-verification` for Phase 2.1 work. Production, main, and the Demo Supabase project are outside this protocol. Record the exact commit and deployment for every acceptance result. A passing technical check does not grant functional or release approval.

## Safe verification order

1. Confirm the Cloud environment ID, published network policy, and Staging project ref `djqeobultuhpknunqgyc` before connecting to services.
2. Verify branch-specific Preview bindings for `RESEND_API_KEY` and `ALUNA_ORG_EMAIL_FROM` on both `staging` and `phase21/staging-operator-verification`; require no unrestricted Preview binding for either name. Never print secret values.
3. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `NODE_USE_ENV_PROXY=1 npm run build`. Record warnings and failures separately. Run `NODE_USE_ENV_PROXY=1 node scripts/verify-staging-operator.mjs` only with the published Staging vault bindings.
4. Verify the PR head, CI checks, and Preview deployment commit. Redeploy after environment variable changes. Keep Vercel Authentication enabled; use an authenticated session for browser acceptance.
5. Test desktop and mobile as existing Staging fixture accounts. Record route, viewport, identity, action, result, and any browser or network block. Sign out after testing.
6. For the single authorized Stripe test-mode payment, confirm test mode, amount, target organization, and Staging webhook endpoint before submitting. Record payment and webhook event IDs and verify the resulting Staging row once. Do not retry an uncertain payment until its outcome is known.
7. Query the existing Resend email ID for delivery status. Do not send a replacement.

## Migration and session continuity

Compare the complete repository migration list with the Staging ledger using read-only queries. Preserve mismatches and source evidence. Do not run hosted `db push`, `migration repair`, historical replay, ledger edits, or schema changes without a separate approved plan. A new Cloud session must independently check the pinned PR commit, project identity, scoped bindings, CI/build evidence, protected Preview access, and migration state before claiming A6. Carry forward verified evidence with timestamps; rerun only checks whose inputs changed or whose result cannot be trusted.

## Gate report

For A1–A6, mark each gate PASS, FAIL, or BLOCKED with evidence and date. List outstanding checks, exact blocker, owner action if needed, completion fraction based on passed gates, and a Phase 3 GO/NO-GO recommendation. Do not equate a draft PR or a READY deployment with functional acceptance.
