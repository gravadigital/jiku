import {
  AttachmentOwner,
  OneRelationSpec,
  PolymorphicExternalScope,
  QueryContext,
  ResourceSpec,
} from '../types';
import { specFor } from './spec';
import {
  FilterCondition,
  ParsedFilter,
  SortCriterion,
  SqlPlan,
  ValidatedGetQuery,
  ValidatedListQuery,
} from './types';

/**
 * El constructor de SQL explícito.
 *
 * DOS REGLAS DURAS, y son la mitigación de inyección de todo el motor (CA-29):
 *
 *   1. Los NOMBRES de tabla, columna y dirección de orden salen EXCLUSIVAMENTE de la ficha.
 *      Ningún fragmento del payload se concatena al SQL. Un nombre no declarado ya fue rechazado
 *      por el validador y NO LLEGA ACÁ.
 *   2. Los VALORES van SIEMPRE en `replacements`.
 *
 * Por eso este módulo NO TIENE escapes ni sanitización de strings del payload: si hiciera falta
 * alguno, sería la señal de que un nombre llegó desde el cuerpo del mensaje.
 */

/** Alias de la tabla del recurso. Fijo, y no derivado de nada del payload. */
const MAIN = 't';

/** Alias de una relación 1:1 en la consulta principal. `name` sale de la ficha. */
function relationAlias(name: string): string {
  return `rel_${name}`;
}

/** Acumula los valores y devuelve el nombre del parámetro. El contador es del builder. */
class Params {
  private index = 0;
  readonly values: Record<string, unknown> = {};

  add(value: unknown): string {
    const name = `p${this.index}`;
    this.index += 1;
    this.values[name] = value;
    return name;
  }

  /**
   * Un parámetro con NOMBRE FIJO, para los valores que no vienen del payload.
   *
   * NO TOCA EL CONTADOR, y por eso no puede colisionar con los del filtro: `add()` emite `p0`,
   * `p1`, … y los nombres que pasan por acá son literales del motor (`caller`,
   * `externalVisibility`). Los usa el recorte del modo externo, cuyos valores salen del contexto
   * y de la ficha, nunca del cuerpo del mensaje.
   */
  set(name: string, value: unknown): string {
    this.values[name] = value;
    return name;
  }
}

/**
 * Alias FIJO de la subconsulta del recorte indirecto. Del motor, nunca de la ficha ni del payload,
 * y elegido para no colisionar con `t`, `rel_*`, `r` ni `j`.
 */
const SCOPE = 'scope_';

/**
 * Alias del SALTO AL DUEÑO dentro de una rama polimórfica. Del motor, no de la ficha.
 *
 * Un comentario no lleva el proyecto: lo lleva su entidad dueña, y alcanzarla necesita un JOIN
 * DENTRO del `EXISTS`. El alias es fijo por el mismo criterio que `scope_`: no puede salir de la
 * ficha ni del payload, y no colisiona con ninguno de los otros.
 */
const SCOPE_OWNER = 'scope_owner_';

/** Alias de la FILA PUENTE del recorte `bridge`. Del motor, con el mismo criterio. */
const BRIDGE = 'br_';

/**
 * La lista de proyectos permitidos del caller. Una sola vez, para las dos variantes del recorte.
 *
 * SE EXPORTA DESDE S-028 porque `requirements.tags` arma su propio SQL —es un agregado que colapsa
 * filas y no entra en el molde del motor— y necesita EXACTAMENTE esta subconsulta. Dos copias de la
 * lista de permisos es el tipo de divergencia que se descubre en producción: la que se olvidó de
 * actualizar devuelve filas de proyectos que el caller no puede ver.
 */
export const PERMITTED_PROJECTS =
  '(SELECT project_id FROM user_project_permissions WHERE user_id = :caller)';

/* ---------------------------------------------------------------------------------------------
 * EL RECORTE DEL MODO EXTERNO
 * ------------------------------------------------------------------------------------------- */

/**
 * UNA RAMA POLIMÓRFICA: "la entidad a la que apunta `row` es visible para el caller".
 *
 * UNA SOLA FUNCIÓN PARA LOS DOS CONSUMIDORES —`polymorphic` sobre `t` y `bridge` sobre `br_`—, y
 * esa reutilización es CA-17 aplicada al recorte: si el emisor estuviera dos veces, agregar un
 * sexto tipo de entidad arreglaría un recurso y dejaría el otro roto, sin ningún síntoma.
 *
 * DEVUELVE UN GRUPO PARENTIZADO Y CADA RAMA TAMBIÉN LO ESTÁ: cada rama lleva un AND adentro
 * (`tipo = X AND EXISTS(…)`) y el grupo las une con OR. Sin los paréntesis, el OR se come lo que
 * venga después y el recorte deja de recortar.
 *
 * UN TIPO QUE NO ESTÁ EN `branches` NO PASA NINGUNA RAMA: deny-by-default (ADR-008), sin una línea
 * que lo excluya.
 */
