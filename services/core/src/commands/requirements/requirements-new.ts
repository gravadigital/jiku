import joi from 'joi';
import { AttachmentEntityType, Person, PersonRequirement, Project, Requirement, RequirementPriority, RequirementState, RequirementSubscriptor, RequirementType, RequirementVisibilityLevel, User } from '@jiku/models';
import { ErrorCode, NotificationDeclaration, Reply, failure, success } from '@jiku/nats-protocol';
import { Command, CommandContext } from '../types';
import { validateWith } from '../validate';
import { linkFiles } from '../link-files';
import { resolveActor } from '../resolve-actor';
import { requirementCreated } from '../../events/domain/requirement';
import { requirementToSnapshot, resolveRecipients } from '../../events/domain/requirement-snapshot';
import { rejectSubscribersWithoutPermission, rejectTeamFields } from './client-user-rules';

const COMPONENT = 'requirements.new';

export interface RequirementsNewPayload {
  creator?: string;
  title: string;
  description: string;
  projectId: number;
  type?: RequirementType | null;
  priority?: RequirementPriority;
  visibilityLevel?: RequirementVisibilityLevel;
  responsiblePersonIds?: number[];
  estimatedFinishDate?: string | null;
  tags?: Array<{ key: string; value: string }>;
  state?: RequirementState;
  fileIds?: number[];
  scope?: string | null;
  technicalSolution?: string | null;
  acceptanceCriteria?: string | null;
  subscriberUserIds?: string[];
}

const schema = joi.object({
  // OPTIONAL: ver la nota de `projects-new.ts`.
  creator: joi.string().optional(),
  title: joi.string().required(),
  description: joi.string().required(),
  projectId: joi.number().integer().required(),
  type: joi.string().valid(...Object.values(RequirementType)).allow(null).optional(),
  priority: joi.string()
    .valid(...Object.values(RequirementPriority))
    .default(RequirementPriority.SinPrioridad),
  visibilityLevel: joi.string()
    .valid(...Object.values(RequirementVisibilityLevel))
    .default(RequirementVisibilityLevel.Public),
  responsiblePersonIds: joi.array().items(joi.number().integer()).allow(null).optional(),
  // Ids de usuario de Zitadel (`users.id`, VARCHAR): joi.string(), NUNCA joi.number() — con
  // `convert: true` un número convertiría el string y el findAll contra la columna STRING no
  // matchearía nada. Sin `.max()`: a diferencia de `fileIds`, el REQ no declara tope para
  // suscriptores. Sin `.unique()`: CA-3 exige que un id repetido NO sea un error — Joi lo
  // rechazaría con `failure`; la deduplicación real va en `execute`.
  subscriberUserIds: joi.array().items(joi.string()).optional(),
  // El protocolo no declara `state` al crear, pero la api lo aceptaba y la web lo usa.
  state: joi.string().valid(...Object.values(RequirementState)).optional(),
  // Los archivos ya existen por su cuenta: `fileIds` son ids de `files`, no de drafts.
  // El tope de 10 es REGLA DE DOMINIO, no un límite de transporte (D-20): vive acá, en el
  // contrato del bus, y no en el `multer` de la api. Al correr Joi antes de que el
  // despachador abra la transacción, un array de 11 se rechaza SIN LLEGAR A LA BASE (CA-12).
  fileIds: joi.array().max(10).items(joi.number().integer().positive()).optional(),
  estimatedFinishDate: joi.date().allow(null).optional(),
  tags: joi.array().items(joi.object({ key: joi.string(), value: joi.string() })).optional(),
  scope: joi.string().allow('', null).optional(),
  technicalSolution: joi.string().allow('', null).optional(),
  acceptanceCriteria: joi.string().allow('', null).optional(),
});

