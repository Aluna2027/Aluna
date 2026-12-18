# PR54 Article 15 / Article 20 field map

Internal review aid for the existing Privacy Dashboard. It is not a blanket legal determination. Article 15 asks whether data relates to the requester; Article 20 additionally requires data provided by the person (including qualifying observed activity), automated processing, and the applicable consent/contract basis. The `buildPrivacyExport` file is a first pass. A Super Admin records supplementary scope, redaction, basis and delivery in the existing dossier after identity verification. An entire mixed record is not withheld merely because one field needs protection.

| Source and representative fields | Article 15 review | Article 20 candidate | Current self-service coverage and safeguard |
|---|---|---|---|
| `auth.users` email, creation, account state | Yes, subject to security redaction | Supplied registration fields may qualify | Email/creation included; credentials, tokens and security metadata excluded |
| `profiles` name, bio, location, birth date, avatar | Yes | Fields supplied by requester may qualify | Curated profile included; avatar bytes need eligible owner-file review |
| `posts`, `comments`, `scheduled_posts` body, timestamps, media | Yes, including others' posts about the requester on review | Requester-authored content may qualify | Authored posts/comments included; scheduled and third-party authored content need review; owner media links must be obtainable |
| `reactions`, `follows`, relationships and activity | Yes | Observed activity may qualify if basis/conditions established | Reactions/follows in access file; portability eligibility unverified |
| `direct_messages`, `conversations`, message media | Sent and received material about requester may qualify | Requester-provided text may qualify; mixed parties need separation | Sent only in first pass; received/shared content requires redaction and secure supplementary disclosure |
| `notifications` | Evaluate relation to requester | Generally fact-specific | Not included automatically; avoid exposing other parties unnecessarily |
| `mesh_community_members`, `missions`, participation and updates | Yes, including linked assessments | Provided/observed data may qualify if conditions met | Membership/created mission subset included; other project and third-party records need review |
| `fundraising_campaigns`, `fundraisers`, updates/comments | Yes | Requester-provided story or participation may qualify | Created campaigns/fundraisers included; team and third-party material reviewed separately |
| `donation_checkouts`, `fundraiser_donations`, `donation_refunds`, Stripe refs | Yes where about requester; financial integrity remains protected | Supplied transaction fields may qualify if contract/consent conditions met | Checkout subset included; booked/refunded/provider records need individual review and secret/third-party redaction |
| `contributions`, `proofs`, `proof_verification_events` | Yes, including inferred level, reviewer assessment and relevant observations | Requester-provided contribution/proof fields may qualify; reviewer inferences generally require Article 15 review | Contribution/proof subset included; assessment history, coordinates, evidence files and third-party reviewers require review |
| `aluna_privacy_requests`, responses and events | Yes, including internal assessment where lawful | Requester-submitted details may qualify if Article 20 conditions met | Request subset included; response/event history and third-party notes need reviewed disclosure |
| `aluna_community_reports`, events and dossier | Reports about requester and inferred assessments may qualify | Reporter-submitted material may qualify if conditions met | Not in automatic file; reporter identity, other parties and safety information require proportional redaction |
| `aluna_legal_acceptances`, `aluna_legal_acknowledgements` | Yes | Requester actions may qualify if conditions met | Legal acknowledgements included |
| `organization_members`, claims, invitations and access audit | Yes where requester identifiable | Submitted/observed fields require basis review | Not complete in automatic file; business secrets and representative identities protected |
| Auth, access, security and fraud logs across providers | Personal data may qualify, subject to lawful restrictions | Usually not a simple portability set | Provider inventory and field-level review required; never export credentials or reusable sessions |

For every omitted/redacted field, record the concrete reason, affected source reference, extent of redaction, applicable right, and response channel. `aluna_privacy_disclosure_decisions` stores this metadata only, not a second copy of the source data. The candidate adds a reviewed text attachment for Article 15 and reviewed structured JSON for Article 20 for a manually verified person without an active account. The attachment is one existing dossier response and is generated on download without creating a Storage object. Admin records the scope, redaction and basis before offering the exact response. The recipient uses fresh mailbox proof on the existing status route and submits a separate 15-minute code. Code issuance, a processor accepting the notification, and a server release are distinct events. SQL and desktop/mobile tests used synthetic data. Hosted delivery and arbitrary binary attachments remain open. Requests remain subject to the one-calendar-month deadline and justified extension process.