function polymorphicSql(
  scope: PolymorphicExternalScope,
  row: string,
  params: Params
): string {
  const branches = Object.entries(scope.branches).map(([type, owner]: [string, AttachmentOwner]) => {
    const inner: string[] = [`${SCOPE}.${owner.key} = ${row}.${scope.idColumn}`];
    let joins = '';

    if (owner.ownVisibility) {
      // La visibilidad DE LA FILA ALCANZADA: un comentario tiene la suya y su default es
      // `internal`. Sin esto, un comentario interno sobre una tarea pública se ve desde el portal.
      inner.push(`${SCOPE}.${owner.ownVisibility.column} = :${params.add(owner.ownVisibility.value)}`);
    }

    // EL PROYECTO LO LLEVA la tabla del dueño si hay salto, y la alcanzada si no.
    const carrier = owner.owner ? SCOPE_OWNER : SCOPE;
    if (owner.owner) {
      joins =
        ` JOIN ${owner.owner.table} ${SCOPE_OWNER}` +
        ` ON ${SCOPE_OWNER}.${owner.owner.key} = ${SCOPE}.${owner.owner.foreignKey}`;
    }
    inner.push(`${carrier}.${owner.projectColumn} IN ${PERMITTED_PROJECTS}`);
    if (owner.visibility) {
      inner.push(`${carrier}.${owner.visibility.column} = :${params.add(owner.visibility.value)}`);
    }

    const exists = `EXISTS (SELECT 1 FROM ${owner.table} ${SCOPE}${joins} WHERE ${inner.join(' AND ')})`;
    // EL VALOR DEL TIPO VA COMO PARÁMETRO, no concatenado: es un VALOR, no un nombre. Y por
    // `params.add()` y no `params.set()`, que es de nombre fijo y colisionaría entre las ramas.
    return `${row}.${scope.typeColumn} = :${params.add(type)} AND ${exists}`;
  });

  return `(${branches.map((branch) => `(${branch})`).join(' OR ')})`;
}

/**
 * EL RECORTE DEL MODO EXTERNO, sobre el SQL y NUNCA sobre el objeto `filter`.
 *
 * En el `filter` sería más corto y estaría MAL: cualquier clave del payload que colisione con
 * `visibilityLevel` o `projectId` lo pisaría, y el aislamiento del portal de clientes dependería
 * de que ninguna ficha futura declare un filtro con esos nombres.
 *
 * SE ANTEPONE AL RESTO DEL `WHERE` y se une con AND: el filtro del caller se aplica ENCIMA del
 * conjunto ya recortado, así que pedir algo restringido da CERO FILAS, no un error. Un
 * `filter.visibilityLevel = "internal"` se combina con AND contra `= 'public'` y no matchea nada.
 *
 * LOS NOMBRES DE PARÁMETRO SON FIJOS Y NO PASAN POR EL CONTADOR: ese emite `p0`, `p1`, …, así que
 * `caller` y `externalVisibility` no pueden colisionar con ninguno del filtro.
 *
 * LOS NOMBRES DE COLUMNA SALEN DE LA FICHA, como todo el resto del módulo: `projectColumn` y
 * `visibility.column` son columnas de la BASE, no campos del contrato, y por eso llegan al SQL sin
 * ninguna resolución en el medio.
 *
 * SE REAPLICA EN CADA PÁGINA porque el `WHERE` se vuelve a armar entero: el cursor transporta la
 * clave de orden y NO un conjunto congelado.
 */
