/**
 * Lo que la api agrega al contrato del bus.
 *
 * Los subjects, el formato de respuesta y los códigos de error viven en
 * `@jiku/nats-protocol`, compartidos con core. Acá queda lo que solo le importa a la
 * api: su identidad en el bus y cómo traduce un error a HTTP.
 */
import { Reply } from '@jiku/nats-protocol';

export * from '@jiku/nats-protocol';

/**
 * User id de fallback, solo para tests y para arrancar sin service user configurado.
 *
 * En un deploy real este valor NO se usa: el user id sale de la key del service user
 * (`serviceUser.userId`), porque tiene que coincidir con el `sub` que el callout lee del
 * token para autorizar el subject.
 */
export const USER_ID = process.env.NATS_USER_ID || 'api';

/**
 * Traduce el error de core al status HTTP que espera cada front.
 *
 * Es lo que sostiene el contrato con web y opus-web: cada código de error sale con el
 * status que esas pantallas manejan.
 *
 * El catálogo definitivo de errores está pendiente (ver el protocolo); mientras tanto,
 * estos son los códigos que las rutas usan hoy.
 */
const STATUS_BY_ERROR_CODE: Record<string, number> = {
  invalid_fields: 400,
  client_not_found: 400,
  project_not_found: 400,
  objective_not_found: 400,
  person_not_found: 400,
  invalid_responsible_person: 400,
  requirement_project_mismatch: 400,
  daily_limit_exceeded: 400,
  invalid_date_range: 400,
  invalid_attachment_id: 400,
  resolution_required: 400,
  already_subscribed: 400,
  invalid_state_transition: 400,
  stage_not_found: 400,
  worked_time_not_found: 400,
  unworked_time_not_found: 400,

  // Ojo: `requirement_not_found` sale 400 porque las rutas que lo reciben lo usan como
  // validación de entrada (worked-times). La única que responde 404 —PATCH
  // /requirements/:reqid, cuando no existe el requisito del path— lo resuelve por su
  // cuenta antes de publicar.
  requirement_not_found: 400,
  user_not_found: 404,
  subscription_not_found: 404,

  // Los dos códigos de `files.{fileId}.request-download` son 404 y NO 400 porque describen
  // el ESTADO DEL RECURSO PEDIDO, no un problema con la entrada: el id llegó bien formado y
  // la api ya autorizó. `file_not_found` es el archivo borrado (retention_status != active);
  // `file_not_available`, el byte que nunca llegó al storage (byte_status = 'pending'), que
  // es el caso probable del PUT que falló en silencio. Sin estas dos entradas caerían en el
  // `|| 500` de abajo y el usuario vería un error genérico donde el contrato promete un 404
  // entendible (REQ-001, S-005).
  file_not_found: 404,
  file_not_available: 404,

  // Los dos rechazos de la política de subida (`files.request-upload`, core S-002) son 400
  // porque describen una ENTRADA rechazada: el nombre o el MIME están fuera de la allowlist,
  // o el tamaño supera el máximo. La política vive en `system_settings` y core la lee en
  // caliente, así que la api no puede anticiparlos: llegan como reply y se traducen acá
  // (REQ-001, S-004).
  file_type_not_allowed: 400,
  file_too_large: 400,

  // `file_not_owned` es 403 y NO 400, y ES LA ENTRADA MÁS FÁCIL DE MAPEAR MAL. Describe un
  // PERMISO —el archivo existe y está bien formado, pero lo subió otra persona (RF-12)—, no
  // una entrada inválida. Reusar `invalid_attachment_id`, que ya está mapeado a 400, haría
  // INDISTINGUIBLE "el archivo no existe" de "el archivo no es tuyo", y la segunda es
  // justamente la regla nueva que RF-12 introduce.
  //
  // No lo emite ningún comando que esta story publique: lo emiten los seis comandos de
  // dominio al vincular (S-003). Se mapea igual porque el mapa es DEL SERVICIO, no del
  // endpoint, y sin la entrada ese 403 saldría 500.
  file_not_owned: 403,

  // `caller_not_authorized` es 403 por LA MISMA RAZÓN que `file_not_owned`: describe un
  // PERMISO —quién publicó el comando—, no una entrada inválida. Es el primer código que
  // emite EL DESPACHADOR de core y no un comando: los dos despachadores autorizan al caller
  // del subject contra los roles persistidos en `users.roles` antes de resolver el método y
  // antes de abrir la transacción (REQ-005, S-017). Por eso tampoco figura en el
  // `x-error-codes` de ningún mensaje de `_jflow/apis/core.asyncapi.yaml`.
  //
  // UN SOLO CÓDIGO PARA DOS SITUACIONES: "no hay fila en `users` para el caller" y "hay fila
  // pero ningún rol autoriza este método". `user_not_found` NO se reusa —está mapeado a 404,
  // el status equivocado para un rechazo de permisos— y distinguir los dos casos le diría a un
  // caller no autorizado si una identidad existe en la base.
  //
  // EN LA PRÁCTICA ESTA API NUNCA LO RECIBE, y no es un olvido: su canal está EXENTO de la
  // compuerta. La api ya autoriza por rol (`hasAnyRole`) antes de publicar, y sin la exención
  // un evento de autenticación perdido —el bus no tiene JetStream— dejaría a core rechazando
  // los 20 comandos hasta que la api reconecte, que con un token de ~1 h puede tardar días.
  // Se mapea igual porque EL MAPA ES DEL SERVICIO, NO DEL ENDPOINT: el mismo argumento que ya
  // está escrito arriba para `file_not_owned`. Sin esta entrada saldría 500.
  caller_not_authorized: 403,

  // `access_denied` es el SEGUNDO 403 que emite core y NO SE FUSIONA con el de arriba, aunque
  // compartan status. Responden preguntas distintas (REQ-007, S-030):
  //
  //   caller_not_authorized -> "¿tu rol habilita este método?"  lo decide EL MAPA rol -> método,
  //                                                             antes de tocar el dominio
  //   access_denied         -> "¿podés tocar ESTA entidad?"     lo decide LA COMPUERTA, con la
  //                                                             fila de user_project_permissions
  //                                                             delante, y SOLO EN MODO EXTERNO
  //
  // Fusionarlos obligaría a un futuro consumidor a mapear un código a dos causas: el mismo
  // argumento que ya está escrito para `unknown_caller` vs `caller_not_authorized`.
  //
  // ES 403 Y NO 400 por la misma razón que `file_not_owned`: describe un PERMISO, no una entrada
  // inválida.
  //
  // EL NOMBRE NO SE ELIGIÓ, SE HEREDÓ: esta api ya responde `{ code: 'access_denied' }` con 403
  // desde `has-any-role.ts` y `validate-project-permission.ts`, y los dos frontends ya lo conocen.
  // Mantener el par (403, access_denied) es lo que deja mover el rechazo a core sin tocar UI.
  //
  // HOY ESTA API NO LO RECIBE, y no es un olvido: sigue autorizando por su cuenta (S-030 CA-14),
  // así que rechaza antes de publicar. Se mapea igual porque EL MAPA ES DEL SERVICIO, NO DEL
  // ENDPOINT —el mismo argumento escrito arriba para `file_not_owned`—, y porque el día que S-034
  // elimine esa regla, sin esta entrada TODOS esos rechazos saldrían 500 en vez de 403.
  access_denied: 403,

  // #629 · `requirements.new` rejects a subscriber without permission on the project for a client
  // user (POR-E21): the same 403 the portal answers when subscribing afterwards (POR-14).
  no_permission: 403,

  // Los tres códigos que emiten los comandos de edición de comentario de core (S-046,
  // `tasks.{id}.comment.{cid}.edit` y `requirements.{id}.comment.{cid}.edit`, consumidos por
  // S-047). `comment_not_owned` es 403 y NO 400 por la MISMA razón que `file_not_owned`:
  // describe un PERMISO —el comentario existe y está bien formado, pero lo escribió otra
  // persona—, no una entrada inválida.
  comment_not_owned: 403,

  // `activity_not_editable` es 400: la actividad existe pero no es de un tipo editable (por
  // ejemplo, un cambio de campo en vez de un comentario). Es una PRECONDICIÓN SOBRE EL DATO,
  // no un permiso, así que no comparte status con `comment_not_owned`.
  activity_not_editable: 400,

  // `comment_not_found` es 400 y NO 404, por coherencia con `requirement_not_found` (arriba en
  // este mismo mapa) y con lo que declara `api.yaml` para estos dos endpoints. HASTA S-047 la
  // api lo resolvía localmente con 400 sin pasar por este mapa; al migrar la ruta a publicar
  // el comando, ese caso ahora lo emite core y sin esta entrada caería en el `|| 500` de abajo,
  // rompiendo un contrato que `web` ya maneja.
  comment_not_found: 400,

  // #357 · State conflicts, 409: the requirement has open tasks and the edit did not confirm
  // closing them (REQ-E20), or a task goes into a resolved or cancelled requirement (TAR-E16).
  requirement_has_open_tasks: 409,
  requirement_closed: 409,

  unknown_command: 500,
  internal_error: 500,
};

