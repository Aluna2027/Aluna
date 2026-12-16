import { amsterdamDayStart, amsterdamNextDayStart } from './amsterdam-time.ts';
import { normalizePrivacyEmail, privacyIdPattern, privacyRights, privacySupport } from './privacy.ts';
import {
  type DashboardCondition, type DashboardFilters, type DashboardStatus, type SearchParams, type StatusMapping,
  normalizeChoice, normalizeDashboardStatus, readDashboardFilters,
} from './admin-dashboard.ts';

export const privacyDashboardSections = [
  { key: 'privacy_rights', title: 'Privacy Rights', types: privacyRights },
  { key: 'privacy_support', title: 'Privacy Support', types: privacySupport },
  { key: 'portability', title: 'Data Portability', types: [['portability', 'Request data export']] },
  { key: 'deletion', title: 'Account Deletion', types: [['deletion', 'Account deletion request']] },
] satisfies { key: string; title: string; types: ReadonlyArray<readonly [string, string]> }[];

export const privacyDashboardTypes = privacyDashboardSections.flatMap(({ types }) => [...types]);
export const privacyVerificationStates = ['pending', 'authenticated', 'email_verified', 'manual_pending', 'manual_verified', 'failed'];

export const privacyDashboardStatuses = {
  new: ['new'],
  under_review: ['under_review', 'awaiting_verification', 'prepared'],
  completed: ['completed', 'denied'],
} satisfies StatusMapping;

const categories = privacyDashboardSections.map(({ key }) => key);
const types = privacyDashboardTypes.map(([key]) => key);
const normalizeId = (value: string) => privacyIdPattern.test(value) ? value.toLowerCase() : null;

const fields = {
  user: ['user ID', normalizeId],
  email: ['email address', normalizePrivacyEmail],
  category: ['category', normalizeChoice(categories)],
  type: ['request type', normalizeChoice(types)],
  status: ['processing status', normalizeDashboardStatus],
  verification: ['identity verification state', normalizeChoice(privacyVerificationStates)],
  assigned: ['assigned administrator', (value: string) => ['me', 'unassigned'].includes(value) ? value : normalizeId(value)],
  from: ['from date', (value: string) => amsterdamDayStart(value) ? value : null],
  to: ['to date', (value: string) => amsterdamNextDayStart(value) ? value : null],
} as const;

export const privacyFilterKeys = [...Object.keys(fields), 'page'];

export function privacyTypeCategory(type: string | undefined) {
  return privacyDashboardSections.find(section => section.types.some(([key]) => key === type))?.key;
}

export function withPrivacyCategory(filters: DashboardFilters, category: string): DashboardFilters {
  return {
    ...filters, category: category || undefined, page: undefined,
    type: !category || privacyTypeCategory(filters.type) === category ? filters.type : undefined,
  };
}

export function withPrivacyType(filters: DashboardFilters, type: string): DashboardFilters {
  return {
    ...filters, type: type || undefined, page: undefined,
    category: !type || privacyTypeCategory(type) === filters.category ? filters.category : undefined,
  };
}

export function readPrivacyDashboard(params: SearchParams, userId: string, adminIds?: ReadonlySet<string>) {
  const { values, filters: parsed, errors } = readDashboardFilters(params, fields);
  const { user, email, assigned, from, to, verification } = parsed;
  if (assigned && assigned !== 'me' && assigned !== 'unassigned' && !adminIds?.has(assigned)) {
    errors.push(adminIds ? 'Choose an existing administrator.' : 'The assigned administrator could not be verified.');
  }
  if (from && to && from > to) errors.push('From date must be on or before To date.');
  // A GET form without JavaScript gives precedence to the selected category.
  const filters: DashboardFilters = { ...parsed, status: parsed.status as DashboardStatus | undefined };
  if (filters.category && filters.type && privacyTypeCategory(filters.type) !== filters.category) {
    filters.type = undefined;
    values.type = undefined;
  }

  const conditions: DashboardCondition[] = [];
  if (user) conditions.push({ column: 'user_id', op: 'eq', value: user });
  if (email) conditions.push({ column: 'requester_email', op: 'eq', value: email });
  const selectedCategory = privacyDashboardSections.find(({ key }) => key === filters.category);
  if (selectedCategory) conditions.push({ column: 'request_type', op: 'in', value: selectedCategory.types.map(([key]) => key) });
  if (filters.type) conditions.push({ column: 'request_type', op: 'eq', value: filters.type });
  if (verification) conditions.push({ column: 'verification_status', op: 'eq', value: verification });
  if (assigned === 'unassigned') conditions.push({ column: 'assigned_admin', op: 'is', value: null });
  else if (assigned) conditions.push({ column: 'assigned_admin', op: 'eq', value: assigned === 'me' ? userId : assigned });
  if (from) conditions.push({ column: 'submitted_at', op: 'gte', value: amsterdamDayStart(from)! });
  if (to) conditions.push({ column: 'submitted_at', op: 'lt', value: amsterdamNextDayStart(to)! });

  return { values, filters, errors, conditions };
}

export const privacyFacets: Record<string, DashboardCondition> = Object.fromEntries(
  privacyDashboardTypes.map(([type]) => [type, { column: 'request_type', op: 'eq', value: type }]),
);