function externalScopeSql(
  resource: ResourceSpec,
  ctx: QueryContext,
  params: Params
): string | null {
  if (ctx.callerClass !== 'external') {
    return null;
  }

  const scope = resource.externalScope;
  params.set('caller', ctx.caller);

  if (scope.kind === 'none') {
    // DEFENSA EN PROFUNDIDAD, NO EL MECANISMO. El mecanismo es el corte de `runList`/`runGet`
    // (`deniesAllRows`), que no llega hasta acá. Esto existe para que un camino NUEVO que se
    // saltee el corte tampoco devuelva filas: sin esta rama, olvidárselo publica la tabla entera
    // al portal de clientes, y el bug NO TIENE SÍNTOMA hasta que alguien lo mira.
    return 'FALSE';
  }

  if (scope.kind === 'owner') {
    // LA FILA ES DEL CALLER: el recorte es su propia identidad, y NADA MÁS. Sin
    // `user_project_permissions` a propósito (ver `OwnerExternalScope`): agregarlo "por simetría"
    // le escondería a un caller externo SUS PROPIAS suscripciones a entidades de proyectos que ya
    // no ve — datos de menos, en silencio.
    return `${MAIN}.${scope.userColumn} = :caller`;
  }

  if (scope.kind === 'exists') {
    // EL RECORTE INDIRECTO: la fila NO LLEVA el proyecto. Un actor no tiene `project_id`, y una
    // fila de actividad tampoco: su proyecto es el de la ENTIDAD DUEÑA. Es un EXISTS sobre la
    // tabla que sí lo lleva, y NO un `IN` sobre una columna del propio recurso — que es el error
    // que la simetría con los otros recortes invita a cometer.
    const inner = [
      `${SCOPE}.${scope.foreignKey} = ${MAIN}.${scope.localKey}`,
      `${SCOPE}.${scope.projectColumn} IN ${PERMITTED_PROJECTS}`,
    ];
    if (scope.visibility) {
      // La ENTIDAD DUEÑA tiene que ser pública. Su ausencia es "la tabla alcanzada no tiene
      // columna de visibilidad" (`clients`), nunca "no recortes".
      params.set('externalVisibility', scope.visibility.value);
      inner.push(`${SCOPE}.${scope.visibility.column} = :externalVisibility`);
    }
    const existsSql = `EXISTS (SELECT 1 FROM ${scope.table} ${SCOPE} WHERE ${inner.join(' AND ')})`;
    // LA CLÁUSULA PROPIA, PARENTIZADA. El valor de retorno de esta función se antepone al resto del
    // `WHERE` y se une con AND: `A OR B AND C` se lee `A OR (B AND C)` y EL RECORTE DEJA DE
    // RECORTAR —cualquier filtro del caller pasaría a "ampliar" el conjunto—. Las otras tres ramas
    // devuelven conjunciones y por eso nunca necesitaron paréntesis; esta sí.
    //
    // No se nota en el caso SIN filtro adicional, que es el que uno prueba primero: el resultado es
    // el mismo. Aparece con un filtro encima, y ahí un externo recibe filas que no debería ver.
    const parts = [
      scope.orSelfColumn
        ? `(${existsSql} OR ${MAIN}.${scope.orSelfColumn} = :caller)`
        : existsSql,
    ];
    if (scope.ownVisibility) {
      // …Y LA PROPIA FILA TAMBIÉN (H-8 del plan de S-025). VA DESPUÉS DEL `OR` y se combina con
      // AND contra el grupo ya parentizado: la visibilidad propia acota, no amplía. Hoy ninguna
      // ficha combina las dos y la precedencia queda declarada para que no sea interpretable. `objective_activity.visibility_level`
      // existe exactamente para esto y su default es `internal`: sin esta mitad, un comentario
      // interno sobre una tarea pública se ve desde el portal de clientes.
      params.set('externalOwnVisibility', scope.ownVisibility.value);
      parts.push(`${MAIN}.${scope.ownVisibility.column} = :externalOwnVisibility`);
    }
    return parts.join(' AND ');
  }

  if (scope.kind === 'polymorphic') {
    // LA ENTIDAD DUEÑA LA DECIDE EL VALOR DE UNA COLUMNA, fila por fila. Ver
    // `PolymorphicExternalScope`: `exists` tiene UNA tabla y acá hacen falta todas las del mapa.
    return polymorphicSql(scope, MAIN, params);
  }

  if (scope.kind === 'bridge') {
    // LA MISMA CONDICIÓN DE "VIVA" EN LAS DOS SUBCONSULTAS, tomada de la MISMA variable: si la
    // positiva y la negativa difirieran, existiría una fila que no pasa ninguna de las dos ramas.
    const live = [`${BRIDGE}.${scope.foreignKey} = ${MAIN}.${scope.localKey}`];
    if (scope.liveWhere) {
      live.push(scope.liveWhere);
    }
    const from = `SELECT 1 FROM ${scope.table} ${BRIDGE} WHERE ${live.join(' AND ')}`;

    // (A) ALGUNA fila puente viva cuya entidad es visible.
    const reachable = `EXISTS (${from} AND ${polymorphicSql(scope.through, BRIDGE, params)})`;
    if (!scope.orOrphanColumn) {
      return `(${reachable})`;
    }
    // (B) NINGUNA fila puente viva Y la fila es del caller. `NOT EXISTS` Y NO `orSelfColumn`: esa
    // entra SIEMPRE, y con ella un archivo con vínculo vivo a una entidad que el caller NO ve
    // sería visible para quien lo subió. Ver `BridgeExternalScope`.
    const orphan = `(NOT EXISTS (${from}) AND ${MAIN}.${scope.orOrphanColumn} = :caller)`;
    // EL PARÉNTESIS EXTERIOR NO ES OPCIONAL: este valor se une con AND al resto del `WHERE`.
    return `(${reachable} OR ${orphan})`;
  }

  const parts = [`${MAIN}.${scope.projectColumn} IN ${PERMITTED_PROJECTS}`];
  if (scope.visibility) {
    // LA AUSENCIA DE `visibility` SIGNIFICA "este recurso no tiene columna de visibilidad", NO
    // "no recortes": el predicado de proyectos permitidos se emite siempre. `projects` es el
    // caso — un proyecto no tiene `visibility_level`, y su recorte es su propia `id`.
    params.set('externalVisibility', scope.visibility.value);
    parts.push(`${MAIN}.${scope.visibility.column} = :externalVisibility`);
  }
  return parts.join(' AND ');
}

