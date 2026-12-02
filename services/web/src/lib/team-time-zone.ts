import { DEFAULT_TIME_ZONE, isValidTimeZone } from '@/shared/utils/team-time-zone';

/**
 * «zona horaria del equipo» from `JIKU_TIME_ZONE` (#704, DEC-31), read on the server. Unset or
 * blank, the default; a name the runtime does not know throws (ASG-E10): `src/instrumentation.ts`
 * calls it when the server starts, so the service does not start with it.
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
