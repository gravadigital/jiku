/**
 * El contrato del bus, en código.
 *
 * La fuente de verdad es `_jflow/apis/core.asyncapi.yaml`: ante cualquier
 * discrepancia, manda el documento. Este paquete es la única definición de subjects y
 * formatos, compartida por la api (que publica) y core (que atiende).
 */
import { createHash, randomBytes } from 'node:crypto';

/**
 * Gramática de subjects: `{instance}.{user-id}.{svc}.{version}.{método}`
 *
 *   instance  despliegue (dev / prod)                     NATS_INSTANCE
 *   user-id   QUIÉN llama: el `sub` del token de Zitadel, crudo. Vale igual para
 *             personas y para service users, porque ambos son usuarios de Zitadel.
 *   svc       `jiku-commands`                             NATS_COMMAND_SERVICE
 *             `jiku-queries`                              NATS_QUERY_SERVICE
 *   version   versión del protocolo                       NATS_PROTOCOL_VERSION
 *   método    clients.new, requirements.{id}.edit, tasks.list, ...
 *
 * Ejemplo: `dev.323332022539911171.jiku-commands.v1.clients.new`
 *
 * LA GRAMÁTICA NO CAMBIÓ: el conjunto de valores del token `{svc}` pasó de uno a dos.
 *
 * POR QUÉ LA SEPARACIÓN VIVE EN `{svc}` Y NO ANIDADA BAJO EL SERVICIO DE COMANDOS. La
 * suscripción de comandos termina en `>`, y ese `>` se comería también las consultas si
 * compartieran el token `{svc}`. Dos queue groups sobre subjects solapados entregan el
 * mensaje a LAS DOS suscripciones y llegan DOS respuestas al mismo inbox; un `request()`
 * pelado devuelve la primera y DESCARTA LA SEGUNDA EN SILENCIO. Compartir el proceso no lo
 * evita: el solapamiento está en el subject. Con un `{svc}` distinto el problema no puede
 * pasar, porque los tokens de subject se comparan enteros.
 *
 * El user id va crudo a propósito: es lo que permite que core sepa quién lo llamó
 * leyendo el subject —avalado por el callout— en vez del cuerpo del mensaje. El inbox,
 * en cambio, usa un hash del user id (ver `inboxPrefix`).
 *
 * EL SUBJECT DE EVENTOS NO SIGUE ESTA GRAMÁTICA, Y ESTÁ BIEN ASÍ (REQ-005 y REQ-014).
 *
 * Hay DOS formas de evento, no una — REQ-014 agregó la segunda:
 *
 *   {instance}.events.auth                            3 segmentos, core NATS, fire-and-forget, sin ack
 *   {instance}.events.{version}.{entidad}.{acción}    5 segmentos, JetStream, fire-and-forget, sin ack
 *   {instance}.{user-id}.{svc}.{version}.{método}     5+ segmentos, request/reply, micro
 *
 * NO LAS "ARREGLES" metiéndolas en la gramática de arriba. Son otra forma porque son otro
 * patrón, y las tres razones valen para las DOS formas de evento:
 *   - No hay reply. Ningún emisor de evento espera nada, y no hay nada que ackear del lado del
 *     publicador.
 *   - No hay caller en el subject. La identidad viaja en el payload, no en el subject.
 *   - No es un endpoint micro. Micro es request/reply y todo endpoint tiene que responder;
 *     `respond()` sobre un mensaje sin `reply` subject es un no-op silencioso que además
 *     ensucia los contadores de $SRV. Core consume con una suscripción PLANA, sin
 *     `registerService()`.
 *
 * LO QUE CAMBIA ENTRE LAS DOS FORMAS DE EVENTO:
 *   - `events.auth` es core NATS PURO: `CALLOUT_EVENTS_STREAM` está deliberadamente sin definir,
 *     así que el mensaje no pasa por JetStream. Lo emite el auth-callout, con la credencial
 *     `callout-events`, y su permiso de suscripción es el SUBJECT LITERAL en `sub.allow` — nunca
 *     `{{instance}}.events.>`, porque ese wildcard se comería también el plano de eventos de
 *     dominio.
 *   - Los eventos de dominio (`{instance}.events.{version}.{entidad}.{acción}`) SÍ son
 *     JetStream (stream `JIKU_EVENTS`, S-061), y su permiso de PUBLICACIÓN se autoriza por
 *     VERSIÓN ENTERA con `eventsStreamSubject()` — no por subject literal: enumerar 16 eventos
 *     en un `pub.allow` sería la peor de las dos opciones, y REQ-014 lo decidió así.
 *
 * El deny-by-default vale en el bus para las dos formas (ADR-008): un evento nuevo TIENE que
 * costar una línea de permiso nueva. Sin esa línea core arranca, atiende los comandos, loguea
 * que se suscribió/publicó, y no pasa nada — la violación de permisos es asíncrona y aparece en
 * el log del SERVIDOR NATS, nunca como un fallo de `subscribe()`/`publish()`.
 */
export const COMMAND_SERVICE = process.env.NATS_COMMAND_SERVICE || 'jiku-commands';
export const QUERY_SERVICE = process.env.NATS_QUERY_SERVICE || 'jiku-queries';
export const PROTOCOL_VERSION = process.env.NATS_PROTOCOL_VERSION || 'v1';
export const INSTANCE = process.env.NATS_INSTANCE || 'dev';
/**
 * Versión del plano de EVENTOS DE DOMINIO (REQ-014), tercer segmento de su subject.
 *
 * INDEPENDIENTE DE `PROTOCOL_VERSION` A PROPÓSITO: compartir la variable haría que un `v2` de
 * eventos arrastre a los 23 comandos, que no tienen nada que ver con el cambio. Van en
 * variables de entorno distintas y pueden convivir en valores distintos sin que ninguno de los
 * dos planos se entere del otro.
 *
 * Con `||` y NO `??`: un `NATS_EVENTS_VERSION=''` con `??` daría un token vacío en el subject
 * (`dev.events..requirement.created`), que NATS rechaza. Mismo patrón que las cuatro constantes
 * de arriba.
 */
export const EVENTS_VERSION = process.env.NATS_EVENTS_VERSION || 'v1';

/** Arma el subject de un comando saliente. `userId` es el `sub` de quien publica. */
export function commandSubject(command: string, userId: string): string {
  return `${INSTANCE}.${userId}.${COMMAND_SERVICE}.${PROTOCOL_VERSION}.${command}`;
}

/**
 * Arma el subject de una consulta saliente.
 *
 * Misma gramática que un comando y distinto token `{svc}`, y eso último no es cosmético: la
 * suscripción de comandos termina en `>` y se comería las consultas si compartieran el token.
 * Dos queue groups sobre subjects solapados entregan el mensaje a LAS DOS suscripciones, llegan
 * dos respuestas al mismo inbox, y `request()` devuelve la primera y descarta la segunda EN
 * SILENCIO. Con `{svc}` distinto no puede pasar: los tokens se comparan enteros.
 *
 * El orden de los parámetros es el mismo que en `commandSubject`, a propósito: las dos toman
 * dos strings, así que invertirlo sería un bug que el compilador no atrapa.
 */
export function querySubject(query: string, userId: string): string {
  return `${INSTANCE}.${userId}.${QUERY_SERVICE}.${PROTOCOL_VERSION}.${query}`;
}

/**
 * Prefijo del grupo de un servicio micro: `{instance}.*.{svc}.{version}`.
 *
 * El `*` en el user id cubre a cualquier caller. Va SIN el `.>` final a propósito: micro recibe
 * el grupo y arma el subject de cada endpoint por su cuenta.
 *
 * El servicio va por parámetro y no de una constante porque hacen falta DOS grupos, uno por
 * servicio, desde el mismo proceso.
 */
export function groupSubject(service: string): string {
  return `${INSTANCE}.*.${service}.${PROTOCOL_VERSION}`;
}

