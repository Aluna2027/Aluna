import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';

const { chromium } = createRequire(import.meta.url)('playwright');
const state = JSON.parse(readFileSync(0, 'utf8'));
const url = new URL(state.API_URL);
assert.equal(url.origin, process.env.PR54_LOCAL_API_ORIGIN);
assert.equal(url.hostname, '127.0.0.1');
const site = new URL(process.env.PR54_LOCAL_APP_ORIGIN ?? 'http://127.0.0.1:3000');
assert.equal(site.protocol, 'http:');
assert.equal(site.hostname, '127.0.0.1');
const siteOrigin = site.origin;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url.origin,state.SERVICE_ROLE_KEY,options);
const password = 'Pr54-local-smoke-only-3Z!';
const salt = Date.now();
function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
async function seed(label, onboard = true) {
  const email = `pr54-${label.toLowerCase()}-${salt}@example.invalid`;
  const { user } = unwrap(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  if (onboard) unwrap(await admin.from('profiles').update({
    first_name: label, last_name: 'Fixture', display_name: label+' Fixture', aluna_role: 'builder',
    date_of_birth: '1992-03-04', gender: 'prefer_not_to_say', onboarded_at: new Date().toISOString(),
  }).eq('id',user.id));
  const client = createClient(url.origin,state.ANON_KEY,options);
  const { session } = unwrap(await client.auth.signInWithPassword({email,password}));
  const actor = unwrap(await admin.from('actors').select('id').eq('profile_id',user.id).single());
  return { email, id: user.id, actor: actor.id, client, token: session.access_token };
}
async function login(page,fixture) {
  await page.goto(siteOrigin+'/login');
  await page.getByLabel('Email',{exact:true}).fill(fixture.email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.waitForURL(/\/(feed|legal\/accept)/,{timeout:30000});
  if (new URL(page.url()).pathname === '/legal/accept') {
    const checkboxes = page.getByRole('checkbox');
    for (let i = 0; i < await checkboxes.count(); i++) await checkboxes.nth(i).check();
    await page.getByRole('button',{name:'Continue to Aluna'}).click();
    await page.waitForURL(/\/feed$/,{timeout:30000});
  }
}
async function assertTitle(page,name) {
  await page.getByRole('heading', { name, exact:true }).waitFor({timeout:20000});
}
async function noOverflow(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
}
(async () => {
  const reader = await seed('Reader');
  const writer = await seed('Writer');
  const moderator = await seed('Reviewer');
  unwrap(await admin.from('aluna_super_admins').insert({profile_id:moderator.id}));
  const postId = randomUUID();
  const postPath = `${writer.id}/${postId}/fixture.png`;
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9oS9Vx8AAAAASUVORK5CYII=', 'base64');
  unwrap(await writer.client.storage.from('post-media').upload(postPath, image, { contentType: 'image/png' }));
  const post = unwrap(await writer.client.from('posts').insert({
    id:postId, actor_id:writer.actor, body:'Phase 3 browser smoke post', visibility:'public', media_path:postPath, media_type:'image',
  }).select('id').single());
  const conversation = unwrap(await writer.client.rpc('open_conversation',{p_sender:writer.actor,p_recipient:reader.actor}));
  const messagePath = `${writer.id}/${conversation}/fixture.png`;
  unwrap(await writer.client.storage.from('message-media').upload(messagePath, image, { contentType: 'image/png' }));
  const message = unwrap(await writer.client.from('direct_messages').insert({
    conversation_id:conversation, sender_actor_id:writer.actor, body:'Phase 3 smoke message', media_path:messagePath, media_type:'image',
  }).select('id').single());
  assert.ok((await reader.client.storage.from('post-media').createSignedUrl(postPath, 60)).error);
  assert.ok((await reader.client.storage.from('message-media').createSignedUrl(messagePath, 60)).error);
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium', args:['--no-sandbox']});
  try {
    const mobile = await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const page = await mobile.newPage();
    await page.goto(siteOrigin+'/legal/privacy-policy');
    await assertTitle(page,'Privacy Policy');
    await page.getByText('Development fixture.',{exact:false}).waitFor();
    await noOverflow(page);
    await page.getByRole('link',{name:'Delete your Aluna account'}).click();
    await assertTitle(page,'Delete your Aluna account');
    await page.getByRole('link',{name:'Request a password reset'}).click();
    await assertTitle(page,'Reset your password');
    assert.equal(new URL(page.url()).searchParams.get('next'),'/settings?intent=delete');
    await page.goBack();
    await page.getByRole('link',{name:'Continue to account deletion'}).click();
    await page.getByLabel('Email',{exact:true}).fill(reader.email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.waitForURL((target) => target.pathname === '/legal/accept'
      || (target.pathname === '/settings' && target.searchParams.get('intent') === 'delete'));
    if (new URL(page.url()).pathname === '/legal/accept') {
      const legalChecks = page.getByRole('checkbox');
      for (let i = 0; i < await legalChecks.count(); i++) await legalChecks.nth(i).check();
      await page.getByRole('button',{name:'Continue to Aluna'}).click();
    }
    await page.waitForURL((target) => target.pathname === '/settings' && target.searchParams.get('intent') === 'delete');
    await assertTitle(page,'Account settings');
    await noOverflow(page);
    await page.goto(siteOrigin+'/posts/'+post.id);
    await page.getByText('Phase 3 browser smoke post',{exact:true}).waitFor();
    const mediaUrl = siteOrigin+'/api/posts/'+post.id+'/media';
    const messageMediaUrl = siteOrigin+'/api/messages/'+message.id+'/media';
    const attachment = await page.request.get(mediaUrl, { headers:{Range:'bytes=0-5'} });
    assert.equal(attachment.status(),206);
    assert.equal(attachment.headers()['cache-control'],'private, no-store');
    assert.equal((await page.request.get(messageMediaUrl)).status(),200);
    await page.getByLabel('Post actions').click();
    await page.getByRole('link',{name:'Report post',exact:true}).click();
    await page.getByLabel('Category').selectOption('harassment');
    await page.getByLabel('Explanation (optional)').fill('Private synthetic moderation evidence.');
    await page.getByRole('button',{name:'Submit report'}).click();
    await page.getByRole('status').filter({hasText:'Your report has been received.'}).waitFor();
    await noOverflow(page);
    const unauthorized = await page.goto(siteOrigin+'/aluna-admin/moderation');
    assert.match(unauthorized.url(),/\/organizations/);
    await page.goto(siteOrigin+'/people/'+writer.id);
    await page.getByText('Profile options',{exact:true}).click();
    await page.getByRole('checkbox').check();
    await page.getByRole('button',{name:'Block member'}).click();
    await assertTitle(page,'Account settings');
    await page.getByRole('button',{name:'Unblock Writer Fixture'}).waitFor();
    const searchPath = '/search?q=' + encodeURIComponent('Writer Fixture');
    await page.goto(siteOrigin + searchPath);
    assert.equal(await page.locator(`a[href="/people/${writer.id}"]`).count(), 0);
    const follow = { follower_actor_id: reader.actor, followed_actor_id: writer.actor };
    const [actorA, actorB] = [reader.actor, writer.actor].sort();
    const connection = { actor_a: actorA, actor_b: actorB, requested_by: reader.actor };
    const blockedFollow = await reader.client.from('follows').insert(follow);
    assert.equal(blockedFollow.error?.code, '42501');
    const blockedConnection = await reader.client.from('connections').insert(connection);
    assert.equal(blockedConnection.error?.code, '42501');
    assert.equal((await page.goto(siteOrigin+'/posts/'+post.id)).status(),404);
    assert.equal((await page.goto(siteOrigin+'/people/'+writer.id)).status(),404);
    assert.equal((await reader.client.from('conversations').select('id').eq('id',conversation)).data.length,0);
    assert.equal((await page.request.get(mediaUrl)).status(),404);
    assert.equal((await page.request.get(messageMediaUrl)).status(),404);
    await page.goto(siteOrigin+'/settings#blocked');
    await page.getByRole('button',{name:'Unblock Writer Fixture'}).click();
    await page.getByRole('status').filter({hasText:'Member unblocked.'}).waitFor();
    await noOverflow(page);
    assert.equal((await page.goto(siteOrigin+'/posts/'+post.id)).status(),200);
    await page.goto(siteOrigin + searchPath);
    await page.locator(`a[href="/people/${writer.id}"]`).waitFor();
    unwrap(await reader.client.from('follows').insert(follow));
    unwrap(await reader.client.from('connections').insert(connection));
    console.log('PASS mobile public legal page, reporting, authorization, blocked searches, follows and connections, and unblocking');

    const desktop = await browser.newContext({viewport:{width:1366,height:900}});
    const mod = await desktop.newPage();
    await login(mod,moderator);
    await mod.goto(siteOrigin+'/aluna-admin/moderation');
    await assertTitle(mod,'Community Moderation');
    const report = unwrap(await admin.from('aluna_community_reports').select('id').eq('target_id',post.id).single());
    await mod.locator(`a[href="/aluna-admin/moderation/${report.id}"]`).click();
    await mod.getByText('Private synthetic moderation evidence.').waitFor();
    await mod.getByLabel('Decision').selectOption('hide');
    await mod.getByLabel('Reason').fill('Browser test confirmed reason.');
    await mod.getByRole('button',{name:'Save decision'}).click();
    await mod.getByRole('status').filter({hasText:'Decision saved.'}).waitFor();
    assert.equal((await page.goto(siteOrigin+'/posts/'+post.id)).status(),404);
    assert.equal((await page.request.get(mediaUrl)).status(),404);
    assert.equal((await mod.request.get(messageMediaUrl)).status(),404);
    await noOverflow(mod);
    console.log('PASS desktop Super Admin report queue, confidential evidence, hide action and direct post denial');

    unwrap(await admin.auth.admin.updateUserById(writer.id,{ban_duration:'876000h'}));
    assert.ok((await writer.client.from('profiles').select('id').eq('id',writer.id)).error);
    const storage = await writer.client.storage.from('profile-media').upload(writer.id+'/avatar-smoke.png',new Uint8Array([0]),{contentType:'image/png'});
    assert.ok(storage.error);
    unwrap(await admin.auth.admin.updateUserById(writer.id,{ban_duration:'none'}));
    assert.ok((await writer.client.from('profiles').select('id').eq('id',writer.id)).error);
    const fresh = createClient(url.origin,state.ANON_KEY,options);
    unwrap(await fresh.auth.signInWithPassword({email:writer.email,password}));
    unwrap(await fresh.from('profiles').select('id').eq('id',writer.id).single());
    console.log('PASS actual Auth-issued tokens blocked by Data API and Storage during suspension and stay revoked after reactivation');

    const legalVersion = 'pr54-browser-' + salt;
    const published = new Date(Date.now() - 30000).toISOString();
    const legalFixture = ['terms-of-service','community-guidelines'].map(slug => ({
      slug, version: legalVersion, body: 'Local automated test fixture.', is_current:true, published_at:published, required_from:published,
    }));
    try {
      unwrap(await admin.from('aluna_legal_documents').insert(legalFixture));
      assert.ok((await fresh.from('posts').select('id')).error);
      assert.equal(unwrap(await fresh.rpc('aluna_has_pending_legal_acceptance')),true);
      const firstCheck = await mod.request.get(siteOrigin+'/feed', { maxRedirects: 0 });
      assert.match(firstCheck.headers().location ?? '', /\/legal\/accept/, 'Existing authenticated member should go to legal acceptance.');
      await mod.goto(siteOrigin+'/legal/accept');
      await assertTitle(mod,'Review Aluna’s legal documents');
      for (const slug of ['terms-of-service','community-guidelines']) {
        const response = await mod.request.get(siteOrigin+'/legal/'+slug+'?version='+legalVersion);
        assert.equal(response.status(),200);
        assert.match(await response.text(),/Local automated test fixture/);
      }
      const registration = await browser.newPage();
      try {
        await registration.goto(siteOrigin+'/login?mode=signup');
        await assertTitle(registration,'Join Aluna');
        assert.equal(await registration.getByRole('checkbox').count(),0,
          'Legal review must follow email confirmation and password login.');
      } finally {
        await registration.close();
      }
      const legalChecks = mod.getByRole('checkbox');
      for (let i = 0; i < await legalChecks.count(); i++) await legalChecks.nth(i).check();
      await mod.getByRole('button',{name:'Continue to Aluna'}).click();
      await mod.waitForURL(/\/feed$/);
      await page.goto(siteOrigin+'/feed');
      await page.waitForURL(/\/legal\/accept$/);
      await assertTitle(page,'Review Aluna’s legal documents');
      await noOverflow(page);
      const mobileLegalChecks = page.getByRole('checkbox');
      for (let i = 0; i < await mobileLegalChecks.count(); i++) await mobileLegalChecks.nth(i).check();
      await page.getByRole('button',{name:'Continue to Aluna'}).click();
      await page.waitForURL(/\/feed$/);
      console.log('PASS material legal update gates direct Data API and prompts for versioned desktop and mobile acceptance');
    } finally {
      unwrap(await admin.from('aluna_legal_acceptances').delete().eq('version', legalVersion));
      unwrap(await admin.from('aluna_legal_documents').delete().eq('version', legalVersion));
    }

    const avatarPath = reader.id+'/avatar-pr54-browser-fixture.png';
    unwrap(await reader.client.storage.from('profile-media').upload(avatarPath,image,{contentType:'image/png'}));
    await page.goto(siteOrigin+'/settings#delete-account');
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByLabel('Current password').fill('incorrect local password');
    await page.getByRole('button',{name:'Permanently delete account'}).click();
    await page.getByRole('alert').filter({hasText:'Could not verify your identity.'}).waitFor();
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button',{name:'Permanently delete account'}).click();
    await page.getByText('Your account is closed.',{exact:false}).waitFor();
    assert.ok((await reader.client.from('profiles').select('id').eq('id',reader.id)).error);
    const rejected = await createClient(url.origin,state.ANON_KEY,options).auth.signInWithPassword({email:reader.email,password});
    assert.ok(rejected.error);
    assert.ok((await admin.storage.from('profile-media').download(avatarPath)).error);
    console.log('PASS mobile permanent account deletion, wrong-password refusal, avatar cleanup and old-session invalidation');

    const newMember = await seed('NewMember', false);
    await page.goto(siteOrigin+'/login');
    await page.getByLabel('Email',{exact:true}).fill(newMember.email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await assertTitle(page,'Complete your profile');
    await page.getByRole('link',{name:'Account settings',exact:true}).click();
    await assertTitle(page,'Account settings');
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button',{name:'Permanently delete account'}).click();
    await page.getByText('Your account is closed.',{exact:false}).waitFor();
    assert.ok((await newMember.client.from('profiles').select('id').eq('id',newMember.id)).error);
    console.log('PASS a member can delete an account before completing onboarding');


  } finally { await browser.close(); }
})().catch(err=>{console.error(err.message); process.exitCode=1;});
