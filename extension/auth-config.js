// Sign-in settings for the External ID tenant (plan task 2). None of these are secrets.
// Placeholders until Lewis pastes the values from infra/README.md step 2.
export const AUTH = {
  // Entra admin centre > App registrations > Endpoints > "OpenID Connect metadata document".
  metadataUrl: 'PASTE_OPENID_METADATA_URL',
  // The "Bluff extension" registration's Application (client) ID.
  clientId: 'PASTE_EXTENSION_CLIENT_ID',
  // The "Bluff API" scope, for example api://<API client ID>/audio.stream.
  apiScope: 'PASTE_API_SCOPE',
};

export function isConfigured() {
  return !Object.values(AUTH).some((value) => value.startsWith('PASTE_'));
}
