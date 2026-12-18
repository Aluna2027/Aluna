import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Build with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:43693 and a disposable key before running.
const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://127.0.0.1:43692';
const api = 'http://127.0.0.1:43693';
const privacy = '/aluna-admin/privacy';
const moderation = '/aluna-admin/moderation';
const admin = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const member = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const email = 'dashboard@example.test';
const serviceKey = 'dashboard-local-service';
const anonKey = 'dashboard-local-anon';
const expired = '2000-01-01T00:00:00.000Z';
const future = '2099-01-01T00:00:00.000Z';
const submitted = '2026-03-28T23:00:00.000Z';
const id = number => `${String(number).padStart(8, '0')}-0000-4000-8000-000000000000`;

const request = (number, request_type, status, deadline_at = future, overrides = {}) => ({
  id: id(number), user_id: member, request_type, status, deadline_at, assigned_admin: admin,
  requester_email: email, verification_status: 'authenticated', submitted_at: submitted, ...overrides,
});
const report = (number, category, status, deadline_at = future) => ({
  id: id(number), category, status, deadline_at, created_at: submitted, target_kind: 'user',
  target_id: member, target_profile_id: member, reporter_id: member, internal_notes: '',
});
const profiles = [admin, member].map((id, index) => ({
  id, first_name: index ? 'Ordinary' : 'Synthetic', last_name: 'Administrator',
  display_name: index ? 'Ordinary user' : 'Short display name',
  aluna_role: 'builder', onboarded_at: submitted,
}));

const records = {
  profiles,
  aluna_super_admins: [{ profile_id: admin }],
  aluna_privacy_requests: [
    ...Array.from({ length: 27 }, (_, i) => request(i + 1, 'access', 'new', i < 2 ? expired : future)),
    request(28, 'complaint', 'awaiting_verification', expired, { assigned_admin: null }),
    request(29, 'portability', 'prepared', future, { assigned_admin: null }),
    request(30, 'erasure', 'under_review'),
    request(31, 'deletion', 'completed', expired),
    request(32, 'complaint', 'denied', expired),
    request(33, 'support', 'completed', future, { requester_email: 'other@example.test', submitted_at: '2026-03-28T22:59:59.999Z' }),
  ],
  aluna_community_reports: [
    ...Array.from({ length: 27 }, (_, i) => report(i + 51, 'spam', 'pending', i === 0 ? expired : future)),
    report(78, 'threats', 'under_review', expired),
    report(79, 'spam', 'dismissed', expired),
    report(80, 'hate', 'resolved', expired),
  ],
  aluna_moderation_policy: [{ singleton: true, treatment_days: 7 }],
};

const privateTables = new Set(['aluna_privacy_requests', 'aluna_community_reports']);
let privateReads = 0;
let listFailure = false;
function json(res, body) {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}
function queryMatches(row, key, filter) {
  const split = filter.indexOf('.');
  const op = filter.slice(0, split);
  const value = filter.slice(split + 1);
  switch (op) {
    case 'eq': return String(row[key]) === value;
    case 'in': return value.slice(1, -1).split(',').includes(row[key]);
    case 'lt': return row[key] != null && row[key] < value;
    case 'gte': return row[key] != null && row[key] >= value;
    case 'is': return value === 'null' && row[key] == null;
    default: throw new Error(`Unhandled filter: ${key} ${op}`);
  }
}

