import axios from 'axios';
import {createPublicKey, KeyObject} from 'crypto';
import jwt, {Jwt, JwtHeader, JwtPayload, SigningKeyCallback} from 'jsonwebtoken';
import logger from '../logger';
import { DecodedToken } from '../interfaces/decoded-token';
const IDENTITY_URL = process.env.IDENTITY_URL as string;

/**
 * How the api keeps the provider's public keys (#635, DEC-T37). Fixed values, not configurable:
 * - intervalo mínimo entre descargas de claves: at most one download per interval per replica,
 *   counted from the start of the previous attempt, whatever its result;
 * - vigencia de las claves en cache: past it, the next token triggers a download;
 * - espera de la descarga de claves: how long a download may take.
 * A failed download keeps the keys there were, even past their expiry.
 */
const MIN_DOWNLOAD_INTERVAL_MS = 30_000;
const KEYS_TTL_MS = 10 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 5_000;

type T = Jwt | JwtPayload | string;
interface KeyInterface {
  use: string;
  kty: string;
  kid: string;
  alg: 'RS256';
  n: string;
  e: string;
}

let keys: KeyInterface[] = [];
/** When the last download started (any result) and when the last one succeeded; `null`: never. */
let lastAttemptAt: number | null = null;
let lastSuccessAt: number | null = null;
/** The download in progress: every request that needs the keys meanwhile waits for this one. */
let inFlight: Promise<void> | null = null;
/** Why the last download failed, for the log of the tokens it leaves refused; `null` if it did not. */
let lastFailure: string | null = null;

function downloadReason(error: any): string {
  if (error?.response?.status) {
    return `the provider answered ${error.response.status}`;
  }
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT' || /timeout/i.test(error?.message || '')) {
    return `timeout: no answer within ${DOWNLOAD_TIMEOUT_MS} ms`;
  }
  return error?.message || String(error);
}