## Review decisions for supplementary data

| Data class | Article 15 | Article 20 | Existing evidence and decision |
|---|---|---|---|
| Supplied profile and submission fields | Give personal data and processing information where applicable | Include supplied fields when processing is automated on consent or contract | Source-bound curated export plus reviewed manual supplements; do not extend eligibility to every retained field |
| Credentials, tokens and security secrets | Describe relevant processing where appropriate while protecting reusable secrets and third-party security | Exclude credentials and internal security records | No secret is included in curated or supplementary attachments |
| Mixed conversations, reports and notes | Extract personal data about the requester, then document specific third-party or reporter redactions | Generally limit to supplied fields and eligible observed activity | No automated dump of another person's message, reporter identity or confidential assessment |
| Inferred scores, review rationale and fraud signals | Assess requester relation, necessity and applicable restrictions individually | Exclude inferred or derived assessments as such | Proof review details are restricted at the database boundary; review and release qualifying records directly |
| Payments and legal acceptance | Review personal fields, processing context and lawful exceptions; redact provider secrets and unrelated parties | Review supplied checkout and observed actions against applicable basis; booking and refund audit fields are not automatically portable | Fiscal classification remains separate from the rights assessment |
| Owner files | Include an eligible personal-data copy in an intelligible format | Evaluate supplied originals against Article 20 conditions and rights of others | Member access uses existing authorized media routes. External binary delivery remains to be verified and implemented where qualifying. |
| Exceptional refusal or fee | Article 12(5) requires demonstrable manifest unfoundedness/excessiveness. Article 15(3) further-copy fees must reflect administrative costs. Communicate reasons and remedies as applicable. | Article 12(5) applies individually. Article 15(3) does not apply to a portability request. | Structured dossier fields record the decision and amount. Use the existing official response for notices. |


## Dossier Personal Data Review — exact candidate projection

The review starts at a verified access or portability dossier. The service-only overview uses exact counts per source, with separate 25-row deterministic pages. Counts refer to source records, so separate source records for the same underlying activity can each count once. Unavailable sources have no count. The SQL catalog is the authoritative predicate and ordering definition. In the table, `$1` is the established Auth user, `$2` their personal actor, and `$3` the exact current request. A manually verified external person without a durable association can review the current request, its delivered responses and its identity events only. An administrator may establish a documented association to an earlier authenticated dossier. Mailbox proof alone cannot expand source access.

Article 15 examines all relevant personal data, with individual redaction for mixed records and processing context. Processing purposes, recipients, retention criteria, rights, sources, automated decisions and international-transfer safeguards belong in the legal response where applicable. Article 20 uses a separate field allowlist in `lib/personal-data-review.ts`, together with the administrator's assessment of automated consent/contract processing. Assessments and mixed records outside that candidate mapping remain for individual scope decisions. B20, B22 and B23 apply across categories to recoverability, credentials and export lifecycle. Reusable secrets and financial security fields are excluded from all projections.

### Account & Profile (B01, B02, B03)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Auth account · `auth.users r` | `r.id=$1` | `r.id, r.email, r.phone, r.created_at, r.confirmed_at` | Supplied |
| Profile · `public.profiles r` | `r.id=$1` | `r.id, r.display_name, r.first_name, r.last_name, r.date_of_birth, r.gender, r.bio, r.location_text, r.website, r.skills, r.interests, r.created_at, r.updated_at` | Supplied |

### Posts & Comments (B04)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Authored posts · `public.posts r` | `r.actor_id=$2` | `r.id, r.body, r.visibility, r.media_type, r.created_at, r.updated_at` | Supplied |
| Authored comments · `public.comments r` | `r.actor_id=$2` | `r.id, r.post_id, r.body, r.created_at, r.edited_at` | Supplied |
| Scheduled posts · `public.scheduled_posts r` | `r.actor_id=$2` | `r.id, r.body, r.visibility, r.scheduled_for, r.status, r.media_type, r.created_at, r.updated_at` | Supplied |
| Reactions · `public.reactions r` | `r.actor_id=$2` | `r.post_id, r.created_at, r.vote` | Observed |
| Following · `public.follows r` | `r.follower_actor_id=$2` | `r.followed_actor_id, r.created_at` | Observed |
| Other authors: post mentions · `public.posts r` | `r.actor_id<>$2 and exists (select 1 from public.post_mentions m where m.actor_id=$2 and m.post_id=r.id)` | `r.id, r.body, r.created_at, r.updated_at` | Mixed |
| Other authors: comment mentions · `public.comments r` | `r.actor_id<>$2 and exists (select 1 from public.comment_mentions m where m.actor_id=$2 and m.comment_id=r.id)` | `r.id, r.post_id, r.body, r.created_at, r.edited_at` | Mixed |

