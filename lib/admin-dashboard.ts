export const dashboardPageSize = 25;

export const dashboardStatuses = {
  new: 'New',
  under_review: 'Under review',
  completed: 'Completed',
  overdue: 'Overdue',
} as const;

export type DashboardStatus = keyof typeof dashboardStatuses;
export type SearchParams = Record<string, string | string[] | undefined>;
export type DashboardFilters = { status?: DashboardStatus; page?: string } & Record<string, string | undefined>;
export type DashboardCondition =
  | { column: string; op: 'eq' | 'lt' | 'gte'; value: string }
  | { column: string; op: 'in'; value: readonly string[] }
  | { column: string; op: 'is'; value: null };

export type StatusMapping = Record<Exclude<DashboardStatus, 'overdue'>, readonly string[]>;

export function dashboardStatusConditions(status: DashboardStatus | undefined, mapping: StatusMapping, now: string): DashboardCondition[] {
  if (!status) return [];
  if (status === 'overdue') return [
    { column: 'status', op: 'in', value: [...mapping.new, ...mapping.under_review] },
    { column: 'deadline_at', op: 'lt', value: now },
  ];
  return [{ column: 'status', op: 'in', value: mapping[status] }];
}

export function readDashboardFilters<const K extends string>(
  params: SearchParams,
  fields: Record<K, readonly [label: string, normalize: (value: string) => string | null]>,
) {
  const values: Partial<Record<K, string>> = {};
  const filters: Partial<Record<K, string>> = {};
  const errors: string[] = [];
  for (const name of Object.keys(fields) as K[]) {
    const raw = params[name];
    const [label, normalize] = fields[name];
    if (Array.isArray(raw)) {
      errors.push(`Enter one value for ${label}.`);
      continue;
    }
    const value = raw?.trim();
    if (!value) continue;
    const normalized = normalize(value);
    values[name] = normalized ?? value;
    if (normalized === null) errors.push(`Enter a valid ${label}.`);
    else filters[name] = normalized;
  }

  const pageInput = params.page;
  const page = typeof pageInput === 'string' && /^\d+$/.test(pageInput.trim()) ? Number(pageInput) : 1;
  const validPage = Number.isSafeInteger(page) && page >= 1 && page * dashboardPageSize <= 2_147_483_647;
  if (pageInput && (typeof pageInput !== 'string' || !/^\d+$/.test(pageInput.trim()) || !validPage)) {
    errors.push('Enter a valid page number.');
  }
  return { values, filters: { ...filters, page: validPage && page > 1 ? String(page) : undefined }, errors };
}

export function dashboardParams(filters: DashboardFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return params.toString();
}

export function dashboardHref(path: string, filters: DashboardFilters): string {
  const search = dashboardParams(filters);
  return search ? `${path}?${search}` : path;
}

export function withStatus(filters: DashboardFilters, status: DashboardStatus): DashboardFilters {
  return { ...filters, status: filters.status === status ? undefined : status, page: undefined };
}

export function normalizeChoice(choices: readonly string[]) {
  return (value: string) => choices.includes(value) ? value : null;
}

export const normalizeDashboardStatus = normalizeChoice(Object.keys(dashboardStatuses));

export function needsDashboardRedirect(params: SearchParams, filters: DashboardFilters, keys: readonly string[]) {
  return keys.some(key => params[key] !== filters[key]);
}

export function dossierHref(path: string, context: string | undefined, result?: string): string {
  const params = new URLSearchParams(result);
  if (context) params.set('context', context);
  return params.size ? `${path}?${params}` : path;
}

export function dashboardReturnHref(path: string, context: string | undefined): string {
  const params = new URLSearchParams(context);
  return params.size ? `${path}?${params}#requests` : `${path}#requests`;
}

type FilterQuery = {
  eq(column: string, value: string): unknown;
  in(column: string, value: readonly string[]): unknown;
  is(column: string, value: null): unknown;
  lt(column: string, value: string): unknown;
  gte(column: string, value: string): unknown;
};

export function applyDashboardConditions<T>(query: T, conditions: readonly DashboardCondition[]): T {
  // PostgREST filter methods append to the current query builder.
  const builder = query as FilterQuery;
  for (const condition of conditions) {
    switch (condition.op) {
      case 'eq': builder.eq(condition.column, condition.value); break;
      case 'in': builder.in(condition.column, condition.value); break;
      case 'is': builder.is(condition.column, condition.value); break;
      case 'lt': builder.lt(condition.column, condition.value); break;
      case 'gte': builder.gte(condition.column, condition.value); break;
    }
  }
  return query;
}

type CountResult = { error: unknown; count: number | null };
type ListResult<Row> = { error: unknown; data: Row[] | null };

export async function loadDashboard<Row>({
  conditions, status, mapping, now, facets, page, count, list,
}: {
  conditions: readonly DashboardCondition[];
  status: DashboardStatus | undefined;
  mapping: StatusMapping;
  now: string;
  facets: Record<string, DashboardCondition>;
  page: number;
  count: (conditions: readonly DashboardCondition[]) => PromiseLike<CountResult>;
  list: (conditions: readonly DashboardCondition[], start: number, end: number) => PromiseLike<ListResult<Row>>;
}) {
  const matching = [...conditions, ...dashboardStatusConditions(status, mapping, now)];
  const readCount = async (filters: readonly DashboardCondition[]) => {
    const result = await count(filters);
    return result.error ? null : result.count;
  };
  const totalPromise = readCount(matching);
  const statusesPromise = Promise.all((Object.keys(dashboardStatuses) as DashboardStatus[]).map(async key =>
    [key, await readCount([...conditions, ...dashboardStatusConditions(key, mapping, now)])] as const));
  const facetsPromise = Promise.all(Object.entries(facets).map(async ([key, condition]) =>
    [key, await readCount([...matching, condition])] as const));
  const start = (page - 1) * dashboardPageSize;
  const total = await totalPromise;
  const [statuses, facetCounts, result] = await Promise.all([
    statusesPromise,
    facetsPromise,
    total !== null && start < total ? list(matching, start, start + dashboardPageSize - 1) : null,
  ]);

  const statusCounts = new Map(statuses);
  const counts = new Map(facetCounts);
  const rows = result?.error || (result && !result.data) ? null : result?.data ?? [];
  const failed = total === null || rows === null || statuses.some(([, value]) => value === null) ||
    facetCounts.some(([, value]) => value === null);
  return { total, statusCounts, counts, rows, failed };
}