/* ---------------------------------------------------------------------------------------------
 * WHERE
 * ------------------------------------------------------------------------------------------- */

function conditionSql(condition: FilterCondition, params: Params): string {
  const { spec, operator } = condition;

  // El filtro que NO vive en la tabla del recurso se resuelve con una subconsulta sobre la tabla
  // que lo declara. `responsiblePersonId` es el caso: filtra por `people_objectives`. Desde S-074
  // NINGUNA de las dos lecturas mira `active` —la columna existe pero ningún comando la escribe—,
  // así que el filtro y la relación `responsiblePersons` coinciden sobre el mismo dato.
  if (spec.via) {
    const inner = `SELECT ${spec.via.parentKey} FROM ${spec.via.table}`;
    const local = `${MAIN}.${spec.via.localKey ?? 'id'}`;
    switch (operator.op) {
    case 'isNull':
      // "No related row with a value": `IS NOT NULL` keeps `clientId: null` meaning "the
      // project has no client", and changes nothing where the column is NOT NULL.
      return `${local} NOT IN (${inner} WHERE ${spec.via.column} IS NOT NULL)`;
    case 'not': {
      const name = params.add([...operator.values]);
      return `${local} NOT IN (${inner} WHERE ${spec.via.column} IN (:${name}))`;
    }
    default: {
      const values = operator.op === 'eq' ? operator.values : [];
      if (values.length === 0) {
        return 'FALSE';
      }
      const name = params.add([...values]);
      return `${local} IN (${inner} WHERE ${spec.via.column} IN (:${name}))`;
    }
    }
  }

  // CONTENCIÓN SOBRE `jsonb`: un predicado POR PAR, unidos con AND (RF-7). Es lo que usa el
  // índice GIN de la columna.
  if (spec.contains) {
    const contains = spec.contains;
    if (operator.op !== 'contains') {
      return 'FALSE';
    }
    const parts = operator.values.map((value) => {
      // `CAST(... AS jsonb)` Y NUNCA `:pN::jsonb`: Sequelize parsea `:nombre` como reemplazo, y
      // `:p0::jsonb` le es ambiguo. El `::` de PostgreSQL y el `:` de los reemplazos no conviven
      // en el mismo token.
      //
      // `JSON.stringify([value])` Y NO `JSON.stringify(value)`: la columna guarda un ARRAY de
      // pares, y `tags @> '{"key":"m"}'` compara un objeto contra un array y no matchea nunca.
      const name = params.add(JSON.stringify([value]));
      return `${MAIN}.${contains.column} @> CAST(:${name} AS jsonb)`;
    });
    // AND, NO OR: "los que tienen ESTE par Y ESTE OTRO", no "cualquiera de los dos".
    return `(${parts.join(' AND ')})`;
  }

  // Búsqueda libre: `ILIKE` sobre las columnas que declara la ficha, unidas con OR entre ellas.
  // Los `%` van EN EL SQL y el texto en el parámetro: concatenarlo acá sería la inyección que
  // este módulo entero existe para no tener.
  if (spec.search) {
    if (operator.op !== 'search') {
      return 'FALSE';
    }

    // EL DESVÍO NUMÉRICO: si la ficha lo declara y el texto es SOLO DÍGITOS, el predicado es una
    // igualdad sobre esa columna y no un `ILIKE`. Viene de cómo se usa la pantalla: pegar un
    // número de requisito en el buscador es el caso más frecuente.
    //
    // LA COTA DE NUEVE DÍGITOS NO ES ARBITRARIA: la columna es INTEGER (int4). Un texto de veinte
    // dígitos por esta rama hace que PostgreSQL falle con "value out of range" -> internal_error.
    // Nueve dígitos entran siempre; con más, cae en el `ILIKE`, que además es la lectura correcta
    // ("eso no es un id").
    if (spec.searchNumericColumn && /^\d{1,9}$/.test(operator.text)) {
      return `${MAIN}.${spec.searchNumericColumn} = :${params.add(Number(operator.text))}`;
    }

    const name = params.add(operator.text);
    const parts = spec.search.map(
      (col) => `${MAIN}.${col} ILIKE '%' || :${name} || '%'`
    );
    return `(${parts.join(' OR ')})`;
  }

  // LA COLUMNA SE CALIFICA CON EL ALIAS QUE DECLARA LA FICHA: sin `from`, la tabla del recurso.
  // El caso es un filtro por un campo que la tabla del recurso NO LLEVA y que llega por un JOIN
  // fijo. EL MOTOR NO CONOCE RECURSOS, tampoco en los comentarios: el ejemplo vive en la ficha.
  const col = `${spec.from ?? MAIN}.${spec.column as string}`;

  switch (operator.op) {
  case 'isNull':
    return `${col} IS NULL`;
  case 'eq': {
    if (operator.values.length === 0) {
      // Un `IN ()` es un error de sintaxis en PostgreSQL, y "ninguno de estos" es FALSE.
      return 'FALSE';
    }
    if (operator.values.length === 1) {
      return `${col} = :${params.add(operator.values[0])}`;
    }
    return `${col} IN (:${params.add([...operator.values])})`;
  }
  case 'not': {
    if (operator.values.length === 0) {
      return 'TRUE';
    }
    if (operator.values.length === 1) {
      return `${col} <> :${params.add(operator.values[0])}`;
    }
    return `${col} NOT IN (:${params.add([...operator.values])})`;
  }
  case 'range': {
    const operators: Record<string, string> = { gt: '>', gte: '>=', lt: '<', lte: '<=' };
    const parts: string[] = [];
    for (const key of Object.keys(operator.bounds)) {
      const value = operator.bounds[key as keyof typeof operator.bounds];
      parts.push(`${col} ${operators[key]} :${params.add(value)}`);
    }
    return `(${parts.join(' AND ')})`;
  }
  default:
    return 'FALSE';
  }
}

