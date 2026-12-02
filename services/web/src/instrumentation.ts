/**
 * Runs once when the Next.js server starts (Next's instrumentation hook).
 *
 * #704 (ASG-E10): the configuration the screens need is checked here, so a wrong value stops the
 * service at startup instead of failing on the first page that reads it. Today that is
 * `JIKU_TIME_ZONE`, «zona horaria del equipo».
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { checkStartupConfig } = await import('./lib/startup-config');
  checkStartupConfig();
}
