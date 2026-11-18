// Sign-in settings for the phone app (task P4-14). None of these are secrets. The tenant and the API are
// extension/auth-config.js's; mobile/test/auth.test.ts checks they match. The phone signs in as the "Bluff
// extension" registration, which infra/mobile-redirect.sh gives a mobile redirect, bluff://auth (the app's
// scheme in app.json): that registration already has the API permission, admin consent and the user flow.
const TENANT_ID = '9d348d6b-409c-4c2c-9e03-4f63e0b8b830';
const AUTHORITY = `https://bluffauth.ciamlogin.com/${TENANT_ID}/`;
const API_CLIENT_ID = '077f7e89-9a6c-4bab-b50c-840c55328778';

export const AUTH = {
  tenantId: TENANT_ID,
  authority: AUTHORITY,
  authorizationEndpoint: `${AUTHORITY}oauth2/v2.0/authorize`,
  tokenEndpoint: `${AUTHORITY}oauth2/v2.0/token`,
  clientId: 'a88e59f7-0e3d-449f-8cc8-14913dc99295',
  redirectUri: 'bluff://auth',
  apiScope: `api://${API_CLIENT_ID}/audio.stream`,
  // offline_access gives a refresh token, so the phone renews without opening the browser again.
  scope: `api://${API_CLIENT_ID}/audio.stream openid offline_access`,
} as const;

// The hosted API, as the extension's (extension/api-url.js).
export const API_URL = 'wss://bluff-api-3e5ed6.azurewebsites.net';
