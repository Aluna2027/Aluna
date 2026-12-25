import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectMobileApp } from '../../lib/mobile-app-events.ts';
import { readPendingPost, reservePendingPost, forgetPendingPost } from '../../lib/pending-mobile-post.ts';

const origin = 'https://aluna.example';
const idle = () => new Promise(resolve => setImmediate(resolve));

function harness(overrides = {}) {
  const listeners = new Map();
  const removed = [];
  const navigations = [];
  const backs = [];
  const cancel = new AbortController();
  let handled = false;
  let resumes = 0;
  const app = {
    async addListener(event, listener) {
      listeners.set(event, listener);
      return { async remove() { removed.push(event); listeners.delete(event); } };
    },
    async getLaunchUrl() { return { url: origin + '/posts/cold' }; },
    ...overrides,
  };
  connectMobileApp(app, {
    origin,
    launchHandled: () => handled,
    markLaunchHandled: () => { handled = true; },
    navigate: path => navigations.push(path),
    resume: () => { resumes++; },
    back: canGoBack => backs.push(canGoBack),
  }, cancel.signal);
  return { listeners, removed, navigations, backs, cancel, launchConsumed: () => handled, resumes: () => resumes };
}

test('cold resource link reaches navigation once and foreground and back keep their state', async () => {
  const run = harness();
  await idle();
  assert.deepEqual(run.navigations, ['/posts/cold']);
  run.listeners.get('appUrlOpen')({ url: origin + '/posts/cold' });
  run.listeners.get('backButton')({ canGoBack: false });
  run.listeners.get('backButton')({ canGoBack: true });
  assert.deepEqual(run.navigations, ['/posts/cold']);
  assert.deepEqual(run.backs, [false, true]);
  run.cancel.abort();
  assert.equal(run.listeners.size, 0);
});

test('a warm callback takes precedence while the initial launch lookup is pending', async () => {
  let finishLaunch;
  const run = harness({ getLaunchUrl: () => new Promise(resolve => { finishLaunch = resolve; }) });
  await idle();
  run.listeners.get('appStateChange')({ isActive: false });
  run.listeners.get('appStateChange')({ isActive: true });
  assert.equal(run.resumes(), 1);
  run.listeners.get('appUrlOpen')({ url: 'https://elsewhere.example/auth/callback?code=fixture' });
  assert.equal(run.launchConsumed(), false);
  run.listeners.get('appUrlOpen')({ url: origin + '/auth/callback?code=fixture&next=%2Fposts%2Fexample' });
  assert.equal(run.launchConsumed(), true, 'warm navigation may unload the page before the cold lookup completes');
  run.listeners.get('appStateChange')({ isActive: true });
  assert.equal(run.resumes(), 1, 'do not refresh a page the app is leaving');
  finishLaunch({ url: origin + '/posts/stale' });
  await idle();
  assert.deepEqual(run.navigations, ['/auth/callback?code=fixture&next=%2Fposts%2Fexample']);
  run.cancel.abort();
});

test('partly available mobile listeners are released even when registration finishes after unmount', async () => {
  let resolveRegistration;
  const removed = [];
  const run = harness({
    addListener(event) {
      if (event === 'backButton') return Promise.reject(new Error('unavailable'));
      if (event === 'appUrlOpen') return new Promise(resolve => { resolveRegistration = resolve; });
      return Promise.resolve({ async remove() { removed.push(event); } });
    },
  });
  run.cancel.abort();
  resolveRegistration({ async remove() { removed.push('appUrlOpen'); } });
  await idle();
  assert.deepEqual(removed.sort(), ['appStateChange', 'appUrlOpen']);
  assert.deepEqual(run.navigations, []);
});

test('the pending attachment ID survives a storage reload and cannot overwrite another attempt or user', () => {
  const owner = '11111111-1111-1111-1111-111111111111';
  const other = '22222222-2222-2222-2222-222222222222';
  const first = '33333333-3333-3333-3333-333333333333';
  const second = '44444444-4444-4444-4444-444444444444';
  const stored = {};
  const store = state => ({
    getItem: key => state[key] ?? null,
    setItem: (key, value) => { state[key] = value; },
    removeItem: key => { delete state[key]; },
  });

  assert.equal(reservePendingPost(store(stored), owner, first), true);
  const restarted = store(JSON.parse(JSON.stringify(stored)));
  assert.equal(readPendingPost(restarted, owner), first);
  assert.equal(readPendingPost(restarted, other), null);
  assert.equal(reservePendingPost(restarted, owner, second), false);
  assert.equal(reservePendingPost(restarted, other, second), true);
  forgetPendingPost(restarted, owner, second);
  assert.equal(readPendingPost(restarted, owner), first);
  forgetPendingPost(restarted, owner, first);
  assert.equal(readPendingPost(restarted, owner), null);
  assert.equal(readPendingPost(restarted, other), second);
});

test('reconnect and foreground coalesce read refreshes and stop when offline or disposed', async t => {
  const { connectMobileConnectivity } = await import('../../lib/mobile-connectivity.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = new EventTarget();
  const controller = new AbortController();
  const offline = [];
  let isOnline = false;
  let refreshes = 0;
  const resume = connectMobileConnectivity(events, () => isOnline, value => offline.push(value), () => refreshes++, controller.signal);
  assert.deepEqual(offline, [true]);
  isOnline = true;
  events.dispatchEvent(new Event('online'));
  resume();
  t.mock.timers.tick(100);
  assert.equal(refreshes, 1);
  assert.equal(offline.at(-1), false);

  resume();
  isOnline = false;
  events.dispatchEvent(new Event('offline'));
  t.mock.timers.tick(100);
  assert.equal(refreshes, 1);
  assert.equal(offline.at(-1), true);

  isOnline = true;
  events.dispatchEvent(new Event('online'));
  controller.abort();
  t.mock.timers.tick(100);
  events.dispatchEvent(new Event('online'));
  resume();
  assert.equal(refreshes, 1);
});
