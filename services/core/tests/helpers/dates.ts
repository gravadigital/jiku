/**
 * Fechas RELATIVAS A HOY, y nunca literales.
 *
 * Con C-40 en core (S-031) la ventana de carga es «el día actual y los 10 previos», así que una
 * fecha fija en un fixture de tiempos es una bomba de tiempo: pasa hoy y falla en once días. Los
 * dos archivos que tenían literales —`tests/commands/times.test.ts` con `'2026-05-04'` en 14
 * despachos y `tests/bus/actor.test.ts` con `'2026-08-25'` en TS-26— empezaban a responder
 * `invalid_date_range` donde afirman otra cosa.
 *
 * ES EL ESPEJO DE `services/api/tests/helpers/dates.ts`: la mitad de core del test de paridad (CA-14)
 * se lee bien solo si los dos lados expresan el mismo borde de la misma forma.
 *
 * #700 (como #697 en la api): el helper NO EXPORTA CONSTANTES (antes `HOY`, `HOY_M10`, `HOY_M11`,
 * `MANANA`, `LUNES`, `LUNES_ANTERIOR`, `LUNES_SIGUIENTE`). Una constante se calcula al cargar el
 * archivo, y el dispatcher compara la fecha con su reloj al ejecutar el comando: una corrida que
 * cruza la medianoche UTC (o el cambio de semana, para los lunes) recibía `invalid_date_range` o
 * guardaba la fila en otro día. Cada fecha se pide al usarla: `dayOffset(0)` es hoy, `dayOffset(-10)`
 * el borde inferior exacto de la ventana, `dayOffset(-11)` el primer día fuera, `dayOffset(1)`
 * mañana; `lunesOffset(0)` el lunes de esta semana, `lunesOffset(-1)` el de la pasada,
 * `lunesOffset(1)` el de la que viene. `[700-AC-01]` falla con la próxima constante exportada.
 *
 * VIVE ACÁ Y NO ADENTRO DE UN `.test.ts` porque LO NECESITAN VARIOS ARCHIVOS y copiarlo sería tener
 * varias definiciones de la misma referencia temporal. `tests/helpers/` es donde ya vive `dispatch`,
 * y al no terminar en `.test.ts` mocha no lo carga como suite: importar un archivo de tests desde
 * otro reordenaría el registro de los `describe` sin que nadie lo pidiera.
 *
 * `TZ=UTC` está fijado en `tests/setup-env.ts`, pero el par `setUTCDate` / `toISOString` NO
 * DEPENDE de esa variable para ser correcto — que es la propiedad que se quiere si mañana alguien
 * la saca. Por lo mismo NO se usa aritmética de milisegundos (`Date.now() - n * 86400000`): es
 * correcta hoy y se rompe con cualquier cambio de horario en una TZ que no sea UTC.
 */
export function dayOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

/**
 * EL LUNES DE UNA SEMANA RELATIVA A LA DE HOY, `YYYY-MM-DD` en UTC.
 *
 * Lo necesita S-032: C-36 dice que `dateFrom` no puede ser anterior al lunes de la semana actual
 * (`lunesOffset(0)`, su borde inferior exacto: lo acepta; `lunesOffset(-1)` lo rechaza),
 * y la regla del lunes dice que `dateFrom` tiene que ser un lunes. Un literal en el fixture pasa
 * hoy y falla la semana que viene — es el mismo bug que este archivo ya pagó una vez con la
 * ventana de carga.
 *
 * `getUTCDay()` Y NO `getDay()`: en una TZ negativa el lunes UTC se lee como domingo y el helper
 * devolvería el lunes de la semana ANTERIOR — o sea, un valor que el comando RECHAZA, en un test
 * que afirma que lo acepta, y solo algunas horas del día.
 */
export function lunesOffset(semanas: number): string {
  const hoy = new Date();
  const dia = hoy.getUTCDay();
  // EL DOMINGO RESTA 6, NO 1: `1 - 0` daría el lunes SIGUIENTE, y el helper devolvería una semana
  // futura durante 24 h por semana. Es el mismo ajuste que hace `validateWeekNotPast` en la api.
  const diff = dia === 0 ? -6 : 1 - dia;
  const lunes = new Date(Date.UTC(
    hoy.getUTCFullYear(),
    hoy.getUTCMonth(),
    hoy.getUTCDate() + diff + semanas * 7
  ));
  return lunes.toISOString().split('T')[0];
}

/**
 * Un día desplazado respecto de un lunes, `YYYY-MM-DD` en UTC.
 *
 * SE DERIVA DEL LUNES Y NO DE HOY, y esa es toda la gracia: `dayOffset(1)` cae en un día de la
 * semana distinto cada día, así que un test que quiera "un martes" tiene que partir del lunes o
 * estaría afirmando otra cosa cada 24 h.
 */
export function desdeLunes(lunes: string, days: number): string {
  const d = new Date(`${lunes}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}
