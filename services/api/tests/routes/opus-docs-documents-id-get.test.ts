import 'mocha';
import should from 'should';
import request from 'supertest';
import { Application } from 'express';
import { start } from '../mocks/app';
import { fakeBus } from '../mocks/bus';
import { DOC_ID, docsAvailable, failure, itRespectsModuleState, success, expectedActor } from '../helpers/docs-module';
import { docsModule } from '../../lib/modules/registry';

describe('GET /api/opus/docs/documents/:id (S-078)', () => {
  let application: Application;
  before(() => { application = start(); });
  afterEach(() => docsModule.stop());

  const get = (url: string, token = 'token_04_external_user') =>
    request(application).get(url).set('Authorization', `Bearer ${token}`);
  const URL = `/api/opus/docs/documents/${DOC_ID}`;
  const NOT_FOUND = { code: 'document_not_found', message: 'Documento no encontrado' };

  it('S-078 · TS-38: documento público', async () => {
    await docsAvailable();
    const data = { id: DOC_ID, title: 'Manual de uso', visibility: 'public', content: '# Manual', attachments: [] };
    fakeBus.moduleReply('documents.get', success(data));
    const res = await get(URL);
    res.status.should.equal(200);
    res.body.should.deepEqual(data);
    fakeBus.moduleSent.length.should.equal(1);
    (fakeBus.lastModule!.payload as any).should.deepEqual({
      id: DOC_ID, include: ['content', 'attachments'],
      fields: ['id', 'title', 'version', 'visibility', 'createdAt', 'updatedAt'],
      actor: expectedActor('token_04_external_user'),
    });
  });

  it('S-094 · TS-54/55: fields sin ruta y DD-3 se mantiene', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', success({ id: DOC_ID, title: 'Acta', version: 3, visibility: 'public', content: '# Acta', attachments: [] }));
    const res = await get(URL);
    res.status.should.equal(200);
    const fields = (fakeBus.lastModule!.payload as any).fields as string[];
    ['path', 'folderId', 'fileName'].forEach((f) => fields.should.not.containEql(f));
    fields.should.containEql('visibility');
    for (const reply of [{ id: DOC_ID, visibility: 'internal' }, { id: DOC_ID }]) {
      fakeBus.moduleReply('documents.get', success(reply));
      (await get(URL)).status.should.equal(404);
    }
  });

  it('S-078 · TS-39: documento interno', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', success({ id: DOC_ID, visibility: 'internal', content: '# Secreto' }));
    const res = await get(URL, 'token_01_user');
    res.status.should.equal(404);
    res.body.should.deepEqual(NOT_FOUND);
    res.text.should.not.containEql('Secreto');
  });

  it('S-087 · TS-19: documento interno con usuario admin', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', success({ id: DOC_ID, visibility: 'internal', content: '# Secreto' }));
    const res = await get(URL, 'token_03_admin');
    res.status.should.equal(404);
    res.body.should.deepEqual(NOT_FOUND);
    res.text.should.not.containEql('Secreto');
  });

  it('S-078 · TS-40: documento sin visibility falla cerrado', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', success({ id: DOC_ID, content: '# x' }));
    const res = await get(URL);
    res.status.should.equal(404);
    res.body.should.deepEqual(NOT_FOUND);
  });

  it('S-078 · TS-41: inexistente o id malformado', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', failure('document_not_found', 'Documento no encontrado'));
    (await get(URL)).body.should.deepEqual(NOT_FOUND);

    fakeBus.reset();
    const res = await get('/api/opus/docs/documents/abc');
    res.status.should.equal(404);
    res.body.should.deepEqual(NOT_FOUND);
    fakeBus.moduleSent.length.should.equal(0);
  });

  for (const token of ['token_04_external_user', 'token_01_user', 'token_03_admin']) {
    it(`[DOC-30] the portal answer has no attachment uploader name (${token}, DEC-61)`, async () => {
      await docsAvailable();
      const attachment = { id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E0', documentId: DOC_ID, fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1, createdAt: '2026-10-24T12:00:00Z' };
      fakeBus.moduleReply('documents.get', success({
        id: DOC_ID, title: 'Manual', visibility: 'public', content: '# Manual',
        attachments: [
          { ...attachment, uploadedBy: 'zitadel-sub-02', uploadedByName: 'Victor Vidal' },
          { ...attachment, id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E1', uploadedBy: 'zitadel-sub-09', uploadedByName: null },
        ],
      }));
      const res = await get(URL, token);
      res.status.should.equal(200);
      res.body.attachments.should.have.length(2);
      for (const item of res.body.attachments) item.should.not.have.property('uploadedByName');
      res.body.attachments[0].should.deepEqual({ ...attachment, uploadedBy: 'zitadel-sub-02' });
      res.text.should.not.containEql('Victor Vidal');
    });
  }

  it('S-078 · TS-43: rol rechazado', async () => {
    await docsAvailable();
    const res = await get(URL, 'token_08_no_roles');
    res.status.should.equal(403);
    res.body.code.should.equal('access_denied');
    fakeBus.moduleSent.length.should.equal(0);
  });

  itRespectsModuleState(() => application, URL, 'token_04_external_user');
});

