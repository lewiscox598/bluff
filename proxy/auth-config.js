// Sign-in settings for Bluff's External ID tenant (plan task 2; values from infra/entra-setup.sh, run by
// Lewis on 2026-11-16). None of these are secrets. proxy/auth-config.js is an exact copy, checked by
// proxy/auth-config.test.js.
//
// The addresses are as the tenant's metadata document gives them (fetched 2026-11-16); the authorise and
// token endpoints come from the authority, in pkce.js. Note the issuer's
// host is the tenant ID, not "bluffauth": tokens must be checked against it exactly.
const TENANT_ID = '9d348d6b-409c-4c2c-9e03-4f63e0b8b830';
const AUTHORITY = `https://bluffauth.ciamlogin.com/${TENANT_ID}/`;
const API_CLIENT_ID = '077f7e89-9a6c-4bab-b50c-840c55328778';

export const AUTH = {
  tenantId: TENANT_ID,
  domain: 'bluffauth.onmicrosoft.com',
  authority: AUTHORITY,
  metadataUrl: `${AUTHORITY}v2.0/.well-known/openid-configuration`,
  issuer: `https://${TENANT_ID}.ciamlogin.com/${TENANT_ID}/v2.0`,
  jwksUri: `${AUTHORITY}discovery/v2.0/keys`,
  // The "Bluff extension" registration (a SPA with no secret) signs in.
  clientId: 'a88e59f7-0e3d-449f-8cc8-14913dc99295',
  redirectUri: 'https://ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org/',
  // The "Bluff API" registration: v2 access tokens carry its client ID as the audience.
  apiClientId: API_CLIENT_ID,
  apiScope: `api://${API_CLIENT_ID}/audio.stream`,
  scopeName: 'audio.stream',
  siteClientId: '5baf5887-ae14-49c3-9b2b-9a47fb71ad1f',
  userFlowId: '6690a54c-20c7-4ffb-9252-17558132c0fb',
};

export function isConfigured() {
  return !Object.values(AUTH).some((value) => String(value).startsWith('PASTE_'));
}
