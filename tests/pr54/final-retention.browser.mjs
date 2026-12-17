import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { issuePrivacyStatusProof, privacyMailboxFingerprint, privacyStatusCookie } from '../../lib/privacy-status-proof.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://127.0.0.1:43692';
const api = 'http://127.0.0.1:43693';
const service = 'dashboard-local-service';
const admin = '61000000-0000-4000-8000-000000000001';
const external = '61000000-0000-4000-8000-000000000002';
const other = '61000000-0000-4000-8000-000000000003';
const date = '2025-01-01T10:00:00Z';
const expires = '2099-01-01T12:00:00Z';
const request = {
  id: external, user_id: null, request_type: 'access', status: 'under_review', verification_status: 'manual_verified',
  requester_email: 'synthetic@example.test', submitted_at: date, deadline_at: expires, public_response: '',
  supplementary_response_id: other, download_expires_at: expires, download_token_hash: 'fixture-only',
};
const entries = Array.from({ length: 28 }, (_, i) => ({
  policy_code: i === 27 ? 'B03' : 'B22',
  source_table: i === 27 ? 'auth.users' : 'aluna_privacy_requests',
  record_id: `62000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  completion_at: date, expires_at: date, hold_id: null,
  retention_status: i === 27 ? 'individual_review' : 'eligible_for_deletion',
  required_action: i === 27 ? 'review_disposition' : 'clear_credentials',
}));
const rows = {
  profiles: [{ id: admin, display_name: 'Synthetic Admin', first_name: 'Synthetic', last_name: 'Administrator',
    onboarded_at: date, aluna_role: 'builder', date_of_birth: '1990-01-01', gender: 'prefer_not_to_say' }],
  aluna_super_admins: [{ profile_id: admin }],
  aluna_retention_review: entries,
  aluna_retention_policies: [{ code: 'B22', category: 'Privacy credentials', retention_rule: 'Until expiry',
    start_event: 'Issue', exception_rule: 'None', enforcement: 'Bounded preview', implementation_status: 'partial' }],
  aluna_privacy_requests: [request],
  aluna_media_cleanup_queue: [{ account_id:other, pending_objects:1, queued_at:date, last_attempt_at:date,
    processing:false, failed_objects:1, review_objects:0, protected_objects:0, retry_count:1, failure_category:'storage_error' }],
  aluna_privacy_record_grants: [{ request_id:external, expires_at:expires }],
  aluna_privacy_original_grants: [{ request_id:external, expires_at:expires, consumed_at:null }],

};
const code = 'a'.repeat(64);
const expectedHash = createHash('sha256').update(code).digest('hex');
let available = true;
let consumeCount = 0;
let readFailure = false;
let reviewFailure = false;
let reviewedBody = 'Synthetic personal record';
let originalUsed = false;
let reviewedUsed = false;
let reviewOffer = null;
let originalChecks = 0;
let storageChecks = 0;
const fixtureETag = '9'.repeat(32);
const fixturePath = `${admin}/${other}/fixture.pdf`;
const categories = ['account','posts','messages','mesh','missions','fundraising','proofs','legal','moderation','organizations','security'];
function json(res, body) {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}
function matches(row, key, filter) {
  if (filter.startsWith('eq.')) return String(row[key]) === filter.slice(3);
  if (filter === 'is.null') return row[key] == null;
  if (filter === 'not.is.null') return row[key] != null;
  if (filter.startsWith('gt.')) return row[key] != null && row[key] > filter.slice(3);
  if (filter.startsWith('lt.')) return row[key] != null && row[key] < filter.slice(3);
  if (filter.startsWith('lte.')) return row[key] != null && row[key] <= filter.slice(4);
  if (filter.startsWith('in.')) return filter.slice(4, -1).split(',').includes(row[key]);
  return false;
}
const stub = createServer(async (req, res) => {
  const url = new URL(req.url, api);
  const authorization = req.headers.authorization;
  const isAdmin = authorization === 'Bearer admin-fixture';
  const resource = url.pathname.split('/').at(-1);
  if (url.pathname === '/auth/v1/user') {
    if (!isAdmin) res.statusCode = 401;
    return json(res, isAdmin ? { id: admin, email: 'admin@example.test', app_metadata: {}, user_metadata: {} } : {});
  }
  if (url.pathname.startsWith('/storage/v1/object/')) {
    storageChecks++;
    if (url.pathname !== '/storage/v1/object/post-media/'+fixturePath || req.headers['if-match'] !== `"${fixtureETag}"`) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('etag', `"${fixtureETag}"`);
    return res.end('%PDF-synthetic-original');
  }
  if (url.pathname === '/rest/v1/aluna_privacy_request_events' && req.method === 'POST') {
    for await (const chunk of req) void chunk;
    res.statusCode = 201;
    return res.end();
  }
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    if (resource === 'is_aluna_super_admin') return json(res, isAdmin);
    if (resource === 'aluna_has_pending_legal_acceptance') return json(res, false);
    if (resource === 'aluna_read_personal_data_review' || resource === 'aluna_authorize_original_download') {
      assert.equal(authorization,`Bearer ${service}`);
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input);
      if (resource === 'aluna_authorize_original_download') {
        originalChecks++;
        if (originalUsed || body.p_request !== external || body.p_hash !== expectedHash ||
          body.p_mailbox !== request.requester_email || body.p_user !== null) return json(res,[]);
        if (body.p_consume) originalUsed = true;
        return json(res,[{ bucket:'post-media',path:fixturePath,etag:fixtureETag }]);
      }
      if (reviewFailure) {
        res.statusCode = 500;
        return json(res,{ message:'Synthetic failed source' });
      }
      assert.equal(body.p_admin,admin);
      assert.equal(body.p_request,external);
      const sources = categories.map((category, index) => ({ id:index+1,category,label:index === 0 ? 'Profile' : category,
        classification:'supplied',count:index===0 ? 1052 : index===10 ? null : 0,
        records:body.p_source ? [{ body:reviewedBody, email:'private@example.test', _review_version:'fixture-v1' }] : null }));
      return json(res,{ identity:'account',kind:'access',version:['fixture-request'],sources:body.p_source ? [sources[body.p_source-1]] : sources });
    }
    if (['aluna_preview_reviewed_records','aluna_offer_reviewed_records','aluna_revoke_reviewed_records','aluna_consume_reviewed_records'].includes(resource)) {
      assert.equal(authorization,`Bearer ${service}`);
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input);
      const dataset = { kind:'access',scope:'reviewed_selection',records:[
        { category:'account',source:'Profile',record:26,fields:{body:reviewedBody} },
      ] };
      assert.equal(body.p_request,external);
      if (resource === 'aluna_consume_reviewed_records') {
        if (reviewedUsed || body.p_hash !== expectedHash || body.p_mailbox !== request.requester_email || body.p_user !== null) return json(res,null);
        reviewedUsed = true;
        return json(res,dataset);
      }
      assert.equal(body.p_admin,admin);
      if (resource === 'aluna_preview_reviewed_records') {
        assert.deepEqual(body.p_selection,[{source:1,page:2,position:0,fields:['body'],basis:''}]);
        return json(res,[{fingerprint:'f'.repeat(64),payload:dataset}]);
      }
      if (resource === 'aluna_offer_reviewed_records') {
        assert.deepEqual(body.p_selection,[{source:1,page:2,position:0,fields:['body'],basis:''}]);
        assert.equal(body.p_fingerprint,'f'.repeat(64));
        reviewOffer = body.p_hash;
        return json(res,[{recipient:request.requester_email,identity_state:'historical_association'}]);
      }
      assert.equal(body.p_hash,reviewOffer);
      reviewOffer = null;
      return json(res,true);
    }
    if (['aluna_dispose_expired_privacy_credentials','aluna_clear_expired_original_grants','aluna_clear_expired_reviewed_record_grants','aluna_preview_unconfirmed_cleanup'].includes(resource)) {
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input);
      assert.equal(body.p_admin,admin);
      if (resource === 'aluna_preview_unconfirmed_cleanup') return json(res,[]);
      assert.equal(body.p_preview,true);
      return json(res,resource.startsWith('aluna_clear_expired_') ? 0 : { verification_tokens:0,download_digests:0 });
    }
    if (resource === 'aluna_consume_supplementary_disclosure') {
      assert.equal(authorization, `Bearer ${service}`);
      consumeCount++;
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input);
      if (!available || body.p_request !== external || body.p_hash !== expectedHash) {
        res.statusCode = 406;
        return json(res, { code: 'PGRST116', message: 'No rows', details: 'The result contains 0 rows' });
      }
      available = false;
      return json(res, { body: 'Synthetic reviewed supplement', request_type: 'access' });
    }
    return json(res, []);
  }
  if (resource === 'aluna_retention_review' && readFailure && req.method === 'GET') {
    res.statusCode = 500;
    return json(res, { message: 'Synthetic query failure' });
  }
  if (['aluna_retention_review','aluna_privacy_requests'].includes(resource))
    assert.equal(authorization, `Bearer ${service}`);
  const query = url.searchParams;
  const filters = [...query].filter(([key]) => !['select','order','limit','offset'].includes(key));
  const result = (rows[resource] ?? []).filter(row => filters.every(([key, filter]) => matches(row,key,filter)));
  const offset = Number(query.get('offset') ?? 0);
  const page = result.slice(offset,offset+Number(query.get('limit') ?? result.length));
  res.setHeader('content-range', page.length ? `${offset}-${offset+page.length-1}/${result.length}` : `*/${result.length}`);
  return json(res, req.headers.accept?.includes('vnd.pgrst.object') ? page[0] ?? null : page);
});

stub.listen(Number(new URL(api).port), '127.0.0.1');
await once(stub, 'listening');
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','43692'], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'dashboard-local-anon',
    SUPABASE_SERVICE_ROLE_KEY: service, ALUNA_SITE_URL: origin, VERCEL_ENV: '',
    ALUNA_RETENTION_CRON_SECRET:'local-synthetic-operator',ALUNA_RETENTION_OPERATOR_ID:admin,ALUNA_RETENTION_EXECUTION_ENABLED:'false', ALUNA_RETENTION_RECORD_DISCLOSURE_ENABLED:'true', RESEND_API_KEY:'' },
  stdio: 'inherit',
});
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    if (next.exitCode !== null || attempt === 60) throw new Error('Production test server did not start');
    if ((await fetch(origin).catch(() => null))?.ok) break;
    await delay(500);
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
  const guest = await browser.newContext();
  const cron = origin+'/api/cron/retention';
  assert.equal((await guest.request.post(cron)).status(),401);
  const credentials = { headers:{authorization:'Bearer local-synthetic-operator'} };
  assert.equal((await guest.request.post(cron+'?mode=execute',credentials)).status(),409);
  const dryRun = await guest.request.post(cron,credentials);
  assert.equal(dryRun.status(),200);
  assert.equal((await dryRun.json()).mode,'dry-run');
  const downloadPath = `/privacy/status/${external}/download`;
  const submit = (context, target=downloadPath, token=code) => context.request.post(origin+target,
    { headers: { origin }, form: { code: token } });
  assert.equal((await submit(guest)).status(), 403);
  assert.equal(consumeCount, 0);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    reviewedBody = 'Synthetic personal record';
    const context = await browser.newContext({ viewport, acceptDownloads: true });
    const page = await context.newPage();
    await context.addCookies([{
      name: 'sb-127-auth-token', url: origin,
      value: 'base64-'+Buffer.from(JSON.stringify({ access_token:'admin-fixture',refresh_token:'fixture-refresh',
        expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user:{id:admin} })).toString('base64url'),
    }]);
    await page.goto(origin+'/aluna-admin/data-retention');
    await page.getByRole('heading', { name: 'Data Retention & Protection' }).waitFor();
    await page.getByText('28 matching entries · page 1', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Failed Operations & Media Cleanup' }).waitFor();
    await page.getByRole('button', { name:'Retry cleanup' }).waitFor();

    await page.getByRole('combobox', { name:'Category' }).selectOption('B22');
    await page.getByRole('button', { name:'Apply filters' }).click();
    await page.getByText('27 matching entries · page 1', { exact: true }).waitFor();
    await page.getByRole('navigation',{name:'Retention pages'}).getByRole('link',{ name:'Next' }).click();
    await page.getByText('27 matching entries · page 2', { exact:true }).waitFor();
    await page.goto(origin+'/aluna-admin/data-retention?policy=B03&state=active_hold');
    await page.getByText('No retention records match these filters.').waitFor();
    readFailure=true;
    await page.reload();
    await page.getByRole('alert').getByText('Could not load retention candidates.').waitFor();
    readFailure=false;
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth+1));

    await page.goto(`${origin}/aluna-admin/privacy/${external}`);
    await page.getByRole('heading',{ name:'Secure supplementary download' }).waitFor();
    const personal = page.locator('#personal-data-review');
    await personal.getByRole('button',{name:'Retrieve personal data'}).click();
    await personal.getByText('Account & Profile · 1052 matching').click();
    await personal.getByRole('button',{name:'Review records'}).click();
    await personal.getByText(reviewedBody,{exact:true}).waitFor();
    await personal.getByRole('button',{name:'Next'}).click();
    await personal.getByText('Page 2 · 1052 matching').waitFor();
    await personal.getByRole('checkbox',{name:'Redact email'}).check();
    await personal.getByRole('combobox',{name:'Disclosure decision'}).selectOption('redact');
    await personal.getByRole('button',{name:'Keep decision for preview'}).click();
    await personal.getByRole('button',{name:'Prepare reviewed disclosure'}).click();
    const draft = personal.getByRole('region',{name:'Reviewed disclosure preview'});
    await draft.getByText('Redacted fields · email').waitFor();
    assert.equal(await draft.getByText('private@example.test').count(),0);
    await draft.getByLabel('Disclosure scope').fill('One synthetic reviewed record');
    await draft.getByLabel('Third-party rights and redaction assessment').fill('Sensitive synthetic email omitted');
    await draft.getByLabel('Eligibility assessment').fill('Article 15 individual entitlement');
    await draft.getByRole('checkbox',{name:'I authorize only this reviewed selection for the verified recipient.'}).check();
    await draft.getByRole('button',{name:'Authorize reviewed records and notify recipient'}).click();
    await personal.getByText(/Notification failed/).waitFor();
    assert.equal(reviewOffer,null);

    reviewedBody='Updated source record';
    await personal.getByRole('button',{name:'Prepare reviewed disclosure'}).click();
    await personal.getByText(/Preview could not be prepared/).waitFor();
    reviewFailure = true;
    await personal.getByRole('button',{name:'Retrieve personal data'}).click();
    await personal.getByRole('alert').getByText('Personal data review is unavailable.').waitFor();
    reviewFailure = false;

    await page.getByText('Individual refusal or fee assessment', { exact:true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth+1));
    await context.clearCookies();

    await context.addCookies([{ name: privacyStatusCookie, url:origin, httpOnly:true,
      value: issuePrivacyStatusProof(other,service) }]);
    assert.equal((await submit(context)).status(),403);
    await context.addCookies([{ name: privacyStatusCookie, url:origin, httpOnly:true,
      value: issuePrivacyStatusProof(external,service) }]);
    assert.equal((await context.request.post(origin+downloadPath,
      { headers: { origin:'https://wrong.example.test' }, form:{code} })).status(),403);
    assert.equal((await submit(context,downloadPath,'b'.repeat(64))).status(),403);
    available=true;
    await page.goto(`${origin}/privacy/status/${external}`);
    await page.getByRole('heading',{ name:'Privacy request status' }).waitFor();
    await page.getByLabel('One-time download code').fill(code);
    page.on('response', async response => {
      if ((response.url().endsWith('/download') || response.url().endsWith('/original')) && response.status() >= 400)
        console.error('Download form returned', response.status(), { originalChecks, storageChecks });
    });
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }),
      page.getByRole('button',{name:'Download reviewed supplement'}).click()]);
    assert.equal(download.suggestedFilename(),'aluna-access-supplement.txt');
    assert.equal(await readFile(await download.path(),'utf8'),'Synthetic reviewed supplement');
    assert.equal((await submit(context)).status(),403);
    const originalPath = `/privacy/status/${external}/original`;
    assert.equal((await submit(context,originalPath)).status(),403);
    await context.addCookies([{ name: privacyStatusCookie,url:origin,httpOnly:true,
      value:issuePrivacyStatusProof(external,service,undefined,privacyMailboxFingerprint(request.requester_email,service)) }]);
    originalUsed = false;
    await page.reload();
    await page.getByLabel('Original file download code').fill(code);
    const [original] = await Promise.all([page.waitForEvent('download',{ timeout:8000 }),
      page.getByRole('button',{name:'Download reviewed original'}).click()]);
    assert.equal(original.suggestedFilename(),'aluna-original.pdf');
    assert.equal(await readFile(await original.path(),'utf8'),'%PDF-synthetic-original');
    assert.equal((await submit(context,originalPath)).status(),403);
    reviewedUsed = false;
    await page.reload();
    await page.getByLabel('Reviewed records download code').fill(code);
    const [reviewed] = await Promise.all([page.waitForEvent('download',{ timeout:8000 }),
      page.getByRole('button',{name:'Download reviewed records',exact:true}).click()]);
    assert.equal(reviewed.suggestedFilename(),'aluna-access-reviewed-records.json');
    const delivered = JSON.parse(await readFile(await reviewed.path(),'utf8'));
    assert.equal(delivered.scope,'reviewed_selection');
    assert.deepEqual(delivered.records[0].fields,{body:reviewedBody});
    assert.equal((await submit(context,`/privacy/status/${external}/reviewed`)).status(),403);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth+1));
    await context.close();
  }
  console.log('PASS desktop/mobile retention filters, pagination, zero states, query errors, request-bound overview and stale/redacted preview, existing supplementary delivery, mailbox-bound original and reviewed-record delivery, replay denial, and inactive cron gating');
} finally {
  await browser?.close();
  next.kill();
  stub.close();
}
