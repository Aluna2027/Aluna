export function PrivacyDisclosureDownloadForm({ action, password = false, reviewedRecords = false }: { action: string; password?: boolean; reviewedRecords?: boolean }) {
  const input = 'mt-2 w-full rounded-lg border border-line bg-input p-2';
  return <form method="post" action={action} className="space-y-3 rounded-xl border border-line p-4">
    <label className="block">{reviewedRecords ? 'Reviewed records download code' : 'Original file download code'}
      <input name="code" required minLength={64} maxLength={64} autoComplete="off" spellCheck={false} className={input}/>
    </label>
    {password && <label className="block">Current password
      <input type="password" name="password" required maxLength={128} autoComplete="current-password" className={input}/>
    </label>}
    <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">{reviewedRecords ? 'Download reviewed records' : 'Download reviewed original'}</button>
  </form>;
}