function groupSql(conditions: readonly FilterCondition[], params: Params): string {
  if (conditions.length === 0) {
    return 'TRUE';
  }
  return conditions.map((condition) => conditionSql(condition, params)).join(' AND ');
}

/** El `WHERE` completo: las claves con AND, y el `or` como UN grupo parentizado más. */
function whereSql(filter: ParsedFilter, params: Params): string[] {
  const parts: string[] = [];
  for (const condition of filter.conditions) {
    parts.push(conditionSql(condition, params));
  }
  if (filter.or && filter.or.length > 0) {
    const branches = filter.or.map((group) => `(${groupSql(group.conditions, params)})`);
    parts.push(`(${branches.join(' OR ')})`);
  }
  return parts;
}

/* ---------------------------------------------------------------------------------------------
 * ORDER BY y keyset
 * ------------------------------------------------------------------------------------------- */

function orderBySql(sort: readonly SortCriterion[]): string {
  return sort.map((criterion) => `${MAIN}.${criterion.column} ${criterion.dir}`).join(', ');
}

/**
 * El predicado de la página siguiente: KEYSET, NUNCA `OFFSET`.
 *
 * Con `OFFSET` la página N cuesta O(N) y, lo que importa más, una inserción concurrente hace que
 * se saltee o se repita una fila. El keyset resuelve la página siguiente comparando contra la
 * última clave devuelta, que es estable frente a escrituras.
 *
 * DOS RAMAS, y cuál se usa depende del orden:
 *
 *   - TODAS LAS DIRECCIONES IGUALES Y NINGUNA COLUMNA NULL-ABLE -> comparación de TUPLAS,
 *     `(a, b, id) < (:k0, :k1, :k2)`. PostgreSQL la soporta nativamente y es la forma que USA EL
 *     ÍNDICE compuesto de S-021. Es el camino del orden por defecto.
 *   - CUALQUIER OTRO CASO -> expansión disyuntiva, `(a < k0) OR (a = k0 AND b > k1) OR …`, con las
 *     comparaciones conscientes de los NULL. La tupla no sirve acá por dos razones distintas: con
 *     direcciones mixtas compara todas las columnas con el mismo operador, y con un NULL adentro
 *     devuelve NULL —o sea, NINGUNA FILA—, que es cortar el recorrido en silencio.
 */
