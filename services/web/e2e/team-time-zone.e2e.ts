import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { addDays, calendarDayIn, dayIn, weekdayOf } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 708 (DEC-31) end to end: the screens of the internal frontend count «today» in the
 * team time zone the server gives them (`JIKU_TIME_ZONE`, the default of `make up`), never in the
 * browser's.
 *
 * The browser runs in a zone that is on ANOTHER calendar day than the team right now: a zone 17
 * hours ahead of Buenos Aires from 07:00 there (already tomorrow), and one 8 hours behind before
 * 07:00 (still yesterday). With the browser's date the screens would show that other day. The clock
 * is the real one (the server renders the same screens), so the 21:00–24:00 edge itself is proved
 * by the unit tests with a fixed clock; here the browser's zone is what differs.
 */
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const SHOTS = '../../reports/screenshots/708';
const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function api(token: string, method: string, path: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(response.ok, `${method} ${path} answered ${response.status}`).toBe(true);
  return response.json();
}

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

const people: number[] = [];

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run) });
  if (people.length) await query('DELETE FROM people WHERE id = ANY($1::int[])', [people]);
  expect(await projectsNamed(query, run)).toEqual([]);
});

const teamHour = Number(
  new Intl.DateTimeFormat('en-US', { timeZone: TEAM_TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date())
);
const BROWSER_TZ = teamHour >= 7 ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago';
test.use({ timezoneId: BROWSER_TZ });

/**
 * Right after the first navigation the page can briefly hold the server-rendered tree and the
 * client-rendered one at once (seen also in open-tasks.e2e.ts, without this requirement's code):
 * wait until the locator is a single element before reading it.
 */
async function single(locator: Locator): Promise<Locator> {
  await expect(locator).toHaveCount(1);
  return locator;
}

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

async function shoot(page: Page, name: string, target: Locator) {
  for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The team's current day, checked to differ from the browser's: otherwise the test proves nothing. */
async function teamToday(page: Page): Promise<string> {
  const today = dayIn(new Date(), TEAM_TZ);
  const browserDay = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  expect(browserDay, `the browser (${BROWSER_TZ}) is on another day than the team`).not.toBe(today);
  return today;
}

test('[HOR-08] [708-AC-01] «Carga de horas» offers the 11 days of the window up to the team day, not the browser day', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/worked-times');
  const today = await teamToday(page);

  // Requirement 789: the team's current day and the 10 before it, weekends included, oldest first.
  const expected: string[] = [];
  for (let back = 10; back >= 0; back -= 1) {
    const day = addDays(today, -back);
    expected.push(`${DAY_NAMES[weekdayOf(day)]} ${Number(day.slice(8, 10))}`);
  }
  const selector = await single(page.getByRole('radiogroup', { name: 'Elegir día a cargar' }));
  const chips = selector.getByRole('radio');
  await expect(chips).toHaveCount(11);
  for (let i = 0; i < 11; i += 1) await expect(chips.nth(i)).toContainText(expected[i]);
  // The default day is the team's day, with «Hoy».
  await expect(chips.nth(10)).toHaveAttribute('aria-checked', 'true');
  await expect(chips.nth(10)).toContainText('Hoy');
  await shoot(page, 'web-worked-times-day-selector', selector);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-16] [708-AC-01] «Reporte de horas» opens on «Esta semana» of the team day', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/worked-times/report');
  const today = await teamToday(page);
  const weekday = calendarDayIn(new Date(), TEAM_TZ).weekday;
  const monday = addDays(today, weekday === 0 ? -6 : 1 - weekday);

  // Requirement 134: the periods are the options of the «Período» menu of the report's bar.
  const period = await single(page.getByRole('button', { name: /^Período/ }));
  await expect(period).toContainText('Esta semana');
  await period.click();
  await page.getByRole('menuitemradio', { name: 'Rango personalizado' }).click();
  // The custom range starts from the period the screen opened with.
  await expect(page.getByLabel('Desde')).toHaveValue(monday);
  await expect(page.getByLabel('Hasta')).toHaveValue(addDays(monday, 6));
  await shoot(page, 'web-worked-times-report-period', period);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[REQ-41] [708-AC-01] the new requirement form shows the team day as «Creación»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/requirements/new');
  const today = await teamToday(page);

  const field = await single(page.getByLabel('Creación', { exact: true }));
  await expect(field).toHaveValue(today);
  await shoot(page, 'web-requirement-new-creation-date', field);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-32] [708-AC-01] a task due on the team day is due today in «Tareas», whatever day the browser is on', async ({ page }) => {
  const admin = await tokenOf('admin');
  const today = dayIn(new Date(), TEAM_TZ);
  const projectName = `Zona e2e ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `Z${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'e2e requirement 708', initDate: '2026-01-01',
  });
  const project = ((await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>)
    .find((p) => p.name === projectName)!;
  const [{ id: personId }] = await query<{ id: number }>(
    `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
     VALUES ('Zona', $1, true, true, '2026-01-01', now(), now()) RETURNING id`,
    [`E2E ${run}`],
  );
  people.push(personId);
  const title = `Vence hoy e2e ${run}`;
  await api(admin, 'POST', '/objectives', {
    title, state: 'activo', area: 'desarrollo', priority: 1, projectId: project.id, personIds: [personId],
    estimatedFinishDate: today,
  });

  const errors = collectBrowserErrors(page);
  await signIn(page);
  // Requirement 134 removed «Tareas por responsable» (TAR-23): the listing shows the close.
  await page.goto(`/objectives?projectId=${project.id}`);
  await teamToday(page);

  const row = page.getByRole('row').filter({ hasText: title }).first();
  await expect(row).toBeVisible();
  await expect(row.locator('[title="Vence hoy"]')).toBeVisible();
  await expect(row.locator('[title^="Vencida hace"]')).toHaveCount(0);
  await shoot(page, 'web-task-list-due-today', row);

  expect(errors, errors.join('\n')).toEqual([]);
});
