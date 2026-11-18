// Where the phone keeps its sign-in (task P4-14). The refresh token goes in the secure store (expo-secure-store:
// the iOS Keychain, Android's Keystore-backed storage), readable only when the phone is unlocked; the access
// token is kept in memory only. Neither is ever logged. Pure: the store is passed in, so this is tested in Node.

export const REFRESH_KEY = 'bluff.refreshToken';

// The part of expo-secure-store this uses.
export type SecureStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: { keychainAccessible?: number }): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

// The access token is renewed this long before it expires, as the extension does (extension/credentials.js).
export const RENEW_BEFORE_MS = 5 * 60_000;
export const needsRenewal = (expiresAt: number, now = Date.now()) => expiresAt - RENEW_BEFORE_MS <= now;

// keychainAccessible: expo-secure-store's WHEN_UNLOCKED_THIS_DEVICE_ONLY, so the token is not in backups or
// moved to another phone.
export async function keepRefreshToken(store: SecureStore, token: string | null, keychainAccessible?: number): Promise<void> {
  if (token) await store.setItemAsync(REFRESH_KEY, token, keychainAccessible === undefined ? undefined : { keychainAccessible });
  else await store.deleteItemAsync(REFRESH_KEY);
}

export const refreshTokenFrom = (store: SecureStore) => store.getItemAsync(REFRESH_KEY);
export const forget = (store: SecureStore) => store.deleteItemAsync(REFRESH_KEY);

// The first message on a socket: the token only. The phone has no test pass and never sends a mode it may not.
export function authMessage(accessToken: string, extra: { mode?: 'review' } = {}) {
  return { type: 'auth', token: accessToken, ...extra };
}
