/**
 * «zona horaria del equipo» (#708, DEC-31): the IANA zone in which the api counts the team's current
 * day — the 7 days of the time-entry targets (HOR-10), the 10 days to delete an absence (AUS-06) and
 * the current month of «Tareas por proyecto» (TAR-23). The same `JIKU_TIME_ZONE` core and web read.
 *
 * Instants keep being stored and compared in UTC; only the calendar day «today» falls on depends on
 * the zone. Nothing here depends on the process `TZ`.
 */

/** The default «zona horaria del equipo», when `JIKU_TIME_ZONE` is unset or blank. */
export const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** `true` if `timeZone` is a time zone name the runtime knows (an IANA name). */
export function isValidTimeZone(timeZone: string): boolean {
  // A zone NAME (`Area/Location`, `UTC`, `Etc/GMT+3`): the runtime also accepts UTC offsets such
  // as `-03:00`, which are not a name and do not follow daylight saving time.
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The team's time zone from `JIKU_TIME_ZONE`: unset or blank, the default; a name the runtime does
 * not know throws (ASG-E10), naming the variable.
 */
export function teamTimeZone(env: Record<string, string | undefined> = process.env): string {
  const value = env.JIKU_TIME_ZONE?.trim() || DEFAULT_TIME_ZONE;
  if (!isValidTimeZone(value)) {
    throw new Error(
      `La variable de entorno JIKU_TIME_ZONE no es una zona horaria válida: «${value}». ` +
        'Tiene que ser un nombre IANA, por ejemplo America/Argentina/Buenos_Aires.'
    );
  }
  return value;
}

/** Startup check (ASG-E10): `bin/index.ts` calls it before listening, so the api does not start with a wrong zone. */
export function assertTimeZoneConfig(env: Record<string, string | undefined> = process.env): void {
  teamTimeZone(env);
}

/** The wall-clock parts of `instant` in `timeZone`. */
function partsIn(instant: Date, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** The calendar day of `instant` in `timeZone`, `YYYY-MM-DD`. */
export function dayIn(instant: Date, timeZone: string): string {
  const { year, month, day } = partsIn(instant, timeZone);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** `day` (`YYYY-MM-DD`) moved `days` calendar days; calendar arithmetic, no zone can shift it. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** The instant 00:00 of `day` (`YYYY-MM-DD`) starts at in `timeZone`. */
export function startOfDayIn(day: string, timeZone: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const wall = Date.UTC(year, month - 1, date);
  // The zone's offset at that wall time: the wall clock of a guess, read back as UTC, minus the guess.
  let guess = wall;
  for (let i = 0; i < 2; i += 1) {
    const p = partsIn(new Date(guess), timeZone);
    const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess;
    guess = wall - offset;
  }
  return new Date(guess);
}

/**
 * The first instant of «los últimos N días» (DEC-31): 00:00 of the day `days` before the team's
 * current day. A record at or after it falls on the current day or one of the `days` previous days.
 */
export function startOfLastDays(days: number, timeZone: string, now: Date = new Date()): Date {
  return startOfDayIn(addDays(dayIn(now, timeZone), -days), timeZone);
}
