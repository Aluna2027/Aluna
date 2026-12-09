export const legalDocuments = {
  'privacy-policy': 'Privacy Policy',
  'terms-of-service': 'Terms of Service',
  'community-guidelines': 'Community Guidelines',
} as const;

export type LegalDocumentSlug = keyof typeof legalDocuments;

export const acceptanceDocuments = ['terms-of-service', 'community-guidelines'] as const;

export function signupLegalSelectionValid(
  form: FormData,
  documents: { slug: string; version: string }[],
  privacyVersion: string | null,
) {
  return documents.every(({ slug, version }) => form.get(slug) === version)
    && (!privacyVersion || form.get('privacy-policy-acknowledgement') === privacyVersion);
}

export function isLegalDocumentSlug(slug: string): slug is LegalDocumentSlug {
  return Object.hasOwn(legalDocuments, slug);
}

export function isLegalDocumentsTableUnavailable(error: { code?: string; message?: string } | null): boolean {
  if (!error?.message?.includes('aluna_legal_documents')) return false;
  return error.code === 'PGRST205' || error.code === '42P01';
}
