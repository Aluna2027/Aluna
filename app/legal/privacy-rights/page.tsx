import Link from 'next/link';

export default function PrivacyRights() {
  const contact = process.env.ALUNA_PRIVACY_CONTACT_EMAIL;
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
    <Link href="/legal/privacy-policy" className="text-gold">Privacy Policy</Link>
    <h1 className="text-4xl">Exercise your privacy rights</h1>
    <p>Open Account Settings for your request history, or use the public form without signing in or accepting new terms.</p>
    <Link href="/privacy/request" className="inline-block text-gold">Submit a privacy request</Link>
    {contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && (
      <p>For a request about your personal data, email <a className="text-gold" href={`mailto:${contact}`}>{contact}</a>.</p>
    )}
  </main>;
}
