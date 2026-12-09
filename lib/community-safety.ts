export const reportCategories = {
  harassment: 'Harassment or bullying',
  hate: 'Hate or discrimination',
  threats: 'Threats or violence',
  spam: 'Spam or fraud',
  'personal-information': 'Exposure of personal information',
  other: 'Other',
} as const;

export const reportStatuses = {
  pending: 'Pending',
  under_review: 'Under review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
} as const;

export const moderationActions = {
  under_review: 'Mark under review',
  resolved: 'Resolve',
  dismissed: 'Dismiss',
  hide: 'Hide content',
  restore: 'Restore content',
} as const;

export const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const reportKinds = ['user', 'post', 'comment'] as const;
export type ReportKind = typeof reportKinds[number];

export function isReportKind(kind: string): kind is ReportKind {
  return reportKinds.some((value) => value === kind);
}

export function reportPath(kind: ReportKind, id: string) {
  return `/report/${kind}/${id}`;
}
