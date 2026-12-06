import { createClient } from '@supabase/supabase-js';

const ref = 'djqeobultuhpknunqgyc';
const accounts = {
  member_a: { id: '6e84a8eb-a059-44c6-a4b7-1e5986a75ee7', email: 'phase21-member-a-e6f48ea32244@example.invalid' },
  member_b: { id: '59d98596-5d1f-46de-9abb-86d7cffd4bb9', email: 'phase21-member-b-e6f48ea32244@example.invalid' },
  super_admin: { id: 'dc7025b2-91a7-4a68-a80c-581382c4eeb4', email: 'phase21-super-admin-e6f48ea32244@example.invalid' },
};

function fail(message) {
  throw new Error(message);
}

const token = process.env.ALUNA_STAGING_ACCESS_TOKEN;
if (!token) fail('Missing staging management token binding');

let passwords;
try {
  const parsed = JSON.parse(process.env.ALUNA_STAGING_TEST_ACCOUNTS || '{}').accounts;
  if (!parsed || Object.keys(parsed).sort().join() !== Object.keys(accounts).sort().join()) fail('Incorrect account names');
  for (const [name, entry] of Object.entries(parsed)) {
    if (Object.keys(entry || {}).join() !== 'password' || typeof entry.password !== 'string' || !entry.password) fail(`Invalid ${name} password field`);
  }
  passwords = parsed;
} catch (error) {
  fail(`Invalid staging account binding: ${error.message}`);
}

const managementHeaders = { Authorization: `Bearer ${token}` };
const projectResponse = await fetch(`https://api.supabase.com/v1/projects/${ref}`, { headers: managementHeaders });
if (!projectResponse.ok) fail(`Staging project check failed (${projectResponse.status})`);
const project = await projectResponse.json();
if (project.ref !== ref) fail('Unexpected Supabase project');

const keyResponse = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys`, { headers: managementHeaders });
if (!keyResponse.ok) fail(`Staging key lookup failed (${keyResponse.status})`);
const anonKey = (await keyResponse.json()).find(key => key.name === 'anon' && key.type === 'legacy')?.api_key;
if (!anonKey) fail('Staging anon key unavailable');

const url = `https://${ref}.supabase.co`;
for (const [name, account] of Object.entries(accounts)) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: login, error: loginError } = await client.auth.signInWithPassword({ email: account.email, password: passwords[name].password });
  if (loginError || login.user?.id !== account.id) fail(`${name}: fresh authentication failed`);
  const otherId = accounts[name === 'member_a' ? 'member_b' : 'member_a'].id;
  const own = await client.from('profiles').select('id').eq('id', account.id);
  const other = await client.from('profiles').select('id').eq('id', otherId);
  if (own.error || own.data?.length !== 1 || other.error || other.data?.length !== 0) fail(`${name}: profile isolation failed`);
  const { error: signOutError } = await client.auth.signOut({ scope: 'local' });
  if (signOutError) fail(`${name}: test session cleanup failed`);
  console.log(`${name}: authentication and profile isolation PASS`);
}
console.log(`staging project ${ref}: PASS`);
