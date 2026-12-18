export const legalDocuments = {
  'privacy-policy': 'Privacy Policy',
  'terms-of-service': 'Terms of Service',
  'community-guidelines': 'Community Guidelines',
} as const;

export type LegalDocumentSlug = keyof typeof legalDocuments;

export const acceptanceDocuments = ['terms-of-service', 'community-guidelines'] as const;

// Database version keys remain exact for links and acknowledgements. Only a
// published numeric version is suitable as a public version label.
export function publicLegalVersion(version: string): string {
  return /^\d+\.\d+(?:\.\d+)?$/.test(version) ? version : 'Temporary test version';
}

export function isLegalDocumentSlug(slug: string): slug is LegalDocumentSlug {
  return Object.hasOwn(legalDocuments, slug);
}

export function isLegalDocumentsTableUnavailable(error: { code?: string; message?: string } | null): boolean {
  if (!error?.message?.includes('aluna_legal_documents')) return false;
  return error.code === 'PGRST205' || error.code === '42P01';
}
