import Link from 'next/link';
import { notFound } from 'next/navigation';
import { legalDocumentClient } from '@/lib/legal-server';
import { isLegalDocumentSlug, isLegalDocumentsTableUnavailable, legalDocuments, publicLegalVersion } from '@/lib/legal';
import { legalTestFixtures, legalTestFixturesEnabled } from '@/lib/legal-test-fixtures';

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
  const testFixture = legalTestFixturesEnabled() ? legalTestFixtures[document] : null;
  if (testFixture) {
    if (version && version !== testFixture.version) notFound();
    return (
      <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
        <Link href="/legal" className="text-gold">All legal documents</Link>
        <h1 className="text-4xl">{legalDocuments[document]}</h1>
        <p className="text-sm text-amber-300">Temporary test version</p>
        <div className="whitespace-pre-wrap break-words leading-relaxed">{testFixture.body}</div>
      </main>
    );
  }

  const client = legalDocumentClient();
  let query = client.from('aluna_legal_documents').select('version, body, published_at').eq('slug', document);
  query = version ? query.eq('version', version) : query.eq('is_current', true);
  const { data, error } = await query.maybeSingle();
  if (error && !isLegalDocumentsTableUnavailable(error)) throw new Error('Could not load the legal document.');
  if (version && !data) notFound();

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
      <Link href="/legal" className="text-gold">All legal documents</Link>
      <h1 className="text-4xl">{legalDocuments[document]}</h1>
      {data ? <>
        {publicLegalVersion(data.version) === 'Temporary test version' && <p role="status" className="rounded-xl border-2 border-amber-400 bg-amber-950 p-4 text-lg font-bold text-amber-100">
          TEMPORARY TEST DOCUMENT — STAGING ONLY — NOT LEGALLY EFFECTIVE.
        </p>}
        <p className="text-sm text-muted">Version {publicLegalVersion(data.version)} · Publication date: <time dateTime={data.published_at}>{new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(data.published_at))}</time></p>
        <div className="whitespace-pre-wrap break-words leading-relaxed">{data.body}</div>
      </> : <p>This document is awaiting publication.</p>}
    </main>
  );
}
