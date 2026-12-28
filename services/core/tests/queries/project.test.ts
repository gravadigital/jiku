import 'mocha';
import 'should';
import { tasksSpec } from '../../src/queries/tasks/tasks-spec';
import { projectRow } from '../../src/queries/engine/project';
import { ResourceSpec } from '../../src/queries/types';

/**
 * La proyección: de la fila cruda al item del contrato.
 *
 * Es donde vive ADR-004 en la dirección de LECTURA. Se testea sin base a propósito: lo que se
 * verifica es la traducción, no que PostgreSQL sepa hacer un SELECT.
 */

/** Una fila cruda tal como la devuelve el SELECT del motor, con los alias de la ficha. */
function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 8140,
    title: 'Una tarea',
    state: 'activo',
    area: 'desarrollo',
    priority: 2,
    priorityValue: 2,
    estimatedFinishDate: '2026-09-01',
    finishedAt: null,
    visibilityLevel: 'public',
    projectId: 12,
    requirementId: null,
    createdBy: 'u-creator',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-02T00:00:00.000Z',
    __k0: '2026-08-01T00:00:00.000Z',
    __k1: 8140,
    ...overrides,
  };
}

describe('queries/engine/project — la proyección (CA-8, CA-21)', () => {
  it('proyecta EXACTAMENTE el conjunto pedido, ni un campo más', () => {
    const { item } = projectRow(tasksSpec, ['id', 'title'], 2, row());

    Object.keys(item).sort().should.deepEqual(['id', 'title']);
    // Las claves internas del keyset NO salen al contrato.
    JSON.stringify(item).should.not.containEql('__k');
  });

  it('el conjunto base sale con los nombres del CONTRATO, no con los de la base', () => {
    const { item } = projectRow(tasksSpec, tasksSpec.baseNames, 2, row());

    Object.keys(item).sort().should.deepEqual([
      'area',
      'createdAt',
      'createdBy',
      'estimatedFinishDate',
      'finishedAt',
      'id',
      'priority',
      'priorityValue',
      'projectId',
      'requirementId',
      'startDate',
      'state',
      'title',
      'updatedAt',
      'visibilityLevel',
    ]);
    // `description` no está: es incluible, no base.
    item.should.not.have.property('description');
  });

  it('TS-38 · `priority` va doble y el 5 NO SE PIERDE', () => {
    const urgent = projectRow(tasksSpec, ['priority', 'priorityValue'], 0, row({ priority: 5, priorityValue: 5 }));
    urgent.item.priority!.should.equal('urgente');
    urgent.item.priorityValue!.should.equal(5);

    const media = projectRow(tasksSpec, ['priority', 'priorityValue'], 0, row({ priority: 2, priorityValue: 2 }));
    media.item.priority!.should.equal('media');
    media.item.priorityValue!.should.equal(2);

    // El 4 también se lee `urgente`: los dos enteros comparten nombre, y por eso existe
    // `priorityValue`.
    const cuatro = projectRow(tasksSpec, ['priority', 'priorityValue'], 0, row({ priority: 4, priorityValue: 4 }));
    cuatro.item.priority!.should.equal('urgente');
    cuatro.item.priorityValue!.should.equal(4);
  });

  it('TS-57 · una relación 1:1 presente sale con SUS CUATRO CLAVES', () => {
    const { item } = projectRow(
      tasksSpec,
      ['id', 'project'],
      0,
      row({
        project__id: 12,
        project__name: 'Portal Jiku',
        project__code: 'PJK',
        project__status: 'activo',
      })
    );

    item.project!.should.deepEqual({ id: 12, name: 'Portal Jiku', code: 'PJK', status: 'activo' });
  });

  it('TS-57 · una relación 1:1 con FK nula es `null`, y la tarea SE DEVUELVE IGUAL', () => {
    const { item } = projectRow(
      tasksSpec,
      ['id', 'requirement'],
      0,
      row({ requirement__id: null, requirement__title: null, requirement__state: null })
    );

    // `null`, no un objeto de nulls: el LEFT JOIN no encontró fila.
    (item.requirement === null).should.be.true();
    item.id!.should.equal(8140);
  });

  it('las claves de orden salen aparte, para el cursor', () => {
    const { keys } = projectRow(tasksSpec, ['id'], 2, row());

    keys.should.deepEqual(['2026-08-01T00:00:00.000Z', 8140]);
  });

  it('una relación de colección deja su clave lista para el lote', () => {
    const { item } = projectRow(tasksSpec, ['id', 'comments'], 0, row());

    // El lugar de la clave lo fija el conjunto devuelto, no el momento en que llega el lote.
    item.comments!.should.deepEqual([]);
  });

  it('TS-58 · ningún item expone columnas que la ficha no declara', () => {
    const { item } = projectRow(
      tasksSpec,
      tasksSpec.baseNames,
      0,
      row({ ticket_slug: 'X-1', storage_key: 'k', storage_bucket: 'b', storage_region: 'r' })
    );

    for (const forbidden of ['ticketSlug', 'ticket_slug', 'storageKey', 'storage_key']) {
      item.should.not.have.property(forbidden);
    }
  });
});

