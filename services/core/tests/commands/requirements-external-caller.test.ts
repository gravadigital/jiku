import 'mocha';
import 'should';
import {
  NotificationOutbox,
  Person,
  PersonRequirement,
  Project,
  Requirement,
  RequirementActivity,
  RequirementSubscriptor,
  User,
  UserProjectPermission,
} from '@jiku/models';
import { ErrorCode } from '@jiku/nats-protocol';
import { dispatch } from '../helpers/dispatch';

/**
 * #629 · What a client user writes in requirements (INV-19, GAR-36, DEC-23).
 *
 * The api publishes with the identity envelope; for a caller of external class core accepts from
 * the creation and the comment of requirements only what the portal does, and rejects the rest
 * before writing anything. The team (`user`, `admin`) keeps every field.
 */

const CLI = 'zitadel-629-cli';
const PEER = 'zitadel-629-peer';
const STRANGER = 'zitadel-629-stranger';
const USR = 'zitadel-629-usr';

const ONLY_PORTAL_CREATE = 'Un usuario de cliente solo crea requisitos públicos en análisis, sin campos del equipo';
const ONLY_PORTAL_COMMENT = 'Un usuario de cliente solo deja comentarios públicos en requisitos públicos';
const NO_PERMISSION = 'User does not have permission for this project';

const external = { id: CLI, roles: ['external-user'] };
const team = { id: USR, roles: ['user'] };

