import 'mocha';
import 'should';
import { start } from '../mocks/app';
import request from 'supertest';
import { Application } from 'express';
import {
  Attachment,
  File,
  Objective,
  ObjectiveActivity,
  Project,
  Requirement,
  RequirementActivity,
  User,
  UserProjectPermission,
} from '@jiku/models';
import { fakeBus } from '../mocks/bus';

// Tokens of the mock:
// token_01_user          → sub: zitadel-sub-01, role: user
// token_04_external_user → sub: zitadel-sub-04, role: external-user

/**
 * #628 · What a client user (`external-user`) reaches through the attachment routes.
 *
 * With permission on the project, it reaches the attachments of the project, of `public`
 * requirements and of `public` comments of `public` requirements — and nothing else: internal
 * requirements and comments, tasks, task comments and the legacy link types answer the same 403
 * as a project without permission (DEC-19). Team members keep reaching everything (ARC-20).
 *
 * Every route that reads an attachment is exercised (list, get, preview, download and the portal's
 * preview), and the file-by-id preview goes through the real core dispatcher in-process, which is
 * where its rule lives (ARC-22).
 */

const ADMIN = 'zitadel-sub-01';
const CLIENT = 'zitadel-sub-04';
const PROJECT = 6281;
const FOREIGN_PROJECT = 6282;

const TICKET = {
  status: 'success' as const,
  data: {
    downloadUrl: 'https://s3.example/grava-gestion/f/x.pdf?X-Amz-Signature=628',
    expiresIn: 300,
    fileName: 'x.pdf',
    mimeType: 'application/pdf',
    fileSize: 10,
  },
};

async function createFile(): Promise<File> {
  return File.create({
    fileName: 'x.pdf',
    fileSize: 10,
    mimeType: 'application/pdf',
    storageKey: `grava-gestion/f/${Math.random()}.pdf`,
    storageBucket: 'test-bucket',
    storageRegion: 'sfo2',
    byteStatus: 'uploaded',
    retentionStatus: 'active',
    uploadedBy: ADMIN,
  } as any, { validate: false });
}

async function link(entityType: string, entityId: number, fileId?: number): Promise<Attachment> {
  const id = fileId ?? (await createFile()).id;
  return Attachment.create({ entityType, entityId, fileId: id, uploadedBy: ADMIN } as any, { validate: false });
}

