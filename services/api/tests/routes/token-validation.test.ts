import 'mocha';
import 'should';
import { generateKeyPairSync, KeyObject } from 'crypto';
import request from 'supertest';
import nock from 'nock';
import sinon from 'sinon';
import jwt from 'jsonwebtoken';
import { Application } from 'express';
import { start } from '../mocks/app';
import logger from '../../lib/logger';
import { SystemSetting } from '@jiku/models';
import { synchronizeIdentityKeys } from '../../lib/utils/auth-helper';

const { IDENTITY_URL = '', IDENTITY_ISSUER = '', ZITADEL_PROJECT_ID = '' } = process.env;

/**
 * #626: what the api accepts as a token. Any operation with a role check works as the probe:
 * 401 means the token was refused, 403 means it was accepted with roles that do not reach the
 * operation, 200 means it was accepted with roles that do.
 */
const ROLE_CHECKED = '/api/settings/hours-per-day'; // admin or user

const ROLE = { '275648673470218245': 'grava.id.grava.io' };

function rsaKey(kid: string) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...(pair.publicKey as KeyObject).export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' };
  return { kid, privateKey: pair.privateKey, jwk };
}

function signed(key: ReturnType<typeof rsaKey>, claims: Record<string, unknown>) {
  return (jwt as any).sign(claims, key.privateKey, { algorithm: 'RS256', keyid: key.kid, expiresIn: 600 });
}

function personClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: IDENTITY_ISSUER,
    sub: 'zitadel-sub-626-real',
    aud: ['clientidfake', ZITADEL_PROJECT_ID],
    // Every Zitadel access token carries a token id; an identity token never does (#688).
    jti: '626000000000000100',
    'urn:zitadel:iam:org:project:roles': { user: ROLE },
    [`urn:zitadel:iam:org:project:${ZITADEL_PROJECT_ID}:roles`]: { user: ROLE },
    ...overrides,
  };
}

function get(application: Application, token: string) {
  return request(application).get(ROLE_CHECKED).set('Authorization', `Bearer ${token}`);
}

