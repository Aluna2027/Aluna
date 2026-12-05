import Link from 'next/link';
import { notFound } from 'next/navigation';
import { legalDocumentClient } from '@/lib/legal-server';
import { isLegalDocumentSlug, legalDocuments } from '@/lib/legal';

export default async function LegalDocument({
  params,
  searchParams,
}: {
  params: Promise<{ document: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { document } = await params;
  if (!isLegalDocumentSlug(document)) notFound();

  const { version } = await searchParams;
  const client = legalDocumentClient();
  let query = client.from('aluna_legal_documents').select('version, body, published_at').eq('slug', document);
  query = version ? query.eq('version', version) : query.eq('is_current', true);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error('Could not load the legal document.');
  if (version && !data) notFound();

  const showFixture = process.env.NODE_ENV === 'development' && !process.env.VERCEL
    && process.env.ALUNA_ENABLE_LEGAL_DRAFTS === '1';

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
      <Link href="/legal" className="text-gold">All legal documents</Link>
      <h1 className="text-4xl">{legalDocuments[document]}</h1>
      {data ? <>
        <p className="text-sm text-muted">Version {data.version} · Published <time dateTime={data.published_at}>{data.published_at.slice(0, 10)}</time></p>
        <div className="whitespace-pre-wrap break-words leading-relaxed">{data.body}</div>
      </> : showFixture ? (
        <p>Development fixture. Approved document text will appear here after publication.</p>
      ) : <p>This document is awaiting publication.</p>}
      {document === 'privacy-policy' && <nav aria-label="Personal data options" className="flex flex-wrap gap-4 text-gold">
        <Link href="/delete-account">Delete your Aluna account</Link>
        <Link href="/legal/privacy-rights">Exercise your privacy rights</Link>
      </nav>}
    </main>
  );
}
