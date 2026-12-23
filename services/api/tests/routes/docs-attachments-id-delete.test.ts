import 'mocha';
import 'should';
import request from 'supertest';
import { Application } from 'express';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';
import {
  ATT_ID, COMMAND_SUBJECT_PREFIX as C, docsAvailable, failure, itRespectsModuleState, success,
  expectedActor,
} from '../helpers/docs-module';
import { docsModule } from '../../lib/modules/registry';

const METHOD = `attachments.${ATT_ID}.delete`;
const URL = `/api/docs/attachments/${ATT_ID}`;

describe('DELETE /api/docs/attachments/:id (requirement 792)', () => {
  let application: Application;
  before(() => { application = start(); });
  afterEach(() => docsModule.stop());

  const call = (url: string = URL, token = 'token_01_user') =>
    request(application).delete(url).set('Authorization', `Bearer ${token}`);

  it('[DOC-26] publishes the module command with the person identity and answers its reply', async () => {
    await docsAvailable();
    fakeBus.moduleReply(METHOD, success({ id: ATT_ID }));
    const res = await call();
    res.status.should.equal(200);
    res.body.should.deepEqual({ id: ATT_ID });
    fakeBus.lastModule!.should.deepEqual({
      kind: 'command', method: METHOD, subject: C + METHOD, payload: { actor: expectedActor('token_01_user') },
    });
  });

  it('[DOC-26] an admin removes it the same way', async () => {
    await docsAvailable();
    fakeBus.moduleReply(METHOD, success({ id: ATT_ID }));
    const res = await call(URL, 'token_03_admin');
    res.status.should.equal(200);
    fakeBus.lastModule!.payload.should.deepEqual({ actor: expectedActor('token_03_admin') });
  });

  it('[DOC-E29] the module refuses it without permission: 403 permission_denied', async () => {
    await docsAvailable();
    fakeBus.moduleReply(METHOD, failure('permission_denied', 'Permission denied'));
    const res = await call();
    res.status.should.equal(403);
    res.body.should.deepEqual({ code: 'permission_denied', message: 'Permission denied' });
  });

  it('[DOC-E29] the attachment no longer exists: 404 attachment_not_found', async () => {
    await docsAvailable();
    fakeBus.moduleReply(METHOD, failure('attachment_not_found', 'Attachment not found'));
    const res = await call();
    res.status.should.equal(404);
    res.body.should.deepEqual({ code: 'attachment_not_found', message: 'Attachment not found' });
  });

  it('[DOC-E4] an id that is not a ULID answers 404 without reaching the bus', async () => {
    await docsAvailable();
    for (const id of [`${ATT_ID}.%3E`, '%2A', 'abc']) {
      const res = await call(`/api/docs/attachments/${id}`);
      res.status.should.equal(404);
      res.body.should.deepEqual({ code: 'attachment_not_found', message: 'Adjunto no encontrado' });
    }
    fakeBus.moduleSent.length.should.equal(0);
  });

  it('[DOC-E3] a client user and an identity without admin or user get 403 before the bus', async () => {
    await docsAvailable();
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      const res = await call(URL, token);
      res.status.should.equal(403);
      res.body.should.deepEqual({ code: 'access_denied', message: 'Access denied' });
    }
    fakeBus.moduleSent.length.should.equal(0);
  });

  itRespectsModuleState(() => application, URL, 'token_01_user', '[DOC-E1] [DOC-E2] respects the module state', { method: 'delete' });
});