describe('token validation (#626)', () => {
  let application: Application;
  let warn: sinon.SinonSpy;
  let createdSetting = false;

  before(() => {
    application = start();
    // The probe answers 200 only with the setting in place.
    return SystemSetting.findOrCreate({ where: { key: 'hours_per_day' }, defaults: { key: 'hours_per_day', value: '8' } as any })
      .then(([, created]) => {
        createdSetting = created;
      });
  });

  after(() => {
    // Leave the table as it was: other suites create this setting themselves.
    return createdSetting ? SystemSetting.destroy({ where: { key: 'hours_per_day' } }) : undefined;
  });

  beforeEach(() => {
    warn = sinon.spy(logger, 'warn');
  });

  afterEach(() => {
    warn.restore();
    nock.cleanAll();
  });

  function loggedReason(pattern: RegExp) {
    const lines = warn.getCalls().map((call) => call.args.map(String).join(' '));
    lines.some((line) => pattern.test(line)).should.be.true(`no log line matches ${pattern}: ${JSON.stringify(lines)}`);
  }

  describe('claims of a token whose signature verifies', () => {
    it('[ACC-E1] [626-AC-01] refuses a token of another issuer with 401 unauthorized and logs why', () => {
      return get(application, 'token_foreign_issuer_admin')
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          loggedReason(/issuer/i);
        });
    });

    it('[ACC-E1] [626-AC-01] refuses an admin of another project of the instance with 401 and logs why', () => {
      return get(application, 'token_foreign_project_admin')
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          loggedReason(/audience/i);
        });
    });

    it('[ACC-16] [ACC-E1] refuses a machine token without the project audience: no exception for machines', () => {
      return get(application, 'token_machine_without_audience')
        .expect(401)
        .then((response) => response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' }));
    });

    it('[ACC-16] takes the roles only from the project claim: the generic claim alone gives no roles', () => {
      return get(application, 'token_generic_roles_only_admin')
        .expect(403)
        .then((response) => response.body.code.should.equal('access_denied'));
    });

    it('[ACC-16] [626-AC-02] accepts a machine token with the project audience (aud as one string), with its roles', () => {
      return get(application, 'token_machine_internal_app')
        .expect(403)
        .then((response) => response.body.code.should.equal('access_denied'));
    });

    it('[ACC-16] [626-AC-02] accepts a person token of the product with the same roles as before', () => {
      return get(application, 'token_01_user').expect(200);
    });

    it('[ACC-E1] [688-AC-01] refuses the identity token of a user of the product with 401 unauthorized and logs why', () => {
      return get(application, 'token_identity_user')
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          loggedReason(/not an access token/i);
        });
    });

    it('[ACC-E1] refuses a token with a token id that carries a claim only identity tokens have (nonce)', () => {
      return get(application, 'token_identity_claims_with_jti_user')
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          loggedReason(/not an access token.*nonce/i);
        });
    });
  });

  describe('signature against the provider keys', () => {
    const published = rsaKey('626-published');
    const rotated = rsaKey('626-rotated');
    const unknown = rsaKey('626-never-published');
    let clock: sinon.SinonFakeTimers;

    /** The keys endpoint of the provider, counting how many downloads reach it. */
    function provider(keys: object[], options: { status?: number; delayMs?: number } = {}) {
      const downloads = { count: 0 };
      const scope = nock(IDENTITY_URL).get('/oauth/v2/keys').times(20);
      if (options.delayMs) {
        scope.delay(options.delayMs);
      }
      scope.reply(() => {
        downloads.count += 1;
        return options.status && options.status !== 200 ? [options.status, 'provider down'] : [200, { keys }];
      });
      return downloads;
    }

    beforeEach(() => {
      // Only the wall clock is faked: the interval and the expiry are measured with it, and the
      // timers (the 5 s wait, nock's delays) stay real.
      clock = sinon.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
      nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, { keys: [published.jwk] });
      // The download at start: the keys in memory and the last attempt are now.
      return synchronizeIdentityKeys().then(() => nock.cleanAll());
    });

    afterEach(() => {
      clock.restore();
    });

    after(() => {
      // The clock went ahead: leave the last attempt at the real now for the suites that follow.
      nock(IDENTITY_URL).get('/oauth/v2/keys').reply(200, { keys: [published.jwk] });
      return synchronizeIdentityKeys().then(() => nock.cleanAll());
    });

    it('[ACC-16] accepts a real token signed with a published key, of the issuer and with the audience, without downloading', () => {
      const downloads = provider([published.jwk]);
      return get(application, signed(published, personClaims()))
        .expect(200)
        .then(() => downloads.count.should.equal(0));
    });

    it('[ACC-16] on an unknown key, once the interval passed, downloads the keys once and accepts the rotated key', () => {
      const downloads = provider([published.jwk, rotated.jwk]);
      clock.tick(30_000);
      return get(application, signed(rotated, personClaims()))
        .expect(200)
        .then(() => downloads.count.should.equal(1));
    });

    it('[ACC-16] refuses an unknown key within the interval without downloading the keys', () => {
      const downloads = provider([published.jwk, rotated.jwk]);
      clock.tick(29_000);
      return get(application, signed(rotated, personClaims()))
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          downloads.count.should.equal(0);
          loggedReason(/unknown signing key/i);
        });
    });

    it('[ACC-16] many tokens with unknown keys cause at most one download per interval', async () => {
      const downloads = provider([published.jwk]);
      clock.tick(30_000);
      for (let i = 0; i < 5; i += 1) {
        await get(application, signed(unknown, personClaims())).expect(401);
      }
      downloads.count.should.equal(1);
      clock.tick(30_000);
      await get(application, signed(unknown, personClaims())).expect(401);
      downloads.count.should.equal(2);
    });

    it('[ACC-16] requests that arrive during a download wait for that same download', async () => {
      const downloads = provider([published.jwk, rotated.jwk], { delayMs: 300 });
      clock.tick(30_000);
      const responses = await Promise.all(
        Array.from({ length: 6 }, () => get(application, signed(rotated, personClaims())))
      );
      responses.map((response) => response.status).should.eql([200, 200, 200, 200, 200, 200]);
      downloads.count.should.equal(1);
    });

    it('[ACC-16] the keys expire 10 minutes after the last download: a key the provider stopped publishing is refused', async () => {
      const downloads = provider([rotated.jwk]);
      clock.tick(9 * 60_000);
      await get(application, signed(published, personClaims())).expect(200);
      downloads.count.should.equal(0);
      clock.tick(60_000);
      await get(application, signed(published, personClaims())).expect(401);
      downloads.count.should.equal(1);
      // The new keys are in memory: the rotated key is accepted without another download.
      await get(application, signed(rotated, personClaims())).expect(200);
      downloads.count.should.equal(1);
    });

    it('[ACC-E8] the download fails: unknown key 401 with the reason in the log, the old keys keep validating past their expiry, the next attempt waits the interval', async () => {
      const downloads = provider([], { status: 503 });
      clock.tick(11 * 60_000);
      const refused = await get(application, signed(rotated, personClaims())).expect(401);
      refused.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
      downloads.count.should.equal(1);
      loggedReason(/download of the keys failed.*503/i);
      // The keys it had are kept, though their expiry passed.
      await get(application, signed(published, personClaims())).expect(200);
      await get(application, signed(rotated, personClaims())).expect(401);
      downloads.count.should.equal(1);
      clock.tick(30_000);
      await get(application, signed(published, personClaims())).expect(200);
      downloads.count.should.equal(2);
    });

    it('[ACC-E8] the provider does not answer within 5 s: unknown key 401, the reason in the log, the old keys still validate', async function () {
      this.timeout(20_000);
      const downloads = provider([published.jwk, rotated.jwk], { delayMs: 6_000 });
      clock.tick(30_000);
      const started = process.hrtime.bigint();
      await get(application, signed(rotated, personClaims())).expect(401);
      const waitedMs = Number(process.hrtime.bigint() - started) / 1e6;
      waitedMs.should.be.within(4_500, 5_900);
      downloads.count.should.equal(1);
      loggedReason(/download of the keys failed.*timeout/i);
      await get(application, signed(published, personClaims())).expect(200);
      downloads.count.should.equal(1);
    });

    it('[ACC-E1] refuses a token signed with a key the provider does not publish, after one download', () => {
      const downloads = provider([published.jwk]);
      clock.tick(30_000);
      return get(application, signed(unknown, personClaims()))
        .expect(401)
        .then((response) => {
          response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
          downloads.count.should.equal(1);
        });
    });

    it('[ACC-E1] refuses a real, well-signed token of another issuer', () => {
      return get(application, signed(published, personClaims({ iss: 'https://other-instance.example.com' })))
        .expect(401);
    });

    it('[ACC-E1] [626-AC-01] refuses a real, well-signed token of another project', () => {
      const other = '999999999999999999';
      return get(application, signed(published, personClaims({
        aud: ['clientidfake', other],
        [`urn:zitadel:iam:org:project:${ZITADEL_PROJECT_ID}:roles`]: undefined,
        [`urn:zitadel:iam:org:project:${other}:roles`]: { admin: ROLE },
        'urn:zitadel:iam:org:project:roles': { admin: ROLE },
      })))
        .expect(401);
    });

    describe('token type (#688)', () => {
      const identity = () => {
        const { jti, ...claims } = personClaims({
          azp: 'clientidfake',
          auth_time: Math.floor(Date.now() / 1000),
          sid: 'V1_688',
          at_hash: 'pXvlh1mHNUBH4EGySpYzYA',
        }) as Record<string, unknown>;
        return claims;
      };

      it('[ACC-16] [ACC-E1] refuses a real, well-signed identity token of the product, with its roles and audience', () => {
        return get(application, signed(published, identity()))
          .expect(401)
          .then((response) => {
            response.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
            loggedReason(/not an access token.*jti/i);
          });
      });

      it('[ACC-16] [ACC-E1] refuses a real token without a token id even without other identity claims', () => {
        const { jti, ...claims } = personClaims() as Record<string, unknown>;
        return get(application, signed(published, claims)).expect(401);
      });

      for (const claim of ['nonce', 'at_hash', 'c_hash']) {
        it(`[ACC-16] [ACC-E1] refuses a real token with a token id that carries \`${claim}\``, () => {
          return get(application, signed(published, personClaims({ [claim]: 'x-688' })))
            .expect(401)
            .then(() => loggedReason(new RegExp(`not an access token.*${claim}`, 'i')));
        });
      }

      it('[ACC-16] [688-AC-01] still accepts a real access token that carries `azp` and `client_id`', () => {
        return get(application, signed(published, personClaims({ azp: 'clientidfake', client_id: 'clientidfake' })))
          .expect(200);
      });
    });

    it('[ACC-E1] refuses an expired token', () => {
      const expired = (jwt as any).sign(
        { ...personClaims(), exp: Math.floor(Date.now() / 1000) - 60 },
        published.privateKey,
        { algorithm: 'RS256', keyid: published.kid }
      );
      return get(application, expired).expect(401);
    });
  });
});
