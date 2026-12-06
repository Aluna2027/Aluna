# Phase 2.1 staging operator verification

Run only in the published Aluna Staging Operator with the `ALUNA_STAGING_ACCESS_TOKEN` and `ALUNA_STAGING_TEST_ACCOUNTS` vault bindings. The JSON must contain exactly `member_a`, `member_b`, and `super_admin`, each with one `password` field. Do not copy secret values into files or logs.

From the repository root, run `NODE_USE_ENV_PROXY=1 node scripts/verify-staging-operator.mjs`. The command verifies the management API project reference before retrieving its anon key, signs in the three existing synthetic accounts, confirms their user IDs, tests that each can read its own profile but not another member's, and signs out each test session. It does not create users, change passwords, run SQL, or touch Production. The fixture IDs and addresses in the script are non-secret metadata recovered from Staging on 2026-12-06. An unexpected account ID fails closed.

Staging project: `djqeobultuhpknunqgyc`. Production/Demo project `zujkasvuxrleisbsnrxv` is outside scope. Before any hosted migration, reconcile the local files with the Staging ledger and obtain separate approval for an exact migration plan. Do not use `db push`, migration repair, or historical replay as a shortcut.

The operator verification covers authentication and one RLS boundary. It does not establish hosted desktop/mobile browser acceptance, Stripe payment/webhook processing, Resend delivery, a passing build, or independent execution in a new Cloud session. Record those results separately before A3–A6 can pass.
