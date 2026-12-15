# PR54 dossier migration package — pending Staging approval

Target: Supabase Staging `djqeobultuhpknunqgyc` only. Production is excluded. Read-only Staging migration listing showed 96 registrations ending in `20261214090000_pr54_privacy_requests`. None of the five versions below was registered. The first three files were previously committed but unapplied; the first two have been refined before approval. The fourth and fifth are new forward-only migrations. No historical or applied SQL was edited.

| Order | Version and file | SHA-256 | Purpose |
|---|---|---|---|
| 1 | `20261215090000_pr54_allow_intentional_reports.sql` | `8af3a9dcaa409b2726583cf9e87708353cc301d1ba84dcfa15bf5be7a1ddf205` | Allow intentional repeated reports; deduplicate exact retries with a client submission UUID and return a report reference. |
| 2 | `20261215091000_pr54_privacy_response_delivery.sql` | `b727ecfa63c8b48cda0eac38faa2d2f1c380bbef38c5c414e34ae5ab32f1dadd` | Persist privacy response and extension history; deliver actual response text from the official actor, with independent message and notification markers and deletion cleanup. |
| 3 | `20261215092000_pr54_deletion_audit.sql` | `64d434d1dcc06c342a64aa30dec0a085ee65c84d3fe8900e670787e5eac0dbcd` | Preserve an unlinked, minimal deletion completion audit. |
| 4 | `20261215093000_pr54_moderation_dossier.sql` | `cbf494c7dae344cc27752ab45ad1869d8157a5d542e9c51a9edb26b7fdc64f4d` | Add moderation assignment, notes, deadlines, response and extension history, official sender, and idempotent delivery functions. |
| 5 | `20261215094000_pr54_moderation_deadline_policy.sql` | `a81b7f3cf709d306dcb5c3448abb58a73158e11699a24f0ffb10442ea4b61891` | **Proposed policy requiring owner approval:** seven calendar days for ordinary reports; 24 hours for threats or violence. Backfill unresolved report deadlines. This is an internal triage target, not a statutory compliance assertion. |

Each migration has its own `begin`/`commit`; execute and register one version at a time under the established Staging migration procedure. Verify target, commit, file checksums and ledger before the first write. Confirm no competing migration or material concurrent write, use the accepted proportional Staging safeguards, and stop on any mismatch. Register each file atomically with its application. Expected ledger progression from the verified baseline: 96 → 97 → 98 → 99 → 100 → 101. Reconfirm the live baseline immediately before execution and preserve all historical registrations. No historical replay, db push, repair, Production access or merge.

The disposable local SQL suite applies all five files and tests report retry deduplication, separate intentional reports, official message delivery, long response splitting, notification idempotency, extension finalization and account deletion scrubbing. This is local evidence only. Hosted technical and security acceptance remains pending until separately approved Staging execution.
