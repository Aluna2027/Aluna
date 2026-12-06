import Link from 'next/link';
import { isLegalDocumentSlug, legalDocuments } from '@/lib/legal';

export function LegalConsentFields({ documents }: { documents: { slug: string; version: string }[] }) {
  return <>
    {documents.map(({ slug, version }) => isLegalDocumentSlug(slug) && (
      <label key={slug} className="flex items-start gap-3 text-sm">
        <input type="checkbox" name={slug} value={version} required className="mt-1 accent-gold" />
        <span>I accept the <Link href={`/legal/${slug}?version=${encodeURIComponent(version)}`} target="_blank" className="text-gold">{legalDocuments[slug]} ({version})<span className="sr-only">, opens in a new tab</span></Link>.</span>
      </label>
    ))}
    <p className="text-sm"><Link href="/legal/privacy-policy" target="_blank" className="text-gold">Read the Privacy Policy<span className="sr-only">, opens in a new tab</span></Link>.</p>
  </>;
}
