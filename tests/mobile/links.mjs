import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobilePath} from '../../lib/mobile-links.ts';
import {GET as android} from '../../app/.well-known/assetlinks.json/route.ts';
import {GET as apple} from '../../app/.well-known/apple-app-site-association/route.ts';
const origin = 'https://example.test';
for (const path of ['/people/a','/organizations/b','/communities/mesh','/posts/a','/missions/abc','/fundraising/campaigns/abc','/f/help','/c/abc','/auth/callback?code=abc&next=%2Ffeed','/auth/callback?code=abc&next=%2Fdonations','/auth/confirm?token_hash=abc&type=email']) {
  test(path,()=>assert.equal(mobilePath(origin+path,origin),path));
}
for (const path of ['.evil/posts/x','@evil/posts/x','/api/stripe','/posts/x/edit','/people/../posts/x','/posts/%2Fx','/posts/x#evil','/auth/callback?code=a&code=b','/auth/callback?code=a&next=//evil','/auth/callback?code=a&next=%2Fdonations%2Fprivate','/auth/confirm?redirect=https://evil']) {
  test('reject '+path,()=>assert.equal(mobilePath(origin+path,origin),null));
}
test('associations fail closed without credentials',()=>{
  delete process.env.ALUNA_APPLE_TEAM_ID;
  delete process.env.ALUNA_ANDROID_CERT_SHA256;
  assert.equal(apple(new Request(origin)).status,404);
  assert.equal(android(new Request(origin)).status,404);
});

import {boundedFetch} from '../../lib/mobile-fetch.ts';
test('interrupted upload aborts once and never replays',async()=>{
  let calls=0;
  const send=boundedFetch((_,init)=>new Promise((resolve,reject)=>{
    calls++;
    init.signal.addEventListener('abort',()=>reject(new Error('interrupted')));
  }),10);
  await assert.rejects(send(origin,{method:'POST'}),/interrupted/);
  assert.equal(calls,1);
});
test('slow response succeeds without a retry',async()=>{
  const send=boundedFetch(async()=>{
    await new Promise(resolve=>setTimeout(resolve,20));
    return new Response('ok');
  },500);
  assert.equal(await (await send(origin)).text(),'ok');
});

import { safeAuthDestination } from '../../lib/auth-next.ts';
test('resource links survive the existing sign-in handoff', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  for (const resource of ['people', 'organizations', 'communities', 'posts', 'missions', 'fundraising/campaigns']) {
    const path = '/' + resource + '/' + id;
    assert.equal(mobilePath(origin + path, origin), path);
    assert.equal(safeAuthDestination(path), path);
  }
  assert.equal(safeAuthDestination('/fundraising/example-campaign'), '/fundraising/example-campaign');
  assert.equal(safeAuthDestination('/donations'), '/donations');
  assert.equal(safeAuthDestination('/donations/private'), '/feed');
  assert.equal(safeAuthDestination('/posts/' + id + '/edit'), '/feed');
});
