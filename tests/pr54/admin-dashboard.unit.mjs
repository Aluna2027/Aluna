import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardHref, dashboardParams, dashboardReturnHref, dossierHref, loadDashboard, withStatus } from '../../lib/admin-dashboard.ts';
import { moderationDashboardStatuses, moderationFacets, readModerationDashboard } from '../../lib/moderation-dashboard.ts';
import {
  privacyDashboardSections, privacyDashboardStatuses, privacyFacets, readPrivacyDashboard, withPrivacyCategory, withPrivacyType,
} from '../../lib/privacy-dashboard.ts';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const admin = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const readPrivacy = input => readPrivacyDashboard(input, user, new Set([admin]));
const privacyPath = '/aluna-admin/privacy';

test('privacy validates and applies every field, including Amsterdam date boundaries', () => {
  const { filters, conditions, errors } = readPrivacy({
    user: user.toUpperCase(), email: '  DASHBOARD@example.test ', category: 'privacy_rights',
    type: 'access', status: 'new', verification: 'authenticated', assigned: admin.toUpperCase(),
    from: '2026-03-29', to: '2026-10-25',
  });
  assert.deepEqual(errors, []);
  assert.equal(filters.email, 'dashboard@example.test');
  assert.equal(filters.status, 'new');
  assert.deepEqual(conditions, [
    { column: 'user_id', op: 'eq', value: user },
    { column: 'requester_email', op: 'eq', value: 'dashboard@example.test' },
    { column: 'request_type', op: 'in', value: privacyDashboardSections[0].types.map(([key]) => key) },
    { column: 'request_type', op: 'eq', value: 'access' },
    { column: 'verification_status', op: 'eq', value: 'authenticated' },
    { column: 'assigned_admin', op: 'eq', value: admin },
    { column: 'submitted_at', op: 'gte', value: '2026-03-28T23:00:00.000Z' },
    { column: 'submitted_at', op: 'lt', value: '2026-10-25T23:00:00.000Z' },
  ]);
  assert.deepEqual(readPrivacy({ assigned: 'me' }).conditions, [{ column: 'assigned_admin', op: 'eq', value: user }]);
  assert.deepEqual(readPrivacy({ assigned: 'unassigned' }).conditions, [{ column: 'assigned_admin', op: 'is', value: null }]);
});

test('both dashboards reject invalid filters and ambiguous pagination', () => {
  for (const [key, value] of Object.entries({
    user: 'not-an-id', email: 'bad email', category: '__proto__', type: 'unknown',
    status: 'resolved', verification: 'unknown', assigned: user, from: '2026-02-29',
    to: '2026-40-01', page: '2junk',
  })) assert.equal(readPrivacy({ [key]: value }).errors.length, 1, key);
  assert.equal(readPrivacy({ email: ['one@example.test', 'two@example.test'] }).errors.length, 1);
  assert.equal(readPrivacy({ from: '2026-10-25', to: '2026-03-29' }).errors.length, 1);
  assert.equal(readModerationDashboard({ category: 'constructor', status: 'pending', page: '9999999999999' }).errors.length, 3);
});

test('navigation retains compatible filters, resets page on changes, and safely returns from dossiers', () => {
  const { filters } = readPrivacy({ category: 'privacy_rights', type: 'access', status: 'new', page: '2', assigned: 'me' });
  assert.equal(dashboardParams(withStatus(filters, 'new')), 'category=privacy_rights&type=access&assigned=me');
  assert.equal(withStatus(filters, 'overdue').status, 'overdue');
  assert.equal(withStatus(filters, 'overdue').page, undefined);
  assert.equal(withPrivacyCategory(filters, 'privacy_rights').type, 'access');
  assert.equal(withPrivacyCategory(filters, 'privacy_support').type, undefined);
  assert.equal(withPrivacyType(filters, 'correction').category, 'privacy_rights');
  assert.equal(withPrivacyType(filters, 'complaint').category, undefined);
  assert.equal(withPrivacyType(filters, 'complaint').assigned, 'me');
  assert.equal(readPrivacy({ category: 'privacy_rights', type: 'complaint' }).filters.type, undefined);
  assert.equal(dashboardHref(privacyPath, {}), privacyPath);
  const dossier = new URL(dossierHref(privacyPath + '/case', dashboardParams(filters), 'status=saved'), 'https://example.test');
  assert.equal(dossier.searchParams.get('status'), 'saved');
  assert.equal(dashboardReturnHref(privacyPath, dossier.searchParams.get('context')), dashboardHref(privacyPath, filters) + '#requests');
  assert.ok(dashboardReturnHref(privacyPath, '//elsewhere.test').startsWith(privacyPath + '?'));
});

const now = '2026-12-16T12:00:00.000Z';
const sample = { conditions: [], status: undefined, mapping: moderationDashboardStatuses, now, facets: {}, page: 1 };

test('counts and lists use one filter set, with per-card status overrides and a shared overdue date', async () => {
  for (const [read, mapping, facets, scope] of [
    [input => readPrivacy(input), privacyDashboardStatuses, privacyFacets, { email: 'dashboard@example.test' }],
    [readModerationDashboard, moderationDashboardStatuses, moderationFacets, { category: 'spam' }],
  ]) {
    const { filters, conditions } = read({ ...scope, status: 'new' });
    const queried = [];
    let listConditions;
    const result = await loadDashboard({
      ...sample, conditions, mapping, facets, status: filters.status,
      count: async predicates => { queried.push(predicates); return { count: 40, error: null }; },
      list: async (predicates, start, end) => {
        listConditions = predicates;
        assert.deepEqual([start, end], [0, 24]);
        return { data: [1], error: null };
      },
    });
    assert.equal(result.failed, false);
    assert.deepEqual(queried[0], listConditions);
    assert.deepEqual(queried[1].at(-1).value, mapping.new);
    assert.deepEqual(queried[2].at(-1).value, mapping.under_review);
    assert.deepEqual(queried[3].at(-1).value, mapping.completed);
    assert.deepEqual(queried[4].slice(conditions.length), [
      { column: 'status', op: 'in', value: [...mapping.new, ...mapping.under_review] },
      { column: 'deadline_at', op: 'lt', value: now },
    ]);
    for (const [index, condition] of Object.values(facets).entries()) {
      assert.deepEqual(queried[index + 5], [...listConditions, condition]);
    }
    assert.equal(result.counts.size, Object.keys(facets).length);
  }
  assert.equal(Object.keys(privacyFacets).length, 13);
  assert.equal(Object.keys(moderationFacets).length, 6);
});

test('query errors, no matches, and a past-end page are distinct', async () => {
  const noList = async () => assert.fail('Out-of-range or unknown total must not request a list');
  const count = total => async () => ({ count: total, error: null });
  const zero = await loadDashboard({ ...sample, count: count(0), list: noList });
  assert.deepEqual([zero.total, zero.rows, zero.failed], [0, [], false]);
  const pastEnd = await loadDashboard({ ...sample, page: 2, count: count(25), list: noList });
  assert.deepEqual([pastEnd.total, pastEnd.rows, pastEnd.failed], [25, [], false]);
  const badCount = await loadDashboard({ ...sample, count: async () => ({ count: 0, error: {} }), list: noList });
  assert.deepEqual([badCount.total, badCount.rows, badCount.failed], [null, [], true]);
  const badList = await loadDashboard({
    ...sample, page: 2, count: count(26), list: async (_filters, start, end) => {
      assert.deepEqual([start, end], [25, 49]);
      return { data: null, error: {} };
    },
  });
  assert.deepEqual([badList.total, badList.rows, badList.failed], [26, null, true]);
});
