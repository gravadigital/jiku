import 'mocha';
import 'should';
import { generateKeyPairSync, KeyObject } from 'crypto';
import nock from 'nock';
import jwt from 'jsonwebtoken';
import * as authHelper from '../../lib/utils/auth-helper';
const {getKey, getKeys, synchronizeIdentityKeys} = authHelper;
const {IDENTITY_URL = '', IDENTITY_ISSUER = '', ZITADEL_PROJECT_ID = ''} = process.env;

const KEY = {
  'use': 'sig',
  'kty': 'RSA',
  'kid': '264479401285013507',
  'alg': 'RS256',
  'n': '2oTnjyYY5_c9K0LakdT_jkynJYZIbjxpuJZrdq36NMujuaVu8eufMd28NQltDGCG-JTt8M2CmhIQJH7K3CKp0OqeYeolowVWtcXBzyWVJbntaPtqKx8xOXb-pknrMbCkGsxFk_Bqx6jlqHAN8kS2iZtVdp9Fcc-y_lA3CwBTQUyqZckXRmbJZKlSkP7HZlBs-1eFvqGhFXrkkqLl3LibefKbztGV63csjBTrv7i6rL7vEHOH0xwntVlmVvBQNxmDjDv1MxQQvDTUsyw-hWUpIWVBCqszcfiYdDWWxW2uWMuYaOb0mhs0OIm0YbOM_r2TEMMXwESNF0hSBwXUGuckpQ',
  'e': 'AQAB'
};

describe('Utils auth-helper', () => {
  afterEach(() => {
    nock.cleanAll();
  });

  it('should pass - request identity keys and setting keys', () => {
    nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, {keys: [KEY]});
    return synchronizeIdentityKeys()
      .then(() => {
        getKeys().should.be.containDeep([KEY]);
      });
  });

  it('should pass - create public key with verifying key', () => {
    nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, {keys: [KEY]});
    return synchronizeIdentityKeys()
      .then(() => new Promise<void>((resolve) => getKey({alg: 'RS256', kid: KEY.kid, typ: 'JWT'}, (error, publicKey) => {
        (error === null || (error as unknown) === false).should.be.true();
        (publicKey as object).should.be.type('object');
        resolve();
      })));
  });

  it('should fail - an unknown key right after a download is refused without downloading again', () => {
    nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, {keys: [KEY]});
    return synchronizeIdentityKeys()
      .then(() => {
        const again = nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, {keys: [KEY]});
        return new Promise<void>((resolve) => getKey({alg: 'RS256', kid: '264479401285013505', typ: 'JWT'}, (error) => {
          (error as Error).message.should.match(/unknown signing key "264479401285013505"/);
          again.isDone().should.be.false();
          resolve();
        }));
      });
  });

  describe('without KEY_SYNC_ATTEMPS (#635)', () => {
    const HELPER = require.resolve('../../lib/utils/auth-helper');
    const original = process.env.KEY_SYNC_ATTEMPS;

    after(() => {
      if (original === undefined) {
        delete process.env.KEY_SYNC_ATTEMPS;
      } else {
        process.env.KEY_SYNC_ATTEMPS = original;
      }
    });

    /** A fresh copy of the module, loaded with the variable as given: as the api starts. */
    function freshHelper(value: string | undefined): typeof authHelper {
      if (value === undefined) {
        delete process.env.KEY_SYNC_ATTEMPS;
      } else {
        process.env.KEY_SYNC_ATTEMPS = value;
      }
      delete require.cache[HELPER];
      const helper = require(HELPER);
      delete require.cache[HELPER];
      return helper;
    }

    for (const value of [undefined, '0', '3', 'not-a-number']) {
      it(`[635-AC-01] starts and validates a real token with KEY_SYNC_ATTEMPS ${value === undefined ? 'unset' : `= ${value}`}, with one download per attempt`, async () => {
        const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
        const kid = `635-${value ?? 'unset'}`;
        const jwk = { ...(pair.publicKey as KeyObject).export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' };
        const token = (jwt as any).sign(
          {
            iss: IDENTITY_ISSUER,
            sub: 'zitadel-sub-635',
            aud: [ZITADEL_PROJECT_ID],
            jti: '635000000000000001', // an access token, as Zitadel issues it (#688)
            [`urn:zitadel:iam:org:project:${ZITADEL_PROJECT_ID}:roles`]: { user: {} },
          },
          pair.privateKey,
          { algorithm: 'RS256', keyid: kid, expiresIn: 600 }
        );
        let downloads = 0;
        nock(IDENTITY_URL).get('/oauth/v2/keys').times(10).reply(() => {
          downloads += 1;
          return [200, { keys: [jwk] }];
        });
        const helper = freshHelper(value);
        // The api's start: the first download.
        await helper.synchronizeIdentityKeys();
        downloads.should.equal(1);
        const decoded = await helper.decodeAuthToken(token);
        decoded.sub.should.equal('zitadel-sub-635');
        downloads.should.equal(1);
      });
    }
  });
});
