export const legalDocuments = {
  'privacy-policy': 'Privacy Policy',
  'terms-of-service': 'Terms of Service',
  'community-guidelines': 'Community Guidelines',
} as const;

export type LegalDocumentSlug = keyof typeof legalDocuments;

export const acceptanceDocuments = ['terms-of-service', 'community-guidelines'] as const;

export function isLegalDocumentSlug(slug: string): slug is LegalDocumentSlug {
  return Object.hasOwn(legalDocuments, slug);
}
