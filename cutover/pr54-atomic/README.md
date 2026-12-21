# PR54 atomic Production migration artifact

**Preparation only.** This directory does not authorize or perform a Production
cutover. The clean application candidate remains the separate GitHub branch
`release/pr54-production-clean` at `d037ce5d5d66165fa22144df47343ce5f3d77ac5`.

## Source and transformation

`prepare.py` reads the 37 original `supabase/migrations/*pr54*.sql` files from
the clean candidate and the separate forward correction
`20261218114000_pr54_retention_worker_endpoint_guard.sql` on this branch.
A lexical scan recognizes top-level statements while ignoring
quoted strings, nested comments and dollar-quoted function bodies. Each file
has exactly one migration-level `BEGIN;` and final `COMMIT;` on separate lines.
No other top-level transaction-control, `SET LOCAL`, `SET TRANSACTION`, or
temporary-table statement was found. The script removes only those two lines,
then verifies that every other top-level statement is byte-identical and in
the same order. No original file is edited. `manifest.json` pins the source
base candidate commit, correction filename, version, original and derived SHA-256, statement count and precise
transformation for each file. Re-running `prepare.py` must reproduce it.

The PL/pgSQL `BEGIN` blocks inside dollar-quoted function bodies remain intact.
The outer migration transaction is supplied by the runner. These files already
ran inside explicit transactions on Staging, so preserving one transaction per
file retains their application/schema semantics. This conclusion covers the
outer boundary only, not a new verification of every migration's business logic.

## Atomic runner

`run.py` checks the manifest and all 76 source/derived hashes before connecting.
For Production it accepts only a direct database URL for
`db.zujkasvuxrleisbsnrxv.supabase.co` with `sslmode=verify-full` in the
`PR54_PRODUCTION_DATABASE_URL` environment variable. It uses a trusted `psql`
executable with `-X -v ON_ERROR_STOP=1 -1 -f -`. `-1` wraps each derived body,
the ledger precheck, the exact-text ledger insertion and postcheck in **one**
database transaction. The first 31 versions are separate transactions. The
final seven versions, from `20261218100000` through `20261218114000`, are
**one grouped transaction** so the historical Staging-bound enqueue function
can never become a committed Production definition: the forward correction
replaces it before that group commits. Production `--version` refuses any of
those final seven versions; `--scheduler-group` safely resumes the group after
the first 31 have committed. A transaction advisory lock and bounded lock/statement
timeouts apply. Any failure exits nonzero and rolls the entire transaction
back. The runner never invokes `supabase db push` or migration repair.

The ledger format was inspected on the disposable Supabase PostgreSQL 17.11
image: `supabase_migrations.schema_migrations` has `version text PRIMARY KEY`,
`statements text[]`, and `name text`. Runtime assertions reject a different
schema. The runner registers the full **original** UTF-8 source file as the sole
`statements[1]` value; it does not register the derived body. Per-file checks
require the exact expected count and immediately preceding version, reject a
duplicate, and verify exact registered text before commit.

The local seven-case `test_atomic.py` uses a disposable PostgreSQL container and
the same SQL-construction function and `psql -1` transaction mode. It passes:
success, migration SQL failure, injected ledger insert failure, duplicate
version, unexpected baseline, grouped success and a later grouped ledger
failure. In the grouped failure test, even the first migration's SQL and ledger
row roll back. These tests establish the requested atomicity property for the
tested runner mechanism.

## Mandatory Production preflight before any future execution

The authorized operator must independently verify project ref
`zujkasvuxrleisbsnrxv`, current Production Vercel Authentication **All
Deployments** and public traffic denial, the exact 83-row ledger with latest
version `20261124130000`, its historical fingerprint and stored statement
texts, the required predecessor schema/functions/RLS/grants, no unexpected
Production-only divergence or concurrent migration, and absence of every PR54
version. Compare this manifest and all original file hashes with the immutable
clean candidate. Stop on any mismatch. The historical 83↔76 divergence must
remain outside the execution set; do not replay or repair it.

Only after separate exact Production authorization, run the first 31 versions
one at a time in manifest order, then run the final seven as the atomic scheduler
group. Check every committed result before proceeding. The runner's fixed
Production baseline is 83 / `20261124130000`; it expects counts 84 through 121.
The original scheduler migration remains disabled and has no cron job. The
38th migration installs the endpoint guard before the group commits. Scheduler
activation is outside this artifact and remains prohibited.
The local `--local-test` switch exists solely for disposable tests and must
never be used with a hosted database.

## Coverage limit

The complete 38-file sequence was **not executed** in the disposable container:
the image does not reproduce Aluna Production's 83-migration predecessor schema
and data. Inventing 83 ledger rows would not establish compatibility. Static
transformation and hash equivalence cover all 38 files; executable atomicity
tests cover the runner using synthetic local SQL. The live preflight and
per-file postchecks remain mandatory before an authorized Production cutover.
