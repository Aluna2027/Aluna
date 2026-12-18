export const personalDataCategories = [
  { id: 'account', title: 'Account & Profile', policies: 'B01, B02, B03', gap: 'Original profile files and provider registration metadata require separate review.' },
  { id: 'posts', title: 'Posts & Comments', policies: 'B04', gap: 'Review relevant untagged third-party content and original media separately.' },
  { id: 'messages', title: 'Messages', policies: 'B05', gap: 'Review the eligibility and ownership of original attachments separately.' },
  { id: 'mesh', title: 'Wi-Fi Mesh Projects', policies: 'B06', gap: 'Historical creation, activities and stewardship before recorded membership require individual association.' },
  { id: 'missions', title: 'SDG Missions', policies: 'B07', gap: 'Review related project updates and organization roles individually.' },
  { id: 'fundraising', title: 'Fundraising & Donations', policies: 'B08, B11, B12', gap: 'Provider-only transactions, unlinked bookings and third-party financial material require individual review.' },
  { id: 'proofs', title: 'Contributions & Proofs', policies: 'B09, B10', gap: 'Review precise location, linked evidence and original files separately under proof access controls.' },
  { id: 'legal', title: 'Legal & Privacy History', policies: 'B13, B14, B16, B21, B24', gap: 'Review contractual evidence, internal assessments and the Article 15 processing information separately.' },
  { id: 'moderation', title: 'Community Moderation', policies: 'B15, B18, B24', gap: 'Review restricted case narratives, reviewer history, and reports without an exact subject link separately.' },
  { id: 'organizations', title: 'Organization Memberships', policies: 'B01, B06–B08, B13', gap: 'Unredeemed invitations and other records without a durable subject link require individual review.' },
  { id: 'security', title: 'Security & Identity Verification', policies: 'B02, B17, B18, B19', gap: 'Provider access, fraud and security logs require individual review. Reusable secrets are excluded.' },
] as const;

export type ReviewRecord = { fields: Record<string, unknown>; version: string };
export type ReviewSource = {
  id: number;
  category: typeof personalDataCategories[number]['id'];
  label: string;
  classification: 'supplied' | 'observed' | 'mixed' | 'financial' | 'assessment';
  count: number | null;
  records: ReviewRecord[] | null;
};
export type ReviewResult = {
  kind?: 'access' | 'portability';
  identity: 'account' | 'historical_association' | 'dossier_only' | 'verification_required' | 'association_required' | 'unavailable';
  sources: ReviewSource[];
};
export const reviewOutcomes = {
  include: 'Include',
  redact: 'Include with redaction',
  defer: 'Requires additional review',
  outside: 'Outside applicable request scope',
  withhold: 'Withhold with documented lawful reason',
} as const;
export type ReviewDecision = {
  source: number; page: number; position: number; version: string;
  outcome: keyof typeof reviewOutcomes; omit: string[]; reason: string;
  basis: 'consent' | 'contract' | '';
};

export const reviewPageSize = 25;
export const reviewDraftLimit = 100;
export const classificationLabels: Record<ReviewSource['classification'], string> = {
  supplied: 'Requester-provided candidate',
  observed: 'Observed activity candidate',
  mixed: 'Mixed record · review third-party fields',
  financial: 'Financial record · individual review',
  assessment: 'Internal or third-party assessment',
};

// Candidate projections for Article 20. Inclusion also requires the reviewer's
// recorded assessment of automated processing, legal basis and third-party rights.
const portabilityFields: Record<number, readonly string[]> = {
  1: ['email','phone'],
  2: ['display_name','first_name','last_name','date_of_birth','gender','bio','location_text','website','skills','interests'],
  3: ['body','visibility','media_type','created_at','updated_at'],
  4: ['body','created_at','edited_at'],
  5: ['body','visibility','scheduled_for','media_type','created_at'],
  6: ['created_at','vote'],
  7: ['created_at'],
  13: ['joined_at'],
  14: ['title','overview','location_text','goal','roles_summary','starts_on','ends_on','created_at'],
  15: ['participation_kind','joined_at'],
  16: ['title','story','goal_amount','currency_code','created_at'],
  17: ['title','story','goal_amount','kind','created_at'],
  18: ['joined_at'],
  22: ['title','description','contribution_type','contributed_on','quantity','quantity_unit','created_at'],
  25: ['slug','version','accepted_at'],
  26: ['slug','version','acknowledged_at'],
  31: ['created_at'],
  33: ['redeemed_at'],
};
export function isPortabilityField(source: number, field: string) {
  return portabilityFields[source]?.includes(field) ?? (source === 11 && ['body','media_type','created_at'].includes(field));
}