export const requirementsNew: Command<RequirementsNewPayload, { id: number }> = {
  pattern: 'requirements.new',

  validate(payload: unknown) {
    return validateWith<RequirementsNewPayload>(schema, payload);
  },

  async execute(payload, ctx: CommandContext): Promise<Reply<{ id: number }>> {
    const actor = resolveActor(ctx, payload.creator, COMPONENT);
    if (!actor) {
      return failure(ErrorCode.INVALID_FIELDS, 'Falta el creador del requisito');
    }

    // #629 (GAR-36): a client user creates only what the portal does. Before any write.
    const teamFields = rejectTeamFields(ctx.callerClass, payload);
    if (teamFields) {
      return teamFields;
    }

    const project = await Project.findByPk(payload.projectId, { transaction: ctx.transaction });
    if (!project) {
      return failure(ErrorCode.PROJECT_NOT_FOUND, 'Project not found');
    }

    // #629 (POR-12, CON-E17): a client user subscribes only users with permission on the project.
    // Checked before creating anything, after their existence (POR-E11 keeps `user_not_found`).
    const unpermitted = await rejectSubscribersWithoutPermission(
      ctx.callerClass,
      payload.projectId,
      [...new Set(payload.subscriberUserIds ?? [])],
      ctx.transaction
    );
    if (unpermitted) {
      return unpermitted;
    }

    const personIds = payload.responsiblePersonIds ?? [];
    if (personIds.length > 0) {
      const count = await Person.count({
        where: { id: personIds },
        transaction: ctx.transaction,
      });
      if (count !== personIds.length) {
        return failure(
          ErrorCode.INVALID_RESPONSIBLE_PERSON,
          'Responsible person does not exist'
        );
      }
    }

    const requirement = await Requirement.create(
      {
        title: payload.title,
        description: payload.description,
        type: payload.type ?? null,
        priority: payload.priority,
        state: payload.state ?? RequirementState.Analisis,
        visibilityLevel: payload.visibilityLevel,
        estimatedFinishDate: payload.estimatedFinishDate ?? null,
        projectId: payload.projectId,
        tags: payload.tags ?? null,
        createdBy: actor,
        scope: payload.scope ?? null,
        technicalSolution: payload.technicalSolution ?? null,
        acceptanceCriteria: payload.acceptanceCriteria ?? null,
      },
      { transaction: ctx.transaction }
    );

    // Los archivos YA EXISTEN por su cuenta (los creó `files.request-upload`) y el vínculo se
    // crea contra el requisito, que para este punto TAMBIÉN existe. No hay draft, no hay
    // anclaje que elegir —por eso el campo de scope del draft desapareció (CA-2)— ni reanclaje:
    // es un INSERT, no un UPDATE.
    //
    // VALIDAR DESPUÉS DE CREAR ES SEGURO por ADR-003: la transacción es del despachador, que
    // hace rollback ante cualquier reply que no sea `success`. Si la titularidad de un solo
    // archivo falla, no queda ni el requisito, ni las asignaciones, ni un solo vínculo (CA-4).
    // Lo que sí queda son los `File`, sin vincular, que es un estado válido (CA-5).
    if (payload.fileIds && payload.fileIds.length > 0) {
      const linkError = await linkFiles({
        fileIds: payload.fileIds,
        actor,
        entityType: AttachmentEntityType.Requirement,
        entityId: requirement.id,
        ctx,
      });
      if (linkError) {
        return linkError;
      }
    }

    // El primero de la lista queda como líder.
    await Promise.all(
      personIds.map((personId, index) =>
        PersonRequirement.create(
          { personId, requirementId: requirement.id, isLeader: index === 0 ? true : null },
          { transaction: ctx.transaction }
        )
      )
    );

    // SUSCRIPTORES (S-070) — corto circuito si no vinieron (CA-2 es gratis: cero consultas,
    // cero inserts). Va ANTES del evento y DESPUÉS de PersonRequirement/linkFiles: mantiene el
    // orden de `execute` (referencias del payload primero, evento al final) y sobre todo porque
    // `resolveRecipients` más abajo LEE `requirement_subscriptors` DENTRO de esta misma
    // transacción — si el insert fuera después del evento, `recipients.subscriptors` saldría
    // vacío (mismo razonamiento que ya documenta `requirements-subscriptors.ts`).
    if (payload.subscriberUserIds && payload.subscriberUserIds.length > 0) {
      // Deduplicar PRIMERO, validar DESPUÉS: `requirement_subscriptors` no tiene unique
      // compuesto (deuda de FG-6, no de esta story), así que la base no ataja un duplicado, y
      // comparar la cuenta contra la lista CRUDA rechazaría por error un id que sí existe si
      // viene repetido (p. ej. [U2, U2] con U2 existente daría 1 !== 2).
      const subscriberIds = [...new Set(payload.subscriberUserIds)];

      // Una sola consulta en lote, no N `findByPk` — mismo patrón que `Person.count` unas
      // líneas más arriba para `responsiblePersonIds`.
      const users = await User.findAll({
        where: { id: subscriberIds },
        transaction: ctx.transaction,
      });
      if (users.length !== subscriberIds.length) {
        return failure(ErrorCode.USER_NOT_FOUND, 'User not found');
      }

      await Promise.all(
        subscriberIds.map((userId) =>
          RequirementSubscriptor.create(
            { requirementId: requirement.id, userId },
            { transaction: ctx.transaction }
          )
        )
      );
    }

    // EL EVENTO SE ARMA ACÁ, AL FINAL — DESPUÉS de crear las filas de `PersonRequirement` y
    // DESPUÉS del posible `return linkError` de arriba (REQ-014 / S-063, Task 4). El orden
    // importa por dos razones: el snapshot tiene que reflejar el estado COMPLETO del requisito
    // (con sus responsables ya vinculados), y si `linkFiles` falla el comando ya devolvió
    // `failure` más arriba — este bloque ni se ejecuta, así que un alta que no llega a este punto
    // NUNCA declara un evento (CA-2, gratis por el orden).
    //
    // EL COMANDO DECLARA, NO PUBLICA (ADR-003): no tiene acceso a `commit`/`rollback` y por lo
    // tanto no puede saber si esta escritura sobrevive. Quien publica es el despachador, después
    // del commit (Task 5).
    const reply = success({ id: requirement.id });
    reply.events = [
      requirementCreated({
        requirement: { id: requirement.id, projectId: requirement.projectId },
        actorId: actor,
        // `ctx.actor` es el sobre de identidad completo (con `name`/`email` si vinieron), no el
        // string ya resuelto por `resolveActor` — es la fuente del fallback `name` -> `email` ->
        // `id` de `resolveEventActor()`. `undefined` en el canal directo, y ESO es la señal de
        // "no hay más que el id" que ese resolver necesita.
        actorEnvelope: ctx.actor,
        actorName: ctx.actorName,
        snapshot: requirementToSnapshot(requirement, personIds),
        recipients: await resolveRecipients(requirement.id, personIds, ctx.transaction),
      }),
    ];
    // NO ES `success(data, events)`: la firma de `success()` no cambia (D-1). Los eventos se
    // adjuntan al objeto ya construido, el mismo patrón condicional con que `failure()` agrega
    // `errorDetails` — la clave aparece solo cuando hay algo, así que un `Reply` sin eventos
    // sigue viajando byte a byte igual que antes de esta story.
    //
    // EL COMANDO DECLARA Y NO ESCRIBE (REQ-015, S-072): el escritor de S-071 resuelve los
    // destinatarios (suscriptores menos el creador), aplica las cuatro reglas de filtrado y
    // escribe en la transacción del despachador. Por eso acá no hay exclusión del creador ni
    // chequeo de visibilidad — los hace el escritor, no este comando.
    const notifications: NotificationDeclaration[] = [
      {
        type: 'requirement.created',
        entity: { type: 'requirement', id: requirement.id, projectId: requirement.projectId },
      },
    ];
    reply.notifications = notifications;
    return reply;
  },
};

export default requirementsNew;