describe('#629 · core accepts from a client user only what the portal does', () => {
  let P: number;
  let OTHER: number;
  let personId: number;
  let publicReq: number;
  let internalReq: number;

  before(async () => {
    await User.bulkCreate([
      { id: CLI, name: 'Cliente 629', username: 'c629', email: 'c629@t.local', roles: ['external-user'] },
      { id: PEER, name: 'Colega 629', username: 'p629', email: 'p629@t.local', roles: ['external-user'] },
      { id: STRANGER, name: 'Ajeno 629', username: 's629', email: 's629@t.local', roles: ['external-user'] },
      { id: USR, name: 'Equipo 629', username: 'u629', email: 'u629@t.local', roles: ['user'] },
    ] as any);
    P = (await Project.create({
      name: 'Proyecto 629', code: 'P629', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: USR,
    } as any)).id;
    OTHER = (await Project.create({
      name: 'Proyecto 629 B', code: 'P629B', status: 'activo', type: 'comercial',
      description: 'x', initDate: new Date(), createdBy: USR,
    } as any)).id;
    await UserProjectPermission.bulkCreate([
      { userId: CLI, projectId: P },
      { userId: PEER, projectId: P },
      // The stranger has permission on another project, not on this one.
      { userId: STRANGER, projectId: OTHER },
    ] as any);
    personId = (await Person.create({
      firstName: 'Persona', lastName: '629', enabled: true, mustChargeWorkedTime: true,
      initDate: new Date('2026-01-01'),
    } as any)).id;
    publicReq = (await Requirement.create({
      title: 'Público 629', description: 'x', projectId: P, createdBy: USR, visibilityLevel: 'public',
    } as any)).id;
    internalReq = (await Requirement.create({
      title: 'Interno 629', description: 'x', projectId: P, createdBy: USR, visibilityLevel: 'internal',
    } as any)).id;
  });

  after(async () => {
    const reqs = await Requirement.findAll({ where: { projectId: [P, OTHER] }, attributes: ['id'] });
    const ids = reqs.map((r) => r.id);
    await RequirementSubscriptor.destroy({ where: { requirementId: ids } });
    await RequirementActivity.destroy({ where: { requirementId: ids } });
    await PersonRequirement.destroy({ where: { requirementId: ids } });
    await Requirement.destroy({ where: { id: ids } });
    await UserProjectPermission.destroy({ where: { projectId: [P, OTHER] } });
    await Person.destroy({ where: { id: personId } });
    await Project.destroy({ where: { id: [P, OTHER] } });
    await NotificationOutbox.destroy({ where: { recipientUserId: [CLI, PEER, STRANGER, USR] } });
    await User.destroy({ where: { id: [CLI, PEER, STRANGER, USR] } });
  });

  const countIn = (projectId: number) => Requirement.count({ where: { projectId } });

  describe('creating a requirement', () => {
    const base = () => ({ title: 'Desde afuera', description: 'x', projectId: P });

    const teamFields: Array<[string, Record<string, unknown>]> = [
      ['a state other than analisis', { state: 'desarrollo' }],
      ['internal visibility', { visibilityLevel: 'internal' }],
      ['responsible persons', { responsiblePersonIds: [0] }],
      ['tags', { tags: [{ key: 'k', value: 'v' }] }],
      ['a scope', { scope: 'alcance' }],
      ['a technical solution', { technicalSolution: 'solución' }],
      ['acceptance criteria', { acceptanceCriteria: 'criterios' }],
    ];

    for (const [what, fields] of teamFields) {
      it(`[CON-E17] [GAR-36] [INV-19] a client user cannot create a requirement with ${what}: access_denied and nothing is written`, async () => {
        const before = await countIn(P);
        const payload: Record<string, unknown> = { ...base(), ...fields, actor: external };
        if (fields.responsiblePersonIds) {
          payload.responsiblePersonIds = [personId];
        }
        const reply = await dispatch('requirements.new', payload);
        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
        reply.errorMessage!.should.equal(ONLY_PORTAL_CREATE);
        (await countIn(P)).should.equal(before);
      });
    }

    it('[CON-09] [INV-19] a client user creates a public requirement in analisis, with the portal fields', async () => {
      const reply = await dispatch<{ id: number }>('requirements.new', {
        ...base(), priority: 'alta', type: 'incidencia', state: 'analisis', visibilityLevel: 'public',
        responsiblePersonIds: [], tags: [], scope: '', estimatedFinishDate: '2099-01-01',
        subscriberUserIds: [CLI], actor: external,
      });
      reply.status.should.equal('success');
      const created = await Requirement.findByPk(reply.data!.id);
      created!.state.should.equal('analisis');
      created!.visibilityLevel.should.equal('public');
    });

    it('[CON-E17] [POR-12] [GAR-36] a client user cannot subscribe a user without permission on the project: no_permission, no requirement and no subscription', async () => {
      const before = await countIn(P);
      const subs = await RequirementSubscriptor.count();
      const reply = await dispatch('requirements.new', {
        ...base(), subscriberUserIds: [CLI, STRANGER], actor: external,
      });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.NO_PERMISSION);
      reply.errorMessage!.should.equal(NO_PERMISSION);
      (await countIn(P)).should.equal(before);
      (await RequirementSubscriptor.count()).should.equal(subs);
    });

    it('[POR-E11] [CON-E17] a subscriber that does not exist is still user_not_found for a client user, and nothing is written', async () => {
      const before = await countIn(P);
      const reply = await dispatch('requirements.new', {
        ...base(), subscriberUserIds: [CLI, 'zitadel-629-ghost'], actor: external,
      });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.USER_NOT_FOUND);
      (await countIn(P)).should.equal(before);
    });

    it('[POR-12] a client user subscribes users with permission on the project', async () => {
      const reply = await dispatch<{ id: number }>('requirements.new', {
        ...base(), subscriberUserIds: [CLI, PEER], actor: external,
      });
      reply.status.should.equal('success');
      const subs = await RequirementSubscriptor.findAll({ where: { requirementId: reply.data!.id } });
      subs.map((s) => s.userId).sort().should.deepEqual([CLI, PEER].sort());
    });

    it('[CON-11] [CON-E9] [GAR-13] a client user without permission on the project of the creation is rejected by the entity gate', async () => {
      const reply = await dispatch('requirements.new', {
        ...base(), projectId: OTHER, actor: external,
      });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal('No tenés permiso sobre esta entidad');
      (await countIn(OTHER)).should.equal(0);
    });

    it('[629-AC-01] a team member still creates with every field and any subscriber', async () => {
      const reply = await dispatch<{ id: number }>('requirements.new', {
        ...base(), state: 'desarrollo', visibilityLevel: 'internal', responsiblePersonIds: [personId],
        tags: [{ key: 'k', value: 'v' }], scope: 'a', technicalSolution: 'b', acceptanceCriteria: 'c',
        subscriberUserIds: [STRANGER], actor: team,
      });
      reply.status.should.equal('success');
      const created = await Requirement.findByPk(reply.data!.id);
      created!.state.should.equal('desarrollo');
      created!.visibilityLevel.should.equal('internal');
    });
  });

  describe('commenting a requirement', () => {
    const commentsOf = (requirementId: number) => RequirementActivity.count({ where: { requirementId } });

    it('[CON-E17] [GAR-36] [INV-19] a client user cannot leave an internal comment: access_denied and nothing is written', async () => {
      const before = await commentsOf(publicReq);
      const reply = await dispatch(`requirements.${publicReq}.comment`, {
        comment: 'interno', visibilityLevel: 'internal', actor: external,
      });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal(ONLY_PORTAL_COMMENT);
      (await commentsOf(publicReq)).should.equal(before);
    });

    it('[CON-E17] [GAR-36] [INV-19] a client user cannot comment an internal requirement, even publicly', async () => {
      const before = await commentsOf(internalReq);
      const reply = await dispatch(`requirements.${internalReq}.comment`, {
        comment: 'hola', visibilityLevel: 'public', actor: external,
      });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal(ONLY_PORTAL_COMMENT);
      (await commentsOf(internalReq)).should.equal(before);
    });

    it('[CON-09] a client user comments a public requirement, and without visibility the comment is public', async () => {
      const reply = await dispatch<{ id: number }>(`requirements.${publicReq}.comment`, {
        comment: 'sin visibilidad', actor: external,
      });
      reply.status.should.equal('success');
      (await RequirementActivity.findByPk(reply.data!.id))!.visibilityLevel.should.equal('public');
    });

    it('[629-AC-01] a team member still comments an internal requirement, internal by default', async () => {
      const reply = await dispatch<{ id: number }>(`requirements.${internalReq}.comment`, {
        comment: 'del equipo', actor: team,
      });
      reply.status.should.equal('success');
      (await RequirementActivity.findByPk(reply.data!.id))!.visibilityLevel.should.equal('internal');
    });
  });

  describe('a client user without permission on the project of the requirement', () => {
    // The stranger has permission on OTHER, not on P: every command on a requirement of P is
    // rejected by the entity gate, as the api publishes it (trusted publisher + actor envelope).
    const stranger = { id: STRANGER, roles: ['external-user'] };
    const ENTITY_DENIED = 'No tenés permiso sobre esta entidad';

    const shouldBeEntityDenied = (reply: { status: string; errorCode?: string; errorMessage?: string }) => {
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.ACCESS_DENIED);
      reply.errorMessage!.should.equal(ENTITY_DENIED);
    };

    it('[CON-11] [CON-E9] cannot comment a public requirement of it: access_denied and nothing is written', async () => {
      const before = await RequirementActivity.count({ where: { requirementId: publicReq } });
      const reply = await dispatch(`requirements.${publicReq}.comment`, {
        comment: 'desde afuera', actor: stranger,
      });
      shouldBeEntityDenied(reply);
      (await RequirementActivity.count({ where: { requirementId: publicReq } })).should.equal(before);
    });

    it('[CON-11] [CON-E9] cannot subscribe a user with permission to a requirement of it: access_denied and no subscription', async () => {
      const reply = await dispatch(`requirements.${publicReq}.subscriptors.new`, {
        userId: PEER, actor: stranger,
      });
      shouldBeEntityDenied(reply);
      (await RequirementSubscriptor.count({ where: { requirementId: publicReq, userId: PEER } })).should.equal(0);
    });

    it('[CON-11] [CON-E9] cannot unsubscribe from a requirement of it: access_denied and the subscription stays', async () => {
      await RequirementSubscriptor.create({ requirementId: publicReq, userId: STRANGER } as any);
      const reply = await dispatch(`requirements.${publicReq}.subscriptors.${STRANGER}.delete`, {
        actor: stranger,
      });
      shouldBeEntityDenied(reply);
      (await RequirementSubscriptor.count({ where: { requirementId: publicReq, userId: STRANGER } })).should.equal(1);
    });

    it('[CON-11] with permission on the project, the same client user unsubscribes', async () => {
      await RequirementSubscriptor.create({ requirementId: publicReq, userId: PEER } as any);
      const reply = await dispatch(`requirements.${publicReq}.subscriptors.${PEER}.delete`, {
        actor: { id: PEER, roles: ['external-user'] },
      });
      reply.status.should.equal('success', JSON.stringify(reply));
      (await RequirementSubscriptor.count({ where: { requirementId: publicReq, userId: PEER } })).should.equal(0);
    });
  });
});
