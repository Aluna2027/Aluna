import { reportCategories } from './community-safety.ts';
import { type DashboardCondition, type DashboardFilters, type DashboardStatus, type SearchParams, type StatusMapping,
  normalizeChoice, normalizeDashboardStatus, readDashboardFilters } from './admin-dashboard.ts';

export const moderationDashboardStatuses = {
  new: ['pending'],
  under_review: ['under_review'],
  completed: ['resolved', 'dismissed'],
} satisfies StatusMapping;

const fields = {
  status: ['processing status', normalizeDashboardStatus],
  category: ['category', normalizeChoice(Object.keys(reportCategories))],
} as const;

export const moderationFilterKeys = [...Object.keys(fields), 'page'];

export function readModerationDashboard(params: SearchParams) {
  const { values, filters: parsed, errors } = readDashboardFilters(params, fields);
  const filters: DashboardFilters = { ...parsed, status: parsed.status as DashboardStatus | undefined };
  const conditions: DashboardCondition[] = filters.category ? [{ column: 'category', op: 'eq', value: filters.category }] : [];
  return { values, filters, errors, conditions };
}

export const moderationFacets: Record<string, DashboardCondition> = Object.fromEntries(
  Object.keys(reportCategories).map(category => [category, { column: 'category', op: 'eq', value: category }]),
);