/**
 * LA PROYECCIÓN DE UN CAMPO CALCULADO (S-024, Task 1).
 *
 * La trampa que estos tests fijan es de TIPO: `SUM(integer)` en PostgreSQL devuelve `bigint` y el
 * driver `pg` lo entrega como STRING. Sin `transform`, un campo que suma minutos viaja como
 * `"180"` en vez de `180`, y el caller no tiene forma de saber cuál de los dos esperar.
 */
describe('queries/engine/project — el campo calculado (S-024)', () => {
  const SPEC: ResourceSpec = {
    ...tasksSpec,
    includable: {
      ...tasksSpec.includable,
      totalMinutes: { kind: 'computed', expr: 'SELECT 1', transform: (raw) => Number(raw) },
      rawComputed: { kind: 'computed', expr: 'SELECT 2' },
    },
    includableNames: [...tasksSpec.includableNames, 'totalMinutes', 'rawComputed'],
    fieldNames: [...tasksSpec.fieldNames, 'totalMinutes', 'rawComputed'],
  };

  it('aplica el `transform` del calculado: el `bigint` string vuelve número', () => {
    const { item } = projectRow(SPEC, ['id', 'totalMinutes'], 0, row({ totalMinutes: '180' }));

    item.totalMinutes!.should.equal(180);
    (typeof item.totalMinutes).should.equal('number');
  });

  it('un calculado SIN `transform` devuelve el valor crudo', () => {
    const { item } = projectRow(SPEC, ['id', 'rawComputed'], 0, row({ rawComputed: '7' }));

    item.rawComputed!.should.equal('7');
  });

  it('un calculado NO se proyecta como colección: no arranca en `[]`', () => {
    const { item } = projectRow(SPEC, ['id', 'totalMinutes'], 0, row({ totalMinutes: '0' }));

    item.totalMinutes!.should.equal(0);
    Array.isArray(item.totalMinutes).should.be.false();
  });
});

/**
 * LAS TRES FORMAS DEL CONJUNTO BASE (S-025, Task 2).
 *
 * Hasta S-024 una entrada de `base` era SIEMPRE una columna, y `projectRow` lo asumía. Desde
 * S-025 puede ser además un valor CONSTANTE (`entityType`) o una RELACIÓN (`attachments`).
 */
describe('queries/engine/project — el constante y la relación en la base (S-025)', () => {
  const SPEC: ResourceSpec = {
    ...tasksSpec,
    base: {
      ...tasksSpec.base,
      entityType: { constant: 'task' },
      attachments: {
        kind: 'relation',
        cardinality: 'many',
        table: 'attachments',
        parentKey: 'entity_id',
        order: [{ expr: 'r.id', dir: 'ASC' }],
        fields: { id: 'r.id' },
      },
    },
    baseNames: [...tasksSpec.baseNames, 'entityType', 'attachments'],
    fieldNames: [...tasksSpec.fieldNames, 'entityType', 'attachments'],
  };

  it('TS-90 · el campo constante se resuelve SIN mirar la fila', () => {
    // La fila trae un valor distinto bajo el mismo alias: el que gana es el de la FICHA, porque
    // la columna no existe y el SELECT nunca la pidió.
    const { item } = projectRow(SPEC, ['id', 'entityType'], 0, row({ entityType: 'objective' }));

    item.entityType!.should.equal('task');
  });

  it('TS-91 · una relación de colección en la base deja el placeholder `[]`', () => {
    const { item } = projectRow(SPEC, ['id', 'attachments'], 0, row());

    // Se completa POR LOTE en `include.ts`; la clave se deja para que el orden del item sea el del
    // conjunto devuelto y no dependa de cuándo llegó el lote.
    item.attachments!.should.deepEqual([]);
  });

  it('el conjunto base completo mezcla las tres formas sin perder ninguna', () => {
    const { item } = projectRow(SPEC, ['id', 'title', 'entityType', 'attachments'], 0, row());

    Object.keys(item).should.deepEqual(['id', 'title', 'entityType', 'attachments']);
    item.title!.should.equal('Una tarea');
  });
});
