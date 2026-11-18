// Sign-in on the phone (task P4-14): the system browser (ASWebAuthenticationSession on iOS, Custom Tabs on
// Android, through expo-web-browser) with PKCE, the refresh token in the secure store, the access token in
// memory. The logic is in pkce.ts and credentials.ts, tested in Node; this file only joins them to Expo.
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { AUTH } from './auth-config.ts';
import { forget, keepRefreshToken, refreshTokenFrom } from './credentials.ts';
import { type Tokens, authorizeUrl, challengeFor, codeFromRedirect, isScopeRefusal, randomString, refreshRequestBody, tokenRequestBody, tokensFrom } from './pkce.ts';

const randomBytes = (n: number) => Crypto.getRandomBytes(n);
const sha256 = async (bytes: Uint8Array) => new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes)));

async function postToken(body: string): Promise<Tokens> {
  const response = await fetch(AUTH.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const tokens = tokensFrom(await response.json().catch(() => null));
  await keepRefreshToken(SecureStore, tokens.refreshToken, SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY);
  return tokens;
}

// Opens the browser for the Bluff sign-in. Resolves with the tokens, or null if the person closed it. If the
// tenant refuses offline_access, it is tried once more with the API scope alone (no renewal without the browser).
export async function signIn(): Promise<Tokens | null> {
  try {
    return await signInWith(AUTH.scope);
  } catch (error) {
    if (!isScopeRefusal(error)) throw error;
    return signInWith(AUTH.apiScope);
  }
}

async function signInWith(scope: string): Promise<Tokens | null> {
  const verifier = randomString(randomBytes);
  const state = randomString(randomBytes, 16);
  const url = authorizeUrl({ ...AUTH, scope, challenge: await challengeFor(verifier, sha256), state });
  const result = await WebBrowser.openAuthSessionAsync(url, AUTH.redirectUri);
  if (result.type !== 'success') return null;
  const code = codeFromRedirect(result.url, state, AUTH.redirectUri);
  return postToken(tokenRequestBody({ ...AUTH, scope, code, verifier }));
}

// A fresh access token from the kept refresh token, without the browser; null if there is none or it failed.
export async function renew(): Promise<Tokens | null> {
  const refreshToken = await refreshTokenFrom(SecureStore);
  if (!refreshToken) return null;
  try {
    return await postToken(refreshRequestBody({ ...AUTH, refreshToken }));
  } catch {
    await forget(SecureStore);
    return null;
  }
}

export const signOut = () => forget(SecureStore);