function keysetSql(sort: readonly SortCriterion[], keys: readonly unknown[], params: Params): string {
  const uniform = sort.every((criterion) => criterion.dir === sort[0].dir);
  const anyNullable = sort.some((criterion) => criterion.nullable);

  if (uniform && !anyNullable) {
    const names = keys.map((key) => params.add(key));
    const operator = sort[0].dir === 'DESC' ? '<' : '>';
    const columns = sort.map((criterion) => `${MAIN}.${criterion.column}`).join(', ');
    const placeholders = names.map((name) => `:${name}`).join(', ');
    return `(${columns}) ${operator} (${placeholders})`;
  }

  /**
   * "Estrictamente después de la clave" y "el mismo valor que la clave", por columna.
   *
   * SE DECIDE ACÁ, EN EL BUILDER, Y NO EN SQL: el valor de la clave viene del cursor ya decodificado,
   * así que se sabe si es NULL antes de generar una sola letra. Eso convierte cuatro casos que en
   * SQL serían un `CASE` ilegible en cuatro fragmentos simples.
   *
   * El orden de los NULL es EL DE POSTGRESQL POR DEFECTO —`DESC` los pone primero, `ASC` últimos—
   * y no uno propio: forzar `NULLS LAST` sobre un índice `DESC` obligaría a un `Sort`, que es
   * exactamente lo que el keyset existe para evitar.
   */
  const fragments = sort.map((criterion, index) => {
    const col = `${MAIN}.${criterion.column}`;
    const key = keys[index];
    const isNullKey = key === null || key === undefined;

    if (!criterion.nullable) {
      const name = params.add(key);
      return {
        after: `${col} ${criterion.dir === 'DESC' ? '<' : '>'} :${name}`,
        equal: `${col} = :${name}`,
      };
    }

    if (isNullKey) {
      return criterion.dir === 'DESC'
        // NULLS FIRST: después de un NULL viene todo lo que no es NULL.
        ? { after: `${col} IS NOT NULL`, equal: `${col} IS NULL` }
        // NULLS LAST: después de un NULL no viene nada más en esta columna.
        : { after: 'FALSE', equal: `${col} IS NULL` };
    }

    const name = params.add(key);
    return criterion.dir === 'DESC'
      // NULLS FIRST: los NULL ya quedaron atrás, y `col < :k` los excluye solo.
      ? { after: `${col} < :${name}`, equal: `${col} = :${name}` }
      // NULLS LAST: los NULL vienen DESPUÉS de cualquier valor, así que entran en "after".
      : { after: `(${col} > :${name} OR ${col} IS NULL)`, equal: `${col} = :${name}` };
  });

  const build = (index: number): string => {
    const { after, equal } = fragments[index];
    if (index === sort.length - 1) {
      return after;
    }
    return `(${after} OR (${equal} AND ${build(index + 1)}))`;
  };

  return build(0);
}

/* ---------------------------------------------------------------------------------------------
 * SELECT
 * ------------------------------------------------------------------------------------------- */

/** Alias interno de la clave de orden `i`. Va en el SELECT para poder emitir el cursor. */
export function sortKeyAlias(index: number): string {
  return `__k${index}`;
}

/** Alias de un campo de una relación 1:1 en la fila cruda: `project__name`. */
export function relationFieldAlias(relation: string, field: string): string {
  return `${relation}__${field}`;
}

interface SelectParts {
  columns: string[];
  joins: string[];
}

