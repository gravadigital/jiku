import 'mocha';
import 'should';
import {
  Attachment, AttachmentEntityType, ByteStatus, File, Objective, ObjectiveActivity, Person,
  PersonObjective, Project, Requirement, RequirementActivity, RetentionStatus, User,
} from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import { dispatch } from '../helpers/dispatch';

const ANA = 'zitadel-arc08-ana';
const ENVELOPE = { actor: { id: ANA, roles: ['user'] } };

/**
 * ARC-08 / REQ-E10 (#134): each operation links at most «máximo de archivos por operación» (10)
 * files NEW to the entity or comment; in an edit, the files already linked that stay do not
 * count. Every command that takes `fileIds` is covered, and a failure links nothing and writes
 * nothing.
 */
describe('maximum of new files per operation (ARC-08, REQ-E10)', () => {
  let projectId: number;
  let personId: number;
  let requirementId: number;
  let taskId: number;
  let requirementCommentId: number;
  let taskCommentId: number;

  before(async () => {
    await User.create({ id: ANA, name: 'Ana', username: 'ana-arc08', email: 'ana-arc08@test.local', roles: ['user'] });
    const project = await Project.create({
      name: 'Proyecto ARC-08', code: 'ARC08', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: ANA,
    });
    projectId = project.id;
    personId = (await Person.create({
      firstName: 'Ana', lastName: 'A', enabled: true, initDate: new Date('2026-01-01'),
    })).id;

    const requirement = await dispatch<{ id: number }>('requirements.new', {
      ...ENVELOPE, title: 'Req ARC-08', description: 'd', projectId,
    });
    requirement.status.should.equal('success', JSON.stringify(requirement));
    requirementId = requirement.data!.id;

    const task = await dispatch<{ id: number }>('tasks.new', {
      ...ENVELOPE, title: 'Tarea ARC-08', projectId, responsiblePersonIds: [personId],
    });
    task.status.should.equal('success', JSON.stringify(task));
    taskId = task.data!.id;

    const requirementComment = await dispatch<{ id: number }>(`requirements.${requirementId}.comment`, {
      ...ENVELOPE, comment: 'hola',
    });
    requirementComment.status.should.equal('success', JSON.stringify(requirementComment));
    requirementCommentId = requirementComment.data!.id;

    const taskComment = await dispatch<{ id: number }>(`tasks.${taskId}.comment`, {
      ...ENVELOPE, comment: 'hola',
    });
    taskComment.status.should.equal('success', JSON.stringify(taskComment));
    taskCommentId = taskComment.data!.id;
  });

  afterEach(async () => {
    await Attachment.destroy({ where: {}, force: true });
    await File.destroy({ where: {} });
  });

  after(async () => {
    await RequirementActivity.destroy({ where: {} });
    await ObjectiveActivity.destroy({ where: {} });
    await PersonObjective.destroy({ where: {} });
    await Objective.destroy({ where: { projectId } });
    await Requirement.destroy({ where: { projectId } });
    await Person.destroy({ where: { id: personId } });
    await Project.destroy({ where: { id: projectId } });
    await User.destroy({ where: { id: ANA } });
  });

  async function makeFiles(count: number): Promise<number[]> {
    const ids: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const file = await File.create({
        fileName: 'plano.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        storageKey: `jiku/f/${Math.random().toString(36).slice(2)}.pdf`,
        storageBucket: 'test-bucket',
        storageRegion: 'us-east-1',
        uploadedBy: ANA,
        byteStatus: ByteStatus.Pending,
        retentionStatus: RetentionStatus.Active,
      });
      ids.push(file.id);
    }
    return ids;
  }

  async function linkDirectly(entityType: AttachmentEntityType, entityId: number, fileIds: number[]) {
    for (const fileId of fileIds) {
      await Attachment.create({ entityType, entityId, fileId });
    }
  }

  function links(entityType: AttachmentEntityType, entityId: number): Promise<number> {
    return Attachment.count({ where: { entityType, entityId } });
  }

  /** The edits: `fileIds` is the complete set; only the files not yet linked count. */
  const edits: Array<{
    name: string;
    subject: () => string;
    entity: () => [AttachmentEntityType, number];
    payload: Record<string, unknown>;
  }> = [
    {
      name: 'requirements.{id}.edit',
      subject: () => `requirements.${requirementId}.edit`,
      entity: () => [AttachmentEntityType.Requirement, requirementId],
      payload: {},
    },
    {
      name: 'tasks.{id}.edit',
      subject: () => `tasks.${taskId}.edit`,
      entity: () => [AttachmentEntityType.Objective, taskId],
      payload: {},
    },
    {
      name: 'requirements.{id}.comment.{cid}.edit',
      subject: () => `requirements.${requirementId}.comment.${requirementCommentId}.edit`,
      entity: () => [AttachmentEntityType.RequirementComment, requirementCommentId],
      payload: { comment: 'editado' },
    },
    {
      name: 'tasks.{id}.comment.{cid}.edit',
      subject: () => `tasks.${taskId}.comment.${taskCommentId}.edit`,
      entity: () => [AttachmentEntityType.ObjectiveComment, taskCommentId],
      payload: { comment: 'editado' },
    },
  ];

  for (const edit of edits) {
    describe(edit.name, () => {
      it('[ARC-08] 12 files already linked and 1 new: passes and leaves the 13 linked', async () => {
        const [entityType, entityId] = edit.entity();
        const linked = await makeFiles(12);
        await linkDirectly(entityType, entityId, linked);
        const [added] = await makeFiles(1);

        const reply = await dispatch(edit.subject(), {
          ...ENVELOPE, ...edit.payload, fileIds: [...linked, added],
        });

        reply.status.should.equal('success', JSON.stringify(reply));
        (await links(entityType, entityId)).should.equal(13);
        (await File.findByPk(added))!.byteStatus.should.equal(ByteStatus.Uploaded);
      });

      it('[ARC-08] exactly 10 new files next to linked ones pass: the maximum is inclusive', async () => {
        const [entityType, entityId] = edit.entity();
        const linked = await makeFiles(3);
        await linkDirectly(entityType, entityId, linked);
        const added = await makeFiles(10);

        const reply = await dispatch(edit.subject(), {
          ...ENVELOPE, ...edit.payload, fileIds: [...linked, ...added],
        });

        reply.status.should.equal('success', JSON.stringify(reply));
        (await links(entityType, entityId)).should.equal(13);
      });

      it('[REQ-E10] 11 new files fail with invalid_fields and change nothing', async () => {
        const [entityType, entityId] = edit.entity();
        const linked = await makeFiles(2);
        await linkDirectly(entityType, entityId, linked);
        const added = await makeFiles(11);

        // Drops one linked file too: a failure must not unlink it either.
        const reply = await dispatch(edit.subject(), {
          ...ENVELOPE, ...edit.payload, fileIds: [linked[0], ...added],
        });

        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
        reply.errorMessage!.should.startWith('Invalid field - ');
        (await links(entityType, entityId)).should.equal(2);
        (await Attachment.count({ where: { fileId: added } })).should.equal(0);
        (await File.count({ where: { id: added, byteStatus: ByteStatus.Uploaded } })).should.equal(0);
      });
    });
  }

  it('[REQ-E10] requirements.{id}.edit: the failure rolls back the other fields of the edit too', async () => {
    const added = await makeFiles(11);

    const reply = await dispatch(`requirements.${requirementId}.edit`, {
      ...ENVELOPE, title: 'No debe quedar', fileIds: added,
    });

    reply.status.should.equal('failure');
    (await Requirement.findByPk(requirementId))!.title.should.equal('Req ARC-08');
  });

  it('[REQ-E10] tasks.{id}.edit: the failure rolls back the other fields of the edit too', async () => {
    const added = await makeFiles(11);

    const reply = await dispatch(`tasks.${taskId}.edit`, {
      ...ENVELOPE, title: 'No debe quedar', fileIds: added,
    });

    reply.status.should.equal('failure');
    (await Objective.findByPk(taskId))!.title.should.equal('Tarea ARC-08');
  });

  /** The creations: every file is new. */
  const creations: Array<{
    name: string;
    subject: () => string;
    payload: () => Record<string, unknown>;
    count: () => Promise<number>;
  }> = [
    {
      name: 'requirements.new',
      subject: () => 'requirements.new',
      payload: () => ({ title: 'Req nuevo ARC-08', description: 'd', projectId }),
      count: () => Requirement.count({ where: { title: 'Req nuevo ARC-08' } }),
    },
    {
      name: 'tasks.new',
      subject: () => 'tasks.new',
      payload: () => ({ title: 'Tarea nueva ARC-08', projectId, responsiblePersonIds: [personId] }),
      count: () => Objective.count({ where: { title: 'Tarea nueva ARC-08' } }),
    },
    {
      name: 'requirements.{id}.comment',
      subject: () => `requirements.${requirementId}.comment`,
      payload: () => ({ comment: 'comentario ARC-08' }),
      count: () => RequirementActivity.count({ where: { newValue: 'comentario ARC-08' } }),
    },
    {
      name: 'tasks.{id}.comment',
      subject: () => `tasks.${taskId}.comment`,
      payload: () => ({ comment: 'comentario ARC-08' }),
      count: () => ObjectiveActivity.count({ where: { newValue: 'comentario ARC-08' } }),
    },
  ];

  for (const creation of creations) {
    it(`[REQ-E10] ${creation.name}: 11 files fail with invalid_fields; neither the entity nor a link is created`, async () => {
      const added = await makeFiles(11);

      const reply = await dispatch(creation.subject(), {
        ...ENVELOPE, ...creation.payload(), fileIds: added,
      });

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      reply.errorMessage!.should.startWith('Invalid field - ');
      (await creation.count()).should.equal(0);
      (await Attachment.count({ where: { fileId: added } })).should.equal(0);
    });

    it(`[ARC-08] ${creation.name}: a repeated id counts once, so 10 files sent twice pass`, async () => {
      const added = await makeFiles(10);

      const reply = await dispatch(creation.subject(), {
        ...ENVELOPE, ...creation.payload(), fileIds: [...added, ...added],
      });

      reply.status.should.equal('success', JSON.stringify(reply));
      (await Attachment.count({ where: { fileId: added } })).should.equal(10);
      await RequirementActivity.destroy({ where: { newValue: 'comentario ARC-08' } });
      await ObjectiveActivity.destroy({ where: { newValue: 'comentario ARC-08' } });
      await Requirement.destroy({ where: { title: 'Req nuevo ARC-08' } });
      await PersonObjective.destroy({ where: {} });
      await Objective.destroy({ where: { title: 'Tarea nueva ARC-08' } });
    });
  }

  describe('projects.{id}.attachments.new', () => {
    it('[ARC-08] 12 files already linked to the project and 1 new: links only the new one', async () => {
      const linked = await makeFiles(12);
      await linkDirectly(AttachmentEntityType.Project, projectId, linked);
      const [added] = await makeFiles(1);

      const reply = await dispatch<{ attachments: Array<{ fileId: number }> }>(
        `projects.${projectId}.attachments.new`, { ...ENVELOPE, fileIds: [...linked, added] }
      );

      reply.status.should.equal('success', JSON.stringify(reply));
      reply.data!.attachments.map((a) => a.fileId).should.deepEqual([added]);
      (await links(AttachmentEntityType.Project, projectId)).should.equal(13);
    });

    it('[REQ-E10] 11 files new to the project fail with invalid_fields and link nothing', async () => {
      const added = await makeFiles(11);

      const reply = await dispatch(`projects.${projectId}.attachments.new`, { ...ENVELOPE, fileIds: added });

      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
      reply.errorMessage!.should.startWith('Invalid field - ');
      (await links(AttachmentEntityType.Project, projectId)).should.equal(0);
    });
  });

  it('[REQ-E10] more fileIds than the input bound (200) are refused by the schema', async () => {
    const fileIds = Array.from({ length: 201 }, (_, i) => i + 1);

    const reply = await dispatch(`requirements.${requirementId}.edit`, { ...ENVELOPE, fileIds });

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal(ErrorCode.INVALID_FIELDS);
    reply.errorMessage!.should.match(/200/);
  });
});
