import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobilePath} from '../../lib/mobile-links.ts';
import {GET as android} from '../../app/.well-known/assetlinks.json/route.ts';
import {GET as apple} from '../../app/.well-known/apple-app-site-association/route.ts';
const origin = 'https://example.test';
for (const path of ['/people/a','/organizations/b','/communities/mesh','/posts/a','/missions/abc','/fundraising/campaigns/abc','/f/help','/c/abc','/auth/callback?code=abc&next=%2Ffeed','/auth/confirm?token_hash=abc&type=email']) {
  test(path,()=>assert.equal(mobilePath(origin+path,origin),path));
}
for (const path of ['.evil/posts/x','@evil/posts/x','/api/stripe','/posts/x/edit','/people/../posts/x','/posts/%2Fx','/posts/x#evil','/auth/callback?code=a&code=b','/auth/callback?code=a&next=//evil','/auth/confirm?redirect=https://evil']) {
  test('reject '+path,()=>assert.equal(mobilePath(origin+path,origin),null));
}
test('associations fail closed without credentials',()=>{
  delete process.env.ALUNA_APPLE_TEAM_ID;
  delete process.env.ALUNA_ANDROID_CERT_SHA256;
  assert.equal(apple().status,404);
  assert.equal(android().status,404);
});