describe('#628 attachments a client user reaches', () => {
  let application: Application;
  let publicReq: number;
  let internalReq: number;
  let foreignReq: number;
  let publicComment: number;
  let internalComment: number;
  let publicCommentOfInternalReq: number;
  let task: number;
  let taskComment: number;

  /** One link per kind of entity, by name. */
  const links: Record<string, Attachment> = {};

  before(async function() {
    this.timeout(30000);
    application = start();

    await User.create({ id: ADMIN, name: 'User 01', username: 'u01-628', email: 'u01-628@mail.com' } as any);
    await User.create({ id: CLIENT, name: 'External', username: 'ext-628', email: 'ext-628@mail.com' } as any);
    for (const id of [PROJECT, FOREIGN_PROJECT]) {
      await Project.create({
        id, code: `P${id}`, name: `Project ${id}`, type: 'comercial', status: 'activo',
        priority: 1, initDate: new Date(), createdBy: ADMIN,
      } as any);
    }
    const requirement = async (projectId: number, visibilityLevel: string) =>
      (await Requirement.create({
        title: `Req ${visibilityLevel}`, description: 'x', projectId, createdBy: ADMIN, visibilityLevel,
      } as any)).id;
    publicReq = await requirement(PROJECT, 'public');
    internalReq = await requirement(PROJECT, 'internal');
    foreignReq = await requirement(FOREIGN_PROJECT, 'public');

    const comment = async (requirementId: number, visibilityLevel: string) =>
      (await RequirementActivity.create({
        typeOfActivity: 'comment', previousValue: '', newValue: 'hola',
        requirementId, changedBy: ADMIN, visibilityLevel,
      } as any)).id;
    publicComment = await comment(publicReq, 'public');
    internalComment = await comment(publicReq, 'internal');
    publicCommentOfInternalReq = await comment(internalReq, 'public');

    task = (await Objective.create({
      title: 'Tarea pública', state: 'activo', area: 'desarrollo', priority: 1,
      projectId: PROJECT, createdBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;
    taskComment = (await ObjectiveActivity.create({
      typeOfActivity: 'comment', previousValue: '', newValue: 'hola',
      objectiveId: task, changedBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;

    await UserProjectPermission.create({ userId: CLIENT, projectId: PROJECT } as any);

    links.project = await link('project', PROJECT);
    links.publicReq = await link('requirement', publicReq);
    links.publicComment = await link('requirement_comment', publicComment);
    links.internalReq = await link('requirement', internalReq);
    links.internalComment = await link('requirement_comment', internalComment);
    links.publicCommentOfInternalReq = await link('requirement_comment', publicCommentOfInternalReq);
    links.foreignReq = await link('requirement', foreignReq);
    links.task = await link('objective', task);
    links.taskComment = await link('objective_comment', taskComment);
    links.legacyComment = await link('comment', publicComment);
    links.commentDraft = await link('comment_draft', publicReq);
    links.requirementDraft = await link('requirement_draft', PROJECT);
  });

  after(async () => {
    await Attachment.destroy({ where: {}, force: true });
    await File.destroy({ where: {}, force: true });
    await UserProjectPermission.destroy({ where: {} });
    await RequirementActivity.destroy({ where: {} });
    await ObjectiveActivity.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await Project.destroy({ where: { id: [PROJECT, FOREIGN_PROJECT] } });
    await User.destroy({ where: { id: [ADMIN, CLIENT] } });
  });

  beforeEach(() => {
    fakeBus.replyDefault(TICKET);
  });

  const REACHED = ['project', 'publicReq', 'publicComment'];
  const NOT_REACHED = [
    'internalReq',
    'internalComment',
    'publicCommentOfInternalReq',
    'foreignReq',
    'task',
    'taskComment',
    'legacyComment',
    'commentDraft',
    'requirementDraft',
  ];

  const get = (path: string, token = 'token_04_external_user') =>
    request(application).get(path).set('Authorization', `Bearer ${token}`).redirects(0);

  describe('GET /api/attachments (list)', () => {
    it('[ARC-21] lists the attachments of the project, a public requirement and a public comment of a public requirement', async () => {
      for (const name of REACHED) {
        const res = await get(`/api/attachments?entityType=${links[name].entityType}&entityId=${links[name].entityId}`);
        res.status.should.equal(200, name);
        res.body.map((a: any) => a.id).should.containEql(links[name].id);
      }
    });

    it('[ARC-E12] refuses the attachments of internal entities, tasks, task comments and legacy types with 403', async () => {
      for (const name of NOT_REACHED) {
        const res = await get(`/api/attachments?entityType=${links[name].entityType}&entityId=${links[name].entityId}`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({
          code: 'access_denied',
          message: 'You do not have permission to view attachments of this entity',
        });
      }
    });

    it('[ARC-20] a team member still lists the attachments of a task and of an internal requirement', async () => {
      for (const name of ['task', 'internalReq']) {
        const res = await get(
          `/api/attachments?entityType=${links[name].entityType}&entityId=${links[name].entityId}`,
          'token_01_user'
        );
        res.status.should.equal(200, name);
      }
    });
  });

  describe('GET /api/attachments/:id', () => {
    it('[ARC-21] gets an attachment it reaches', async () => {
      for (const name of REACHED) {
        (await get(`/api/attachments/${links[name].id}`)).status.should.equal(200, name);
      }
    });

    it('[ARC-E12] refuses an attachment it does not reach with 403', async () => {
      for (const name of NOT_REACHED) {
        const res = await get(`/api/attachments/${links[name].id}`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({ code: 'access_denied', message: 'You do not have permission to view this attachment' });
      }
    });
  });

  describe('GET /api/attachments/:id/preview', () => {
    it('[ARC-21] previews an attachment it reaches', async () => {
      for (const name of REACHED) {
        (await get(`/api/attachments/${links[name].id}/preview`)).status.should.equal(302, name);
      }
    });

    it('[ARC-E12] refuses to preview an attachment it does not reach, without asking core', async () => {
      for (const name of NOT_REACHED) {
        const before = fakeBus.sent.length;
        const res = await get(`/api/attachments/${links[name].id}/preview`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({ code: 'access_denied', message: 'You do not have permission to preview this attachment' });
        fakeBus.sent.length.should.equal(before, name);
      }
    });
  });

  describe('GET /api/attachments/:id/download', () => {
    it('[ARC-21] downloads an attachment it reaches', async () => {
      for (const name of REACHED) {
        (await get(`/api/attachments/${links[name].id}/download`)).status.should.equal(302, name);
      }
    });

    it('[ARC-E12] refuses to download an attachment it does not reach', async () => {
      for (const name of NOT_REACHED) {
        const res = await get(`/api/attachments/${links[name].id}/download`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({ code: 'access_denied', message: 'You do not have permission to download this attachment' });
      }
    });
  });

  describe('GET /api/opus/attachments/:id/preview (portal)', () => {
    it('[ARC-21] previews an attachment it reaches through the portal route', async () => {
      for (const name of REACHED) {
        (await get(`/api/opus/attachments/${links[name].id}/preview`)).status.should.equal(302, name);
      }
    });

    it('[ARC-E12] refuses through the portal route an attachment it does not reach', async () => {
      for (const name of NOT_REACHED) {
        const res = await get(`/api/opus/attachments/${links[name].id}/preview`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({ code: 'access_denied', message: 'You do not have permission to preview this attachment' });
      }
    });
  });

  describe('GET /api/files/:id/preview (file by id, decided by core)', () => {
    beforeEach(() => {
      // No canned reply: the real core dispatcher in-process decides.
      fakeBus.reset();
    });

    it('[ARC-22] previews a file linked to a public requirement', async () => {
      (await get(`/api/files/${links.publicReq.fileId}/preview`)).status.should.equal(302);
    });

    it('[ARC-E13] refuses a file linked only to a task, a task comment or an internal requirement', async () => {
      for (const name of ['task', 'taskComment', 'internalReq', 'internalComment']) {
        const res = await get(`/api/files/${links[name].fileId}/preview`);
        res.status.should.equal(403, name);
        res.body.should.deepEqual({ code: 'access_denied', message: 'No tenés permiso sobre esta entidad' });
      }
    });

    it('[ARC-22] reaches a file when one of its links is reachable', async () => {
      const shared = await link('objective', task);
      await link('requirement', publicReq, shared.fileId as number);
      (await get(`/api/files/${shared.fileId}/preview`)).status.should.equal(302);
    });
  });
});
