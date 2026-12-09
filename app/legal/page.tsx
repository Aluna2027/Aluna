import Link from 'next/link';
import { legalDocuments } from '@/lib/legal';

export default function LegalIndex() {
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
    <h1 className="text-4xl">Legal and privacy</h1>
    <ul className="space-y-3">
      {Object.entries(legalDocuments).map(([slug, title]) => (
        <li key={slug}><Link href={`/legal/${slug}`} className="text-gold">{title}</Link></li>
      ))}
      <li><Link href="/legal/privacy-rights" className="text-gold">Exercise your privacy rights</Link></li>
    </ul>
  </main>;
}
