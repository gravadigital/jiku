import 'mocha';
import 'should';
import { Attachment, ByteStatus, File, Project, RetentionStatus, User } from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import { dispatch } from '../helpers/dispatch';

const ANA = 'zitadel-134-ana';
const LUIS = 'zitadel-134-luis';
const CLIENT_USER = 'zitadel-134-client';

/**
 * `projects.{id}.attachments.new` (#134): link files to a project, with the rules of linking to a
 * requirement, in one transaction.
 */
describe('projects.{id}.attachments.new', () => {
  let project: Project;

  before(async () => {
    await User.bulkCreate([
      { id: ANA, name: 'Ana', username: 'ana-134', email: 'ana-134@test.local', roles: ['user'] },
      { id: LUIS, name: 'Luis', username: 'luis-134', email: 'luis-134@test.local', roles: ['admin'] },
      {
        id: CLIENT_USER,
        name: 'Cliente',
        username: 'cliente-134',
        email: 'cliente-134@test.local',
        roles: ['external-user'],
      },
    ]);
    project = await Project.create({
      name: 'Proyecto 134', code: 'P134', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: ANA,
    });
  });

  afterEach(async () => {
    await Attachment.destroy({ where: {}, force: true });
    await File.destroy({ where: {} });
  });

  after(async () => {
    await Project.destroy({ where: { id: project.id } });
    await User.destroy({ where: { id: [ANA, LUIS, CLIENT_USER] } });
  });

  async function makeFile(overrides: Record<string, unknown> = {}): Promise<File> {
    return File.create({
      fileName: 'plano.pdf',
      fileSize: 1024,
      mimeType: 'application/pdf',
      storageKey: `jiku/f/${Math.random().toString(36).slice(2)}.pdf`,
      storageBucket: 'test-bucket',
      storageRegion: 'us-east-1',
      uploadedBy: ANA,
      byteStatus: ByteStatus.Pending,
      retentionStatus: RetentionStatus.Active,
      ...overrides,
    });
  }

  function link(projectId: number | string, payload: Record<string, unknown>, actor = ANA, roles = ['user']) {
    return dispatch<{ attachments: Array<{ id: number; fileId: number }> }>(
      `projects.${projectId}.attachments.new`,
      { actor: { id: actor, roles }, ...payload }
    );
  }

  it('[ARC-35] eight links of the same file to the same project at once leave one link', async () => {
    // Each dispatch runs in its own transaction: without serializing them, every one reads «not
    // linked yet» and inserts the file.
    for (let round = 0; round < 5; round++) {
      const file = await makeFile();
      const replies = await Promise.all(
        Array.from({ length: 8 }, () => link(project.id, { fileIds: [file.id] }))
      );
      replies.forEach((reply) => reply.status.should.equal('success', JSON.stringify(reply)));
      const rows = await Attachment.findAll({
        where: { entityType: 'project', entityId: project.id, fileId: file.id },
      });
      rows.should.have.length(1);
      replies.flatMap((reply) => reply.data!.attachments).should.have.length(1);
    }
  });

  it('[ARC-35] links to a project files the actor uploaded and answers with the links created', async () => {
    const f1 = await makeFile();
    const f2 = await makeFile();

    const reply = await link(project.id, { fileIds: [f1.id, f2.id] });

    reply.status.should.equal('success', JSON.stringify(reply));
    reply.data!.attachments.map((a) => a.fileId).should.deepEqual([f1.id, f2.id]);
    const rows = await Attachment.findAll({ where: { entityType: 'project', entityId: project.id } });
    rows.map((row) => row.id).sort().should.deepEqual(reply.data!.attachments.map((a) => a.id).sort());
    // ARC-10: linking marks the bytes as uploaded.
    (await File.findByPk(f1.id))!.byteStatus.should.equal(ByteStatus.Uploaded);
  });

  it('[ARC-35] does not duplicate files already linked to the project, nor a repeated id', async () => {
    const f1 = await makeFile();
    const f2 = await makeFile();
    await link(project.id, { fileIds: [f1.id] });

    const reply = await link(project.id, { fileIds: [f1.id, f2.id, f2.id] });

    reply.status.should.equal('success', JSON.stringify(reply));
    reply.data!.attachments.map((a) => a.fileId).should.deepEqual([f2.id]);
    (await Attachment.count({ where: { entityType: 'project', entityId: project.id } })).should.equal(2);

    const again = await link(project.id, { fileIds: [f1.id, f2.id] });
    again.status.should.equal('success');
    again.data!.attachments.should.deepEqual([]);
    (await Attachment.count({ where: { entityType: 'project', entityId: project.id } })).should.equal(2);
  });

  it('[ARC-35] an admin links their own files too', async () => {
    const own = await makeFile({ uploadedBy: LUIS });

    const reply = await link(project.id, { fileIds: [own.id] }, LUIS, ['admin']);

    reply.status.should.equal('success', JSON.stringify(reply));
    reply.data!.attachments.should.have.length(1);
  });

  it('[ARC-35] [ARC-E5] a file that does not exist is rejected and nothing is linked', async () => {
    const f1 = await makeFile();

    const reply = await link(project.id, { fileIds: [f1.id, 99999999] });

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    reply.errorMessage!.should.equal('Alguno de los archivos no existe');
    (await Attachment.count({ where: { entityType: 'project', entityId: project.id } })).should.equal(0);
  });

  it('[ARC-35] [ARC-E6] a file that is not active is rejected', async () => {
    const retired = await makeFile({ retentionStatus: RetentionStatus.Deleted });

    const reply = await link(project.id, { fileIds: [retired.id] });

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    reply.errorMessage!.should.equal('Alguno de los archivos ya no está disponible');
  });

  it('[ARC-35] [ARC-E7] a file uploaded by someone else is rejected, also for an admin', async () => {
    const foreign = await makeFile({ uploadedBy: ANA });

    const reply = await link(project.id, { fileIds: [foreign.id] }, LUIS, ['admin']);

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal(ErrorCode.FILE_NOT_OWNED);
    reply.errorMessage!.should.equal('Solo se pueden vincular archivos subidos por uno mismo');
    (await Attachment.count({ where: { entityType: 'project', entityId: project.id } })).should.equal(0);
  });

  it('[ARC-E19] a project that does not exist is `project_not_found` «Proyecto no encontrado»', async () => {
    const f1 = await makeFile();

    for (const id of [99999999, 'abc']) {
      const reply = await link(id, { fileIds: [f1.id] });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.PROJECT_NOT_FOUND);
      reply.errorMessage!.should.equal('Proyecto no encontrado');
    }
  });

  it('[ARC-E19] an `external-user` is refused by the role gate, and nothing is linked', async () => {
    const own = await makeFile({ uploadedBy: CLIENT_USER });

    const reply = await link(project.id, { fileIds: [own.id] }, CLIENT_USER, ['external-user']);

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal(ErrorCode.CALLER_NOT_AUTHORIZED);
    (await Attachment.count({ where: { entityType: 'project', entityId: project.id } })).should.equal(0);
  });

  it('[ARC-35] the body needs between 1 and 200 integer file ids', async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => i + 1);
    for (const fileIds of [[], tooMany, ['x'], undefined]) {
      const reply = await link(project.id, fileIds === undefined ? {} : { fileIds });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    }
  });
});
