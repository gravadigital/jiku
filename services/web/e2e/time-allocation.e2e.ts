import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { addDays, formatWeekRange } from '../src/shared/components/ui/WeekNav/weekFormat';
import { calendarDayIn, mondayOfWeekIn } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #702 · The «Asignación» screen end to end: the grid of projects by person (ASG-02,
 * ASG-03), the administrator's edit and save (ASG-05), the preload of an empty editable week from
 * the previous one (ASG-10), a week the screen does not let anyone edit (ASG-08), the read-only
 * grid of a team member (ASG-11) and a client user sent to «Acceso no autorizado» (ASG-11, HOR-20,
 * ACC-07). #704: a week saved with every cell at 0 (ASG-06, ASG-10), the current week of the team
 * time zone (ASG-08). The time to open a week with 1500 projects is `time-allocation-load.e2e.ts`.
 *
 * Test data:
 * - **horas por día** (`system_settings.hours_per_day`): seeded by the migrations, also on a new
 *   installation (#704); the expectations use its value.
 * - Two people who must load hours, directly in the database (the product does not write people),
 *   removed at the end with their allocations (the foreign key cascades).
 * - A commercial active project, through the api as an administrator, removed at the end (the
 *   product does not delete projects) with the shared cleanup, so the grid does not keep growing
 *   (704-AC-02).
 * - The allocations of the future weeks the test opens, through the api as an administrator: saving
 *   replaces the whole week (ASG-06), so those weeks of the local stack hold only the test's data.
 *
 * The database is reached on `DATABASE_PORT`, which `make test-e2e` passes to the container.
 */
// The grid lists every active and in-analysis project of the local stack, which the other
// end-to-end suites keep adding: a week can take well over the default 5 s to load, so each check
// waits up to a minute and each test up to three.
const expect = baseExpect.configure({ timeout: 60_000 });
test.describe.configure({ timeout: 180_000 });

const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const SHOTS = '../../reports/screenshots/704';
const SAVE = 'Guardar';
const PRELOADED = 'Valores precargados de la semana anterior';

const run = Date.now().toString(36);
const projectName = `Asignación 702 ${run}`;
const people = [
  { firstName: `Ana${run}`, lastName: 'Asignada' },
  { firstName: `Beto${run}`, lastName: 'Bermúdez' },
];
let personIds: number[] = [];
let projectId = 0;
let hoursPerDay = 6;
// «zona horaria del equipo» of the local stack (docker-compose.yml): the current week is its week.
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';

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

type Allocation = { personId: number; projectId: number; minutes: number };

/** The week starting `offset` weeks after the current one of the team time zone, like the screen and core (ASG-07, ASG-08). */
function week(offset: number): Date {
  return addDays(new Date(`${mondayOfWeekIn(new Date(), TEAM_TZ)}T00:00:00Z`), offset * 7);
}

function weekStart(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function saveWeek(offset: number, allocations: Allocation[]) {
  await api(await tokenOf('admin'), 'PUT', '/week-assigned-times', {
    weekStart: weekStart(week(offset)),
    allocations,
  });
}

async function readWeek(offset: number): Promise<Allocation[]> {
  const body = (await api(
    await tokenOf('admin'),
    'GET',
    `/week-assigned-times?weekStart=${weekStart(week(offset))}`,
  )) as { allocations: Allocation[] };
  return body.allocations
    .filter((a) => personIds.includes(a.personId))
    .map(({ personId, projectId: project, minutes }) => ({ personId, projectId: project, minutes }));
}

/** Minutes of `percentage` of the weekly capacity: horas por día × 5 days (ASG-03, ASG-05). */
function minutesOf(percentage: number): number {
  return Math.round((percentage / 100) * hoursPerDay * 5 * 60);
}

/** The hours the screen shows for `percentage`, as it writes them (ASG-03). */
function hoursOf(percentage: number): string {
  const hours = Math.round((percentage / 100) * hoursPerDay * 5 * 10) / 10;
  return hours % 1 === 0 ? `${hours}h` : `${hours.toFixed(1)}h`;
}

function cellInput(page: Page, person: (typeof people)[number]): Locator {
  return page.getByRole('textbox', {
    name: `Porcentaje de capacidad de ${person.firstName} ${person.lastName} en ${projectName}`,
    exact: true,
  });
}

function projectRow(page: Page): Locator {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: projectName }) });
}

