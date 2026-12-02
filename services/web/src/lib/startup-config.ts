import { teamTimeZone } from './team-time-zone';

/**
 * The startup check of the server's configuration (#704, ASG-E10), called by
 * `src/instrumentation.ts`. An invalid value is logged with the variable's name and the process
 * exits: the service must not start with it.
 */
export function checkStartupConfig(
  env: Record<string, string | undefined> = process.env,
  exit: (code: number) => never = (code) => process.exit(code)
): void {
  try {
    teamTimeZone(env);
  } catch (error) {
    console.error(`[web] configuración inválida: ${(error as Error).message}`);
    exit(1);
  }
}