// The only data source is this loopback Auth/PostgREST fixture.
const mock = createServer((req, res) => {
  const url = new URL(req.url, api);
  const token = req.headers.authorization?.slice(7);
  const actor = token === 'admin-fixture' ? admin : token === 'member-fixture' ? member : null;
  if (url.pathname === '/auth/v1/user') {
    if (!actor) res.statusCode = 401;
    return json(res, actor ? { id: actor, email: 'account@example.test', app_metadata: {}, user_metadata: {} } : {});
  }
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    if (url.pathname.endsWith('/is_aluna_super_admin')) return json(res, actor === admin);
    if (url.pathname.endsWith('/aluna_has_pending_legal_acceptance')) return json(res, false);
    return json(res, []);
  }
  const table = url.pathname.split('/').at(-1);
  const params = url.searchParams;
  if (privateTables.has(table)) {
    privateReads++;
    if (token !== serviceKey) {
      res.statusCode = 403;
      return json(res, { message: 'Fixture service authorization required' });
    }
  }
  if ((table === 'aluna_privacy_requests' && req.method === 'HEAD' &&
      params.get('requester_email') === 'eq.error@example.test' && params.has('request_type')) ||
      (table === 'aluna_community_reports' && req.method === 'GET' && params.has('offset') && listFailure)) {
    res.statusCode = 500;
    return json(res, { message: 'Synthetic query failure' });
  }
  if (req.method === 'PATCH' && table === 'aluna_community_reports') {
    res.statusCode = 204;
    return res.end();
  }
  const modifiers = new Set(['select', 'order', 'limit', 'offset']);
  const filters = [...params.entries()].filter(([key]) => !modifiers.has(key));
  const result = (records[table] ?? []).filter(row => filters.every(([key, filter]) => queryMatches(row, key, filter)));
  const ordering = (params.get('order') ?? '').split(',').filter(Boolean).map(value => value.split('.'));
  if (ordering.length) result.sort((left, right) => {
    for (const [key, direction] of ordering) {
      const cmp = String(left[key]).localeCompare(String(right[key]));
      if (cmp) return direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
  const start = Number(params.get('offset') ?? 0);
  const rows = result.slice(start, start + Number(params.get('limit') ?? result.length));
  res.setHeader('content-range', rows.length ? `${start}-${start + rows.length - 1}/${result.length}` : `*/${result.length}`);
  return json(res, req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
});

async function session(browser, actor, mobile = false) {
  const context = await browser.newContext(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : {});
  if (actor) await context.addCookies([{
    name: 'sb-127-auth-token', url: origin,
    value: 'base64-' + Buffer.from(JSON.stringify({
      access_token: `${actor}-fixture`, refresh_token: 'fixture-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id: actor === 'admin' ? admin : member },
    })).toString('base64url'),
  }]);
  return context;
}

function statusLink(page, label) {
  return page.getByRole('navigation', { name: 'Status filters' }).getByRole('link', { name: new RegExp(`^${label}(?: ·)? `) });
}
async function statusCounts(page, counts) {
  for (const [label, count] of Object.entries(counts)) {
    await statusLink(page, label).filter({ hasText: new RegExp(`^${label}\\s*(?:·\\s*)?${count}$`) }).waitFor();
  }
}
async function result(page, count, noun, pageNumber = 1) {
  await page.getByText(`${count} matching ${noun} · page ${pageNumber}`, { exact: true }).waitFor();
}
async function fitMobile(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
}

mock.listen(Number(new URL(api).port), '127.0.0.1');
await once(mock, 'listening');
const next = spawn(process.execPath, [
  'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', new URL(origin).port,
], {
  env: {
    ...process.env, NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey, ALUNA_SITE_URL: origin, VERCEL_ENV: '',
  },
  stdio: 'inherit',
});
let browser;
try {
  for (let attempt = 0;; attempt++) {
    if (next.exitCode !== null || attempt === 60) throw new Error('Production test server did not start');
    const ready = await fetch(origin).catch(() => null);
    if (ready?.ok) break;
    await delay(500);
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
  const guest = await session(browser);
  const ordinary = await session(browser, 'member');
  for (const route of [privacy, moderation, `${privacy}/${id(1)}`, `${moderation}/${id(51)}`]) {
    const anonymous = await guest.request.get(origin + route, { maxRedirects: 0 });
    assert.match(anonymous.headers().location ?? await anonymous.text(), /\/login/);
    const denied = await ordinary.request.get(origin + route, { maxRedirects: 0 });
    assert.match(denied.headers().location ?? await denied.text(), /\/organizations/);
  }
  assert.equal(privateReads, 0, 'authorization runs before any private dashboard or dossier query');

  const desktop = await session(browser, 'admin');
  const page = await desktop.newPage();
  await page.goto(origin + privacy);
  await result(page, 33, 'requests');
  assert.equal(await page.getByRole('link', { name: '← Aluna Admin', exact: true }).getAttribute('href'), '/aluna-admin');
  assert.equal(await page.locator('#requests details').count(), 13);
  await page.getByLabel('Email address').fill(email.toUpperCase());
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await result(page, 32, 'requests');
  assert.equal(new URL(page.url()).search, `?email=${encodeURIComponent(email)}`);
  await statusCounts(page, { New: 27, 'Under review': 3, Completed: 2, Overdue: 3 });

  for (const [label, key, count] of [
    ['New', 'new', 27], ['Under review', 'under_review', 3], ['Completed', 'completed', 2], ['Overdue', 'overdue', 3],
  ]) {
    await statusLink(page, label).click();
    await result(page, count, 'requests');
    await statusLink(page, label).and(page.locator('[aria-current="true"]')).waitFor();
    assert.match(await statusLink(page, label).getAttribute('class'), /\bborder-gold\b/);
    assert.equal(await page.getByLabel('Processing status').inputValue(), key);
    assert.equal(new URL(page.url()).searchParams.get('email'), email);
    await statusCounts(page, { New: 27, 'Under review': 3, Completed: 2, Overdue: 3 });
  }
  await statusLink(page, 'Overdue').click();
  await result(page, 32, 'requests');
  assert.equal(await page.getByLabel('Processing status').inputValue(), '');

  await page.getByLabel('User ID').fill(member);
  await page.getByLabel('Category', { exact: true }).selectOption('privacy_rights');
  await page.getByLabel('Request type').selectOption('access');
  await page.getByLabel('Processing status').selectOption('new');
  await page.getByLabel('Identity verification').selectOption('authenticated');
  await page.getByLabel('Assigned administrator').selectOption({ label: 'Synthetic Administrator' });
  await page.getByLabel('From date').fill('2026-03-29');
  await page.getByLabel('To date').fill('2026-03-29');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await result(page, 27, 'requests');
  assert.equal(await statusLink(page, 'New').getAttribute('aria-current'), 'true');
  await statusCounts(page, { New: 27, 'Under review': 0, Completed: 0, Overdue: 2 });
  await page.getByRole('heading', { name: 'Privacy Rights', exact: true }).locator('..').getByText('27 matching requests', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Privacy Support', exact: true }).locator('..').getByText('0 matching requests', { exact: true }).waitFor();
  await page.getByText('Access your personal data · 27', { exact: true }).waitFor();
  await page.getByText('Submit a privacy complaint · 0', { exact: true }).waitFor();
  const requestLinks = page.locator('#requests details a[href^="/aluna-admin/privacy/"]');
  const firstPage = await requestLinks.evaluateAll(links => links.map(link => new URL(link.href).pathname));
  assert.equal(firstPage.length, 25);
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await result(page, 27, 'requests', 2);
  const lastPage = await requestLinks.evaluateAll(links => links.map(link => new URL(link.href).pathname));
  assert.equal(lastPage.length, 2);
  assert.equal(new Set([...firstPage, ...lastPage]).size, 27);
  const search = new URL(page.url()).search;
  await requestLinks.first().click();
  await page.getByRole('heading', { name: 'Request dossier' }).waitFor();
  await page.getByRole('link', { name: '← Privacy Dashboard', exact: true }).click();
  await result(page, 27, 'requests', 2);
  assert.equal(new URL(page.url()).search, search);
  await page.getByRole('link', { name: 'View all requests →', exact: true }).click();
  await result(page, 27, 'requests');
  assert.equal(new URL(page.url()).searchParams.get('assigned'), admin);
  await page.goBack();
  await result(page, 27, 'requests', 2);
  await page.goForward();
  await result(page, 27, 'requests');
  await page.reload();
  await result(page, 27, 'requests');
  await page.getByRole('link', { name: 'View Privacy Support requests →' }).click();
  await result(page, 0, 'requests');
  assert.equal(new URL(page.url()).searchParams.get('type'), null);
  assert.equal(new URL(page.url()).searchParams.get('assigned'), admin);
  await page.getByRole('link', { name: 'Reset filters', exact: true }).click();
  await result(page, 33, 'requests');
  assert.equal(new URL(page.url()).search, '');
  for (const label of ['User ID', 'Email address', 'Category', 'Request type', 'Processing status',
    'Identity verification', 'Assigned administrator', 'From date', 'To date']) {
    assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), '');
  }
  const reads = privateReads;
  await page.getByLabel('User ID').fill('invalid');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await page.getByRole('alert').getByText('Enter a valid user ID.').waitFor();
  assert.equal(privateReads, reads);
  await page.goto(origin + privacy + '?email=error%40example.test');
  await page.getByRole('alert').getByText('Some privacy requests or counts could not be loaded.').waitFor();
  await page.getByText('Access your personal data · —', { exact: true }).waitFor();
  await page.goto(origin + privacy + '?page=99');
  await result(page, 33, 'requests', 99);
  await page.getByText('No requests on this page.', { exact: true }).waitFor();

  const mobile = await session(browser, 'admin', true);
  const reportPage = await mobile.newPage();
  await reportPage.goto(origin + moderation);
  await result(reportPage, 30, 'reports');
  await fitMobile(reportPage);
  assert.equal(await reportPage.getByRole('link', { name: '← Aluna Admin', exact: true }).getAttribute('href'), '/aluna-admin');
  await statusCounts(reportPage, { New: 27, 'Under review': 1, Completed: 2, Overdue: 2 });
  for (const [label, count] of [['Under review', 1], ['Completed', 2], ['Overdue', 2], ['New', 27]]) {
    await statusLink(reportPage, label).click();
    await result(reportPage, count, 'reports');
    await statusLink(reportPage, label).and(reportPage.locator('[aria-current="true"]')).waitFor();
  }
  await reportPage.getByRole('link', { name: 'Spam or fraud · 27', exact: true }).click();
  await result(reportPage, 27, 'reports');
  await statusCounts(reportPage, { New: 27, 'Under review': 0, Completed: 1, Overdue: 1 });
  await reportPage.getByRole('link', { name: 'Threats or violence · 0', exact: true }).waitFor();
  await reportPage.getByRole('link', { name: 'Next', exact: true }).click();
  await result(reportPage, 27, 'reports', 2);
  await reportPage.locator('#requests li a').first().click();
  await reportPage.getByRole('heading', { name: 'Report dossier' }).waitFor();
  await reportPage.getByRole('button', { name: 'Save private notes', exact: true }).click();
  await reportPage.getByText('Saved.', { exact: true }).waitFor();
  await reportPage.getByRole('link', { name: '← Community Moderation', exact: true }).click();
  await result(reportPage, 27, 'reports', 2);
  await statusLink(reportPage, 'New').click();
  await result(reportPage, 28, 'reports');
  assert.equal(await reportPage.getByLabel('Category').inputValue(), 'spam');
  await reportPage.getByLabel('Processing status').selectOption('completed');
  await reportPage.getByRole('button', { name: 'Apply filters' }).click();
  await result(reportPage, 1, 'reports');
  await reportPage.getByText(/dismissed$/).waitFor();
  await reportPage.getByRole('link', { name: 'Reset filters', exact: true }).click();
  await result(reportPage, 30, 'reports');
  assert.equal(await reportPage.getByLabel('Category').inputValue(), '');
  assert.equal(await reportPage.getByLabel('Processing status').inputValue(), '');
  listFailure = true;
  await reportPage.reload();
  await reportPage.getByRole('alert').getByText('Some reports or counts could not be loaded.').waitFor();
  await result(reportPage, 30, 'reports');
  assert.equal(await reportPage.getByText('No reports match these filters.').count(), 0);

  await reportPage.goto(origin + privacy);
  await result(reportPage, 33, 'requests');
  await fitMobile(reportPage);
  await statusLink(reportPage, 'Overdue').click();
  await result(reportPage, 3, 'requests');
  await fitMobile(reportPage);
  console.log('PASS: desktop/mobile dashboard filtering, counts, pagination, dossier return, error states and access checks');
} finally {
  await browser?.close();
  next.kill();
  mock.close();
}
