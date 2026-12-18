export type PrivacyDisclosureKind = 'access' | 'portability';

// The automatic file is a curated first pass, never a final decision about
// every record relating to the requester. A reviewer must resolve these
// categories without exposing another person's data by default.
export function supplementaryDisclosureReview(kind: PrivacyDisclosureKind): string[] {
  if (kind === 'portability') return [
    'Confirm the lawful basis and whether observed activity and eligible uploaded files qualify under Article 20.',
    'Separate information provided by the requester from third-party, security and confidential business information.',
  ];
  return [
    'Review received messages and shared conversations that contain personal data about the requester.',
    'Review moderation dossiers, reporter statements, internal assessments and inferred information concerning the requester.',
    'Review payment, verification, project and organization records for personal data about the requester, including indirect identifiers.',
    'Redact or separate third-party identities, business secrets and security credentials rather than excluding an entire mixed record.',
  ];
}
