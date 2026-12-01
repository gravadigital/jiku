import 'mocha';
import 'should';
import request from 'supertest';
import { Application } from 'express';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';

const ROUTE_NOT_FOUND = { code: 'not_found', message: 'Ruta no encontrada' };

/**
 * #677: a path no route serves answers 404 with the error shape of the whole api (`{ code, message }`,
 * the `Error` schema of the contract), not Express's HTML page. The token is still checked first:
 * without one, any path is 401 (see `auth-global.test.ts`).
 */
describe('unknown api route (#677)', () => {
  let application: Application;

  before(() => {
    application = start();
  });

  for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) {
    it(`[677-AC-01] ${method.toUpperCase()} on a path no route serves answers 404 not_found as JSON`, async () => {
      const res = await request(application)
        [method]('/api/route-that-does-not-exist/1')
        .set('Authorization', 'Bearer token_03_admin');
      res.status.should.equal(404);
      res.headers['content-type'].should.match(/^application\/json/);
      res.body.should.deepEqual(ROUTE_NOT_FOUND);
      fakeBus.sent.length.should.equal(0);
    });
  }

  it('[677-AC-01] a path outside /api that no route serves answers the same 404', async () => {
    const res = await request(application).get('/nothing-here').set('Authorization', 'Bearer token_01_user');
    res.status.should.equal(404);
    res.body.should.deepEqual(ROUTE_NOT_FOUND);
  });

  it('[677-AC-01] without a token an unknown path is still 401, before the 404', async () => {
    const res = await request(application).get('/api/route-that-does-not-exist');
    res.status.should.equal(401);
    res.body.code.should.equal('unauthorized');
  });
});
