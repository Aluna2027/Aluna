export const privacyRights = [
  ['access', 'Access your personal data'],
  ['correction', 'Correct your personal data'],
  ['erasure', 'Delete your personal data'],
  ['restriction', 'Restrict data processing'],
  ['objection', 'Object to data processing'],
  ['portability', 'Export your personal data'],
  ['consent', 'Manage your consent'],
  ['human_review', 'Request human review'],
] as const;

export const privacySupport = [
  ['support', 'Contact privacy support'],
  ['complaint', 'Submit a privacy complaint'],
  ['question', 'Ask a question about your data'],
  ['follow_up', 'Report an issue with a privacy request'],
] as const;

export const privacyExportScopes = [
  ['account', 'Account and profile'],
  ['content', 'Posts, comments and activity'],
  ['communities', 'Communities and missions'],
  ['fundraising', 'Fundraising and donations'],
  ['proofs', 'Contributions and Proofs'],
  ['legal', 'Legal and privacy history'],
] as const;

export const privacyRequestTypes = new Set<string>([
  ...privacyRights.map(([type]) => type),
  ...privacySupport.map(([type]) => type),
  'deletion',
]);

export function privacyRequestLabel(type: string) {
  return ([...privacyRights, ...privacySupport, ['deletion', 'Account deletion request']] as readonly (readonly string[])[])
    .find(([key]) => key === type)?.[1] ?? type;
}

export function normalizeExportScope(values: string[]) {
  const allowed = new Set<string>(privacyExportScopes.map(([key]) => key));
  return [...new Set(values)].filter((value) => allowed.has(value));
}

// PostgreSQL's one-calendar-month deadline clamps to the last day of a short month.
export function addCalendarMonths(date: Date, count: number) {
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1,
    date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return first;
}

export function responseDeadline(submittedAt: string, extensionMonths = 0) {
  return addCalendarMonths(new Date(submittedAt), 1 + extensionMonths);
}

export function validDeadlineExtension(submittedAt: string, currentMonths: number,
  requestedMonths: number, reason: string, now: Date) {
  return Number.isInteger(requestedMonths) && requestedMonths >= 1 && requestedMonths <= 2 &&
    requestedMonths > currentMonths && reason.trim().length >= 10 && reason.length <= 500 &&
    now.getTime() < responseDeadline(submittedAt).getTime();
}
