// The tenant's sign-in settings (plan task 2): the proxy's copy matches the extension's exactly, the values
// are the ones infra/entra-setup.sh printed, and the endpoints are the ones the tenant's metadata document
// gave on 2026-11-16 (quoted below). Offline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AUTH, isConfigured } from './auth-config.js';
import { endpointsFor } from '../extension/pkce.js';

test('the proxy and site copies of auth-config.js are exact', () => {
  const original = readFileSync(new URL('../extension/auth-config.js', import.meta.url), 'utf8');
  for (const copy of ['./auth-config.js', '../site/lib/auth-config.js']) assert.equal(readFileSync(new URL(copy, import.meta.url), 'utf8'), original, copy);
});

test('the settings are the tenant\'s, and its endpoints are as its metadata states', () => {
  assert.equal(isConfigured(), true);
  assert.equal(AUTH.tenantId, '9d348d6b-409c-4c2c-9e03-4f63e0b8b830');
  assert.equal(AUTH.authority, 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/');
  assert.equal(AUTH.metadataUrl, 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/v2.0/.well-known/openid-configuration');
  // From the metadata document: the issuer's host is the tenant ID.
  assert.equal(AUTH.issuer, 'https://9d348d6b-409c-4c2c-9e03-4f63e0b8b830.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/v2.0');
  assert.equal(AUTH.jwksUri, 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/discovery/v2.0/keys');
  assert.deepEqual(endpointsFor(AUTH.authority), {
    authorizationEndpoint: 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/oauth2/v2.0/authorize',
    tokenEndpoint: 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/oauth2/v2.0/token',
  });
  assert.equal(AUTH.clientId, 'a88e59f7-0e3d-449f-8cc8-14913dc99295');
  assert.equal(AUTH.apiClientId, '077f7e89-9a6c-4bab-b50c-840c55328778');
  assert.equal(AUTH.apiScope, 'api://077f7e89-9a6c-4bab-b50c-840c55328778/audio.stream');
  assert.equal(AUTH.redirectUri, 'https://ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org/');
  assert.equal(AUTH.siteClientId, '5baf5887-ae14-49c3-9b2b-9a47fb71ad1f');
  // The extension's key in the manifest gives it the ID the redirect address is registered for.
  assert.match(AUTH.redirectUri, /^https:\/\/ijmnaofgeenpabmhgglmpcibjnepacgf\.chromiumapp\.org\/$/);
  assert.match(readFileSync(new URL('../extension/sign-in.js', import.meta.url), 'utf8'), /endpointsFor\(AUTH\.authority\)/);
});
