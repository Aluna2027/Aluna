import { privacyRights, privacySupport } from './privacy';

export const privacyDashboardSections: { title: string; types: ReadonlyArray<readonly [string, string]> }[] = [
  { title: 'Privacy Rights', types: privacyRights },
  { title: 'Privacy Support', types: privacySupport },
  { title: 'Data Portability', types: [['portability', 'Request data export']] },
  { title: 'Account Deletion', types: [['deletion', 'Account deletion request']] },
];

export const privacyDashboardTypes = privacyDashboardSections.flatMap(section => section.types);

export type PrivacyOverview = 'new' | 'under_review' | 'completed' | 'overdue';
export function privacyOverviewMatches(status: string, deadline: string, now: Date, filter: PrivacyOverview) {
  if (filter === 'overdue') return !['completed', 'denied'].includes(status) && new Date(deadline) < now;
  if (filter === 'completed') return status === 'completed' || status === 'denied';
  if (filter === 'under_review') return ['under_review', 'awaiting_verification', 'prepared'].includes(status);
  return status === 'new';
}
