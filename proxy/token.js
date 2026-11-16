// Checking an External ID access token for the API (task P3-14; plan task 5; security items 1 and 2).
//
// A token is accepted only if it is signed by one of the tenant's published keys, with RS256 (so "none" and
// every other algorithm are refused), and carries exactly the tenant's issuer (whose host is the tenant ID,
// not "bluffauth"), exactly the Bluff API's client ID as its audience, version 2.0, audio.stream among its
// scopes, and an object ID. Expiry and not-before allow CLOCK_SKEW_SECONDS. The user is then known by
// 'entra:<oid>', as on the site (the oid is the same across the tenant's apps; sub is not).
//
// The keys come from the tenant's jwks_uri through jose's createRemoteJWKSet, which caches them and fetches
// again when a token names a key it does not have (after a short cooldown), so a key rotation is picked up.
// Nothing here logs: the caller logs only the reason class this returns, never the token or a claim.
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { AUTH } from './auth-config.js';

export const CLOCK_SKEW_SECONDS = 60;
const OID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class TokenError extends Error {
  // reason: one of expired, signature, claims, scope, version, malformed, keys (safe to log and send).
  constructor(reason) { super(reason); this.reason = reason; }
}

// keys: a jose key set; the tenant's remote one by default. now: for tests.
export function createTokenVerifier({ keys = createRemoteJWKSet(new URL(AUTH.jwksUri)), now } = {}) {
  return async function verify(token) {
    if (typeof token !== 'string' || token.length > 8192 || token.split('.').length !== 3) throw new TokenError('malformed');
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        algorithms: ['RS256'],
        issuer: AUTH.issuer,
        audience: AUTH.apiClientId,
        clockTolerance: CLOCK_SKEW_SECONDS,
        ...(now ? { currentDate: now() } : {}),
      }));
    } catch (error) {
      if (error instanceof errors.JWTExpired) throw new TokenError('expired');
      if (error instanceof errors.JWTClaimValidationFailed) throw new TokenError('claims');
      if (error instanceof errors.JWKSNoMatchingKey || error instanceof errors.JWSSignatureVerificationFailed) throw new TokenError('signature');
      if (error instanceof errors.JOSEAlgNotAllowed || error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid) throw new TokenError('malformed');
      if (error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) throw new TokenError('keys');
      throw new TokenError(error?.code === 'ERR_JOSE_GENERIC' ? 'keys' : 'malformed');
    }
    if (payload.ver !== '2.0') throw new TokenError('version');
    if (!String(payload.scp ?? '').split(' ').includes(AUTH.scopeName)) throw new TokenError('scope');
    if (!OID.test(payload.oid ?? '')) throw new TokenError('claims');
    return { subject: `entra:${payload.oid}`, expiresAt: payload.exp * 1000 };
  };
}
