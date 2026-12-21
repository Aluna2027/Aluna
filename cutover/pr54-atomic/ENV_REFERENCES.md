# PR54 Production environment-reference inventory

Read before any Production SQL. This inventory covers the 37 original PR54
migrations, their derived copies, the new correction, PR54 Edge Function and
the relevant application helpers. It does not treat public legal-document
links or generic external-service URLs as database project bindings.

| Location | Reference | Interpretation |
|---|---|---|
| `supabase/migrations/20261218100000_pr54_retention_scheduler.sql` | `https://djqeobultuhpknunqgyc.supabase.co/functions/v1/aluna-retention-worker` | Hardcoded Staging endpoint in enqueue function; original remains immutable. |
| `cutover/pr54-atomic/derived/20261218100000_pr54_retention_scheduler.sql` | Same Staging endpoint | Derived historical body retains substantive SQL; unsafe to activate before forward correction. |
| `supabase/migrations/20261218100000_pr54_retention_scheduler.sql` and derived copy | `PR54 Staging scheduler control` table comment | Staging-specific wording; forward correction updates the comment. |
| `supabase/functions/aluna-retention-worker/index.ts` | `STAGING_SUPABASE_URL = 'https://djqeobultuhpknunqgyc.supabase.co'` | Explicit Staging-only runtime guard. Exclude this Edge Function from Production deployment; a separate reviewed Production variant is required before activation. |
| `supabase/migrations/20261218114000_pr54_retention_worker_endpoint_guard.sql` and derived copy | `https://zujkasvuxrleisbsnrxv.supabase.co/functions/v1/aluna-retention-worker` | Production allowlist for a separately configured Vault endpoint; missing/wrong URL fails closed. |
| `cutover/pr54-atomic/run.py` and `README.md` | `db.zujkasvuxrleisbsnrxv.supabase.co` | Required direct Production database target check. |
| `lib/auth/signup-confirmation.ts` | PR54 Preview Vercel URL | Used only when `VERCEL_ENV=preview` **and** the exact PR54 branch matches. Production uses `ALUNA_SITE_URL`. |
| `lib/privacy-email.ts` | PR54 Preview Vercel URL | Used only when `VERCEL_ENV=preview`. Production uses `siteOrigin()`. |

No literal credential or bearer token was found in the 37 original SQL files.
The scheduler reads a bearer secret from Vault under
`aluna_retention_cron_secret`; its corrected function also reads a URL from
Vault under `aluna_retention_worker_url`. Neither value is committed to Git.
The worker expects its matching `ALUNA_RETENTION_CRON_SECRET` and a configured
`ALUNA_RETENTION_OPERATOR_ID`, and its execution flag defaults inactive.

The old Staging URL is present in historical source and its byte-preserving
derived copy. The correction does not conceal that. The Production runner
executes `20261218100000` through `20261218114000` in one transaction. Other
sessions cannot see the Staging-bound function before the forward correction
replaces it, and failure rolls the entire group back. The postcheck requires
**zero Staging references in the effective committed Production enqueue
function**, with the scheduler control still disabled. The Staging-only Edge
Function must remain excluded from Production deployment.
