import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { GET as android } from '../../app/.well-known/assetlinks.json/route.ts';
import { GET as apple } from '../../app/.well-known/apple-app-site-association/route.ts';

const applePath = '/.well-known/apple-app-site-association';
const androidPath = '/.well-known/assetlinks.json';
const fixturePrefix = 'A1B2C3D4E5';
const fixtureFingerprint = Array(32).fill('AB').join(':');
const fixtureHost = 'aluna-association.example.test';
const request = path => new Request('https://' + fixtureHost + path);
const require = createRequire(import.meta.url);
const nextServer = pathToFileURL(require.resolve('next/server.js')).href;
const authProxy = 'data:text/javascript,export const refreshSession = () => Response.json({ authenticated: true });';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next(nextServer, context);
    if (specifier === '@/lib/supabase/proxy') return { shortCircuit: true, url: authProxy };
    return next(specifier, context);
  },
});
const { middleware } = await import('../../middleware.ts');
const { NextRequest } = await import(nextServer);
hooks.deregister();

test('valid association settings emit JSON for the shared application ID and native routes', async t => {
  const beforeApple = process.env.ALUNA_APPLE_TEAM_ID;
  const beforeAndroid = process.env.ALUNA_ANDROID_CERT_SHA256;
  const beforeHost = process.env.ALUNA_MOBILE_ASSOCIATION_HOST;
  t.after(() => {
    if (beforeApple === undefined) delete process.env.ALUNA_APPLE_TEAM_ID;
    else process.env.ALUNA_APPLE_TEAM_ID = beforeApple;
    if (beforeAndroid === undefined) delete process.env.ALUNA_ANDROID_CERT_SHA256;
    else process.env.ALUNA_ANDROID_CERT_SHA256 = beforeAndroid;
    if (beforeHost === undefined) delete process.env.ALUNA_MOBILE_ASSOCIATION_HOST;
    else process.env.ALUNA_MOBILE_ASSOCIATION_HOST = beforeHost;
  });
  process.env.ALUNA_APPLE_TEAM_ID = fixturePrefix;
  process.env.ALUNA_ANDROID_CERT_SHA256 = fixtureFingerprint;
  delete process.env.ALUNA_MOBILE_ASSOCIATION_HOST;
  assert.equal(apple(request(applePath)).status, 404);
  assert.equal(android(request(androidPath)).status, 404);
  process.env.ALUNA_MOBILE_ASSOCIATION_HOST = fixtureHost;

  const aasa = apple(request(applePath));
  const dal = android(request(androidPath));
  for (const response of [aasa, dal]) {
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    assert.equal(response.headers.get('location'), null);
  }

  assert.deepEqual(await dal.json(), [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: 'network.aluna.app', sha256_cert_fingerprints: [fixtureFingerprint] },
  }]);
  const [{ appID, paths }] = (await aasa.json()).applinks.details;
  assert.equal(appID, fixturePrefix + '.network.aluna.app');
  const manifest = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const androidRoutes = [...manifest.matchAll(/android:path(Prefix)?="([^"]+)"/g)]
    .map(([, prefix, path]) => prefix ? path + '*' : path);
  assert.deepEqual([...paths].sort(), androidRoutes.sort());
  assert.match(manifest, /android:autoVerify="true"/);
  const entitlements = readFileSync(new URL('../../ios/App/App/App.entitlements', import.meta.url), 'utf8');
  assert.ok(entitlements.includes('applinks:$(ALUNA_DOMAIN)'));
  for (const other of ['https://other-preview.example.test', 'https://' + fixtureHost + ':8443']) {
    assert.equal(apple(new Request(other + applePath)).status, 404);
    assert.equal(android(new Request(other + androidPath)).status, 404);
  }

  process.env.ALUNA_APPLE_TEAM_ID = 'not-a-valid-prefix';
  process.env.ALUNA_ANDROID_CERT_SHA256 = fixtureFingerprint.toLowerCase();
  assert.equal(apple(request(applePath)).status, 404);
  assert.equal(android(request(androidPath)).status, 404);
});

test('association fetches stay on their requested host without touching app authentication or canonical redirect', async t => {
  const previous = { VERCEL_ENV: process.env.VERCEL_ENV, ALUNA_SITE_URL: process.env.ALUNA_SITE_URL };
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  process.env.VERCEL_ENV = 'production';
  process.env.ALUNA_SITE_URL = 'https://aluna-canonical.example.test';
  const host = 'https://aluna-association-fixture.vercel.app';

  for (const path of [applePath, androidPath]) {
    const response = middleware(new NextRequest(host + path));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-middleware-next'), '1');
    assert.equal(response.headers.get('location'), null);
  }

  const page = middleware(new NextRequest(host + '/feed?tab=recent'));
  assert.equal(page.status, 308);
  assert.equal(page.headers.get('location'), 'https://aluna-canonical.example.test/feed?tab=recent');

  const normal = middleware(new NextRequest('https://aluna-canonical.example.test/feed'));
  assert.deepEqual(await normal.json(), { authenticated: true });
});