/**
 * Subject del evento de autenticación: `{instance}.events.auth`.
 *
 * TRES SEGMENTOS, NO CINCO: no sigue la gramática de comandos y consultas, y el bloque de arriba
 * explica por qué. Fire-and-forget, sin reply y sin ack.
 *
 * No toma parámetros porque no hay nada que parametrizar: hay UN evento. Y no existe un
 * `eventsGroupSubject()` PARA ESTE subject a propósito — el permiso de `templates/core.yaml` es
 * el subject LITERAL, así que un evento de auth nuevo tiene que costar un helper nuevo acá y una
 * línea nueva allá (ADR-008). El caso de los eventos de DOMINIO es distinto y está resuelto por
 * `eventsStreamSubject()` más abajo: ahí el permiso es de una versión entera, no de un evento.
 *
 * El emisor es el auth-callout, con su credencial `callout-events`, que solo puede publicar este
 * subject y no puede suscribirse a nada. El consumidor es core, con una suscripción plana.
 */
export function authEventSubject(): string {
  return `${INSTANCE}.events.auth`;
}

/**
 * Subject de un evento de dominio: `{instance}.events.{version}.{entidad}.{acción}` (REQ-014).
 *
 * CINCO SEGMENTOS, Y NO SIGUE LA GRAMÁTICA DE COMANDOS/CONSULTAS por las mismas tres razones de
 * `authEventSubject()`: no hay reply, no hay caller en el subject (la identidad viaja en
 * `actor` del payload), y no es un endpoint micro.
 *
 * EL `type` ES LOS SEGMENTOS FINALES, y por eso el helper toma el `type` completo
 * (`'requirement.state.changed'`) y no una entidad y una acción por separado: subject y `type`
 * del payload NO PUEDEN DIVERGIR, porque son la misma cadena concatenada una sola vez, acá.
 *
 * `{version}` VA ANTES DE LA ENTIDAD, a propósito: así un `pub.allow` o un `filter_subject`
 * puede cubrir `dev.events.v1.requirement.>` — una versión ENTERA — sin enumerar eventos uno
 * por uno.
 *
 * A diferencia de `events.auth`, este plano SÍ es JetStream (stream `JIKU_EVENTS`, S-061).
 */
export function eventSubject(type: string): string {
  return `${INSTANCE}.events.${EVENTS_VERSION}.${type}`;
}

/**
 * Wildcard del stream y del permiso de publicación de eventos de dominio:
 * `{instance}.events.{version}.>`.
 *
 * EL WILDCARD LLEVA LA VERSIÓN, Y NO ES COSMÉTICO:
 *
 *   dev.events.v1.>   CORRECTO  — solo eventos de dominio v1
 *   dev.events.>      MAL       — SE COME dev.events.auth
 *
 * `events.auth` es core NATS puro, sin ack y con su permiso por subject LITERAL. Un stream cuyo
 * subject sea `{instance}.events.>` empieza a persistirlo, y NINGÚN test se pone rojo por eso:
 * ni la suite de este paquete, ni la de core, ni la de api — el evento de auth sigue
 * funcionando igual, solo que además queda archivado en JetStream sin que nadie lo haya pedido.
 *
 * Existe como UN SOLO LUGAR desde el que se escribe el subject del stream y el `pub.allow`
 * (ADR-008), en vez de repetir el patrón a mano en `deploy/nats/auth-callout/templates/core.yaml`
 * y en la configuración del stream (las dos cosas son S-061, no este paquete).
 */
export function eventsStreamSubject(): string {
  return `${INSTANCE}.events.${EVENTS_VERSION}.>`;
}

/** Un segmento del patrón que es un parámetro: `{id}`, `{userId}`, `{fileId}`. */
/**
 * Nombre del bucket KV de JetStream donde cada módulo opcional se registra (REQ-016 / S-077). El
 * stream subyacente es `KV_JIKU_MODULES`. Fuente de verdad: `_jflow/apis/jiku-modules.asyncapi.yaml`.
 *
 * El bucket lo crea el despliegue base, NO este paquete ni la api: la api lo abre con `bindOnly`.
 * Existe para que nadie escriba el literal `'JIKU_MODULES'`.
 */
export const MODULES_BUCKET = 'JIKU_MODULES';

/**
 * Valor de una clave del bucket `JIKU_MODULES` (contrato: `_jflow/apis/jiku-modules.asyncapi.yaml`).
 *
 * Es el cable: `registeredAt` es un string ISO 8601 (no `Date`), igual que `occurredAt` en
 * `DomainEvent`. Los lectores DEBEN tolerar campos nuevos dentro de v1, por eso la interfaz no se
 * cierra. ACÁ NO HAY VALIDACIÓN del registro: validarlo es de quien lo lee (la api).
 */
export interface ModuleRecord {
  /** Igual a la clave del KV. */
  module: string;
  /** Prefijo de los servicios micro `{serviceName}-commands` y `{serviceName}-queries`. */
  serviceName: string;
  /** Versión de los contratos del módulo (`^v[0-9]+$`). */
  protocol: string;
  /** Informativo (ISO 8601). */
  registeredAt: string;
}

const MODULE_SERVICE_NAME_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;

/**
 * Un `serviceName` inválido (`.`, `*`, `>`, espacios, vacío...) inyectaría tokens NATS en el
 * subject. Se LANZA: sanear iría a otro servicio y devolver '' falla lejos del origen. Es la
 * segunda línea de defensa; la primera es la validación del `ModuleRecord` en la api.
 */
function assertModuleServiceName(serviceName: string): void {
  if (!MODULE_SERVICE_NAME_PATTERN.test(serviceName)) {
    throw new Error(
      `[nats-protocol] serviceName de módulo inválido: ${JSON.stringify(serviceName)}`
    );
  }
}

/**
 * Subjects de un módulo: misma gramática `{instance}.{user-id}.{svc}.{version}.{método}` con
 * `{svc}` = `${serviceName}-commands` | `${serviceName}-queries` y `{version}` = el `protocol` del
 * módulo, NO `PROTOCOL_VERSION` (contratos independientes, mismo argumento que `EVENTS_VERSION`).
 *
 * El orden de parámetros lo fija la story y difiere de `commandSubject`: no "alinearlo". Armar el
 * subject para `otro-docs` no implica que el bus lo autorice (ADR-008): la política es literal.
 */
export function moduleCommandSubject(
  serviceName: string,
  protocol: string,
  method: string,
  userId: string
): string {
  assertModuleServiceName(serviceName);
  return `${INSTANCE}.${userId}.${serviceName}-commands.${protocol}.${method}`;
}

/** Consulta a un módulo. Ver `moduleCommandSubject`. */
export function moduleQuerySubject(
  serviceName: string,
  protocol: string,
  method: string,
  userId: string
): string {
  assertModuleServiceName(serviceName);
  return `${INSTANCE}.${userId}.${serviceName}-queries.${protocol}.${method}`;
}

/**
 * Descubrimiento del framework micro de NATS: NO lleva instancia (no conoce la gramática de
 * Jiku). Es literalmente `pub $SRV.PING.{serviceName}-queries` de `jiku-modules.yaml`.
 */
export function modulePingSubject(serviceName: string): string {
  assertModuleServiceName(serviceName);
  return `$SRV.PING.${serviceName}-queries`;
}

function isParam(segment: string): boolean {
  return segment.startsWith('{') && segment.endsWith('}');
}

/**
 * Nombre del endpoint micro que atiende un patrón: `tasks.{id}.edit` -> `tasks-edit`.
 *
 * Sin puntos porque micro valida el nombre contra /^[-\w]+$/ (ADR-32 de NATS). Y el `{param}` se
 * ELIMINA en vez de reemplazarse: el despachador extrae los params del subject completo con el
 * registry por segmentos, así que no los necesita del nombre.
 */
export function endpointName(pattern: string): string {
  return pattern
    .split('.')
    .filter((segment) => !isParam(segment))
    .join('-');
}

/**
 * Subject del endpoint micro que atiende un patrón: `tasks.{id}.edit` -> `tasks.*.edit`.
 *
 * Un token de subject no puede llevar llaves. El `*` matchea un token cualquiera, que es
 * exactamente el rol del param.
 */
export function endpointSubject(pattern: string): string {
  return pattern
    .split('.')
    .map((segment) => (isParam(segment) ? '*' : segment))
    .join('.');
}

/**
 * Extrae el nombre del método de un subject completo.
 *
 * `dev.api.jiku-commands.v1.clients.new` -> `clients.new`
 * `dev.api.jiku-commands.v1.clients.7.edit` -> `clients.7.edit`
 * `dev.api.jiku-queries.v1.tasks.list` -> `tasks.list`
 *
 * El `slice(4)` vale para los dos servicios porque `jiku-commands` y `jiku-queries` llevan
 * guion, no punto: son UN solo token del subject.
 */
