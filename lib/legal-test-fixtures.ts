import type { LegalDocumentSlug } from '@/lib/legal';

export const legalTestFixtures: Record<LegalDocumentSlug, { version: string; body: string }> = {
  'privacy-policy': {
    version: 'PR54-TEST-PRIVACY-ONLY',
    body: `TEST-ONLY DOCUMENT — NOT APPROVED LEGAL CONTENT\n\nThis temporary sample checks document layout, version display, and the Privacy Policy links. It does not describe Aluna’s actual data practices or make legal claims. Replace it with the separately approved Privacy Policy before publication.`,
  },
  'terms-of-service': {
    version: 'PR54-TEST-TERMS-ONLY',
    body: `TEST-ONLY DOCUMENT — NOT APPROVED LEGAL CONTENT\n\nThis temporary sample checks document layout and version display. It does not create terms or obligations. Replace it with the separately approved Terms of Service before publication.`,
  },
  'community-guidelines': {
    version: 'PR54-TEST-GUIDELINES-ONLY',
    body: `TEST-ONLY DOCUMENT — NOT APPROVED LEGAL CONTENT\n\nThis temporary sample checks document layout and version display. It does not define community rules. Replace it with the separately approved Community Guidelines before publication.`,
  },
};

export function legalTestFixturesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'development' && !env.VERCEL && env.ALUNA_ENABLE_LEGAL_DRAFTS === '1';
}
