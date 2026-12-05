import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const api = new URL(process.env.PR54_LOCAL_API_ORIGIN ?? '');
assert.equal(api.protocol, 'http:');
assert.equal(api.hostname, '127.0.0.1');

function localSql(query) {
  return execFileSync('bash', ['-ec', `
    tools_dir=/workspace/.aluna-cloud
    source "$tools_dir/dev-env.sh"
    source "$tools_dir/task-context.sh"
    verify_local_db
    local_psql -qAt
  `], {
    input: query, encoding: 'utf8', timeout: 10000,
    env: { ...process.env, PATH: process.env.PATH.split(':').filter((path) => path !== '/workspace/.aluna-cloud/docker-bin').join(':') },
  }).trim();
}

const suffix = randomUUID();
const password = 'Local-Realtime-Test-' + randomUUID();
const participants = Object.fromEntries(['recipient', 'sender', 'outsider'].map((name) => [name, {
  id: randomUUID(),
  email: `pr54-${name}-${suffix}@example.invalid`,
}]));
const { recipient, sender, outsider } = participants;
const ids = Object.values(participants).map(({ id }) => `'${id}'`).join(', ');
const channels = [];
const notificationIds = new Set();

function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function startListening(participant) {
  const client = createClient(api.origin, process.env.PR54_LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { session } = unwrap(await client.auth.signInWithPassword({ email: participant.email, password }));
  await client.realtime.setAuth(session.access_token);
  const claims = unwrap(await client.auth.getClaims(session.access_token)).claims;
  const topic = 'aluna-notifications:' + claims.session_id;
  assert.ok(claims.session_id);
  const events = [];
  const channel = client.channel(topic, { config: { private: true } })
    .on('broadcast', { event: 'refresh' }, (event) => events.push(event));
  channels.push({ client, channel });
  assert.equal(await subscribe(channel), 'SUBSCRIBED');
  return { client, events, topic };
}

async function subscribe(channel) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Realtime subscription timed out')), 15000);
    channel.subscribe((status) => {
      if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) {
        clearTimeout(timeout);
        resolve(status);
      }
    });
  });
}

function addNotification(to, from) {
  const id = randomUUID();
  notificationIds.add(id);
  localSql(`insert into public.notifications(id, recipient_actor_id, sender_actor_id, kind)
    select '${id}', recipient.id, sender.id, 'follow'
    from public.actors recipient, public.actors sender
    where recipient.profile_id='${to.id}' and sender.profile_id='${from.id}';`);
  return id;
}

async function waitForSignal(events, expected) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (events.length >= expected) {
      assert.equal(events.length, expected);
      const { payload } = events.at(-1);
      // Realtime may add its own broadcast envelope UUID, not a notification UUID.
      assert.ok(Object.keys(payload).every((key) => key === 'id'));
      if (payload.id !== undefined) assert.ok(!notificationIds.has(payload.id));
      return;
    }
    await delay(100);
  }
  throw new Error('Expected private notification refresh was not received');
}

try {
  assert.ok(process.env.PR54_LOCAL_ANON_KEY, 'A verified local public anon API key is required');
  localSql(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
      confirmation_token,recovery_token,email_change,email_change_token_new,raw_app_meta_data,created_at,updated_at)
    values ${Object.values(participants).map(({id,email}) =>
      `('00000000-0000-0000-0000-000000000000','${id}','authenticated','authenticated','${email}',
      extensions.crypt('${password}',extensions.gen_salt('bf')),now(),'','','','',
      '{"provider":"email","providers":["email"]}',now(),now())`).join(',')};`);

  const recipientStream = await startListening(recipient);
  const outsiderStream = await startListening(outsider);

  const unauthorizedSignals = [];
  const unauthorizedChannel = outsiderStream.client.channel(recipientStream.topic, { config: { private: true } })
    .on('broadcast', { event: 'refresh' }, (event) => unauthorizedSignals.push(event));
  channels.push({ client: outsiderStream.client, channel: unauthorizedChannel });
  assert.equal(await subscribe(unauthorizedChannel), 'CHANNEL_ERROR');

  const rawEvents = [];
  const rawChannel = outsiderStream.client.channel('pr54-raw-notifications')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (event) => rawEvents.push(event));
  channels.push({ client: outsiderStream.client, channel: rawChannel });
  // Realtime can accept the socket join without a published source, but must never deliver rows.
  assert.ok(['SUBSCRIBED', 'CHANNEL_ERROR'].includes(await subscribe(rawChannel)));

  const first = addNotification(recipient, sender);
  assert.equal(unwrap(await recipientStream.client.from('notifications').select('id').eq('id', first).single()).id, first);
  await waitForSignal(recipientStream.events, 1);
  assert.equal(outsiderStream.events.length, 0);

  unwrap(await recipientStream.client.from('notifications').update({ is_read: true }).eq('id', first));
  await waitForSignal(recipientStream.events, 2);
  localSql(`delete from public.notifications where id='${first}';`);
  await waitForSignal(recipientStream.events, 3);

  const beforeBlock = addNotification(recipient, sender);
  await waitForSignal(recipientStream.events, 4);
  unwrap(await recipientStream.client.rpc('aluna_set_user_block', {
    p_profile: sender.id, p_block: true,
  }));
  localSql(`update public.notifications set is_read=true where id='${beforeBlock}';`);
  const blocked = addNotification(recipient, sender);
  assert.equal(localSql(`select count(*) from public.notifications where id='${blocked}';`), '0');
  localSql(`delete from public.notifications where id='${beforeBlock}';`);
  addNotification(recipient, outsider);
  await waitForSignal(recipientStream.events, 5);
  addNotification(outsider, sender);
  await waitForSignal(outsiderStream.events, 1);
  assert.equal(recipientStream.events.length, 5);
  assert.deepEqual(rawEvents, []);
  assert.deepEqual(unauthorizedSignals, []);
  console.log('PASS: private insert, read-state and delete refresh, notification blocking, and no raw or unauthorized payloads');

} finally {
  await Promise.all(channels.map(async ({ client, channel }) => {
    await client.removeChannel(channel);
  }));
  for (const client of new Set(channels.map(({ client }) => client))) client.realtime.disconnect();
  localSql(`delete from auth.users where id in (${ids});`);
}
