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
 * time zone (ASG-08). #790: hours picked from each cell's menu (ASG-03, ASG-05), the hours of a person
 * over their capacity (ASG-09), the foldable groups (ASG-04), the search, the panel «Filtros» and
 * «Solo con asignación» with the totals of what shows (ASG-12, ASG-13). #816: the contrast of each cell's text over the
 * tint the browser paints, in both modes. The time to open a week with
 * 1500 projects is `time-allocation-load.e2e.ts`.
 *
 * Test data:
 * - **horas por día** (`system_settings.hours_per_day`): seeded by the migrations, also on a new
 *   installation (#704); the expectations use its value.
 * - Two people who must load hours, directly in the database (the product does not write people),
 *   removed at the end with their allocations (the foreign key cascades).
 * - A commercial active project, an internal active one and a commercial one in analysis, named
 *   with the run, through the api as an administrator, removed at the end (the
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
const SHOTS = '../../reports/screenshots/790';
const SAVE = 'Guardar';
const PRELOADED = 'Valores precargados de la semana anterior';

const run = Date.now().toString(36);
const projectName = `Asignación 702 ${run}`;
const internalName = `Interna 790 ${run}`;
const analysisName = `Análisis 790 ${run}`;
const people = [
  { firstName: `Ana${run}`, lastName: 'Asignada' },
  { firstName: `Beto${run}`, lastName: 'Bermúdez' },
];
let personIds: number[] = [];
let projectId = 0;
let internalId = 0;
let analysisId = 0;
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

/** Half a working day: the step of the cell's menu (ASG-05, DEC-44). */
function step(n: number): number {
  return (n * hoursPerDay) / 2;
}

/** Minutes of `hours`, as the screen saves them (ASG-05). */
function minutesOf(hours: number): number {
  return Math.round(hours * 60);
}

/** Hours as the screen writes them, one decimal at most (ASG-03). */
function fmt(hours: number): string {
  const rounded = Math.round(hours * 10) / 10;
  return rounded % 1 === 0 ? `${rounded}h` : `${rounded.toFixed(1)}h`;
}

/** The share of the weekly capacity (horas por día × 5), as the screen writes it (ASG-03). */
function pct(hours: number): string {
  const value = Math.round((hours / (hoursPerDay * 5)) * 1000) / 10;
  return value % 1 === 0 ? `${value}%` : `${value.toFixed(1)}%`;
}

function cellOf(page: Page, person: (typeof people)[number], project = projectName): Locator {
  return page.getByRole('button', {
    name: `Horas de ${person.firstName} ${person.lastName} en ${project}`,
    exact: true,
  });
}

/** Opens the cell's menu and picks `hours` (ASG-05). */
async function assign(page: Page, person: (typeof people)[number], hours: number, project = projectName) {
  await cellOf(page, person, project).click();
  const menu = page.getByRole('menu', { name: `Horas de ${person.firstName} ${person.lastName} en ${project}` });
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${fmt(hours).replace('.', '\\.')}(?![\\d.])`) }).click();
  await expect(menu).toBeHidden();
}

function projectRow(page: Page, project = projectName): Locator {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: project, exact: true }) });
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
  // Only this run's projects: the local stack keeps many, and the search stays across weeks (ASG-12).
  await page.getByRole('searchbox', { name: 'Buscar proyecto' }).fill(run);
  for (let n = 1; n <= Math.abs(offset); n++) {
    await nav.getByRole('button', { name: offset > 0 ? 'Semana siguiente' : 'Semana anterior' }).click();
    const shown = week(offset > 0 ? n : -n);
    await expect(page.getByText(formatWeekRange(shown), { exact: true }).first()).toBeVisible();
  }
  await expect(projectRow(page)).toBeVisible();
}

async function shoot(page: Page, name: string, target: Locator, folder = SHOTS) {
  for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${folder}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The colour the browser paints at the left of a cell, free of text (the hours go at its right). */
async function paintedBackground(page: Page, cell: Locator): Promise<number[]> {
  const png = (await cell.screenshot()).toString('base64');
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    canvas.drawImage(image, 0, 0);
    return Array.from(canvas.getImageData(4, Math.floor(image.height / 2), 1, 1).data.slice(0, 3));
  }, png);
}

/** WCAG contrast ratio of two colours, by their channels. */
function contrast(a: number[], b: number[]): number {
  const luminance = (rgb: number[]) => {
    const [red, green, blue] = rgb.map((channel) => {
      const s = channel / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (lighter + 0.05) / (darker + 0.05);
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
  const ids: number[] = [];
  for (const [name, code, status, type] of [
    [projectName, `AS${run}`, 'activo', 'comercial'],
    [internalName, `IN${run}`, 'activo', 'interno'],
    [analysisName, `AN${run}`, 'analisis', 'comercial'],
  ] as const) {
    await api(admin, 'POST', '/projects', {
      name, code: code.slice(0, 10).toUpperCase(), status, type, description: 'e2e #702 #790', initDate: '2026-01-01',
    });
    const [{ id }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [name]);
    ids.push(id);
  }
  [projectId, internalId, analysisId] = ids;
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

test('[ASG-02] [ASG-03] [ASG-05] the administrator sees the grid of a future week in hours, picks hours from a cell\'s menu and saves them as minutes', async ({ page }) => {
  await saveWeek(3, [{ personId: personIds[0], projectId, minutes: minutesOf(step(5)) }]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 3);

  // ASG-02: a column per person, «{nombre} {inicial del apellido}.», with their hours over the
  // weekly capacity (horas por día × 5), a row per project, its total.
  const grid = page.getByRole('table');
  const capacity = hoursPerDay * 5;
  const anaHead = grid.getByRole('columnheader', { name: `${people[0].firstName} A.`, exact: true });
  await expect(anaHead).toContainText(`${fmt(step(5)).slice(0, -1)} / ${fmt(capacity)}`);
  await expect(grid.getByRole('columnheader', { name: `${people[1].firstName} B.`, exact: true })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: 'Total', exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Total de la semana' })).toBeVisible();
  // ASG-03: the cell holds the hours and their share of the person's week.
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(step(5))}${pct(step(5))}`);
  await expect(cellOf(page, people[1])).toHaveText('');
  // ASG-05: «Guardar» is enabled only once something changed.
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();

  // ASG-05: the menu goes from 0 to the capacity in steps of half a day, the current value marked.
  await cellOf(page, people[0]).click();
  const menu = page.getByRole('menu', { name: `Horas de ${people[0].firstName} ${people[0].lastName} en ${projectName}` });
  await expect(menu.getByRole('menuitemradio')).toHaveCount(11);
  await expect(menu.getByRole('menuitemradio').first()).toContainText('0h');
  await expect(menu.getByRole('menuitemradio').last()).toContainText(fmt(capacity));
  await expect(menu.getByRole('menuitemradio', { checked: true })).toContainText(fmt(step(5)));
  // The menu sits over the page at its cell and follows it when the window changes.
  await page.screenshot({ path: `${SHOTS}/web-time-allocation-menu-desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await cellOf(page, people[0]).scrollIntoViewIfNeeded();
  await expect(menu).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/web-time-allocation-menu-mobile.png` });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(menu).toBeHidden();

  await assign(page, people[0], step(3));
  await assign(page, people[1], step(4));
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(step(3))}${pct(step(3))}`);
  await expect(projectRow(page).getByRole('cell').last()).toHaveText(fmt(step(7)));
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  // Nothing is saved until «Guardar».
  expect(await readWeek(3)).toEqual([{ personId: personIds[0], projectId, minutes: minutesOf(step(5)) }]);
  await shoot(page, 'web-time-allocation-edit', cellOf(page, people[1]));
  await page.getByRole('button', { name: SAVE }).click();

  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  // What the api keeps: each value as minutes, hours × 60.
  expect(await readWeek(3)).toEqual(
    expect.arrayContaining([
      { personId: personIds[0], projectId, minutes: minutesOf(step(3)) },
      { personId: personIds[1], projectId, minutes: minutesOf(step(4)) },
    ]),
  );
  expect(await readWeek(3)).toHaveLength(2);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[790-AC-02] an allocation saved before in minutes outside the menu shows in hours with one decimal and keeps its minutes when the week is saved', async ({ page }) => {
  // 599 minutes: what 33.3% of a 30 h week saved before #790.
  await saveWeek(6, [{ personId: personIds[0], projectId, minutes: 599 }]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 6);
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(599 / 60)}${pct(599 / 60)}`);

  await assign(page, people[1], step(2));
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  expect(await readWeek(6)).toEqual(
    expect.arrayContaining([
      { personId: personIds[0], projectId, minutes: 599 },
      { personId: personIds[1], projectId, minutes: minutesOf(step(2)) },
    ]),
  );

  expect(errors, errors.join('\n')).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`[816-AC-01] ${theme}: the hours and the percentage of a cell reach 4.5:1 over its tint, at every tint`, async ({ page, context }) => {
    // One cell per tint of ASG-03 (10% to 50% of the week, a step of half a day each), plus a full week.
    const cells = [
      { person: 0, project: projectName, id: projectId, steps: 1 },
      { person: 1, project: projectName, id: projectId, steps: 2 },
      { person: 0, project: internalName, id: internalId, steps: 3 },
      { person: 1, project: internalName, id: internalId, steps: 4 },
      { person: 0, project: analysisName, id: analysisId, steps: 5 },
      { person: 1, project: analysisName, id: analysisId, steps: 10 },
    ];
    await saveWeek(10, cells.map(({ person, id, steps }) => ({
      personId: personIds[person], projectId: id, minutes: minutesOf(step(steps)),
    })));

    const errors = collectBrowserErrors(page);
    await context.addCookies([{ name: 'jiku.theme', value: theme, domain: 'localhost', path: '/' }]);
    await context.addInitScript((value) => window.localStorage.setItem('jiku.theme', value), theme);
    await signIn(page, 'admin');
    await openWeek(page, 10);
    if (theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    else await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /^En análisis/ }).click();

    const backgrounds = new Set<string>();
    for (const { person, project, steps } of cells) {
      const cell = cellOf(page, people[person], project);
      await expect(cell).toHaveText(`${fmt(step(steps))}${pct(step(steps))}`);
      const background = await paintedBackground(page, cell);
      backgrounds.add(background.join());
      for (const text of [fmt(step(steps)), pct(step(steps))]) {
        const colour = await cell.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).color);
        const ratio = contrast(colour.match(/\d+/g)!.slice(0, 3).map(Number), background);
        expect(ratio, `${text}: ${colour} on rgb(${background.join(', ')})`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // ASG-03: 10% to 50% each have their own tint; from 50% on it is the same.
    expect(backgrounds.size).toBe(5);

    await page.screenshot({ path: `../../reports/screenshots/816/asignacion-${theme}.png` });
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('[ASG-10] an empty editable week opens preloaded from the previous one, and nothing is saved until «Guardar»', async ({ page }) => {
  await saveWeek(1, [
    { personId: personIds[0], projectId, minutes: minutesOf(step(3)) },
    { personId: personIds[1], projectId, minutes: minutesOf(step(6)) },
  ]);
  await saveWeek(2, []);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 2);

  await expect(page.getByRole('status').filter({ hasText: PRELOADED })).toBeVisible();
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(step(3))}${pct(step(3))}`);
  await expect(cellOf(page, people[1])).toHaveText(`${fmt(step(6))}${pct(step(6))}`);
  await shoot(page, 'web-time-allocation-preloaded', page.getByText(PRELOADED));
  // Preloaded, not saved: the week is still empty.
  expect(await readWeek(2)).toEqual([]);

  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  await expect(page.getByText(PRELOADED)).toBeHidden();
  expect(await readWeek(2)).toEqual(
    expect.arrayContaining([
      { personId: personIds[0], projectId, minutes: minutesOf(step(3)) },
      { personId: personIds[1], projectId, minutes: minutesOf(step(6)) },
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
  await expect(cellOf(page, people[0])).toHaveCount(isSunday ? 0 : 1);

  await page.getByRole('navigation', { name: 'Navegación de semana' }).getByRole('button', { name: 'Semana anterior' }).click();
  await expect(page.getByText(formatWeekRange(week(-1)), { exact: true }).first()).toBeVisible();
  await expect(projectRow(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Horas de / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);
  await expect(page.getByText(/Hacé clic en una celda/)).toHaveCount(0);
  await expect(page.getByText(PRELOADED)).toHaveCount(0);
  await shoot(page, 'web-time-allocation-past-week', projectRow(page).getByRole('cell').first());

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-11] a team member who is not an administrator sees the grid read-only', async ({ page }) => {
  await saveWeek(3, [{ personId: personIds[0], projectId, minutes: minutesOf(step(5)) }]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await openWeek(page, 3);

  await expect(projectRow(page)).toContainText(`${fmt(step(5))}${pct(step(5))}`);
  await expect(page.getByRole('button', { name: /^Horas de / })).toHaveCount(0);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);
  await expect(page.getByText(/Hacé clic en una celda/)).toHaveCount(0);
  await shoot(page, 'web-time-allocation-read-only', projectRow(page).getByRole('cell').filter({ hasText: pct(step(5)) }));

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-04] [ASG-09] [ASG-12] [ASG-13] groups fold, a person over capacity shows in red, and the search, «Filtros» and «Solo con asignación» narrow the grid and its totals', async ({ page }) => {
  // Ana: 6 steps in the commercial project and 6 in the internal one, 12 steps of 10 (over her
  // capacity); Beto: 2 steps in the one in analysis.
  await saveWeek(7, [
    { personId: personIds[0], projectId, minutes: minutesOf(step(6)) },
    { personId: personIds[0], projectId: internalId, minutes: minutesOf(step(6)) },
    { personId: personIds[1], projectId: analysisId, minutes: minutesOf(step(2)) },
  ]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 7);
  const grid = page.getByRole('table');
  const capacity = hoursPerDay * 5;

  // ASG-04: three groups; «En análisis» opens folded, with its count and hours.
  const analysis = page.getByRole('button', { name: /^En análisis/ });
  await expect(analysis).toHaveAttribute('aria-expanded', 'false');
  await expect(analysis).toContainText(`1${fmt(step(2))}`);
  await expect(projectRow(page, analysisName)).toHaveCount(0);
  await analysis.click();
  await expect(projectRow(page, analysisName)).toBeVisible();
  const commercial = page.getByRole('button', { name: /^Comerciales activos/ });
  await commercial.click();
  await expect(projectRow(page)).toHaveCount(0);
  await commercial.click();
  await expect(projectRow(page)).toBeVisible();

  // ASG-12: only the run's people, from the panel «Filtros»: the button counts the group, not the people.
  await page.getByRole('button', { name: /^Filtros/ }).click();
  const persons = page.getByRole('group', { name: 'Persona' });
  for (const person of people) {
    await persons.getByRole('searchbox', { name: 'Buscar persona' }).fill(person.firstName);
    await persons.getByRole('menuitemcheckbox', { name: `${person.firstName} ${person.lastName}` }).click();
  }
  await expect(page.getByRole('button', { name: /^Filtros/ })).toHaveText('Filtros1');
  await expect(grid.getByRole('columnheader')).toHaveCount(4);

  // ASG-09: Ana is over her capacity: her hours of the head in red, Beto's not.
  const anaHours = grid.getByRole('columnheader', { name: `${people[0].firstName} A.` }).getByTestId('person-hours');
  const betoHours = grid.getByRole('columnheader', { name: `${people[1].firstName} B.` }).getByTestId('person-hours');
  await expect(anaHours).toHaveText(`${fmt(step(12)).slice(0, -1)} / ${fmt(capacity)}`);
  const red = await anaHours.evaluate((el) => getComputedStyle(el).color);
  expect(red).not.toBe(await betoHours.evaluate((el) => getComputedStyle(el).color));
  const foot = page.getByRole('row').filter({ hasText: 'Total de la semana' });
  // ASG-13: the run's three projects and two people: 14 steps of a capacity of 20.
  await expect(foot).toContainText(`${fmt(step(14))} de ${fmt(2 * capacity)} de capacidad`);
  await shoot(page, 'web-time-allocation-filters', grid);

  // «Tipo de proyecto»: only internal projects; the chips count the week's projects by type.
  const types = page.getByRole('group', { name: 'Tipo de proyecto' });
  await expect(types.getByRole('button', { name: /^Interno/ })).toBeVisible();
  await types.getByRole('button', { name: /^Interno/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Filtros/ })).toHaveText('Filtros2');
  await shoot(page, 'web-time-allocation-filters-count', grid, '../../reports/screenshots/813');
  await expect(projectRow(page, internalName)).toBeVisible();
  await expect(projectRow(page)).toHaveCount(0);
  const line = page.getByText('Filtrando por').locator('..');
  await expect(line).toContainText('TipoInterno');
  await expect(line).toContainText(`Persona${people[0].firstName} ${people[0].lastName}`);
  // ASG-13: the totals count what shows; Ana's head keeps all her hours of the week.
  await expect(foot).toContainText(`${fmt(step(6))} de ${fmt(2 * capacity)} de capacidad`);
  await expect(anaHours).toHaveText(`${fmt(step(12)).slice(0, -1)} / ${fmt(capacity)}`);
  await line.getByRole('button', { name: 'Quitar filtro Tipo: Interno' }).click();
  await expect(projectRow(page)).toBeVisible();

  // «Solo con asignación» with only Beto: just the project in analysis.
  await line.getByRole('button', { name: `Quitar filtro Persona: ${people[0].firstName} ${people[0].lastName}` }).click();
  await page.getByRole('button', { name: 'Solo con asignación' }).click();
  await expect(projectRow(page, analysisName)).toBeVisible();
  await expect(projectRow(page)).toHaveCount(0);
  await expect(projectRow(page, internalName)).toHaveCount(0);
  await expect(foot).toContainText(`${fmt(step(2))} de ${fmt(capacity)} de capacidad`);

  // The filters stay when the week changes; with nothing matching, the grid says so. Week 9 is empty
  // and so is week 8 (week 8 would be preloaded from this one, ASG-10).
  await saveWeek(8, []);
  await saveWeek(9, []);
  for (const offset of [8, 9]) {
    await page.getByRole('navigation', { name: 'Navegación de semana' }).getByRole('button', { name: 'Semana siguiente' }).click();
    await expect(page.getByText(formatWeekRange(week(offset)), { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Solo con asignación' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('searchbox', { name: 'Buscar proyecto' })).toHaveValue(run);
  await expect(page.getByText('Ningún proyecto coincide con la búsqueda o los filtros')).toBeVisible();
  await shoot(page, 'web-time-allocation-no-match', page.getByText('Ningún proyecto coincide con la búsqueda o los filtros'));
  await page.getByRole('button', { name: 'Limpiar filtros y búsqueda' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar proyecto' })).toHaveValue('');
  await expect(page.getByText('Filtrando por')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Filtros/ })).toHaveText('Filtros');

  // The `/` shortcut takes the cursor to the search.
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox', { name: 'Buscar proyecto' })).toBeFocused();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-11] [ACC-07] [GAR-34] a client user who opens «Asignación» never sees the grid: the internal frontend sends them to «Acceso no autorizado»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'external');
  await page.goto('/time-allocation');

  await expect(page).toHaveURL(/localhost:3000\/unauthorized/);
  await expect(page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' })).toBeVisible();
  await expect(page.getByText(/Iniciaste sesión con una cuenta de usuario externo/)).toBeVisible();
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
    await expect(page.getByText(/Iniciaste sesión con una cuenta de usuario externo/)).toBeVisible();
  }
  await shoot(page, 'web-hours-client-user', page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' }));

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ASG-06] [ASG-10] a week saved with every cell at 0 is left with no allocations, and opens preloaded again', async ({ page }) => {
  await saveWeek(4, [{ personId: personIds[0], projectId, minutes: minutesOf(step(2)) }]);
  await saveWeek(5, [
    { personId: personIds[0], projectId, minutes: minutesOf(step(3)) },
    { personId: personIds[1], projectId, minutes: minutesOf(step(1)) },
  ]);

  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await openWeek(page, 5);
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(step(3))}${pct(step(3))}`);

  await assign(page, people[0], 0);
  await assign(page, people[1], 0);
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByText('Cambios guardados correctamente')).toBeVisible();
  // ASG-06: the week has no allocations left, of any person.
  const body = (await api(await tokenOf('admin'), 'GET', `/week-assigned-times?weekStart=${weekStart(week(5))}`)) as {
    allocations: Allocation[];
  };
  expect(body.allocations).toEqual([]);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
  await shoot(page, 'web-time-allocation-all-zero', cellOf(page, people[0]));

  // ASG-10: opened again, the emptied week is preloaded from the previous one, unsaved.
  await openWeek(page, 5);
  await expect(page.getByRole('status').filter({ hasText: PRELOADED })).toBeVisible();
  await expect(cellOf(page, people[0])).toHaveText(`${fmt(step(2))}${pct(step(2))}`);
  expect(await readWeek(5)).toEqual([]);

  expect(errors, errors.join('\n')).toEqual([]);
});
