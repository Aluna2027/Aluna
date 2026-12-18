import Link from 'next/link';
import { isLegalDocumentSlug, legalDocuments, publicLegalVersion } from '@/lib/legal';

export function LegalConsentFields({ documents, privacyVersion }: {
  documents: { slug: string; version: string }[];
  privacyVersion?: string | null;
}) {
  return <>
    {documents.filter(({ slug }) => slug !== 'privacy-policy').map(({ slug, version }) => isLegalDocumentSlug(slug) && (
      <label key={slug} className="flex items-start gap-3 text-sm">
        <input type="checkbox" name={slug} value={version} required className="mt-1 accent-gold" />
        <span>I accept the <Link href={`/legal/${slug}?version=${encodeURIComponent(version)}`} target="_blank" className="text-gold">{legalDocuments[slug]} ({publicLegalVersion(version)})<span className="sr-only">, opens in a new tab</span></Link>.</span>
      </label>
    ))}
    {privacyVersion && <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name="privacy-policy-acknowledgement" value={privacyVersion} required className="mt-1 accent-gold" />
      <span>I acknowledge the <Link href="/legal/privacy-policy" target="_blank" className="text-gold">Privacy Policy ({publicLegalVersion(privacyVersion)})<span className="sr-only">, opens in a new tab</span></Link>. This acknowledgement is not consent to data processing.</span>
    </label>}
    {!privacyVersion && <p className="text-sm"><Link href="/legal/privacy-policy" target="_blank" className="text-gold">Read the Privacy Policy<span className="sr-only">, opens in a new tab</span></Link>.</p>}
  </>;
}
