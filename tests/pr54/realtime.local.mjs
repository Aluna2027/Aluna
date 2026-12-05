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
  const events = [];
  const channel = client.channel('pr54-' + participant.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (event) => events.push(event));
  channels.push({ client, channel });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Realtime subscription timed out')), 15000);
    channel.subscribe((status, error) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timeout);
        if (status === 'SUBSCRIBED') resolve();
        else reject(error ?? new Error(status));
      }
    });
  });
  return { client, events };
}

function addNotification(to, from) {
  const id = randomUUID();
  localSql(`insert into public.notifications(id, recipient_actor_id, sender_actor_id, kind)
    select '${id}', recipient.id, sender.id, 'follow'
    from public.actors recipient, public.actors sender
    where recipient.profile_id='${to.id}' and sender.profile_id='${from.id}';`);
  return id;
}

async function waitForEvent(events, type, id) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (events.some((event) => event.eventType === type && (event.new.id ?? event.old.id) === id)) return;
    await delay(100);
  }
  throw new Error(`Expected Realtime ${type} was not received`);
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

  await delay(500); // Let the local WAL subscription finish binding before sending the first fixture.
  const first = addNotification(recipient, sender);
  assert.equal(unwrap(await recipientStream.client.from('notifications').select('id').eq('id', first).single()).id, first);
  await waitForEvent(recipientStream.events, 'INSERT', first);
  const outsiderSentinel = addNotification(outsider, sender);
  await waitForEvent(outsiderStream.events, 'INSERT', outsiderSentinel);
  assert.ok(!outsiderStream.events.some(({new: row}) => row.id === first));

  unwrap(await recipientStream.client.rpc('aluna_set_user_block', {
    p_profile: sender.id, p_block: true,
  }));
  localSql(`update public.notifications set is_read=true where id='${first}';`);
  const blocked = addNotification(recipient, sender);
  const visibleSentinel = addNotification(recipient, outsider);
  await waitForEvent(recipientStream.events, 'INSERT', visibleSentinel);
  assert.ok(!recipientStream.events.some(({eventType,new: row}) =>
    (eventType === 'UPDATE' && row.id === first) || row.id === blocked));
  assert.equal(localSql(`select count(*) from public.notifications where id='${blocked}';`), '0');
  console.log('PASS: Realtime notification insert isolation, block suppression and blocked update filtering');

  localSql(`delete from public.notifications where id='${first}';`);
  await waitForEvent(outsiderStream.events, 'DELETE', first).catch(() => undefined);
  const observed = outsiderStream.events.find(({eventType,old: row}) => eventType === 'DELETE' && row.id === first);
  if (observed) {
    assert.deepEqual(Object.keys(observed.old), ['id']);
    console.log('GAP: non-recipient channel received DELETE primary-key metadata; no other old-row fields were present');
  } else {
    console.log('No unrelated DELETE was observed during the bounded observation window');
  }
} finally {
  await Promise.all(channels.map(async ({ client, channel }) => {
    await client.removeChannel(channel);
    client.realtime.disconnect();
  }));
  localSql(`delete from auth.users where id in (${ids});`);
}