export function methodFromSubject(subject: string): string {
  return subject.split('.').slice(4).join('.');
}

/**
 * @deprecated Usá `methodFromSubject`: con dos servicios en el bus, el quinto segmento es un
 * método (comando o consulta), no siempre un comando. Es el MISMO símbolo, no una copia: se
 * mantiene para no tocar `services/core/src/bus/dispatcher.ts`. Se elimina cuando su caller se repunte.
 */
export const commandFromSubject = methodFromSubject;

/**
 * Quién publicó el mensaje, leído del subject: el user id de Zitadel del caller.
 *
 * Es un dato confiable: el permiso de publicación lo fija el auth-callout, así que un
 * cliente no puede publicar bajo el user id de otro.
 *
 * Identifica al SERVICE USER que conectó (hoy el de la api), no a la persona que originó
 * la acción: la api usa un único service_user para todos sus usuarios, así que el usuario
 * final viaja en el cuerpo, en `creator` / `author`.
 */
export function callerFromSubject(subject: string): string {
  return subject.split('.')[1] || '';
}

/**
 * Prefijo de inbox que le corresponde a un user id: `_INBOX.<hash(user-id)>`.
 *
 * A diferencia del subject de comandos, el inbox usa el user id HASHEADO. El cliente
 * DEBE fijar este prefijo al conectar (`inboxPrefix` en nats.js): por defecto la librería
 * genera un `_INBOX.<aleatorio>` que ningún permiso acotado autoriza, y las respuestas
 * nunca llegan.
 *
 * Tiene que dar exactamente lo mismo que el callout, que es quien mintea el permiso.
 * La referencia es `cmd/session` en el repo de auth-callout: sha256 del user id, base32
 * sin padding, en minúscula, los primeros 16 caracteres.
 */
export function inboxPrefix(userId: string): string {
  return `_INBOX.${hashUserId(userId)}`;
}

/**
 * Hash del user id usado en el inbox. No es un secreto: el user id ya viaja crudo en los
 * subjects. Existe porque el inbox necesita un token opaco y de largo fijo.
 */
export function hashUserId(userId: string): string {
  const digest = createHash('sha256').update(userId).digest();
  return base32(digest).slice(0, USER_ID_HASH_LEN).toLowerCase();
}