### Messages (B05)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Conversations · `public.conversations r` | `(r.actor_a=$2 or r.actor_b=$2)` | `r.id, r.created_at` | Mixed |
| Sent messages · `public.direct_messages r join public.conversations c on c.id=r.conversation_id` | `r.sender_actor_id=$2 and (c.actor_a=$2 or c.actor_b=$2)` | `r.id, r.conversation_id, r.body, r.media_type, r.created_at` | Supplied |
| Received messages · `public.direct_messages r join public.conversations c on c.id=r.conversation_id` | `r.sender_actor_id<>$2 and (c.actor_a=$2 or c.actor_b=$2)` | `r.id, r.conversation_id, r.body, r.media_type, r.created_at` | Mixed |

### Wi-Fi Mesh Projects (B06)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Mesh memberships and stewardship · `public.mesh_community_members r` | `r.actor_id=$2` | `r.community_id, r.member_role, r.joined_at` | Observed |

### SDG Missions (B07)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Created missions · `public.missions r` | `r.created_by_actor_id=$2` | `r.id, r.title, r.overview, r.location_text, r.goal, r.roles_summary, r.starts_on, r.ends_on, r.created_at, r.updated_at` | Supplied |
| Mission participation · `public.mission_participations r` | `r.actor_id=$2` | `r.mission_id, r.participation_kind, r.joined_at` | Observed |

### Fundraising & Donations (B08, B11, B12)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Created campaigns · `public.fundraising_campaigns r` | `r.actor_id=$2` | `r.id, r.title, r.story, r.goal_amount, r.currency_code, r.created_at, r.updated_at` | Supplied |
| Created fundraisers · `public.fundraisers r` | `r.actor_id=$2` | `r.id, r.title, r.story, r.goal_amount, r.kind, r.created_at, r.updated_at` | Supplied |
| Fundraiser teams · `public.fundraiser_team_members r` | `r.actor_id=$2` | `r.fundraiser_id, r.joined_at` | Observed |
| Donation checkouts · `public.donation_checkouts r` | `r.donor_user_id=$1` | `r.id, r.campaign_id, r.fundraiser_id, r.amount_minor, r.currency_code, r.frequency, r.donation_kind, r.donor_kind, r.company_name, r.donor_name, r.donor_email, r.anonymous, r.status, r.created_at, r.updated_at` | Financial |
| Booked donations · `public.fundraiser_donations r join public.donation_checkouts c on c.id=r.checkout_id` | `c.donor_user_id=$1` | `r.id, r.campaign_id, r.fundraiser_id, r.amount, r.currency_code, r.confirmed_at, r.created_at, r.refunded_amount` | Financial |
| Donation refunds · `public.donation_refunds r join public.fundraiser_donations d on d.id=r.donation_id join public.donation_checkouts c on c.id=d.checkout_id` | `c.donor_user_id=$1` | `r.donation_id, r.amount, r.status, r.updated_at` | Financial |

### Contributions & Proofs (B09, B10)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Contributions · `public.contributions r` | `r.actor_id=$2` | `r.id, r.title, r.description, r.contribution_type, r.contributed_on, r.quantity, r.quantity_unit, r.created_at` | Supplied |
| Proofs · `public.proofs r` | `r.actor_id=$2` | `r.id, r.evidence_type, r.evidence_description, r.result_text, r.occurred_on, r.verification_level, r.created_at, r.evidence_redacted_at` | Mixed |
| Proof verification history · `public.proof_verification_events r join public.proofs p on p.id=r.proof_id` | `p.actor_id=$2` | `r.id, r.proof_id, r.previous_level, r.new_level, r.method, r.reason, r.recorded_at` | Assessment |
| Contribution attachment index · `public.pr43_contribution_files r join public.contributions c on c.id=r.contribution_id` | `c.actor_id=$2 and split_part(r.storage_path,'/',1)=$1::text` | `r.id, r.contribution_id, r.content_type, r.uploaded_at` | Mixed |

