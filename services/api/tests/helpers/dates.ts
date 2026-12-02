import { addDays, dayIn, teamTimeZone } from '../../lib/utils/team-time-zone';

/**
 * Fechas RELATIVAS A HOY para los tests de tiempos, y nunca literales.
 *
 * Con C-40 viviendo en `core` desde S-031, la ventana de carga es «el día actual y los 10 previos»
 * y hay que probar sus bordes EXACTOS: hoy − 10 acepta, hoy − 11 rechaza, hoy acepta, mañana
 * rechaza. Los tres archivos de tests de tiempos declaraban cada uno su propio `getDateStr`, y dos
 * de sus constantes MENTÍAN sobre el offset que devolvían (`eightDaysAgoStr = getDateStr(-11)`,
 * `tenDaysAgoStr = getDateStr(-11)`): tres definiciones de la misma referencia temporal son tres
 * oportunidades de que una divergencia pase inadvertida.
 *
 * ES EL ESPEJO DE `services/core/tests/helpers/dates.ts`, a propósito: la mitad de la api del test de
 * paridad (CA-14) se lee bien solo si los dos lados expresan el mismo borde con el mismo nombre.
 *
 * NO SE USA `mockdate` (D-4 del plan): el `FakeBus` ejecuta `core` EN EL MISMO PROCESO, así que
 * congelar el reloj afectaría también a `isWithinSubmissionWindow` de core. Funciona, pero acopla
 * el test a un detalle del doble.
 *
 * #697: el helper NO EXPORTA CONSTANTES (antes `HOY`, `HOY_M10`, `HOY_M11`, `MANANA`). Una constante
 * se calcula al cargar el archivo, y core compara la fecha con su reloj en el momento del pedido: una
 * corrida que cruza la medianoche UTC recibía 400 `invalid_date_range` o guardaba la fila en otro día.
 * Cada fecha se pide en el momento de usarla: `dayOffset(0)` es hoy, `dayOffset(-10)` el borde
 * inferior exacto de la ventana, `dayOffset(-11)` el primer día fuera, `dayOffset(1)` mañana.
 * #700 hizo lo mismo en el helper de core, que también exporta solo funciones (`[700-AC-01]`).
 *
 * VIVE ACÁ Y NO ADENTRO DE UN `.test.ts` porque lo necesitan cuatro archivos, y porque al no
 * terminar en `.test.ts` mocha no lo carga como suite: importar un archivo de tests desde otro
 * reordenaría el registro de los `describe` sin que nadie lo pidiera.
 *
 * `TZ=UTC` está fijado en `tests/setup-env.ts`, pero el par `setUTCDate` / `toISOString` NO DEPENDE
 * de esa variable para ser correcto — que es la propiedad que se quiere si mañana alguien la saca.
 * Por lo mismo NO se usa aritmética de milisegundos (`Date.now() - n * 86400000`): es correcta hoy
 * y se rompe con cualquier cambio de horario en una TZ que no sea UTC.
 */
export function dayOffset(days: number): string {
  // #708 (DEC-31): «hoy» is the team's current day (`JIKU_TIME_ZONE`), the one the load window and
  // the absence deadline use: computed in UTC it names tomorrow between 21:00 and 24:00 in Buenos Aires.
  return addDays(dayIn(new Date(), teamTimeZone()), days);
}
