import Link from 'next/link';
import { Card } from '@/components/ui';
import {
  type DashboardFilters, type DashboardStatus, dashboardHref, dashboardPageSize, dashboardStatuses, withStatus,
} from '@/lib/admin-dashboard';

export function AdminReturnLink() {
  return <Link href="/aluna-admin" className="inline-block text-sm text-gold">← Aluna Admin</Link>;
}

export function DashboardStatusCards({ path, filters, counts, compact = false, disabled = false }: {
  path: string;
  filters: DashboardFilters;
  counts?: ReadonlyMap<DashboardStatus, number | null>;
  compact?: boolean;
  disabled?: boolean;
}) {
  return <nav aria-label="Status filters" className={`grid sm:grid-cols-2 lg:grid-cols-4 ${compact ? 'gap-3' : 'gap-4'}`}>
    {(Object.keys(dashboardStatuses) as DashboardStatus[]).map(status => {
      const label = dashboardStatuses[status];
      const selected = filters.status === status;
      const count = counts?.get(status);
      const className = `border-2 ${selected ? 'border-gold' : 'border-line'} ${compact ? 'rounded-lg p-3' : 'rounded-3xl'}`;
      const content = compact
        ? <span className={selected ? 'text-gold' : undefined}>{label} · {count ?? '—'}</span>
        : <Card title={label} className="h-full"><p className="metric-number text-3xl text-gold">{count ?? '—'}</p></Card>;
      if (disabled) return <div key={status} className={className}>{content}</div>;
      return <Link key={status} href={dashboardHref(path, withStatus(filters, status))}
        prefetch={false} aria-current={selected ? 'true' : undefined}
        className={`${className} focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold`}>
        {content}
      </Link>;
    })}
  </nav>;
}

export function DashboardResults({ path, filters, page, total, noun }: {
  path: string;
  filters: DashboardFilters;
  page: number;
  total: number | null;
  noun: 'requests' | 'reports';
}) {
  return <>
    <p className="mt-3 text-sm">{total === null ? `Matching ${noun} count unavailable` : `${total} matching ${noun}`} · page {page}</p>
    <nav aria-label={noun === 'requests' ? 'Request pages' : 'Report pages'} className="mt-4 flex gap-4 text-gold">
      {page > 1 && <Link prefetch={false} href={dashboardHref(path, { ...filters, page: page > 2 ? String(page - 1) : undefined }) + '#requests'}>Previous</Link>}
      {total !== null && page * dashboardPageSize < total && <Link prefetch={false} href={dashboardHref(path, { ...filters, page: String(page + 1) }) + '#requests'}>Next</Link>}
    </nav>
  </>;
}

export function DashboardFilterErrors({ errors }: { errors: readonly string[] }) {
  return <ul role="alert" className="list-inside list-disc text-red-300">
    {errors.map(error => <li key={error}>{error}</li>)}
  </ul>;
}