### Legal & Privacy History (B13, B14, B16, B21, B24)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Legal acceptances · `public.aluna_legal_acceptances r` | `r.user_id=$1` | `r.slug, r.version, r.accepted_at` | Observed |
| Privacy acknowledgements · `public.aluna_legal_acknowledgements r` | `r.user_id=$1` | `r.slug, r.version, r.acknowledged_at` | Observed |
| Privacy requests · `public.aluna_privacy_requests r` | `r.user_id=$1 or r.id=$3` | `r.id, r.request_type, r.details, r.export_scope, r.status, r.verification_status, r.submitted_at, r.deadline_at, r.completed_at` | Mixed |
| Privacy responses · `public.aluna_privacy_responses r join public.aluna_privacy_requests q on q.id=r.request_id` | `(q.user_id=$1 or q.id=$3) and r.delivery_status='delivered'` | `r.id, r.request_id, r.kind, r.body, r.created_at, r.delivered_at` | Assessment |

### Community Moderation (B15, B18, B24)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Submitted moderation reports · `public.aluna_community_reports r` | `r.reporter_id=$1` | `r.id, r.target_kind, r.category, r.explanation, r.status, r.created_at` | Mixed |
| Reports concerning the requester · `public.aluna_community_reports r` | `r.target_profile_id=$1 and r.reporter_id is distinct from $1` | `r.id, r.target_kind, r.category, r.status, r.created_at` | Assessment |

### Organization Memberships (B01, B06–B08, B13)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Organization memberships · `public.organization_members r` | `r.profile_id=$1` | `r.organization_id, r.member_role, r.created_at` | Observed |
| Organization claims · `public.organization_claim_requests r` | `r.requester_id=$1` | `r.id, r.organization_id, r.domain, r.status, r.created_at, r.decided_at` | Mixed |
| Redeemed invitations · `public.organization_invitations r` | `r.redeemed_by=$1` | `r.id, r.organization_id, r.redeemed_at, r.created_at` | Observed |
| Organization access history · `public.organization_access_audit r` | `r.subject_id=$1 or r.actor_id=$1` | `r.id, r.organization_id, r.action, r.occurred_at` | Assessment |

### Security & Identity Verification (B02, B17, B18, B19)

| Source | Subject predicate | Selected fields | Review class |
|---|---|---|---|
| Auth activity · `auth.users r` | `r.id=$1` | `r.id, r.last_sign_in_at, r.invited_at, r.email_confirmed_at, r.phone_confirmed_at, r.banned_until` | Assessment |
| Privacy identity events · `public.aluna_privacy_request_events r join public.aluna_privacy_requests q on q.id=r.request_id` | `(q.user_id=$1 or q.id=$3) and r.event_type in ('manual_verified','verification_rejected','email_verified','verification_failed')` | `r.id, r.request_id, r.event_type, r.occurred_at` | Assessment |


The preview records an explicit decision for each selected row, displays field omissions and reasons, and rechecks the dossier, row version and projected values. Preview drafts live in the current browser session. An administrator may separately authorize a verified selection and record its scope, third-party rights assessment and legal basis. The recipient receives only selected approved fields in JSON. The issued grant stores a bounded selector, a fingerprint and a 15-minute one-time credential digest. It rebuilds the exact projection at redemption and rejects changed sources and identity associations. For an active account, fresh password verification can change the last sign-in timestamp, so exclude that field from this delivery flow. The existing active-account JSON/CSV and external text/JSON release paths remain available according to their existing conditions.

Eligible originals from requester-owned authored posts, sent messages and submitted contribution attachments use separate case-bound, reviewed one-time authorization. Issuance pins the source row and private Storage object version and ETag. Active account retrieval requires fresh password and applicable MFA. External retrieval requires an individually established historical association and newly mailbox-bound status proof. The code can be revoked or reissued. The server serves an attachment without exposing a bucket URL or storing an export copy. Issuance, provider acceptance, consumption, and server release appear separately in the dossier. Receipt requires independent evidence.

The catalog flags remaining sources for individual review. These include untagged third-party narratives, organization claims/invitations without an exact subject, unlinked bookings and Stripe-only records, provider Auth/fraud/security exports, historic project activity, restricted moderation assessments, sensitive proof coordinates, externally hosted evidence, and originals with uncertain ownership or inseparable third-party material. Resolve those before treating the individual response as complete.