describe('GET /api/opus/docs/documents/:id — the module decides the project permission (#636)', () => {
  let application: Application;
  before(() => { application = start(); });
  afterEach(() => docsModule.stop());

  const URL = `/api/opus/docs/documents/${DOC_ID}`;
  const NOT_FOUND = { code: 'document_not_found', message: 'Documento no encontrado' };
  const PUBLIC = { id: DOC_ID, title: 'Manual de uso', visibility: 'public', content: '# Manual', attachments: [] };
  const get = (token: string) => request(application).get(URL).set('Authorization', `Bearer ${token}`);

  for (const token of ['token_04_external_user', 'token_01_user', 'token_03_admin']) {
    it(`[636-AC-01] calls the module as the person of the token (${token}), never as the service`, async () => {
      await docsAvailable();
      fakeBus.moduleReply('documents.get', success(PUBLIC));
      (await get(token)).status.should.equal(200);
      fakeBus.moduleSent.length.should.equal(1);
      const actor = (fakeBus.lastModule!.payload as any).actor;
      // An actor is what keeps jiku-docs from treating the call as its own service, which reads all.
      should.exist(actor);
      actor.should.deepEqual(expectedActor(token));
    });
  }

  it('[636-AC-01] the actor always comes from the token: a request without a token never reaches the module', async () => {
    await docsAvailable();
    const res = await request(application).get(URL);
    res.status.should.equal(401);
    fakeBus.moduleSent.length.should.equal(0);
  });

  it('[DOC-19] a client user reads a public document the module returns, with no project check in the api', async () => {
    await docsAvailable();
    fakeBus.moduleReply('documents.get', success(PUBLIC));
    const res = await get('token_04_external_user');
    res.status.should.equal(200);
    res.body.should.deepEqual(PUBLIC);
    // The only question asked is the module's own, in the person's name.
    fakeBus.moduleSent.map((c) => c.method).should.deepEqual(['documents.get']);
  });

  for (const token of ['token_01_user', 'token_03_admin']) {
    it(`[DOC-19] ${token} reads any public document the module returns`, async () => {
      await docsAvailable();
      fakeBus.moduleReply('documents.get', success(PUBLIC));
      const res = await get(token);
      res.status.should.equal(200);
      res.body.should.deepEqual(PUBLIC);
    });
  }

  it('[DOC-E19] a public document of a project the client user has no permission on answers as one that does not exist', async () => {
    await docsAvailable();
    // jiku-docs answers «not found» to a client user for a document of a project without permission.
    fakeBus.moduleReply('documents.get', failure('document_not_found', 'Document not found'));
    const denied = await get('token_06_external_user_no_permissions');
    fakeBus.moduleReply('documents.get', failure('document_not_found', 'Document not found'));
    const missing = await get('token_04_external_user');
    denied.status.should.equal(404);
    denied.body.should.deepEqual(NOT_FOUND);
    missing.status.should.equal(denied.status);
    missing.body.should.deepEqual(denied.body);
    (fakeBus.moduleSent[0].payload as any).actor.should.deepEqual(expectedActor('token_06_external_user_no_permissions'));
  });

  it('[DOC-E19] the module\'s «permission denied» answers exactly as a document that does not exist, for every role', async () => {
    for (const token of ['token_04_external_user', 'token_06_external_user_no_permissions', 'token_01_user', 'token_03_admin']) {
      await docsAvailable();
      fakeBus.moduleReply('documents.get', failure('permission_denied', 'Sin permiso'));
      const denied = await get(token);
      fakeBus.moduleReply('documents.get', failure('document_not_found', 'Document not found'));
      const missing = await get(token);
      denied.status.should.equal(404);
      denied.body.should.deepEqual(NOT_FOUND);
      missing.status.should.equal(denied.status);
      missing.body.should.deepEqual(denied.body);
      docsModule.stop();
    }
  });

  it('[DOC-E19] a document that is not public answers 404 document_not_found, for every role', async () => {
    for (const token of ['token_04_external_user', 'token_01_user', 'token_03_admin']) {
      await docsAvailable();
      fakeBus.moduleReply('documents.get', success({ ...PUBLIC, visibility: 'internal' }));
      const res = await get(token);
      res.status.should.equal(404);
      res.body.should.deepEqual(NOT_FOUND);
      res.text.should.not.containEql('Manual');
      docsModule.stop();
    }
  });
});