async function signIn(page: Page, user: 'admin' | 'user' | 'external') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/** Opens the screen and moves `offset` weeks from the current one, waiting for each week's label. */
async function openWeek(page: Page, offset: number) {
  await page.goto('/time-allocation');
  // Requirement 134: the screen is «Asignación», and the week it shows is its header's subtitle.
  await expect(page.getByRole('heading', { level: 1, name: 'Asignación de tiempo', exact: true })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Navegación de semana' });
  await expect(page.getByText(formatWeekRange(week(0)), { exact: true }).first()).toBeVisible();
  for (let step = 1; step <= Math.abs(offset); step++) {
    await nav.getByRole('button', { name: offset > 0 ? 'Semana siguiente' : 'Semana anterior' }).click();
    const shown = week(offset > 0 ? step : -step);
    await expect(page.getByText(formatWeekRange(shown), { exact: true }).first()).toBeVisible();
  }
  await expect(projectRow(page)).toBeVisible();
}

async function shoot(page: Page, name: string, target: Locator) {
  for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test.beforeAll(async () => {
  const existing = await query<{ value: string }>("SELECT value FROM system_settings WHERE key = 'hours_per_day'");
  // 704-AC-01: the migrations leave «horas por día» in place; the test no longer inserts it.
  expect(existing, '«horas por día» is seeded by the migrations').toHaveLength(1);
  hoursPerDay = Number(existing[0].value);

  personIds = [];
  for (const person of people) {
    const [row] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, $2, true, true, '2026-01-01', now(), now()) RETURNING id`,
      [person.firstName, person.lastName],
    );
    personIds.push(row.id);
  }

  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `AS${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'e2e #702', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  projectId = projects.find((p) => p.name === projectName)!.id;
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query('SELECT id FROM people WHERE id = ANY($1::int[])', [personIds])).toEqual([]);
});

test('[704-AC-01] «Asignación» loads with the «horas por día» the migrations seed', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 3);
  await expect(page.getByText('No se pudieron cargar las asignaciones. Intentá de nuevo más tarde.')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-02] [ASG-03] [ASG-05] the administrator sees the grid of a future week, changes a percentage and saves it as minutes', async ({ page }) => {
  await saveWeek(3, [{ personId: personIds[0], projectId, minutes: minutesOf(50) }]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 3);

  // ASG-02: a column per person, «{nombre} {inicial del apellido}.», a row per project, totals.
  const grid = page.getByRole('table');
  await expect(grid.getByRole('columnheader', { name: `${people[0].firstName} A.`, exact: true })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: `${people[1].firstName} B.`, exact: true })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: 'Total', exact: true })).toBeVisible();
  // ASG-03: the cell holds the percentage and its hours.
  await expect(cellInput(page, people[0])).toHaveValue('50');
  await expect(projectRow(page)).toContainText(hoursOf(50));
  await expect(cellInput(page, people[1])).toHaveValue('0');
  // ASG-05: «Guardar» is enabled only once something changed.
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();

  await cellInput(page, people[0]).fill('25');
  await cellInput(page, people[1]).fill('40');
  await expect(projectRow(page)).toContainText(hoursOf(25));
  await expect(projectRow(page).getByRole('cell').last()).toHaveText(hoursOf(65));
  // ASG-02: the «Total» row holds each person's percentage and hours.
  const totals = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Total', exact: true }) });
  await expect(totals).toContainText(`25% · ${hoursOf(25)}`);
  await expect(totals).toContainText(`40% · ${hoursOf(40)}`);
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  await shoot(page, 'web-time-allocation-edit', cellInput(page, people[1]));
  await page.getByRole('button', { name: SAVE }).click();

  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  // What the api keeps: each percentage converted to minutes of the weekly capacity.
  expect(await readWeek(3)).toEqual(
    expect.arrayContaining([
      { personId: personIds[0], projectId, minutes: minutesOf(25) },
      { personId: personIds[1], projectId, minutes: minutesOf(40) },
    ]),
  );
  expect(await readWeek(3)).toHaveLength(2);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-10] an empty editable week opens preloaded from the previous one, and nothing is saved until «Guardar»', async ({ page }) => {
  await saveWeek(1, [
    { personId: personIds[0], projectId, minutes: minutesOf(30) },
    { personId: personIds[1], projectId, minutes: minutesOf(60) },
  ]);
  await saveWeek(2, []);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 2);

  await expect(page.getByRole('status').filter({ hasText: PRELOADED })).toBeVisible();
  await expect(cellInput(page, people[0])).toHaveValue('30');
  await expect(cellInput(page, people[1])).toHaveValue('60');
  await shoot(page, 'web-time-allocation-preloaded', page.getByText(PRELOADED));
  // Preloaded, not saved: the week is still empty.
  expect(await readWeek(2)).toEqual([]);

  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  await expect(page.getByText(PRELOADED)).toBeHidden();
  expect(await readWeek(2)).toEqual(
    expect.arrayContaining([
      { personId: personIds[0], projectId, minutes: minutesOf(30) },
      { personId: personIds[1], projectId, minutes: minutesOf(60) },
    ]),
  );

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-08] the administrator cannot edit a past week, and on a weekday the current week is editable', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 0);
  // A Sunday the current week is no longer editable either (ASG-08): only on a weekday is it.
  // Sunday in the team time zone, the one the screen uses (#704).
  const isSunday = calendarDayIn(new Date(), TEAM_TZ).weekday === 0;
  await expect(cellInput(page, people[0])).toHaveCount(isSunday ? 0 : 1);

  await page.getByRole('navigation', { name: 'Navegación de semana' }).getByRole('button', { name: 'Semana anterior' }).click();
  await expect(page.getByText(formatWeekRange(week(-1)), { exact: true }).first()).toBeVisible();
  await expect(projectRow(page)).toBeVisible();
  await expect(projectRow(page)).toContainText('0%');
  await expect(page.getByRole('textbox', { name: /^Porcentaje de capacidad de / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);
  await expect(page.getByText(PRELOADED)).toHaveCount(0);
  await shoot(page, 'web-time-allocation-past-week', projectRow(page).getByRole('cell').first());

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-11] a team member who is not an administrator sees the grid read-only', async ({ page }) => {
  await saveWeek(3, [{ personId: personIds[0], projectId, minutes: minutesOf(50) }]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await openWeek(page, 3);

  // Requirement 134: a read-only cell shows the hours over the percentage.
  await expect(projectRow(page)).toContainText(`${hoursOf(50)}50%`);
  await expect(page.getByRole('textbox', { name: /^Porcentaje de capacidad de / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);
  await shoot(page, 'web-time-allocation-read-only', projectRow(page).getByRole('cell').filter({ hasText: '50%' }));

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-11] [ACC-07] [GAR-34] a client user who opens «Asignación» never sees the grid: the internal frontend sends them to «Acceso no autorizado»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'external');
  await page.goto('/time-allocation');

  await expect(page).toHaveURL(/localhost:3000\/unauthorized/);
  await expect(page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' })).toBeVisible();
  await expect(page.getByText('Tu cuenta no tiene permisos para acceder a esta aplicación.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Asignación de tiempo', exact: true })).toHaveCount(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-20] [ACC-07] a client user who opens the hours screens goes to «Acceso no autorizado»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'external');
  for (const path of ['/worked-times', '/worked-times/report']) {
    await page.goto(path);
    await expect(page).toHaveURL(/localhost:3000\/unauthorized/);
    await expect(page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' })).toBeVisible();
    await expect(page.getByText('Tu cuenta no tiene permisos para acceder a esta aplicación.')).toBeVisible();
  }
  await shoot(page, 'web-hours-client-user', page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' }));

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-06] [ASG-10] a week saved with every cell at 0 is left with no allocations, and opens preloaded again', async ({ page }) => {
  await saveWeek(4, [{ personId: personIds[0], projectId, minutes: minutesOf(20) }]);
  await saveWeek(5, [
    { personId: personIds[0], projectId, minutes: minutesOf(30) },
    { personId: personIds[1], projectId, minutes: minutesOf(10) },
  ]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 5);
  await expect(cellInput(page, people[0])).toHaveValue('30');

  await cellInput(page, people[0]).fill('0');
  await cellInput(page, people[1]).fill('0');
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  // ASG-06: the week has no allocations left, of any person.
  const body = (await api(await tokenOf('admin'), 'GET', `/week-assigned-times?weekStart=${weekStart(week(5))}`)) as {
    allocations: Allocation[];
  };
  expect(body.allocations).toEqual([]);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
  await shoot(page, 'web-time-allocation-all-zero', cellInput(page, people[0]));

  // ASG-10: opened again, the emptied week is preloaded from the previous one, unsaved.
  await openWeek(page, 5);
  await expect(page.getByRole('status').filter({ hasText: PRELOADED })).toBeVisible();
  await expect(cellInput(page, people[0])).toHaveValue('20');
  expect(await readWeek(5)).toEqual([]);

  expect(errors, errors.join('\n')).toEqual([]);
});
