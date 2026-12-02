import 'mocha';
import 'should';
import {
  Attachment,
  AttachmentEntityType,
  File,
  Objective,
  ObjectiveActivity,
  Project,
  Requirement,
  RequirementActivity,
  RetentionStatus,
  User,
  UserProjectPermission,
} from '@jiku/models';
import { ErrorCode, Reply } from '@jiku/nats-protocol';
import { getTrustedPublisherId } from '../../src/config';
import { dispatch } from '../helpers/dispatch';
import { installS3Double, uninstallS3Double } from '../helpers/s3-double';

/**
 * #628 · What a client user reaches when downloading a file by id (`files.{fileId}.request-download`).
 *
 * An external caller reaches a file only through a live link to the project, a `public` requirement
 * or a `public` comment of a `public` requirement of a project it has permission on — or, with no
 * live link, a file it uploaded. Links to tasks, task comments, internal entities and the legacy
 * types never grant it.
 */

const ADMIN = 'sub-628-admin';
const CLIENT = 'sub-628-client';
const TEAM = 'sub-628-user';

describe('files.{fileId}.request-download for a client user (#628)', () => {
  let project: number;
  let foreignProject: number;
  let publicReq: number;
  let internalReq: number;
  let publicComment: number;
  let internalComment: number;
  let publicCommentOfInternalReq: number;
  let task: number;
  let taskComment: number;

  before(async () => {
    installS3Double();
    await User.bulkCreate([
      { id: ADMIN, name: 'Admin', username: 's628-adm', email: 's628-adm@t.local', roles: ['admin'] },
      { id: CLIENT, name: 'Cliente', username: 's628-cli', email: 's628-cli@t.local', roles: ['external-user'] },
      { id: TEAM, name: 'Equipo', username: 's628-usr', email: 's628-usr@t.local', roles: ['user'] },
    ] as any);

    project = (await Project.create({
      name: 'Proyecto 628', code: 'P628A', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: ADMIN,
    } as any)).id;
    foreignProject = (await Project.create({
      name: 'Proyecto 628 B', code: 'P628B', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: ADMIN,
    } as any)).id;

    publicReq = (await Requirement.create({
      title: 'Público', description: 'x', projectId: project, createdBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;
    internalReq = (await Requirement.create({
      title: 'Interno', description: 'x', projectId: project, createdBy: ADMIN, visibilityLevel: 'internal',
    } as any)).id;

    const comment = (requirementId: number, visibilityLevel: string) =>
      RequirementActivity.create({
        typeOfActivity: 'comment', previousValue: '', newValue: 'hola',
        requirementId, changedBy: ADMIN, visibilityLevel,
      } as any);
    publicComment = (await comment(publicReq, 'public')).id;
    internalComment = (await comment(publicReq, 'internal')).id;
    publicCommentOfInternalReq = (await comment(internalReq, 'public')).id;

    task = (await Objective.create({
      title: 'Tarea pública', state: 'backlog', area: 'desarrollo', priority: 0,
      projectId: project, createdBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;
    taskComment = (await ObjectiveActivity.create({
      typeOfActivity: 'comment', previousValue: '', newValue: 'hola',
      objectiveId: task, changedBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;

    await UserProjectPermission.create({ userId: CLIENT, projectId: project } as any);
  });

  after(async () => {
    uninstallS3Double();
    await Attachment.destroy({ where: {} });
    await File.destroy({ where: {} });
    await UserProjectPermission.destroy({ where: {} });
    await RequirementActivity.destroy({ where: {} });
    await ObjectiveActivity.destroy({ where: {} });
    await Requirement.destroy({ where: {} });
    await Objective.destroy({ where: {} });
    await Project.destroy({ where: {} });
    await User.destroy({ where: { id: [ADMIN, CLIENT, TEAM] } });
  });

  async function fileLinkedTo(...links: Array<[string, number]>): Promise<number> {
    const file = await File.create({
      fileName: 'a.pdf', mimeType: 'application/pdf', fileSize: 10,
      storageKey: `s628/${Date.now()}-${Math.random()}`,
      storageBucket: 'test-bucket', storageRegion: 'us-east-1',
      uploadedBy: CLIENT, retentionStatus: RetentionStatus.Active,
    } as any);
    for (const [entityType, entityId] of links) {
      await Attachment.create({ entityType, entityId, fileId: file.id, uploadedBy: ADMIN } as any);
    }
    return file.id;
  }

  /** As the api sends it: the trusted publisher with the person in the `actor` envelope. */
  const download = (fileId: number, caller = CLIENT): Promise<Reply<unknown>> =>
    dispatch(
      `files.${fileId}.request-download`,
      { disposition: 'inline', actor: { id: caller, roles: caller === CLIENT ? ['external-user'] : ['user'] } },
      getTrustedPublisherId()
    );

  const allowed = async (fileId: number) => {
    const reply = await download(fileId);
    reply.status.should.equal('success', JSON.stringify(reply));
  };
  const denied = async (fileId: number) => {
    const reply = await download(fileId);
    reply.status.should.equal('failure', JSON.stringify(reply));
    reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
    reply.errorMessage!.should.equal('No tenés permiso sobre esta entidad');
    reply.should.not.have.property('data');
  };

  it('[ARC-22] reaches a file linked to the project, a public requirement or a public comment of a public requirement', async () => {
    await allowed(await fileLinkedTo([AttachmentEntityType.Project, project]));
    await allowed(await fileLinkedTo([AttachmentEntityType.Requirement, publicReq]));
    await allowed(await fileLinkedTo([AttachmentEntityType.RequirementComment, publicComment]));
  });

  it('[ARC-22] does not reach a file linked only to an internal requirement or an internal comment', async () => {
    await denied(await fileLinkedTo([AttachmentEntityType.Requirement, internalReq]));
    await denied(await fileLinkedTo([AttachmentEntityType.RequirementComment, internalComment]));
    await denied(await fileLinkedTo([AttachmentEntityType.RequirementComment, publicCommentOfInternalReq]));
  });

  it('[GAR-35] does not reach a file linked only to a public task or its public comment', async () => {
    await denied(await fileLinkedTo([AttachmentEntityType.Objective, task]));
    await denied(await fileLinkedTo([AttachmentEntityType.ObjectiveComment, taskComment]));
  });

  it('[GAR-35] does not reach a file linked only through the legacy link types', async () => {
    await denied(await fileLinkedTo([AttachmentEntityType.Comment, publicComment]));
    await denied(await fileLinkedTo([AttachmentEntityType.CommentDraft, publicReq]));
    await denied(await fileLinkedTo([AttachmentEntityType.RequirementDraft, project]));
  });

  it('[ARC-22] reaches a file when any of its links is reachable', async () => {
    await allowed(await fileLinkedTo(
      [AttachmentEntityType.Objective, task],
      [AttachmentEntityType.Requirement, publicReq],
    ));
  });

  it('[ARC-22] a file it uploaded with only unreachable links is not reached; with no links it is', async () => {
    await denied(await fileLinkedTo([AttachmentEntityType.Objective, task]));
    await allowed(await fileLinkedTo());
  });

  it('[ARC-22] does not reach a public requirement of a project without permission', async () => {
    const otherReq = (await Requirement.create({
      title: 'Ajeno', description: 'x', projectId: foreignProject, createdBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;
    await denied(await fileLinkedTo([AttachmentEntityType.Requirement, otherReq]));
  });

  it('[CON-11] [GAR-13] only links to the project, a public requirement or a public comment of a public requirement count; with none, only the uploader', async () => {
    await allowed(await fileLinkedTo([AttachmentEntityType.Project, project]));
    await allowed(await fileLinkedTo([AttachmentEntityType.Requirement, publicReq]));
    await allowed(await fileLinkedTo([AttachmentEntityType.RequirementComment, publicComment]));
    await denied(await fileLinkedTo([AttachmentEntityType.Requirement, internalReq]));
    await denied(await fileLinkedTo([AttachmentEntityType.RequirementComment, publicCommentOfInternalReq]));
    await denied(await fileLinkedTo([AttachmentEntityType.Objective, task]));
    await denied(await fileLinkedTo([AttachmentEntityType.ObjectiveComment, taskComment]));
    await allowed(await fileLinkedTo());
    const uploadedByOther = await File.create({
      fileName: 'b.pdf', mimeType: 'application/pdf', fileSize: 10,
      storageKey: `s666/${Date.now()}-${Math.random()}`,
      storageBucket: 'test-bucket', storageRegion: 'us-east-1',
      uploadedBy: ADMIN, retentionStatus: RetentionStatus.Active,
    } as any);
    await denied(uploadedByOther.id);
  });

  it('[CON-11] [CON-E9] [GAR-13] a readable link counts only in a project the client user has permission on', async () => {
    const foreignPublicReq = (await Requirement.create({
      title: 'Ajeno 666', description: 'x', projectId: foreignProject, createdBy: ADMIN, visibilityLevel: 'public',
    } as any)).id;
    await denied(await fileLinkedTo([AttachmentEntityType.Project, foreignProject]));
    await denied(await fileLinkedTo([AttachmentEntityType.Requirement, foreignPublicReq]));
    await allowed(await fileLinkedTo(
      [AttachmentEntityType.Requirement, foreignPublicReq],
      [AttachmentEntityType.Project, project],
    ));
  });

  it('[CON-11] [GAR-13] only live links count: a deleted link to a readable entity grants nothing', async () => {
    const fileWithDeletedLink = async (uploadedBy: string, ...live: Array<[string, number]>): Promise<number> => {
      const file = await File.create({
        fileName: 'c.pdf', mimeType: 'application/pdf', fileSize: 10,
        storageKey: `s666/${Date.now()}-${Math.random()}`,
        storageBucket: 'test-bucket', storageRegion: 'us-east-1',
        uploadedBy, retentionStatus: RetentionStatus.Active,
      } as any);
      await Attachment.create({
        entityType: AttachmentEntityType.Requirement, entityId: publicReq, fileId: file.id,
        uploadedBy: ADMIN, deletedAt: new Date(),
      } as any);
      for (const [entityType, entityId] of live) {
        await Attachment.create({ entityType, entityId, fileId: file.id, uploadedBy: ADMIN } as any);
      }
      return file.id;
    };
    // Uploaded by someone else, its only readable link deleted: not reached.
    await denied(await fileWithDeletedLink(ADMIN));
    // Its readable link deleted and a live link that does not count: not reached, even if it uploaded it.
    await denied(await fileWithDeletedLink(CLIENT, [AttachmentEntityType.Objective, task]));
  });

  it('[ARC-20] a team member still reaches a file linked only to a task', async () => {
    const reply = await download(await fileLinkedTo([AttachmentEntityType.Objective, task]), TEAM);
    reply.status.should.equal('success', JSON.stringify(reply));
  });
});