function selectParts(
  resource: ResourceSpec,
  fields: readonly string[],
  sort: readonly SortCriterion[]
): SelectParts {
  const columns: string[] = [];
  const joins: string[] = [];

  for (const name of fields) {
    // UNA SOLA RESOLUCIÓN, y mira los DOS mapas: desde S-025 una relación y un valor constante
    // pueden vivir en el conjunto base. Ver `specFor` en `engine/spec.ts`.
    const spec = specFor(resource, name);
    if (!spec) {
      continue;
    }
    // EL CAMPO CONSTANTE NO EMITE COLUMNA: su valor lo pone la proyección desde la ficha. Meter el
    // literal en el SQL funcionaría, y la regla del módulo es que al SQL solo llegan NOMBRES.
    if ('constant' in spec) {
      continue;
    }
    // Sin `kind` es un campo del conjunto base: una columna con su alias del contrato.
    //
    // `from` LO SACA DE OTRA TABLA Y LO DEJA IGUAL DE PLANO: el `AS "{campo}"` ya pone el valor
    // bajo el nombre del contrato, y `projectRow` lo lee de `row[name]` sin saber de dónde vino.
    // Es lo que hace que "aplanado" salga gratis y no necesite una rama por recurso en `project`.
    if (!('kind' in spec)) {
      columns.push(`${spec.from ?? MAIN}.${spec.column} AS "${name}"`);
      continue;
    }
    const includable = spec;
    if (includable.kind === 'field') {
      columns.push(`${includable.from ?? MAIN}.${includable.column} AS "${name}"`);
      continue;
    }
    // EL CAMPO CALCULADO: una expresión por fila, con el alias del campo del contrato. NO GENERA
    // JOIN —no hay tabla que unir— y la expresión sale de la ficha, nunca del payload: es la
    // misma regla que gobierna `ManyRelationSpec.where`.
    if (includable.kind === 'computed') {
      columns.push(`(${includable.expr}) AS "${name}"`);
      continue;
    }
    if (includable.cardinality === 'one') {
      const relation = includable as OneRelationSpec;
      const alias = relationAlias(name);
      // LEFT JOIN cuando la FK es NULL-able: con INNER, una tarea sin requisito DESAPARECERÍA de
      // la colección. Datos de menos, en silencio.
      const kind = relation.optional ? 'LEFT JOIN' : 'INNER JOIN';
      joins.push(
        `${kind} ${relation.table} ${alias} ON ${alias}.${relation.targetKey} = ${MAIN}.${relation.localKey}`
      );
      for (const [field, col] of Object.entries(relation.fields)) {
        columns.push(`${alias}.${col} AS "${relationFieldAlias(name, field)}"`);
      }
    }
    // Las relaciones de colección NO van en la consulta principal: se resuelven POR LOTE de la
    // página, en `include.ts` (RF-36). Vale igual estén en `includable` o en `base`.
  }

  // Las claves de orden, siempre: son lo que el cursor transporta, y el conjunto devuelto puede
  // no incluirlas (`sort: ['-createdAt']` con `fields: ['title']`).
  sort.forEach((criterion, index) => {
    columns.push(`${MAIN}.${criterion.column} AS "${sortKeyAlias(index)}"`);
  });

  return { columns, joins };
}

/**
 * LOS JOIN FIJOS DE LA FICHA, en el orden declarado.
 *
 * VA EN LOS TRES SQL —filas, COUNT y `get`— y ANTES de los JOIN de relaciones: `resource.where`
 * puede nombrar sus alias, y un COUNT sin el JOIN falla con `missing FROM-clause entry`. Como el
 * default es `count: false`, ese bug no aparecería hasta que alguien pidiera el total.
 *
 * `table`, `alias` y `on` SALEN DE LA FICHA, jamás del payload.
 */
function fixedJoins(resource: ResourceSpec): string[] {
  return (resource.joins ?? []).map(
    (join) => `${join.kind} JOIN ${join.table} ${join.alias} ON ${join.on}`
  );
}

/* ---------------------------------------------------------------------------------------------
 * Los tres SQL que arma el motor
 * ------------------------------------------------------------------------------------------- */

/**
 * La consulta de filas de un `list`.
 *
 * Pide `LIMIT limit + 1`: la fila extra NO SE DEVUELVE, solo dice si hay página siguiente. Es lo
 * que reemplaza al `COUNT` de "¿hay más?", que costaría un scan entero por página.
 */
export function buildRowsSql(
  resource: ResourceSpec,
  query: ValidatedListQuery,
  ctx: QueryContext,
  keys?: readonly unknown[]
): SqlPlan {
  const params = new Params();
  const { columns, joins } = selectParts(resource, query.fields, query.sort);
  const where = whereSql(query.filter, params);

  // EL PREDICADO FIJO DEL RECURSO: `comments` es `objective_activity` con
  // `type_of_activity = 'comment'`, y `activity` es LA MISMA tabla sin él. Sale de la ficha, jamás
  // del payload, y por eso llega al SQL sin escaparse. VA EN LOS TRES SQL: olvidarlo en el COUNT
  // haría que el total cuente filas que la colección no devuelve.
  //
  // AL FRENTE DEL FILTRO DEL CALLER (y detrás del recorte, que se antepone después): el orden
  // dentro del AND no cambia la semántica, pero mantenerlo estable hace legibles los tests de SQL.
  if (resource.where) {
    where.unshift(resource.where);
  }

  if (keys && keys.length > 0) {
    where.push(keysetSql(query.sort, keys, params));
  }

  // AL FRENTE DEL `WHERE`, siempre: el filtro y el keyset del caller se aplican ENCIMA.
  const scope = externalScopeSql(resource, ctx, params);
  if (scope) {
    where.unshift(scope);
  }

  const sql = [
    `SELECT ${columns.join(', ')}`,
    `FROM ${resource.table} ${MAIN}`,
    ...fixedJoins(resource),
    ...joins,
    where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    `ORDER BY ${orderBySql(query.sort)}`,
    `LIMIT ${query.limit + 1}`,
  ]
    .filter((line) => line !== '')
    .join('\n');

  return { sql, replacements: params.values };
}

