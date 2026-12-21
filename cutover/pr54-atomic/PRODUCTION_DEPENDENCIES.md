# PR54 Production static dependency review

This is a **static** review of the ordered 38-file sequence. Production's
83-entry migration list proves version order, not the current definitions,
grants, extensions, data shape or source-text fingerprint of its predecessor
schema. Consequently every row is **BLOCKED for execution until the live,
read-only Production preflight proves its prerequisites**. BLOCKED here does
not assert that a migration is defective. Earlier PR54 objects in the table
are supplied by preceding rows only if those rows commit and pass postchecks.

| Version | Main prerequisite or preceding PR54 migration | Status |
|---|---|---|
| 20261205090000 | Auth users/roles, public schema, legal document baseline | BLOCKED |
| 20261205091000 | Existing profiles/posts/comments and moderation actors | BLOCKED |
| 20261205092000 | 05091000 safety objects and moderation tables | BLOCKED |
| 20261205093000 | Auth users, Storage metadata, account lifecycle baseline | BLOCKED |
| 20261205094000 | 05091000–05093000 safety/account objects, existing RLS | BLOCKED |
| 20261205095000 | Existing private messages and Storage policies | BLOCKED |
| 20261205100000 | 05090000 legal tables, Auth onboarding | BLOCKED |
| 20261205101000 | 05093000 account lifecycle queue | BLOCKED |
| 20261205102000 | Existing private notifications/realtime publication | BLOCKED |
| 20261205103000 | Existing finance trigger and role permissions | BLOCKED |
| 20261205104000 | Existing posts/comments and safety functions | BLOCKED |
| 20261205105000 | Existing missions/fundraising/organization roles | BLOCKED |
| 20261214090000 | Existing users, privacy/account tables and grants | BLOCKED |
| 20261215090000 | 05091000–05092000 report/moderation behavior | BLOCKED |
| 20261215091000 | 14090000 privacy requests and messaging/notifications | BLOCKED |
| 20261215092000 | 05093000 account deletion and privacy requests | BLOCKED |
| 20261215093000 | 05092000 moderation and 15090000 reports | BLOCKED |
| 20261215094000 | 15093000 dossier/case tables | BLOCKED |
| 20261215095000 | 15091000 delivery and existing message triggers | BLOCKED |
| 20261215220000 | Privacy/dossier tables and existing role boundaries | BLOCKED |
| 20261215221000 | 15220000 retention administration and disclosure data | BLOCKED |
| 20261215222000 | 15220000 hold function and case locking | BLOCKED |
| 20261216090000 | 15220000–15222000 retention/hold objects | BLOCKED |
| 20261216091000 | 15091000 responses and 15221000 disclosure | BLOCKED |
| 20261216092000 | Existing proof evidence and Storage permissions | BLOCKED |
| 20261216093000 | Existing projects/organizations and stewardship roles | BLOCKED |
| 20261216094000 | 16092000 proof evidence and 16090000 disposition | BLOCKED |
| 20261217090000 | Existing personal-data sources and 1609xxxx privacy objects | BLOCKED |
| 20261217091000 | 16090000 disposition and 17090000 review | BLOCKED |
| 20261217092000 | 16091000 disclosure and existing private Storage | BLOCKED |
| 20261217100000 | 17092000 original disclosure and response delivery | BLOCKED |
| 20261218100000 | Vault schema, PostgreSQL roles; **pg_net needed only when invoked**; control remains disabled | BLOCKED |
| 20261218101000 | 18100000 request table; `net._http_response` needed when reconciler is invoked | BLOCKED |
| 20261218110000 | 05090000 legal documents/acceptance and approved text | BLOCKED |
| 20261218111000 | 05090000 legal documents/acceptance and approved text | BLOCKED |
| 20261218112000 | 05090000/05100000 legal gate and privacy acknowledgement | BLOCKED |
| 20261218113000 | 05090000 legal documents/acceptance and approved text | BLOCKED |
| 20261218114000 | 18100000 disabled control and enqueue function; Vault available; no pg_net needed at install | BLOCKED |

The ordered local disposable test installed 18100000, 18101000 and 18114000
with `pg_net` **absent**. All three SQL bodies completed. The scheduler remained
disabled; calling its final enqueue function returned null, and its installed
definition contained no Staging project ref. This proves install-time behavior
for those functions on the tested Supabase PostgreSQL 17.11 image. It does not
prove Production's predecessor schema or authorize activation.

In a second disposable check, a test Vault bearer and the Staging endpoint were
configured and the control was set enabled. The corrected enqueue function
raised `Retention scheduler endpoint is not configured for this Production
project` before attempting `net.http_post`; `pg_net` was still absent. This
proves the Staging URL is rejected at invocation in the tested local database.

Before a future Production run, verify the live project ref, 83-row ledger and
latest `20261124130000`, exact 83-row fingerprint/source text, predecessor
objects and grants for every row, missing 38 versions, no conflicting activity,
and Vercel All Deployments protection. Stop on any discrepancy. Apply only the
reviewed 38-file manifest, first 31 versions one atomic file at a time and the
final seven in one atomic scheduler group; expected ledger count is 121
afterward. The historical 83↔76 divergence is excluded from execution.

Do not install `pg_net` as part of this artifact. Separate approval and proof
of its installed extension/schema, `net.http_post`, response table, Production
Edge Function deployment, matching Vault URL and bearer secret, operator ID,
network reachability, and disabled-to-enabled change are required before any
retention scheduler activation. The existing Edge Function source is explicitly
Staging-bound and must not be deployed to Production as-is. Automatic retention
execution remains disabled for this release.
