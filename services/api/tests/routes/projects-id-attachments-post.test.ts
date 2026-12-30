import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import { Attachment, File, Project, User } from '@jiku/models';
import { fakeBus } from '../mocks/bus';

// Tokens of the mock:
// token_01_user          -> sub zitadel-sub-01, role user
// token_03_admin         -> sub zitadel-sub-03, role admin
// token_04_external_user -> sub zitadel-sub-04, role external-user

const PROJECT_ID = 1341;
const MISSING_PROJECT_ID = 1349;

/**
 * POST /api/projects/{id}/attachments (#134): the api authorizes and publishes
 * `projects.{id}.attachments.new`; the fake bus runs core's real command in-process.
 */
describe('POST /api/projects/:id/attachments', () => {
  let application: Application;
  const fileIds: number[] = [];

  async function createFile(uploadedBy = 'zitadel-sub-01', overrides: Record<string, any> = {}): Promise<File> {
    const file = await File.create({
      fileName: 'plano.pdf',
      fileSize: 2048,
      mimeType: 'application/pdf',
      storageKey: `jiku/f/${Math.random().toString(36).slice(2)}.pdf`,
      storageBucket: 'test-bucket',
      storageRegion: 'us-east-1',
      byteStatus: 'pending',
      retentionStatus: 'active',
      uploadedBy,
      ...overrides,
    } as any, { validate: false });
    fileIds.push(file.id);
    return file;
  }

  function post(id: number | string, body: unknown, token = 'token_01_user') {
    return request(application)
      .post(`/api/projects/${id}/attachments`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);
  }

  function projectLinks(): Promise<number> {
    return Attachment.count({ where: { entityType: 'project', entityId: PROJECT_ID } });
  }

  before(async function () {
    this.timeout(30000);
    application = start();

    await User.bulkCreate([
      { id: 'zitadel-sub-01', name: 'User 01', username: 'u01-134', email: 'u01-134@mail.com' },
      { id: 'zitadel-sub-03', name: 'Admin 03', username: 'a03-134', email: 'a03-134@mail.com' },
      { id: 'zitadel-sub-04', name: 'External 04', username: 'e04-134', email: 'e04-134@mail.com' },
    ] as any, { ignoreDuplicates: true });
    await Project.create({
      id: PROJECT_ID, code: 'P134', name: 'Proyecto 134', type: 'comercial', status: 'activo',
      description: 'x', initDate: new Date(), createdBy: 'zitadel-sub-01',
    } as any);
  });

  afterEach(async () => {
    fakeBus.reset();
    await Attachment.destroy({ where: { entityType: 'project', entityId: PROJECT_ID }, force: true });
  });

  after(async () => {
    await File.destroy({ where: { id: fileIds } });
    await Project.destroy({ where: { id: PROJECT_ID } });
    await User.destroy({ where: { id: ['zitadel-sub-01', 'zitadel-sub-03', 'zitadel-sub-04'] } });
  });

  it('[ARC-35] links to a project files the user uploaded and answers 201 with the links created', async () => {
    const f1 = await createFile();
    const f2 = await createFile();

    const response = await post(PROJECT_ID, { fileIds: [f1.id, f2.id] }).expect(201);

    response.body.should.be.an.Array().and.have.length(2);
    response.body.map((a: any) => a.fileId).should.deepEqual([f1.id, f2.id]);
    response.body.forEach((a: any) => {
      a.entityType.should.equal('project');
      a.entityId.should.equal(PROJECT_ID);
      a.fileName.should.equal('plano.pdf');
      a.uploadedBy.should.equal('zitadel-sub-01');
      a.byteStatus.should.equal('uploaded');
    });
    (await projectLinks()).should.equal(2);

    // The link is what the project's attachment list shows (ARC-15).
    const list = await request(application)
      .get(`/api/attachments?entityType=project&entityId=${PROJECT_ID}`)
      .set('Authorization', 'Bearer token_01_user')
      .expect(200);
    list.body.map((a: any) => a.fileId).sort().should.deepEqual([f1.id, f2.id].sort());

    fakeBus.sent.map((sent) => sent.command).should.containEql(`projects.${PROJECT_ID}.attachments.new`);
  });

  it('[ARC-35] files already linked to the project are not duplicated', async () => {
    const f1 = await createFile();
    const f2 = await createFile();
    await post(PROJECT_ID, { fileIds: [f1.id] }).expect(201);

    const response = await post(PROJECT_ID, { fileIds: [f1.id, f2.id, f2.id] }).expect(201);

    response.body.map((a: any) => a.fileId).should.deepEqual([f2.id]);
    (await projectLinks()).should.equal(2);

    const again = await post(PROJECT_ID, { fileIds: [f1.id, f2.id] }).expect(201);
    again.body.should.deepEqual([]);
    (await projectLinks()).should.equal(2);
  });

  it('[ARC-35] an admin links files they uploaded', async () => {
    const own = await createFile('zitadel-sub-03');

    const response = await post(PROJECT_ID, { fileIds: [own.id] }, 'token_03_admin').expect(201);

    response.body.should.have.length(1);
  });

  it('[ARC-35] [ARC-E5] a file that does not exist is rejected and nothing is linked', async () => {
    const f1 = await createFile();

    const response = await post(PROJECT_ID, { fileIds: [f1.id, 99999999] }).expect(400);

    response.body.should.eql({ code: 'invalid_fields', message: 'Alguno de los archivos no existe' });
    (await projectLinks()).should.equal(0);
  });

  it('[ARC-35] [ARC-E6] a file that is not active is rejected', async () => {
    const retired = await createFile('zitadel-sub-01', { retentionStatus: 'deleted' });

    const response = await post(PROJECT_ID, { fileIds: [retired.id] }).expect(400);

    response.body.should.eql({ code: 'invalid_fields', message: 'Alguno de los archivos ya no está disponible' });
  });

  it('[ARC-35] [ARC-E7] a file uploaded by someone else is rejected with 403, also for an admin', async () => {
    const foreign = await createFile('zitadel-sub-01');

    const response = await post(PROJECT_ID, { fileIds: [foreign.id] }, 'token_03_admin').expect(403);

    response.body.should.eql({
      code: 'file_not_owned',
      message: 'Solo se pueden vincular archivos subidos por uno mismo',
    });
    (await projectLinks()).should.equal(0);
  });

  it('[ARC-E19] linking files to a project that does not exist is 400 project_not_found', async () => {
    const f1 = await createFile();

    for (const id of [MISSING_PROJECT_ID, 'abc', '1.edit', '0']) {
      const response = await post(id, { fileIds: [f1.id] }).expect(400);
      response.body.should.eql({ code: 'project_not_found', message: 'Proyecto no encontrado' });
    }
  });

  it('[ARC-E19] without role user or admin is 403 access_denied, before validating the body', async () => {
    for (const token of ['token_04_external_user', 'token_08_no_roles']) {
      const response = await post(PROJECT_ID, { fileIds: 'not-a-list' }, token).expect(403);
      response.body.should.eql({ code: 'access_denied', message: 'Access denied' });
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[ARC-35] the body needs between 1 and 200 positive integer file ids', async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => i + 1);
    for (const body of [{}, { fileIds: [] }, { fileIds: tooMany }, { fileIds: ['x'] }, { fileIds: [1], other: 1 }]) {
      const response = await post(PROJECT_ID, body).expect(400);
      response.body.code.should.equal('invalid_fields');
      response.body.message.should.startWith('Invalid field - ');
    }
    fakeBus.sent.should.have.length(0);
  });

  it('[ARC-08] 12 files already linked to the project and 1 new: only the new one is linked', async () => {
    const linked: File[] = [];
    for (let i = 0; i < 12; i += 1) {
      const file = await createFile();
      await Attachment.create({ entityType: 'project', entityId: PROJECT_ID, fileId: file.id } as any);
      linked.push(file);
    }
    const added = await createFile();

    const response = await post(PROJECT_ID, { fileIds: [...linked.map((file) => file.id), added.id] })
      .expect(201);

    response.body.should.have.length(1);
    response.body[0].fileId.should.equal(added.id);
    (await projectLinks()).should.equal(13);
  });

  it('[REQ-E10] 11 files new to the project answer 400 invalid_fields and link nothing', async () => {
    const files: File[] = [];
    for (let i = 0; i < 11; i += 1) {
      files.push(await createFile());
    }

    const response = await post(PROJECT_ID, { fileIds: files.map((file) => file.id) }).expect(400);

    response.body.code.should.equal('invalid_fields');
    response.body.message.should.startWith('Invalid field - ');
    (await projectLinks()).should.equal(0);
  });

  it('[ARC-E16] core does not answer: 503 when nobody serves the command, 504 when the reply is late', async () => {
    const f1 = await createFile();

    fakeBus.failWithNoResponders();
    const unavailable = await post(PROJECT_ID, { fileIds: [f1.id] }).expect(503);
    unavailable.body.should.eql({
      code: 'service_unavailable',
      message: 'El servicio no está disponible en este momento',
    });

    fakeBus.reset().failWithTimeout();
    const late = await post(PROJECT_ID, { fileIds: [f1.id] }).expect(504);
    late.body.should.eql({ code: 'gateway_timeout', message: 'La operación tardó demasiado' });
  });

  it('[ARC-E15] core answers internal_error: 500 internal_error', async () => {
    const f1 = await createFile();
    fakeBus.reply(`projects.${PROJECT_ID}.attachments.new`, {
      status: 'failure', errorCode: 'internal_error', errorMessage: 'Internal error',
    });

    const response = await post(PROJECT_ID, { fileIds: [f1.id] }).expect(500);

    response.body.code.should.equal('internal_error');
  });
});