/**
 * El `COUNT` de `count: true` y `count: 'only'`.
 *
 * MISMO filtro y MISMOS joins que la consulta de filas: un total que no cuenta lo mismo que la
 * colección es peor que no tener total. Es exacto, no estimado, y por eso es opt-in.
 */
export function buildCountSql(
  resource: ResourceSpec,
  query: ValidatedListQuery,
  ctx: QueryContext
): SqlPlan {
  const params = new Params();
  const { joins } = selectParts(resource, query.fields, query.sort);
  const where = whereSql(query.filter, params);

  // EL PREDICADO FIJO DEL RECURSO: `comments` es `objective_activity` con
  // `type_of_activity = 'comment'`, y `activity` es LA MISMA tabla sin él. Sale de la ficha, jamás
  // del payload, y por eso llega al SQL sin escaparse. VA EN LOS TRES SQL: olvidarlo en el COUNT
  // haría que el total cuente filas que la colección no devuelve.
  //
  // AL FRENTE DEL FILTRO DEL CALLER (y detrás del recorte, que se antepone después): el orden
  // dentro del AND no cambia la semántica, pero mantenerlo estable hace legibles los tests de SQL.
  if (resource.where) {
    where.unshift(resource.where);
  }

  // EL COUNT NO SE PUEDE OLVIDAR: sin el recorte devolvería el total REAL y filtraría exactamente
  // la información que el recorte esconde. Un total que no cuenta lo mismo que la colección es
  // peor que no tener total, y acá además es una fuga.
  const scope = externalScopeSql(resource, ctx, params);
  if (scope) {
    where.unshift(scope);
  }

  const sql = [
    'SELECT COUNT(*) AS total',
    `FROM ${resource.table} ${MAIN}`,
    ...fixedJoins(resource),
    ...joins,
    where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
  ]
    .filter((line) => line !== '')
    .join('\n');

  return { sql, replacements: params.values };
}

/**
 * La consulta de un `get`: la misma maquinaria, resuelta por PK.
 *
 * No lleva keyset ni cursor —no hay página que continuar— y su `LIMIT` es 1: un id identifica una
 * fila. Lo que cambia respecto de un `list` es la RESPUESTA, no el SQL: `data` es el recurso.
 */
export function buildGetSql(
  resource: ResourceSpec,
  query: ValidatedGetQuery,
  ctx: QueryContext
): SqlPlan {
  const params = new Params();
  const { columns, joins } = selectParts(resource, query.fields, []);

  // EL `WHERE` SE ARMA COMO ARRAY, igual que en los otros dos, para que el recorte pueda ir al
  // frente. Un `get` recortado que no matchea devuelve CERO FILAS, y `runGet` traduce eso al
  // `{recurso}_not_found` de la ficha: "no existe" y "no lo podés ver" son INDISTINGUIBLES, porque
  // distinguirlos le confirmaría a un caller externo que el recurso existe.
  const where = [`${MAIN}.id = :${params.add(query.id)}`];

  // EL PREDICADO FIJO DEL RECURSO: `comments` es `objective_activity` con
  // `type_of_activity = 'comment'`, y `activity` es LA MISMA tabla sin él. Sale de la ficha, jamás
  // del payload, y por eso llega al SQL sin escaparse. VA EN LOS TRES SQL: olvidarlo en el COUNT
  // haría que el total cuente filas que la colección no devuelve.
  //
  // AL FRENTE DEL FILTRO DEL CALLER (y detrás del recorte, que se antepone después): el orden
  // dentro del AND no cambia la semántica, pero mantenerlo estable hace legibles los tests de SQL.
  if (resource.where) {
    where.unshift(resource.where);
  }

  const scope = externalScopeSql(resource, ctx, params);
  if (scope) {
    where.unshift(scope);
  }

  const sql = [
    `SELECT ${columns.join(', ')}`,
    `FROM ${resource.table} ${MAIN}`,
    ...fixedJoins(resource),
    ...joins,
    `WHERE ${where.join(' AND ')}`,
    'LIMIT 1',
  ]
    .filter((line) => line !== '')
    .join('\n');

  return { sql, replacements: params.values };
}