/** 16 caracteres base32 son 80 bits de sha256: sin colisiones y corto para leer en logs. */
const USER_ID_HASH_LEN = 16;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** base32 RFC 4648 sin padding, para que el hash sea un token válido de subject NATS. */
function base32(input: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export type ReplyStatus = 'success' | 'failure';

/** Formato de respuesta, igual para todos los comandos. */
export interface Reply<T = unknown> {
  status: ReplyStatus;
  errorCode?: string;
  errorMessage?: string;
  /**
   * Datos estructurados del error (REQ-006).
   *
   * OPCIONAL Y AUSENTE POR DEFAULT: `failure(errorCode, errorMessage)` sigue produciendo un
   * envelope SIN LA CLAVE, así que los 20 comandos viajan byte a byte iguales. La clave aparece
   * solo si el emisor pasa el tercer argumento.
   *
   * Existe para que un llamador NUNCA tenga que sacar un dato de `errorMessage` con un regex
   * —la deuda que hoy arrastra `daily_limit_exceeded`—. El plano de consultas lo usa desde su
   * primera línea: un nombre de campo rechazado vuelve como `{ field, value, allowed }`.
   *
   * ACÁ ADENTRO VAN DATOS DEL CONTRATO: qué campo, qué valor, qué se aceptaba. NUNCA stack
   * traces, ni nombres de columna de la base, ni fragmentos de SQL, ni el subject completo —que
   * lleva el user id—. Esto llega al caller y, cuando exista un consumidor HTTP, potencialmente
   * al usuario final.
   *
   * Un consumidor que no conoce el campo lo ignora (`services/api/lib/utils/bus/protocol.ts` proyecta el
   * envelope y descarta las claves que no declara), así que es compatible en las dos direcciones.
   */
  errorDetails?: Record<string, unknown>;
  /**
   * Eventos de dominio emitidos por el comando (REQ-014).
   *
   * OPCIONAL Y AUSENTE POR DEFAULT, mismo patrón que `errorDetails`: `success()` y `failure()`
   * NO CAMBIAN DE FIRMA en este plan y siguen produciendo un envelope SIN LA CLAVE, así que un
   * `Reply` sin eventos viaja BYTE A BYTE igual que hoy y los 23 comandos no cambian.
   *
   * HOY NADIE LO LLENA. El emisor post-commit es S-063: recién ahí el despachador construye los
   * `DomainEvent[]` y los adjunta al `Reply` ya armado, después del `COMMIT` y antes de
   * responder. Acá solo se declara el campo para que S-063 a S-066 puedan compilar contra él.
   */
  events?: DomainEvent[];
  /**
   * Notificaciones por mail declaradas por el comando (REQ-015).
   *
   * OPCIONAL Y AUSENTE POR DEFAULT, el mismo patrón que `events`: `success()` y `failure()` NO
   * CAMBIAN DE FIRMA en esta story y siguen produciendo un envelope SIN LA CLAVE, así que un
   * `Reply` sin notificaciones viaja BYTE A BYTE igual que hoy y los 23 comandos existentes no
   * cambian.
   *
   * A DIFERENCIA DE `events`, ESTAS SE ESCRIBEN ANTES DEL COMMIT Y DENTRO DE LA TRANSACCIÓN
   * (S-071). El evento se publica a un bus externo que no participa de la transacción, así que
   * tiene que ir después del commit y tolerar perderse (best-effort, ADR-014). La notificación es
   * una fila en `notification_outbox`, una escritura más en la MISMA base: puede y debe ir
   * adentro, y de ahí sale la garantía que persigue el REQ ("si el comando commiteó, el mail
   * existe; si el comando falló, rollback y no queda mail fantasma").
   *
   * HOY NADIE LO LLENA. El escritor lo consume S-071 (`writeNotifications`, invocado por el
   * despachador antes del `commit()`); los cuatro comandos que lo declaran son S-072.
   */
  notifications?: NotificationDeclaration[];
  data?: T;
}

export function success<T>(data?: T): Reply<T> {
  return data === undefined ? { status: 'success' } : { status: 'success', data };
}

export function failure(
  errorCode: string,
  errorMessage: string,
  details?: Record<string, unknown>,
): Reply<never> {
  // LA CLAVE SE AGREGA CONDICIONALMENTE, y no es un detalle de estilo. Un
  // `{ ..., errorDetails: details }` deja la clave SIEMPRE, con valor `undefined`: por el cable
  // el JSON sería idéntico —`undefined` no se serializa—, pero `should.deepEqual` compara claves
  // propias, y las aserciones de `core` y de la api que comparan el `Reply` entero se pondrían en
  // rojo sin que el comportamiento haya cambiado.
  //
  // Y la comparación es contra `undefined` EXPLÍCITAMENTE, no `if (details)`: un `{}` es un
  // detalle legítimo y tiene que viajar. La ausencia se decide por `undefined`, no por "vacío".
  const reply: Reply<never> = { status: 'failure', errorCode, errorMessage };
  if (details !== undefined) {
    reply.errorDetails = details;
  }
  return reply;
}

/**
 * Códigos de error del protocolo.
 *
 * El catálogo definitivo está pendiente (ver el documento). Estos son los códigos que la
 * api traduce a HTTP para web y opus-web.
 */
export const ErrorCode = {
  INVALID_FIELDS: 'invalid_fields',
  INTERNAL_ERROR: 'internal_error',
  UNKNOWN_COMMAND: 'unknown_command',
  // REQ-005 agrega UN código, y es el primero que emite EL DESPACHADOR y no un comando: los dos
  // despachadores autorizan al caller del subject contra los roles persistidos ANTES de resolver
  // el método y ANTES de abrir la transacción. Por eso es el CUARTO de la familia de arriba —los
  // que no vienen de un comando— y por eso NO figura en el `x-error-codes` de ninguno de los 20
  // mensajes de `_jflow/apis/core.asyncapi.yaml`: esa lista enumera lo que devuelve un `execute()`.
  //
  // UN SOLO CÓDIGO PARA DOS SITUACIONES, A PROPÓSITO: "no hay fila para el caller" y "hay fila
  // pero ningún rol autoriza este método" responden LO MISMO. Distinguirlas le diría a un caller
  // no autorizado si una identidad existe en la base, que es un oráculo gratis.
  //
  // Y POR ESO `USER_NOT_FOUND` NO SE REUSA — además de que ya está mapeado a 404, que es el
  // status equivocado para un rechazo de permisos.
  //
  // MAPEA A 403 en `services/api/lib/utils/bus/protocol.ts`, junto a `file_not_owned` y con su mismo
  // argumento: describe un PERMISO, no una entrada inválida. En la práctica la api NUNCA lo
  // recibe —su canal está exento de la compuerta—, y se mapea igual porque el mapa es DEL
  // SERVICIO, no del endpoint.
  //
  // Los tres lugares de la convención: este archivo, el `enum` de `_jflow/apis/core.asyncapi.yaml` (ya
  // escrito, y la fuente de verdad del valor) y ese mapa. Faltando el tercero, el código cae en
  // el `|| 500` de `httpStatusFor()` y el usuario ve un 500 genérico.
  CALLER_NOT_AUTHORIZED: 'caller_not_authorized',

  // REQ-006 agrega CINCO códigos y NINGUNO lo emite un comando: son del plano de consultas
  // (`jiku-queries`), cuyo contrato vive en `_jflow/apis/core-queries.asyncapi.yaml`. Están acá, y no en un
  // catálogo aparte, porque `ErrorCode` es UN catálogo compartido, no uno por plano. Por eso
  // tampoco figuran en el `x-error-codes` de ninguno de los 20 mensajes de `_jflow/apis/core.asyncapi.yaml`:
  // esa lista enumera lo que devuelve un `execute()`. Van pegados a CALLER_NOT_AUTHORIZED porque
  // comparten con él lo que los separa de los otros 26: no los emite un comando.
  //
  // HOY NO LOS EMITE NADIE, Y ESTÁ BIEN. Un código declarado sin emisor no rompe nada; uno
  // emitido sin declarar obliga al literal a mano —la deuda que este catálogo ya arrastra tres
  // veces—. Y como el paquete se consume COMPILADO, la declaración necesariamente llega antes:
  // sin ella, `ErrorCode.INVALID_CURSOR` no es un `undefined` en runtime, es un TS2339 que no
  // compila.
  //
  // EL MAPEO HTTP PREVISTO ES DOCUMENTACIÓN, NO CÓDIGO: unknown_caller 403, query_timeout 504,
  // invalid_cursor 400, comment_not_found 404, task_not_found 404. NO SE AGREGAN a
  // `services/api/lib/utils/bus/protocol.ts`: al cerrar REQ-006 `bus.query()` SIGUE SIN CALLER, así que
  // ninguno de los cinco llega a una respuesta HTTP y el mapa sería código muerto que además hay
  // que mantener. Es la única excepción declarada a la regla de ADR-002 —"todo errorCode nuevo va
  // al mapa"— y el mapa es del requerimiento que migre las rutas GET.
  //
  // `UNKNOWN_CALLER` NO ES `CALLER_NOT_AUTHORIZED`, y fusionarlos sería un bug. Son dos compuertas
  // distintas, una detrás de la otra: `authorizeCaller()` responde "¿puede ejecutar este método?"
  // -> caller_not_authorized; resolver la CLASE del caller responde "¿qué le recorto?" ->
  // unknown_caller cuando no hay fila en `users`, `roles` está vacío, o los roles no corresponden
  // a ninguna clase conocida. Fusionarlos obligaría a un futuro mapa a HTTP a mandar un mismo
  // código a dos causas y, peor, borraría la regla de que un caller SIN FILA recibe UN ERROR y
  // NUNCA `items: []`, que se leería como "no hay datos".
  //
  // `TASK_NOT_FOUND` CONVIVE CON `OBJECTIVE_NOT_FOUND`, a propósito. El recurso del bus se llama
  // `tasks` (ADR-004: el vocabulario del producto vive en el contrato, no en el esquema), así que
  // su código de "no encontrado" se llama `task_not_found`. `objective_not_found` SE QUEDA donde
  // está —emitido por los comandos—: retirarlo obligaría a tocar comandos que REQ-006 declara
  // intactos y a cambiar el mapa de `sendCommand`, que tampoco se toca.
  //
  // Sus emisores llegan después, cada uno en su story: `invalid_cursor`, `query_timeout` y
  // `task_not_found` con el motor de consulta (S-022); `unknown_caller` con el despachador de
  // consultas (S-023); `comment_not_found` con `comments.get` (S-025).
  UNKNOWN_CALLER: 'unknown_caller',
  QUERY_TIMEOUT: 'query_timeout',
  INVALID_CURSOR: 'invalid_cursor',
  COMMENT_NOT_FOUND: 'comment_not_found',
  TASK_NOT_FOUND: 'task_not_found',

  // REQ-011 — emitidos por `requirements.{id}.comment.{cid}.edit` y
  // `tasks.{id}.comment.{cid}.edit`. `COMMENT_NOT_OWNED`: el actor no es el autor del
  // comentario y no tiene el rol `admin` (403). `ACTIVITY_NOT_EDITABLE`: la actividad existe
  // pero `typeOfActivity !== 'comment'` (400).
  COMMENT_NOT_OWNED: 'comment_not_owned',
  ACTIVITY_NOT_EDITABLE: 'activity_not_editable',

  CLIENT_NOT_FOUND: 'client_not_found',
  PROJECT_NOT_FOUND: 'project_not_found',
  OBJECTIVE_NOT_FOUND: 'objective_not_found',
  REQUIREMENT_NOT_FOUND: 'requirement_not_found',
  USER_NOT_FOUND: 'user_not_found',
  PERSON_NOT_FOUND: 'person_not_found',

  INVALID_RESPONSIBLE_PERSON: 'invalid_responsible_person',
  INVALID_ATTACHMENT_ID: 'invalid_attachment_id',
  REQUIREMENT_PROJECT_MISMATCH: 'requirement_project_mismatch',
  DAILY_LIMIT_EXCEEDED: 'daily_limit_exceeded',
  INVALID_DATE_RANGE: 'invalid_date_range',
  ALREADY_SUBSCRIBED: 'already_subscribed',
  SUBSCRIPTION_NOT_FOUND: 'subscription_not_found',
  INVALID_STATE_TRANSITION: 'invalid_state_transition',
  STAGE_NOT_FOUND: 'stage_not_found',
  RESOLUTION_REQUIRED: 'resolution_required',

  // REQ-007 / S-030 agrega UN código, y responde una pregunta DISTINTA de la de
  // CALLER_NOT_AUTHORIZED. Los dos terminan en 403 y ahí se acaba el parecido:
  //
  //   caller_not_authorized  ->  "¿tu rol habilita este método?"    lo decide el mapa rol -> método,
  //                                                                 ANTES de tocar el dominio
  //   access_denied          ->  "¿podés tocar ESTA entidad?"       lo decide la compuerta CON LA
  //                                                                 FILA DE user_project_permissions
  //                                                                 DELANTE
  //
  // NO SE FUSIONAN. Fusionarlos obligaría a un futuro consumidor a mapear un código a dos causas,
  // que es el mismo argumento ya escrito más arriba para unknown_caller vs caller_not_authorized.
  //
  // EL NOMBRE NO SE ELIGIÓ ACÁ, SE HEREDÓ: la api ya responde `{ code: 'access_denied' }` con 403
  // desde `has-any-role.ts` y `validate-project-permission.ts`, y los dos frontends ya lo conocen.
  // Cambiarle el nombre le cambiaría el contrato a la UI a cambio de nada.
  //
  // LO EMITE LA COMPUERTA DE CORE, NO UN COMANDO: el chequeo de entidad vive en el despachador y
  // los execute() de los 20 comandos no se tocan. Y SOLO EN MODO EXTERNO: un admin o un user SIN
  // FILA en user_project_permissions PASA — aplicar el chequeo a todo caller rompería toda la
  // escritura interna, porque los usuarios internos no tienen filas.
  //
  // HOY NO LO EMITE NADIE. Su emisor llega en S-030 (core). Un código declarado sin emisor no
  // rompe nada; uno emitido sin declarar obliga al literal a mano.
  //
  // LOS TRES LUGARES: este archivo, el `enum` de `_jflow/apis/core.asyncapi.yaml` (YA ESCRITO, y la fuente de
  // verdad del valor) y `STATUS_BY_ERROR_CODE` de `services/api/lib/utils/bus/protocol.ts` -> 403, que es
  // de S-030 (api). SIN EL TERCERO cae en el `|| 500` de httpStatusFor() y el frontend lo trata
  // como error de servidor en vez de mostrar el mensaje.
  ACCESS_DENIED: 'access_denied',

  // #629 · A caller of external class creates a requirement with a subscriber without permission on
  // the project (CON-E17, POR-E21). The same code and message the portal already answered when
  // subscribing afterwards (POR-14), now emitted by `requirements.new`. 403 in the api.
  NO_PERMISSION: 'no_permission',

  // #357 · A requirement goes to `resuelto` or `cancelado` with open tasks and without
  // `closeOpenTasks` (REQ-E20): `errorDetails.openTasks` carries how many. And a task is created in,
  // or moved to, a resolved or cancelled requirement (TAR-E16). Both 409 in the api.
  REQUIREMENT_HAS_OPEN_TASKS: 'requirement_has_open_tasks',
  REQUIREMENT_CLOSED: 'requirement_closed',

  WORKED_TIME_NOT_FOUND: 'worked_time_not_found',
  UNWORKED_TIME_NOT_FOUND: 'unworked_time_not_found',

  // Los cinco de archivos (REQ-001). El enum de `_jflow/apis/core.asyncapi.yaml` ya los declara: esto
  // alinea el paquete con el contrato, que es la fuente de verdad.
  //
  // FILE_NOT_OWNED lo emite S-003 al vincular, no los comandos de storage de S-002. Se declara
  // igual porque un código declarado y no usado no rompe nada, mientras que uno usado y no
  // declarado obliga al literal a mano — la deuda que este catálogo ya arrastra tres veces
  // (`resolution_required`, `worked_time_not_found`, `unworked_time_not_found`).
  //
  // FILE_NOT_OWNED mapea a 403, NO a 400: reusar `invalid_attachment_id` haría indistinguible
  // "el archivo no existe" de "el archivo no es tuyo", y el segundo es la regla nueva del REQ.
  // El mapeo a HTTP en `services/api/lib/utils/bus/protocol.ts` es de S-004/S-005.
  FILE_TYPE_NOT_ALLOWED: 'file_type_not_allowed',
  FILE_TOO_LARGE: 'file_too_large',
  FILE_NOT_OWNED: 'file_not_owned',
  FILE_NOT_FOUND: 'file_not_found',
  FILE_NOT_AVAILABLE: 'file_not_available',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * El catálogo de los 16 eventos de dominio que `core` publica (REQ-014).
 *
 * FUENTE DE VERDAD: `_jflow/apis/core-events.asyncapi.yaml`. Los 16 valores de acá, los 16 nombres de canal
 * de ese contrato y los 16 sufijos de subject son LA MISMA LISTA — TS-155 en el contrato lo
 * verifica canal por canal, en el mismo orden.
 *
 * SOLO LOS 16 DE LA TANDA 1 Y 2. Los 6 eventos de tanda 3 (`project.created`, `project.updated`,
 * `client.created`, `client.updated`, `attachment.linked`, `attachment.unlinked`) NO están: REQ-
 * 014 los declara "cuando exista un conector que los pida", y agregarlos haría que este catálogo
 * mienta sobre lo que el producto emite hoy.
 *
 * ORDENADOS POR ENTIDAD (los 10 de `requirement`, después los 6 de `task`), no por tanda: es
 * como se lee un catálogo, y es el mismo criterio de `ErrorCode` (por familia, no por REQ que lo
 * agregó).
 *
 * Un `EVENT_TYPES.REQUIREMENT_CREATED` sin este catálogo declarado no sería un `undefined` en
 * runtime: sería un TS2339 que no compila, porque el paquete se consume COMPILADO (ADR-012) y
 * S-064/S-065/S-066 dependen de que exista para escribir sus constructores de evento.
 */
export const EVENT_TYPES = {
  REQUIREMENT_CREATED: 'requirement.created',
  REQUIREMENT_STATE_CHANGED: 'requirement.state.changed',
  REQUIREMENT_UPDATED: 'requirement.updated',
  REQUIREMENT_COMMENT_CREATED: 'requirement.comment.created',
  REQUIREMENT_COMMENT_EDITED: 'requirement.comment.edited',
  REQUIREMENT_SUBSCRIPTOR_ADDED: 'requirement.subscriptor.added',
  REQUIREMENT_SUBSCRIPTOR_REMOVED: 'requirement.subscriptor.removed',
  REQUIREMENT_ASSIGNED: 'requirement.assigned',
  REQUIREMENT_RESOLVED: 'requirement.resolved',
  REQUIREMENT_REOPENED: 'requirement.reopened',
  TASK_CREATED: 'task.created',
  TASK_STATE_CHANGED: 'task.state.changed',
  TASK_UPDATED: 'task.updated',
  TASK_COMMENT_CREATED: 'task.comment.created',
  TASK_COMMENT_EDITED: 'task.comment.edited',
  TASK_ASSIGNED: 'task.assigned',
} as const;

/** El `as const` de arriba es lo que hace que este tipo sea la unión de los 16 literales y no `string`. */
export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

/**
 * El sobre de identidad: QUIÉN ACTÚA detrás del comando.
 *
 * ES UNA CLAVE RESERVADA DE NIVEL SUPERIOR del mensaje de todo comando, y es opcional. El mensaje
 * completo es `{ actor?: Actor, ...payload de dominio }`.
 *
 * SOLO EL PUBLICADOR DE CONFIANZA PUEDE MANDARLO (`CORE_TRUSTED_PUBLISHER_ID`, la api). Cualquier
 * otro caller que lo incluya es rechazado con `invalid_fields`: para todos los demás la identidad
 * ES el segundo token del subject —el que lee `callerFromSubject()`—, que el auth-callout hace
 * infalsificable. Son dos identidades distintas y hacen falta las dos: el subject identifica al
 * SERVICIO que publica, el sobre a la PERSONA que hay detrás.
 *
 * LO EXTRAE EL DESPACHADOR, del cuerpo, ANTES de `registry.resolve()` y ANTES de
 * `sequelize.transaction()`. Por eso el esquema Joi de cada comando NUNCA LO VE y los `execute()`
 * de los comandos no se tocan. EL SOBRE ES DEL TRANSPORTE, NO DEL DOMINIO.
 *
 * NO REEMPLAZA `creator` / `author` / `editor` / `uploader`. Esos son datos DE DOMINIO —van a
 * `requirements.created_by`, al autor de la Actividad, a `files.uploaded_by`— y siguen en el
 * contrato. Lo único que cambia es QUIÉN MANDA:
 *
 *     resolveActor(ctx, payload):
 *       si hay sobre                                      -> actor.id
 *       si no, y ctx.caller == CORE_TRUSTED_PUBLISHER_ID  -> payload.author/creator/editor/uploader
 *       en cualquier otro caso                            -> ctx.caller
 *
 * Y el sobre y el campo de dominio QUE DIFIEREN son `invalid_fields` con
 * `errorDetails: { field, value, expected }`, NO una elección del más probable: dos identidades
 * distintas en un mismo comando son un error del publicador, y resolverlo en silencio es cómo se
 * escribe a nombre de otro.
 *
 * NO LLEVA `identity_type`, Y NO ES UN OLVIDO: el espejo del comando escribe `'person'` como
 * literal, porque la api autentica un JWT de usuario final y nunca de un machine user. Declararlo
 * le daría a la api la capacidad de decir que una persona es un servicio, que es superficie de
 * seguridad regalada a cambio de nada.
 *
 * ACÁ NO HAY VALIDACIÓN NI FUNCIONES. La extracción, la guarda del publicador, el espejo sobre
 * `users` y `resolveActor` viven en core: este paquete es el contrato del cable, igual que con
 * `AuthEvent`.
 */
export interface Actor {
  /**
   * El `sub` de Zitadel, y la PK de `users`.
   *
   * NO ES `personId`, que es un `number` de la tabla `persons`. Los dos conceptos conviven en
   * `worked-times` y confundirlos es un bug silencioso.
   */
  id: string;
  /**
   * Del claim `urn:zitadel:iam:org:project:roles` que la api YA VERIFICÓ contra Zitadel.
   *
   * Obligatorio porque ES LA ENTRADA DE LA DECISIÓN DE AUTORIZACIÓN, y el rol que decide es este
   * y no el del publicador.
   *
   * Va `string[]` ABIERTO y NO una unión de roles: un rol desconocido es un valor legítimo del
   * cable que no autoriza nada (ADR-008), no un tipo imposible. El catálogo de roles vive en el
   * mapa de core y en el `rules.yaml` del auth-callout, no acá.
   */
  roles: string[];
  /**
   * Opcional. Su falta loguea `warn`; si hay que CREAR la fila cae a `email` o al `sub`, porque
   * `users.name` es NOT NULL.
   */
  name?: string;
  /** Opcional. Mismo fallback que `name`: `users.username` también es NOT NULL. */
  username?: string;
  /**
   * Opcional.
   *
   * `AuthEvent.email` ES `string | null` Y ESTE ES OPCIONAL: NO LOS HOMOGENEICES. La asimetría es
   * deliberada y es LA ÚNICA DIFERENCIA PARAMETRIZADA del handler de espejo que los dos comparten.
   *
   * En `AuthEvent`, `null` es un valor NORMALIZADO por el esquema Joi de core y significa algo
   * concreto —"es una identidad de servicio"—, y su falta en una persona DESCARTA el evento en vez
   * de crear una fila parcial. Acá la ausencia es AUSENCIA: la api arma el sobre del claim, si el
   * claim no lo trae la clave simplemente no está, no hay esquema que la normalice y del otro lado
   * siempre hay una persona. Y el comando NO SE RECHAZA por esto: rechazar una escritura por un
   * campo de perfil es desproporcionado, y un `CALLOUT_IDP_ENRICH` mal configurado dejaría el
   * producto SIN ESCRITURA.
   */
  email?: string;
}

/**
 * El payload del evento de autenticación, tal como el auth-callout lo publica.
 *
 * SON LOS NUEVE CAMPOS QUE CORE LEE, de los quince que el emisor manda. Los otros seis
 * —`authenticated_at`, `expires_at`, `client_ip`, `session`, `matched_role`, `template`— NO SE
 * DECLARAN, y tampoco cualquiera nuevo que el emisor agregue: su schema vive en otro repo y puede
 * crecer, así que el consumidor valida con `.unknown(true)` y un campo nuevo no puede tirarlo.
 * `client_ip` y `session` además NO SE PERSISTEN NUNCA: es minimización de datos personales, no
 * solo alcance (RF-12).
 *
 * LOS NOMBRES VAN EN snake_case, VERBATIM DEL EMISOR. Este paquete es el LECTOR del contrato, no
 * su autor: `identity_type` se llama así porque así llega. La traducción a `identityType` es de
 * core, en el handler, que es donde ADR-004 la quiere.
 *
 * DESCRIBE EL PAYLOAD VALIDADO. `roles` es requerido porque el esquema Joi de core le aplica su
 * default (lista vacía) antes de que el handler lo vea.
 *
 * `type` y `version` van como `string` y `number` Y NO como literales: en el cable una versión que
 * core no entiende es un valor legítimo que se descarta, y congelarlos haría el tipo mentir sobre
 * el contrato.
 *
 * **v2: `identity_type` YA NO EXISTE.** La versión 2 del evento lo eliminó. Reportaba el `type:` de
 * la regla de `rules.yaml` —lo que el YAML declaraba— y no algo verificado sobre el principal; un
 * consumidor que necesite la distinción la deriva de `matched_role`, que es un hecho leído del
 * token. En core eso vive en `events/auth/identity-type.ts`.
 *
 * `matched_role` ES OPCIONAL en este tipo aunque el emisor siempre lo mande: es uno de los campos
 * que el esquema de core deja pasar por `.unknown(true)` sin declararlo, así que el tipo no puede
 * prometer que esté. Su ausencia clasifica como `person`, el mismo default de la v1.
 */
export interface AuthEvent {
  /** Guarda: core solo procesa `'authenticated'`. No se persiste. */
  type: string;
  /** Guarda: core solo procesa la versión `2`. No se persiste. */
  version: number;
  /** Guarda: tiene que coincidir con el `INSTANCE` del consumidor. No se persiste. */
  instance: string;
  /** El `sub` de Zitadel. Es la PK de `users`: no hace falta ninguna correlación. */
  id: string;
  name: string;
  username: string;
  /**
   * `null` SOLO para una identidad de servicio: un machine user de Zitadel no tiene dirección de
   * correo y `userinfo` no devuelve el claim, así que el callout omite la clave.
   *
   * El tipo NO es `string | undefined`: el esquema Joi de core normaliza las tres formas de
   * decir "no hay" —ausente, `null` y cadena vacía— a `null` antes de que el handler lo vea, con
   * la misma lógica por la que `roles` e `identity_type` llegan siempre con valor. Un
   * `undefined` acá obligaría a cada consumidor a distinguir dos ausencias que significan lo
   * mismo.
   *
   * PARA UNA PERSONA NUNCA ES `null`: el esquema lo exige, y su falta descarta el evento.
   */
  email: string | null;
  /** Tal cual vienen, sin filtrar ni validar contra ningún catálogo. */
  roles: string[];
  /**
   * El `match` de la regla de `rules.yaml` que ganó, o `'*'` si la regla no declara ninguno.
   *
   * DESDE LA v2 ES LA FUENTE DE LA CLASIFICACIÓN persona/servicio, el papel que cumplía
   * `identity_type` hasta la v1. No se persiste tal cual: core lo traduce a `users.identity_type`
   * con `identityTypeFromMatchedRole`.
   *
   * OPCIONAL: el esquema de core no lo declara —entra por `.unknown(true)`— así que nada garantiza
   * su presencia. Ausente clasifica como `person`.
   */
  matched_role?: string;
}

/**
 * El requisito completo, tal como viaja en `DomainEvent.snapshot` de un evento de requisito
 * (REQ-014). Fuente de verdad: `_jflow/apis/core-events.asyncapi.yaml#/components/schemas/RequirementSnapshot`.
 *
 * La lista es FIJA y se declara en el contrato de eventos, no se deriva de la ficha de
 * `jiku-queries`: agregar o quitar un campo de acá es un cambio del contrato de eventos y, si es
 * una baja, exige `v2`. Que la cuenta cierre contra `requirements.base` de `core-queries.yaml`
 * (12 campos) + `description` + `finishedAt` + `responsiblePersonIds` es una buena señal, no una
 * derivación: R-7 y CA-8 declaran las dos formas independientes a propósito.
 */
export interface RequirementSnapshot {
  id: number;
  title: string;
  /** COMPLETA, NUNCA TRUNCADA. En `jiku-queries` es `truncatable`; acá no. */
  description: string;
  type: string | null;
  priority: string;
  state: string;
  estimatedFinishDate: string | null;
  tags: string[];
  /**
   * La lista de ids de `people` CON SU ORDEN: el PRIMERO es el líder. No es el objeto de cada
   * persona — van ids, no `responsiblePersons`.
   */
  responsiblePersonIds: number[];
  projectId: number;
  createdBy: string;
  visibilityLevel: string;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

/**
 * La tarea completa, tal como viaja en `DomainEvent.snapshot` de un evento de tarea (REQ-014).
 * Fuente de verdad: `_jflow/apis/core-events.asyncapi.yaml#/components/schemas/TaskSnapshot`.
 *
 * Usa `task`, NUNCA `objective` (ADR-004): la entidad se llama `task` en el bus y `objectives`
 * en la base, y la traducción vive dentro del comando, no acá.
 */
export interface TaskSnapshot {
  id: number;
  title: string;
  /** OPCIONAL, a diferencia del requisito (`tasks.new` no la exige). Completa, nunca truncada. */
  description: string | null;
  state: string;
  area: string;
  /** El nombre de la prioridad. Ver `priorityValue` para la otra forma. */
  priority: string;
  /**
   * El entero crudo 0-5. VAN LAS DOS FORMAS a propósito: la traducción ida y vuelta entre
   * `priority` (5 valores) y la columna `objectives.priority` (0-5) colapsaría el 5 en 4.
   *
   * ESTO CONTRADICE A ADR-004 A PROPÓSITO (contradicción declarada, R-D de REQ-014): ADR-004
   * dice que un campo paralelo para esquivar una traducción con pérdida es un escape que "NO SE
   * DEBE" replicar. Acá se replica porque `RequirementSnapshot` YA NO LO NECESITA —esa tabla
   * migró a un enum en la base— y `objectives.priority` todavía no. El escape desaparece cuando
   * la web hable en nombres de prioridad (misma condición que REQ-006 ya fijó para el contrato
   * de lectura). Su baja es responsabilidad de `/product-change-technical-definition`, no de
   * este paquete.
   */
  priorityValue: number;
  estimatedFinishDate: string | null;
  /** #793 (TAR-37): the start date, a calendar day `YYYY-MM-DD`, or `null` without one. */
  startDate: string | null;
  /** Seteado al entrar a `finalizado`, `null` al salir. Lo resuelve el hook, no el comando. */
  finishedAt: string | null;
  responsiblePersonIds: number[];
  visibilityLevel: string;
  projectId: number;
  /** Trazabilidad de G-01. Opcional y SIN constraint en la base: puede apuntar a un requisito borrado. */
  requirementId: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Quién actuó detrás de un evento de dominio (REQ-014). NO es `Actor`: ese es el sobre de
 * identidad de los COMANDOS: este es el actor de un EVENTO ya publicado, con una superficie
 * más chica y una regla de seguridad propia.
 *
 * `email` NO SE DECLARA, Y NO ES UN OLVIDO: es la minimización de datos personales fijada desde
 * el TIPO, no solo desde la convención. El email de quien hizo la acción no tiene uso para un
 * conector —alcanza `name`—, y el único lugar donde el email tiene sentido es como dirección de
 * notificación de un DESTINATARIO, en `EventRecipients`. Agregarlo acá filtraría dato personal
 * al plano de eventos.
 */
export interface EventActor {
  /** El `sub` de Zitadel. SIEMPRE presente. */
  id: string;
  /**
   * Opcional: solo en los eventos que el catálogo marca "sí". Fallback `name` -> `email` ->
   * `id` del lado de quien arma el evento, así que ESTE VALOR PUEDE SER UN ID — el conector no
   * debe asumir que es un nombre humano.
   */
  name?: string;
}

/**
 * A qué entidad se refiere el evento (REQ-014). `type` usa el VOCABULARIO DEL PRODUCTO
 * (ADR-004): `task`, nunca `objective`.
 */
export interface EventEntityRef {
  type: 'requirement' | 'task';
  id: number;
  /** SIEMPRE presente, sea cual sea la entidad — regla explícita del sobre. */
  projectId: number;
}

/**
 * Lo que un comando declara en `Reply.notifications` para pedir una notificación (REQ-015,
 * S-071). El comando DECLARA, no escribe: el escritor de `core` es quien resuelve destinatarios,
 * aplica el filtrado y arma el payload congelado a partir de esto.
 *
 * `entity` COPIA LA FORMA DE `EventEntityRef` a propósito (D-7): es el mismo vocabulario que ya
 * usa el plano de eventos, y reusar el tipo evita un segundo vocabulario para lo mismo sin
 * acoplar el módulo de notificaciones a nada nuevo (ya importa de este paquete).
 */
export interface NotificationDeclaration {
  /** Clave del registro de tipos de `services/core/src/notifications/registry.ts`. */
  type: string;
  entity: EventEntityRef;
  /**
   * Destinatario explícito (CA-14): cuando viene, el escritor NO resuelve "suscriptores menos el
   * actor" para este tipo — escribe (si sobrevive a las reglas 1/3/4) exactamente para este
   * `userId`. Es lo que evita duplicar tipo/asunto/plantilla para el caso "avisar solo a la
   * persona recién suscripta".
   */
  recipientOverride?: string;
  /** Datos específicos del tipo, la parte del payload que NO es común (título/actor/link/etc). */
  data?: Record<string, unknown>;
}

/**
 * La forma congelada del `payload` de una fila de `notification_outbox` (REQ-015, S-071, CA-10).
 *
 * EXACTAMENTE ESTAS SEIS CLAVES: `entity`/`actor`/`title`/`project`/`link` son COMUNES a
 * cualquier tipo; `data` es lo específico de cada uno. Es lo que permite que el primer tipo que
 * no sea de requisito entre sin romper nada — el error que el REQ marca a evitar es un payload
 * con forma de requisito (`requirementId`, `requirementTitle`, ...) que obliga a un segundo
 * formato en cuanto aparece un tipo distinto.
 */
export interface NotificationPayload {
  entity: EventEntityRef;
  actor: EventActor;
  title: string;
  /**
   * `name: string | null` (CA-13): el proyecto puede no tener nombre, y el payload lo congela
   * así, sin lanzar. La plantilla (S-073) es quien decide cómo tolerarlo — no se inventa acá un
   * `'Sin proyecto'` que haría indistinguible un proyecto sin nombre de uno llamado así.
   */
  project: { name: string | null };
  /** Completo, armado al encolar (CA-12): `${OPUS_URL}/requirements/${id}`. */
  link: string;
  data?: Record<string, unknown>;
}

/**
 * A quién avisarle de un evento de requisito (REQ-014). Va en TODOS los eventos de requisito,
 * incluidos `subscriptor.added`/`.removed` (un `added` ya trae la lista CON el nuevo; un
 * `removed`, SIN el que salió). Los eventos de TAREA no lo llevan: ninguna interfaz del
 * producto crea suscripciones a tareas hoy.
 */
export interface EventRecipients {
  /**
   * Puede ser `[]` — es el caso más frecuente, porque la suscripción es opcional y hoy nadie la
   * usa. No hay unique compuesto en la base (`already_subscribed` lo valida `core`, la tabla
   * no): el conector DEBE deduplicar por `userId`.
   */
  subscriptors: EventSubscriptor[];
  /**
   * Ids de `people`, redundante con el `snapshot` A PROPÓSITO: son destinatarios además de dato
   * de la entidad, así que el conector arma la lista de a quién avisar leyendo un solo bloque.
   * `personId` != `userId`: una Persona puede no tener Usuario, y para notificar a un
   * responsable hay que resolver Persona -> Usuario, que puede no existir.
   */
  responsiblePersonIds: number[];
}

/** Un destinatario resuelto dentro de `EventRecipients.subscriptors`. */
export interface EventSubscriptor {
  /** El `sub` de Zitadel: directamente notificable. */
  userId: string;
  name: string;
  /**
   * `string | null`, COMO `AuthEvent.email` Y NO COMO `Actor.email` (que es opcional): la
   * asimetría es deliberada. `null` PUEDE aparecer solo para una identidad de servicio (un
   * machine user de Zitadel no tiene correo) y NUNCA para una persona; el conector DEBE
   * tolerarlo y saltear ese destinatario. Un `email?: string` sería un bug de contrato: un
   * conector no podría distinguir "no lo sé" de "es un service user y no tiene".
   */
  email: string | null;
}

/**
 * La entidad de un evento de comentario (REQ-014), fuera de `changes` — igual que `snapshot` lo
 * es para el requisito/tarea.
 */
export interface EventComment {
  id: number;
  /**
   * El texto ACTUAL, completo. NO hay `from` del texto: el comando de edición no conserva el
   * valor anterior, así que un conector que espeja el comentario lo REEMPLAZA completo en vez
   * de aplicar un diff.
   */
  body: string;
  /** El CONJUNTO COMPLETO vinculado, no un delta. */
  fileIds: number[];
}

/**
 * El sobre de todo evento de dominio que `core` publica (REQ-014).
 *
 * MOLDE DECLARADO: `AuthEvent`, con TRES decisiones tomadas al revés y a propósito:
 *
 * 1. `type` va tipado `EventType` (unión cerrada de 16 literales), NO `string`. `AuthEvent.type`
 *    es `string` porque lo escribe OTRO repositorio y este paquete es su LECTOR: un valor
 *    desconocido ahí es legítimo. Acá lo escribe `core` y este paquete es la fuente de verdad
 *    de su EMISOR: un `type` fuera del catálogo es un bug del emisor que tiene que fallar en
 *    COMPILACIÓN, no un valor legítimo del cable.
 * 2. Los nombres van en `camelCase`, verbatim del contrato que este producto AUTORIZA (no
 *    `snake_case` como `AuthEvent`, que lee un contrato ajeno). Misma regla que `Actor`.
 * 3. Ninguna de las cinco interfaces del sobre es un símbolo de runtime — se borran al
 *    compilar, igual que `AuthEvent` (TS-68 / TS-137).
 *
 * `version` viaja REDUNDANTE con el subject a propósito: un mensaje archivado o reenviado sigue
 * diciendo qué contrato cumple sin depender del subject con el que llegó.
 */
export interface DomainEvent<S = RequirementSnapshot | TaskSnapshot> {
  /** ULID, obligatorio para la deduplicación del conector. Lo genera `core` en el emisor (S-063) con `generateUlid()` de este paquete (movido desde core en S-077). */
  eventId: string;
  /** = los segmentos finales del subject (`eventSubject(type)` los concatena, no pueden divergir). */
  type: EventType;
  /** = el segmento `{version}` del subject. `'v1'` hoy; convive con futuros `'v2'`. */
  version: string;
  occurredAt: string;
  /** Compartido por todos los eventos emitidos por el MISMO comando. */
  correlationId: string;
  actor: EventActor;
  entity: EventEntityRef;
  /**
   * Todo campo de la entidad va ADENTRO de `snapshot`; afuera queda únicamente lo que NO es la
   * entidad (`actor`, `entity`, `changes`, `comment`). Estado DESPUÉS del commit, con los hooks
   * ya corridos. El tipo es genérico con default abierto: un emisor puede escribir
   * `DomainEvent<RequirementSnapshot>` para tener el snapshot estrechado, y un consumidor
   * genérico recibe la unión sin parámetro.
   */
  snapshot: S;
  /**
   * Solo en eventos de cambio. Forma `{ campo: { from, to } }`, SALVO donde el producto no
   * guarda el valor anterior — el caso es `editedAt`/`editedBy` del comentario editado, que van
   * sueltos sin `from`/`to`. Se tipa ancho a propósito: forzar `{from, to}` en todos los campos
   * volvería intipeable ese caso real del contrato.
   */
  changes?: Record<string, unknown>;
  /** En TODOS los eventos de requisito. Los eventos de tarea no lo llevan. */
  recipients?: EventRecipients;
  /** Solo en los eventos de comentario. */
  comment?: EventComment;
  /**
   * Solo en los eventos de comentario (S-064, D-1). Es el `visibilityLevel` DEL COMENTARIO, no
   * el del requisito — ese vive en `snapshot.visibilityLevel`. Un comentario `internal` sobre un
   * requisito `public` es válido, y esta clave es lo que distingue una cosa de la otra.
   *
   * Campo AGREGADO EN S-064, no en el catálogo original de S-062: opcional y aditivo, así que
   * sigue siendo `v1` según la tabla de versionado del contrato — ningún consumidor existente se
   * rompe por no conocerlo.
   */
  visibilityLevel?: string;
}

/**
 * Generador de ULID, implementación propia y SIN dependencia (D-2 de REQ-014, conservada por
 * REQ-016). Movido desde `services/core/src/ulid.ts` en REQ-016 / S-077, sin cambiar la implementación.
 * Lo usan `core` (`eventId` de cada `DomainEvent`, `correlationId` de `dispatch()`) y la api (altas
 * de docs, DD-8 de REQ-016).
 *
 * EL ALFABETO ES CROCKFORD, NO `BASE32_ALPHABET` (el de `hashUserId()`, RFC 4648 `A-Z2-7`): copiar
 * esa tabla daría valores que no matchean `/^[0-9A-HJKMNP-TV-Z]{26}$/` (Crockford EXCLUYE `I`, `L`,
 * `O` y `U`). Los dos conviven en este archivo: no confundirlos.
 *
 * FORMA: 26 caracteres, 10 del timestamp en ms (48 bits) + 16 aleatorios (80 bits). El orden
 * lexicográfico de los primeros 10 es monótono no decreciente en el tiempo.
 */
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const TIME_CHARS = 10;
const RANDOM_CHARS = 16;
/** 16 caracteres base32 de 5 bits = 80 bits, la parte aleatoria del ULID. */
const RANDOM_BYTES = 10;

/** Codifica `value` (hasta 48 bits) en `length` caracteres Crockford base32, con ceros a la izquierda. */
function encodeTime(value: number, length: number): string {
  let output = '';
  let remaining = value;
  for (let i = 0; i < length; i++) {
    output = CROCKFORD_ALPHABET[remaining % 32] + output;
    remaining = Math.floor(remaining / 32);
  }
  return output;
}

/** Codifica los bytes aleatorios en Crockford base32, a `length` caracteres. */
function encodeRandom(bytes: Buffer, length: number): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && output.length < length) {
      output += CROCKFORD_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  // Si sobran bits sin alcanzar `length` (no debería pasar con 10 bytes -> 16 chars, pero la
  // guarda es barata): completa con el resto desplazado, igual que el encoder de `hashUserId()`.
  if (output.length < length && bits > 0) {
    output += CROCKFORD_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output.slice(0, length);
}

/**
 * Genera un ULID: 26 caracteres, alfabeto Crockford, ordenable por tiempo.
 *
 * Usado para `DomainEvent.eventId` (uno por evento) y para `correlationId` (uno por `dispatch()`,
 * compartido por todos los eventos de ese comando — CA-9). Es la MISMA función para los dos: no
 * hay una variante "de evento" y otra "de correlación", porque un ULID no lleva semántica propia
 * más allá de ser único y ordenable.
 */
export function generateUlid(now: number = Date.now()): string {
  return encodeTime(now, TIME_CHARS) + encodeRandom(randomBytes(RANDOM_BYTES), RANDOM_CHARS);
}

/**
 * The MIME types a signed read link may show in the browser (`inline`), DEC-26 / ARC-18 / ARC-31.
 *
 * A fixed list, not configurable: raster images, PDF and text, the types a browser shows without
 * running anything. Any other type — an SVG uploaded before DEC-25, an office document — is signed
 * `attachment` even when `inline` is asked for, without an error. It lives in the bus contract
 * because `files.{fileId}.request-download` applies it (core) and the api repeats it in the headers
 * of its 302.
 */
export const BROWSER_VIEWABLE_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
];

/** The text types of `BROWSER_VIEWABLE_MIME_TYPES`: they are served as UTF-8 text (ARC-32). */
export const BROWSER_VIEWABLE_TEXT_MIME_TYPES: readonly string[] = ['text/plain', 'text/csv', 'text/markdown'];

/** The bare MIME type: lower case, without parameters (`Text/Plain; charset=x` → `text/plain`). */
function bareMimeType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase();
}

export function isBrowserViewableMimeType(mimeType: string): boolean {
  return BROWSER_VIEWABLE_MIME_TYPES.includes(bareMimeType(mimeType));
}

export function isBrowserViewableTextMimeType(mimeType: string): boolean {
  return BROWSER_VIEWABLE_TEXT_MIME_TYPES.includes(bareMimeType(mimeType));
}

/**
 * The disposition a read link is signed with: the one asked for, except that `inline` becomes
 * `attachment` when the file's type is not one the browser may show (DEC-26).
 */
export function effectiveDisposition(
  mimeType: string,
  requested: 'inline' | 'attachment'
): 'inline' | 'attachment' {
  return requested === 'inline' && isBrowserViewableMimeType(mimeType) ? 'inline' : 'attachment';
}

/**
 * The `Content-Type` a read link serves the file with. The viewable text types are served as
 * `text/plain; charset=utf-8` when shown in the browser — every browser shows plain text, while
 * some download `text/csv` or `text/markdown` — and with `charset=utf-8` when downloaded (ARC-32).
 * Any other type keeps the stored one (`undefined`: the link does not override it).
 */
export function servedContentType(
  mimeType: string,
  disposition: 'inline' | 'attachment'
): string | undefined {
  if (!isBrowserViewableTextMimeType(mimeType)) return undefined;
  return disposition === 'inline' ? 'text/plain; charset=utf-8' : `${bareMimeType(mimeType)}; charset=utf-8`;
}
