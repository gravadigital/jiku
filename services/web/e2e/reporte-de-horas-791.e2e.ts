import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays, dayIn, weekdayOf } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
import { query } from './visual/seed';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 791 · «Reporte de horas» by days, signed in as Ana Admin (`admin`): «Semana pasada»
 * (every day of it already over) with a column per day (HOR-28), the short working days of each
 * person in red (HOR-29), the rows unfolded with their days (HOR-30), the search (HOR-31, HOR-E26),
 * the panel «Filtros» with «Filtrando por» (HOR-17), and «Exportar CSV» (HOR-32, HOR-E25), read
 * back from the file the browser downloads.
 *
 * Test data: two people whose last name carries the run marker (the search for the marker leaves
 * only them, whatever else the database has that week) and two projects named with it, one
 * «Comercial» and one «Interno»; the loads of last week are seeded in the database, where core
 * would put them (the load window would refuse most of them today). Removed at the end (#704).
 *
 * Screenshots: `reports/screenshots/791/web-report-791-{1440,1200}.png`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const run = `r${Date.now().toString(36).slice(-6)}`;
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const SHOTS = path.resolve(process.cwd(), '../../reports/screenshots/791');

const today = dayIn(new Date(), TEAM_TZ);
const THIS_MONDAY = addDays(today, -((weekdayOf(today) + 6) % 7));
const MONDAY = addDays(THIS_MONDAY, -7);
const day = (offset: number) => addDays(MONDAY, offset);
const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const dmy = (date: string) => date.split('-').reverse().join('/');

const COMMERCIAL = `Reporte 791 ${run}`;
const INTERNAL = `Interno 791 ${run}`;
const COMMERCIAL_CODE = `R${run}`.slice(0, 10).toUpperCase();
const INTERNAL_CODE = `I${run}`.slice(0, 10).toUpperCase();
const JOSE = { first: 'Josefina', last: `Ñandú ${run}` };
const TOMAS = { first: 'Tomás', last: `Prueba ${run}` };

const createdPersonIds: number[] = [];

async function api(token: string, method: string, url: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url} answered ${response.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

test.beforeAll(async () => {
  const admin = (
    (await (await fetch(`${IDP_URL}/test/token?user=admin`)).json()) as { access_token: string }
  ).access_token;
  const { hoursPerDay } = (await api(admin, 'GET', '/settings/hours-per-day')) as {
    hoursPerDay: number;
  };
  expect(hoursPerDay, 'the expectations below are those of «horas por día» = 6').toBe(6);

  const projectIds: Record<string, number> = {};
  for (const [name, code, type] of [
    [COMMERCIAL, COMMERCIAL_CODE, 'comercial'],
    [INTERNAL, INTERNAL_CODE, 'interno'],
  ] as const) {
    await api(admin, 'POST', '/projects', {
      name,
      code,
      status: 'activo',
      type,
      description: 'e2e requirement 791',
      initDate: '2026-01-01',
    });
    [{ id: projectIds[name] }] = await query<{ id: number }>(
      'SELECT id FROM projects WHERE name = $1',
      [name]
    );
  }
  const personIds: number[] = [];
  for (const person of [JOSE, TOMAS]) {
    const [{ id }] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, $2, true, true, '2026-01-01', now(), now()) RETURNING id`,
      [person.first, person.last]
    );
    personIds.push(id);
    createdPersonIds.push(id);
  }
  const [jose, tomas] = personIds;
  // Josefina: Monday 3h, Tuesday nothing, Wednesday 6h + 1h 30m absent, Thursday 6h on the internal
  // project, Friday 6h. Tomás: Monday 5h on the internal project, nothing else.
  const loads: [number, number, number, string][] = [
    [jose, 0, 180, COMMERCIAL],
    [jose, 2, 360, COMMERCIAL],
    [jose, 3, 360, INTERNAL],
    [jose, 4, 360, COMMERCIAL],
    [tomas, 0, 300, INTERNAL],
  ];
  for (const [personId, offset, minutes, project] of loads) {
    await query(
      `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
       VALUES ($1::date, $2, $3, $4, now(), now())`,
      [day(offset), minutes, projectIds[project], personId]
    );
  }
  await query(
    `INSERT INTO unworked_times (date, minutes, reason, person_id, created_at, updated_at)
     VALUES ($1::date, 90, 'medico', $2, now(), now())`,
    [day(2), jose]
  );
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    personIds: createdPersonIds,
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(
    await query('SELECT id FROM people WHERE id = ANY($1::int[])', [createdPersonIds])
  ).toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const searchBox = (page: Page) =>
  page.getByRole('searchbox', { name: 'Buscar persona o proyecto' });
const personRow = (page: Page, person: { first: string; last: string }) =>
  page.getByRole('button', { name: new RegExp(`${person.first} ${person.last}`) });

/** The text of each value cell of a row: the days, «Total» and «% período». */
async function cells(row: Locator): Promise<string[]> {
  return row
    .locator(':scope > span')
    .evaluateAll((spans) => spans.slice(1).map((span) => (span.textContent ?? '').trim()));
}

async function lowDays(row: Locator): Promise<boolean[]> {
  return row
    .locator(':scope > span')
    .evaluateAll((spans) =>
      spans.slice(1, 8).map((span) => span.getAttribute('data-low') === 'true')
    );
}

async function openLastWeek(page: Page) {
  await signIn(page);
  await page.goto('/worked-times/report');
  await expect(page.getByRole('heading', { level: 1, name: 'Reporte de horas' })).toBeVisible();
  await page.getByRole('button', { name: /Esta semana/ }).click();
  await page.getByRole('menuitemradio', { name: 'Semana pasada' }).click();
  await searchBox(page).fill(run);
  await expect(personRow(page, JOSE)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Totales' })).toContainText('Total · 2 personas');
}

test('[HOR-28] [HOR-29] [HOR-30] [HOR-31] last week by person: a column per day, the short days in red, the rows unfolded', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await openLastWeek(page);

  const head = page.getByRole('group', { name: 'Encabezado' });
  const labels = Array.from(
    { length: 7 },
    (_, i) => `${DAY_NAMES[weekdayOf(day(i))]} ${Number(day(i).slice(8))}`
  );
  await expect(head).toHaveText(['Persona', ...labels, 'Total', '% período'].join(''), {
    ignoreCase: true,
  });

  const jose = personRow(page, JOSE);
  expect(await cells(jose)).toEqual(['3h', '—', '7,5h', '6h', '6h', '—', '—', '22,5h', '82%']);
  expect(await lowDays(jose)).toEqual([true, true, false, false, false, false, false]);
  await expect(jose.locator('[data-low="true"]').first()).toHaveAttribute(
    'title',
    'Menos de 6 h cargadas'
  );
  const tomas = personRow(page, TOMAS);
  expect(await cells(tomas)).toEqual(['5h', '—', '—', '—', '—', '—', '—', '5h', '18%']);
  expect(await lowDays(tomas)).toEqual([true, true, true, true, true, false, false]);
  await expect(page.getByText('En rojo:')).toBeVisible();
  await expect(page.getByText(/días hábiles con menos de 6 h cargadas\./)).toBeVisible();
  // The subtitle and the row of totals are those of the rows the search leaves (HOR-31).
  await expect(page.getByText('27,5h cargadas')).toBeVisible();
  expect(await cells(page.getByRole('group', { name: 'Totales' }))).toEqual([
    '8h',
    '—',
    '7,5h',
    '6h',
    '6h',
    '—',
    '—',
    '27,5h',
    '',
  ]);

  // HOR-30: Josefina unfolds into her projects and «Ausencias», with their days; nothing red there.
  await jose.click();
  const commercial = page.getByRole('button', { name: new RegExp(COMMERCIAL) });
  expect(await cells(commercial)).toEqual(['3h', '—', '6h', '—', '6h', '—', '—', '15h', '67%']);
  expect(await lowDays(commercial)).toEqual([false, false, false, false, false, false, false]);
  const absences = page.getByRole('button', { name: /^.*Ausencias/ });
  await absences.click();
  const reason = page.getByRole('group').filter({ hasText: 'Médico' });
  expect(await cells(reason)).toEqual(['—', '—', '1,5h', '—', '—', '—', '—', '1,5h', '100%']);

  await fs.promises.mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, 'web-report-791-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'web-report-791-1200.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('[HOR-17] [HOR-29] [HOR-31] the panel «Filtros», the line «Filtrando por» and the view by project', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await openLastWeek(page);

  await page.getByRole('button', { name: /^Filtros/ }).click();
  const panel = page.getByRole('dialog', { name: 'Más filtros' });
  await panel.getByRole('button', { name: 'Comercial' }).click();
  await panel.getByRole('button', { name: 'Interno' }).click();
  await page.keyboard.press('Escape');
  // One group in use, whatever the types chosen; «Filtrando por» has a label per type.
  const filters = page.getByRole('button', { name: /^Filtros/ });
  await expect(filters).toHaveText('Filtros1');
  await expect(page.getByText('Filtrando por')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Quitar filtro Tipo/ })).toHaveCount(2);
  await page.screenshot({
    path: '../../reports/screenshots/813/web-report-filters-count-1440.png',
  });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({
    path: '../../reports/screenshots/813/web-report-filters-count-1200.png',
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Quitar filtro Tipo: Interno' }).click();
  await expect(filters).toHaveText('Filtros1');
  // Only the commercial project: Tomás goes, Josefina keeps 15h, without «Ausencia» and without red.
  await expect(personRow(page, TOMAS)).toHaveCount(0);
  expect(await cells(personRow(page, JOSE))).toEqual([
    '3h',
    '—',
    '6h',
    '—',
    '6h',
    '—',
    '—',
    '15h',
    '100%',
  ]);
  expect(await lowDays(personRow(page, JOSE))).toEqual([
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  await expect(page.getByText('En rojo:')).toHaveCount(0);

  await page.getByRole('button', { name: 'Quitar filtro Tipo: Comercial' }).click();
  await expect(page.getByText('Filtrando por')).toHaveCount(0);
  await expect(filters).toHaveText('Filtros');
  await expect(personRow(page, TOMAS)).toBeVisible();

  // The view by project keeps the search; the code matches too; nothing is red.
  await page.getByRole('button', { name: 'Por proyecto' }).click();
  await expect(searchBox(page)).toHaveValue(run);
  const commercial = page.getByRole('button', { name: new RegExp(COMMERCIAL) });
  // Polled: the view by project fills its row after it appears (a single read raced it once, in
  // requirement 792's verification).
  await expect
    .poll(() => cells(commercial))
    .toEqual(['3h', '—', '6h', '—', '6h', '—', '—', '15h', '58%']);
  await expect(page.locator('[data-low="true"]')).toHaveCount(0);
  await searchBox(page).fill(INTERNAL_CODE.toLowerCase());
  await expect(commercial).toHaveCount(0);
  await expect(page.getByRole('button', { name: new RegExp(INTERNAL) })).toBeVisible();
  expect(errors).toEqual([]);
});

test('[HOR-32] «Exportar CSV» downloads what the table shows, a column per day, folded or not', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await openLastWeek(page);
  await personRow(page, JOSE).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`reporte-de-horas-por-persona-${day(0)}-${day(6)}.csv`);
  const bytes = await fs.promises.readFile(await download.path());
  expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString('utf8').split('\r\n');
  expect(lines).toEqual([
    [
      'Persona',
      'Proyecto',
      'Código',
      ...Array.from({ length: 7 }, (_, i) => dmy(day(i))),
      'Total',
    ].join(';'),
    `Josefina ${JOSE.last};${COMMERCIAL};${COMMERCIAL_CODE};3,00;0;6,00;0;6,00;0;0;15,00`,
    `Josefina ${JOSE.last};${INTERNAL};${INTERNAL_CODE};0;0;0;6,00;0;0;0;6,00`,
    `Josefina ${JOSE.last};Ausencia;AUS;0;0;1,50;0;0;0;0;1,50`,
    `Tomás ${TOMAS.last};${INTERNAL};${INTERNAL_CODE};5,00;0;0;0;0;0;0;5,00`,
    '',
  ]);

  await page.getByRole('button', { name: 'Por proyecto' }).click();
  await expect(page.getByRole('button', { name: new RegExp(COMMERCIAL) })).toBeVisible();
  const [byProject] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ]);
  expect(byProject.suggestedFilename()).toBe(
    `reporte-de-horas-por-proyecto-${day(0)}-${day(6)}.csv`
  );
  const projectLines = (await fs.promises.readFile(await byProject.path()))
    .subarray(3)
    .toString('utf8')
    .split('\r\n');
  expect(projectLines.slice(1)).toEqual([
    `Josefina ${JOSE.last};${COMMERCIAL};${COMMERCIAL_CODE};3,00;0;6,00;0;6,00;0;0;15,00`,
    `Josefina ${JOSE.last};${INTERNAL};${INTERNAL_CODE};0;0;0;6,00;0;0;0;6,00`,
    `Tomás ${TOMAS.last};${INTERNAL};${INTERNAL_CODE};5,00;0;0;0;0;0;0;5,00`,
    '',
  ]);
  expect(errors).toEqual([]);
});

test('[HOR-E25] [HOR-E26] a search with no rows says so and disables the export; «Limpiar búsqueda» empties it', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await openLastWeek(page);
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeEnabled();

  await searchBox(page).fill(`zz${run}`);
  await expect(page.getByText(`No hay resultados para «zz${run}»`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();

  await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
  await expect(searchBox(page)).toHaveValue('');
  await expect(personRow(page, JOSE)).toBeVisible();
  expect(errors).toEqual([]);
});
