import Link from 'next/link';
import { Card } from '@/components/ui';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { iconColors } from '@/lib/icon-colors';
import { retryAccountMediaCleanup } from '@/app/(app)/aluna-admin/data-retention/actions';

export type MediaQueueRow = {
  account_id: string; pending_objects: number; last_attempt_at: string | null;
  retry_count: number; retry_at: string | null; processing: boolean | null;
  failed_objects: number; protected_objects: number; review_objects: number; failure_category: string | null;
};

export function RetentionMediaCleanup({ rows, total, status, page, pageSize, href, filter, filterHref }: {
  rows: MediaQueueRow[] | null; total: number | null; status?: string; page: number; pageSize: number;
  href: (page: number) => string; filter?: string; filterHref: (filter: string) => string;
}) {
  return <section id="media-cleanup">
    <Card title="Failed Operations & Media Cleanup" iconColor={iconColors.profile}>
      {status && <p role="status">{status === 'complete' ? 'Media cleanup completed.' : 'Media remains queued or needs individual review.'}</p>}
      <nav aria-label="Media queue filters" className="my-3 flex flex-wrap gap-3">
        {[['', 'All queued'], ['failed', 'Deletion failures'], ['review', 'Requires review']].map(([key, title]) =>
          <Link prefetch={false} key={key} href={filterHref(key)} aria-current={(filter ?? '') === key ? 'page' : undefined}
            className={(filter ?? '') === key ? 'text-gold' : 'text-muted'}>{title}</Link>)}
      </nav>
      {!rows ? <p role="alert">Media queue details await the operations migration or are temporarily unavailable.</p> :
        rows.length === 0 ? <p>No media cleanup records on this page.</p> : <ul className="space-y-3">
          {rows.map(row => <li key={row.account_id} className="space-y-2 rounded-lg border border-line p-3 text-sm">
            <p className="break-all">{row.account_id} · {row.pending_objects} queued objects</p>
            <p>{row.processing ? 'Processing' : Number(row.review_objects) > 0 ? 'Requires review' : Number(row.failed_objects) > 0 ? 'Retry pending' : 'Queued'}</p>
            {row.last_attempt_at && <p>Last attempted · {amsterdamTime(row.last_attempt_at)} · Highest retry count {row.retry_count}</p>}
            {row.failure_category && <p>Recorded outcomes · {row.failure_category.replaceAll('_', ' ')}</p>}
            {row.retry_at && <p>Eligible for next retry · {amsterdamTime(row.retry_at)}</p>}
            {!row.processing && <form action={retryAccountMediaCleanup.bind(null, row.account_id)}>
              <button className="rounded-lg border border-gold px-3 py-2 text-gold">Retry cleanup</button>
            </form>}
          </li>)}
        </ul>}
      {total !== null && <nav aria-label="Media cleanup pages" className="mt-3 flex gap-4 text-gold">
        {page > 1 && <Link prefetch={false} href={href(page - 1)}>Previous</Link>}
        <span className="text-muted">{total} accounts · Page {page}</span>
        {page * pageSize < total && <Link prefetch={false} href={href(page + 1)}>Next</Link>}
      </nav>}
    </Card>
  </section>;
}