export function httpStatusFor(errorCode: string | undefined): number {
  return (errorCode && STATUS_BY_ERROR_CODE[errorCode]) || 500;
}

/**
 * El cuerpo de error que ya esperaban los fronts: `{ code, message }`.
 *
 * `daily_limit_exceeded` llevaba además `remainingMinutes`. El formato de respuesta del
 * protocolo no tiene dónde poner datos extra de un error (solo `errorCode` y
 * `errorMessage`), así que el número se recupera del mensaje para no cambiarle el
 * contrato a la web.
 *
 * Es una solución de transición: cuando se defina el catálogo de errores conviene que
 * los datos extra viajen estructurados. Ver documentation/known-limitations.md.
 */
export function errorBody(reply: Reply): Record<string, unknown> {
  const body: Record<string, unknown> = {
    code: reply.errorCode || 'internal_error',
    message: reply.errorMessage || 'Internal error',
  };

  if (reply.errorCode === 'daily_limit_exceeded') {
    const match = /Minutos disponibles: (-?\d+)/.exec(reply.errorMessage || '');
    if (match) {
      body.remainingMinutes = Number(match[1]);
    }
  }

  // #357 · REQ-E20: how many open tasks the requirement has, for the confirmation dialog.
  if (reply.errorCode === 'requirement_has_open_tasks' && typeof reply.errorDetails?.openTasks === 'number') {
    body.openTasks = reply.errorDetails.openTasks;
  }

  return body;
}