/** One download of the keys, shared by whoever asks while it runs. Rejects when it fails. */
function downloadKeys(): Promise<void> {
  if (inFlight) {
    return inFlight;
  }
  lastAttemptAt = Date.now();
  inFlight = axios.get<{keys: KeyInterface[]}>(`${IDENTITY_URL}/oauth/v2/keys`, {timeout: DOWNLOAD_TIMEOUT_MS})
    .then(({data}) => {
      if (!data || !Array.isArray(data.keys)) {
        throw new Error('the provider answered without a list of keys');
      }
      keys = data.keys;
      lastSuccessAt = Date.now();
      lastFailure = null;
    })
    .catch((error) => {
      lastFailure = downloadReason(error);
      throw new Error(`The identity provider keys could not be downloaded (${lastFailure}); ` +
        `keeping the ${keys.length} key(s) there were`);
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/**
 * The download at start (app.ts). It is an attempt like any other: it starts the interval. A failure
 * rejects, so the api does not start without keys.
 */
function synchronizeIdentityKeys(): Promise<void> {
  if (!IDENTITY_URL) {
    return Promise.resolve();
  }
  return downloadKeys();
}

/**
 * Downloads the keys if the interval since the previous attempt passed, or waits for the download
 * in progress. Never rejects: a failure is logged, and the keys there were stay.
 */
function refreshKeys(): Promise<void> {
  if (!IDENTITY_URL) {
    return Promise.resolve();
  }
  const download = inFlight
    || (lastAttemptAt === null || Date.now() - lastAttemptAt >= MIN_DOWNLOAD_INTERVAL_MS ? downloadKeys() : null);
  if (!download) {
    return Promise.resolve();
  }
  return download.catch((error: Error) => {
    logger.error(error.message);
  });
}

function keysExpired(): boolean {
  return lastSuccessAt === null || Date.now() - lastSuccessAt >= KEYS_TTL_MS;
}

function findKey(kid: string | undefined): KeyInterface | undefined {
  return keys.find((key) => key.kid === kid);
}

async function verifyingKeys(header: JwtHeader): Promise<KeyObject> {
  if (inFlight || keysExpired()) {
    await refreshKeys();
  }
  let key = findKey(header.kid);
  if (!key) {
    // One download per attempt, and only once the interval passed: otherwise it is refused as is.
    await refreshKeys();
    key = findKey(header.kid);
  }
  if (!key) {
    const why = lastFailure ? `the last download of the keys failed (${lastFailure})` : 'not among the provider keys';
    throw new Error(`unknown signing key "${header.kid}": ${why}`);
  }
  return createPublicKey({
    key: {kty: key.kty, e: key.e, n: key.n},
    format: 'jwk'
  });
}

function getKey(header: JwtHeader, callback: SigningKeyCallback) {
  // The reason reaches the 401's log line through jsonwebtoken's error (validate-token.ts).
  return verifyingKeys(header)
    .then((publicKey) => callback(null, publicKey), (error: Error) => callback(error));
}

/**
 * What the api expects of every token (#626, DEC-T34): the issuer of the configured instance, as
 * it goes in `iss` (`IDENTITY_ISSUER`, which may differ from `IDENTITY_URL`, the address the keys
 * are fetched from), and the product's project (`ZITADEL_PROJECT_ID`), which must be in `aud` and
 * whose roles claim is the only one read. Read on every call: `assertAuthConfig` refuses to start
 * without them.
 */
function expectedIssuer(): string {
  return (process.env.IDENTITY_ISSUER || '').trim().replace(/\/+$/, '');
}

function projectId(): string {
  return (process.env.ZITADEL_PROJECT_ID || '').trim();
}

/**
 * A token whose signature verifies but that is not for this product, or not an access token. The
 * message is the reason.
 */
class TokenNotForThisProduct extends Error {}

/**
 * Same instance is not enough: another project or organization of the instance signs with the
 * same keys. No exception for machine tokens (CRED-02): they ask for the project audience too.
 */
function assertTokenIsForThisProduct(decoded: DecodedToken): void {
  const issuer = expectedIssuer();
  const tokenIssuer = typeof decoded.iss === 'string' ? decoded.iss.replace(/\/+$/, '') : '';
  if (!issuer || tokenIssuer !== issuer) {
    throw new TokenNotForThisProduct(`issuer "${decoded.iss}" is not the configured issuer "${issuer}"`);
  }
  const project = projectId();
  const audience = Array.isArray(decoded.aud) ? decoded.aud : [decoded.aud];
  if (!project || !audience.includes(project)) {
    throw new TokenNotForThisProduct(`audience ${JSON.stringify(decoded.aud)} does not include the project "${project}"`);
  }
}

/** Claims only an identity token carries (OIDC Core): a token with any of them is not for the api. */
const IDENTITY_TOKEN_CLAIMS = ['nonce', 'at_hash', 'c_hash'] as const;

/**
 * Only access tokens (#688, DEC-T42). Zitadel's identity token has the same issuer, signature,
 * project audience and roles claim as the access token, so those checks do not tell them apart:
 * Zitadel puts a token id (`jti`) in every access token, person or machine, and never in an
 * identity token, and `nonce` / `at_hash` / `c_hash` exist only in identity tokens. `azp` does not
 * discriminate: Zitadel puts it in both.
 */
function assertTokenIsAnAccessToken(decoded: DecodedToken): void {
  if (typeof decoded.jti !== 'string' || decoded.jti === '') {
    throw new TokenNotForThisProduct('not an access token: no token id (jti), as in an identity token');
  }
  const found = IDENTITY_TOKEN_CLAIMS.filter((claim) => decoded[claim] !== undefined);
  if (found.length > 0) {
    throw new TokenNotForThisProduct(`not an access token: it carries ${found.join(', ')}, claims of an identity token`);
  }
}

function decodeAuthToken(token: string): Promise<DecodedToken> {
  return new Promise((resolve, reject) => {
    return jwt.verify(token, getKey, (err: Error | null, decoded: T | undefined) => {
      if (err) {
        return reject(err);
      }
      try {
        assertTokenIsForThisProduct(decoded as DecodedToken);
        assertTokenIsAnAccessToken(decoded as DecodedToken);
      } catch (error) {
        return reject(error);
      }
      return resolve(decoded as DecodedToken);
    });
  });
}

function getKeys() {
  return keys;
}

/**
 * Only the roles claim of the product's project: the generic one carries the roles of whichever
 * project the token was asked for. Without the claim, no roles (ACC-16).
 */
function getRolesFromToken(decodedToken: DecodedToken) {
  const claim = decodedToken[`urn:zitadel:iam:org:project:${projectId()}:roles`];
  if (!claim || typeof claim !== 'object') {
    return [];
  }
  return Object.keys(claim);
}

function getUserInformationFromToken(token: string) {
  if (!IDENTITY_URL) {
    return Promise.resolve(null);
  }
  return axios({
    url: `${IDENTITY_URL}/oidc/v1/userinfo`,
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
    .then(({data}) => {
      return {
        name: data.name,
        email: data.email,
        username: data.preferred_username,
      };
    });
}

export {
  decodeAuthToken,
  expectedIssuer,
  projectId,
  getKey,
  getKeys,
  getRolesFromToken,
  synchronizeIdentityKeys,
  getUserInformationFromToken
};
