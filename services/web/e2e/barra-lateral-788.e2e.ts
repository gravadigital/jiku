import { expect, test, type Page } from '@playwright/test';
import { addDays, dayIn, weekdayOf } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
import { query } from './visual/seed';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 788 · the own missing hours in the sidebar of the gestor, entering through the
 * browser as Uriel Usuario (`user`) and as Ana Admin (`admin`): the red counter of «Carga de
 * horas» (HOR-24), the alert with its days and «Completar carga →» (HOR-25), «Horas de hoy»
 * (HOR-26), their refresh after a load, an absence and a delete of one's own and on opening each
 * screen — and not after the administrator loads to another person (HOR-27) —, nothing for a
 * Persona that must not load hours (HOR-E23) and nothing, with the screen working, while a read
 * fails (HOR-E24).
 *
 * Uriel's loads of the window are seeded in the database relative to the team's today, as the
 * specification's example does from a Friday: today−4 3h, today−3 nothing, today−2 7h 30m,
 * today−1 4h, today nothing, and the other days of the window complete. What the sidebar must say
 * is worked out from those minutes with HOR-09 (a weekend day is never short), so the test holds
 * on any day of the week; the Friday of the example itself is the state of
 * `visual-reference-788.e2e.ts`.
 *
 * Test data: one project with the run marker, from which the seeded worked times hang (they go
 * with it); Uriel's and Ana's Personas when the database has none (removed at the end); the
 * absences the run records (removed by id).
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const run = `b${Date.now().toString(36).slice(-6)}`;
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const USERS = { admin: '300000000000000001', user: '300000000000000002' };
const SHORT_DAY_NAMES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

const TODAY = dayIn(new Date(), TEAM_TZ);
const WINDOW = Array.from({ length: 11 }, (_, i) => addDays(TODAY, i - 10));
const isWorkingDay = (day: string) => weekdayOf(day) !== 0 && weekdayOf(day) !== 6;
const label = (day: string) => `${SHORT_DAY_NAMES[weekdayOf(day)]} ${Number(day.slice(8, 10))}`;

let hoursPerDay = 6;
let uriel = 0;
let ana = 0;
let projectId = 0;
/** Uriel's worked plus absence minutes by day, as the test leaves them. */
const uriels: Record<string, number> = {};
let uriellMustCharge = true;
const createdPersonIds: number[] = [];
let absenceIdsBefore: number[] = [];

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function api<T = unknown>(token: string, method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}/api${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  expect(response.ok, `${method} ${url} answered ${response.status}: ${text}`).toBe(true);
  return (text ? JSON.parse(text) : null) as T;
}

async function absenceIds(): Promise<number[]> {
  return (await query<{ id: number }>('SELECT id FROM unworked_times')).map((row) => row.id);
}

/** The Persona linked to a user of the fake identity provider, created with the run marker if missing. */
async function personOf(userId: string, firstName: string): Promise<number> {
  const existing = await query<{ id: number }>('SELECT id FROM people WHERE user_id = $1 ORDER BY id LIMIT 1', [userId]);
  if (existing[0]) return existing[0].id;
  const [{ id }] = await query<{ id: number }>(
    `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
     VALUES ($1, $2, true, true, '2026-01-01', now(), now(), $3) RETURNING id`,
    [firstName, `E2E ${run}`, userId]
  );
  createdPersonIds.push(id);
  return id;
}

async function seedWorked(personId: number, day: string, minutes: number) {
  if (personId === uriel) uriels[day] = (uriels[day] ?? 0) + minutes;
  await query(
    `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
     VALUES ($1::date, $2, $3, $4, now(), now())`,
    [day, minutes, projectId, personId]
  );
}

/** Worked plus absence minutes of a person by day, from the database. */
async function minutesByDay(personId: number, from: string, to: string): Promise<Record<string, number>> {
  const rows = await query<{ day: string; minutes: string }>(
    `SELECT day, sum(minutes) AS minutes FROM (
       SELECT to_char(date AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, minutes FROM worked_times WHERE person_id = $1
       UNION ALL SELECT to_char(date, 'YYYY-MM-DD'), minutes FROM unworked_times WHERE person_id = $1
     ) t WHERE day BETWEEN $2 AND $3 GROUP BY day`,
    [personId, from, to]
  );
  return Object.fromEntries(rows.map((row) => [row.day, Number(row.minutes)]));
}

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  absenceIdsBefore = await absenceIds();
  hoursPerDay = (await api<{ hoursPerDay: number }>(admin, 'GET', '/settings/hours-per-day')).hoursPerDay;
  uriel = await personOf(USERS.user, 'Uriel');
  ana = await personOf(USERS.admin, 'Ana');
  [{ must_charge_worked_time: uriellMustCharge }] = await query<{ must_charge_worked_time: boolean }>(
    'SELECT must_charge_worked_time FROM people WHERE id = $1',
    [uriel]
  );
  await query('UPDATE people SET must_charge_worked_time = true WHERE id = $1', [uriel]);

  const [{ count }] = await query<{ count: string }>(
    `SELECT (SELECT count(*) FROM worked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3)
          + (SELECT count(*) FROM unworked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3) AS count`,
    [uriel, WINDOW[0], TODAY]
  );
  expect(Number(count), 'Uriel Usuario has loads of his own around the window: clean them before running').toBe(0);

  const name = `Barra lateral ${run}`;
  await api(admin, 'POST', '/projects', {
    name,
    code: `BL${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 788',
    initDate: '2026-01-01',
  });
  [{ id: projectId }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [name]);

  const minimum = hoursPerDay * 60;
  const seeded: Record<string, number> = { [addDays(TODAY, -4)]: 180, [addDays(TODAY, -2)]: 450, [addDays(TODAY, -1)]: 240 };
  for (const day of WINDOW.slice(0, 6)) seeded[day] = minimum;
  for (const [day, minutes] of Object.entries(seeded)) await seedWorked(uriel, day, minutes);
});

test.afterAll(async () => {
  await query('UPDATE people SET must_charge_worked_time = $2 WHERE id = $1', [uriel, uriellMustCharge]);
  const created = (await absenceIds()).filter((id) => !absenceIdsBefore.includes(id));
  if (created.length > 0) await query('DELETE FROM unworked_times WHERE id = ANY($1::int[])', [created]);
  // A load the run made through the screen hangs from its project too.
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds: createdPersonIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect((await absenceIds()).filter((id) => !absenceIdsBefore.includes(id))).toEqual([]);
});

async function signIn(page: Page, user: 'user' | 'admin') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Navegación principal' });
const counter = (page: Page) => sidebar(page).getByTitle('Días con horas faltantes');
const alertLink = (page: Page) => sidebar(page).getByRole('link', { name: /Te faltan horas/ });
const today = (page: Page) => sidebar(page).getByRole('group', { name: 'Horas de hoy' });
const hoursText = (minutes: number) =>
  minutes % 60 === 0 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

/** The days before today that HOR-09 marks short, oldest first (HOR-24, DEC-40). */
function missingOf(minutes: Record<string, number>): string[] {
  return WINDOW.slice(0, -1).filter((day) => isWorkingDay(day) && (minutes[day] ?? 0) < hoursPerDay * 60);
}

async function expectSidebar(page: Page, missing: string[], todayMinutes: number) {
  if (missing.length === 0) {
    await expect(counter(page)).toHaveCount(0);
    await expect(alertLink(page)).toHaveCount(0);
  } else {
    await expect(counter(page)).toHaveText(String(missing.length));
    const count = missing.length === 1 ? '1 día' : `${missing.length} días`;
    const days =
      missing.length === 1 ? label(missing[0]) : `${missing.slice(0, -1).map(label).join(', ')} y ${label(missing.at(-1)!)}`;
    await expect(alertLink(page)).toHaveText(`Te faltan horas en ${count}${days}Completar carga →`);
  }
  await expect(today(page)).toHaveText(`Horas de hoy${hoursText(todayMinutes)} / ${hoursText(hoursPerDay * 60)}`);
  let state = todayMinutes >= hoursPerDay * 60 ? 'complete' : 'short';
  if (!isWorkingDay(TODAY)) state = 'weekend';
  await expect(today(page)).toHaveAttribute('data-state', state);
}

/** Uriel's sidebar, as his minutes are now. */
const expectUriel = (page: Page) => expectSidebar(page, missingOf(uriels), uriels[TODAY] ?? 0);

async function chooseTime(page: Page, hoursValue: number) {
  await page.getByRole('radiogroup', { name: 'Horas' }).getByRole('radio', { name: String(hoursValue), exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Minutos' }).getByRole('radio', { name: '0', exact: true }).click();
}

test('[HOR-24] [HOR-25] [HOR-26] the counter, the alert without today and today\'s hours, on every screen', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');

  for (const route of ['/projects', '/requirements', '/time-allocation']) {
    await page.goto(route);
    // today−4 3h, today−3 nothing, today−1 4h (the working ones); today−2 7h 30m is complete and
    // today waits until it ends (DEC-40).
    await expectUriel(page);
  }
  await expect(counter(page)).toHaveAttribute('title', 'Días con horas faltantes');
  const item = sidebar(page).getByRole('list', { name: 'Tiempo' }).getByRole('link', { name: /Carga de horas/ });
  await expect(item.getByTitle('Días con horas faltantes')).toBeVisible();

  // HOR-25: the whole alert opens «Carga de horas» on today.
  await alertLink(page).click();
  await expect(page).toHaveURL(/\/worked-times$/);
  const cards = page.getByRole('radiogroup', { name: 'Elegir día a cargar' }).getByRole('radio');
  await expect(cards).toHaveCount(11);
  await expect(cards.nth(10)).toHaveAttribute('aria-checked', 'true');
  await expect(cards.nth(10)).toContainText('Hoy');
  // DEC-40: the screen's alert (HOR-21) lists today too (a working day with nothing); the sidebar does not.
  const onScreen = missingOf(uriels).length + (isWorkingDay(TODAY) ? 1 : 0);
  await expect(page.getByRole('alert').filter({ hasText: `Te faltan horas en ${onScreen} día` })).toBeVisible();
  await expectUriel(page);

  // From another day of the screen, the alert goes back to today.
  await cards.nth(6).click();
  await expect(cards.nth(6)).toHaveAttribute('aria-checked', 'true');
  await alertLink(page).click();
  await expect(cards.nth(10)).toHaveAttribute('aria-checked', 'true');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-27] [HOR-26] a load, an absence and a delete of one\'s own recalculate the sidebar without reloading', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await page.goto('/worked-times');
  const cards = page.getByRole('radiogroup', { name: 'Elegir día a cargar' }).getByRole('radio');
  await expect(cards.nth(10)).toHaveAttribute('aria-checked', 'true');
  let navigations = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });

  // Today, «horas por día» worked: green, and the counter stays at 3.
  await page.getByRole('combobox', { name: /Proyecto \/ Requisito \/ Tarea/ }).click();
  await page.getByLabel('Buscar en Proyecto / Requisito / Tarea').fill(`Barra lateral ${run}`);
  await page.getByRole('option', { name: new RegExp(`^Proyectos — Barra lateral ${run}`) }).click();
  await chooseTime(page, hoursPerDay);
  await page.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(page.getByText('Horas cargadas exitosamente')).toBeVisible();
  uriels[TODAY] = hoursPerDay * 60;
  await expectUriel(page);

  // An absence completes today−3: it leaves the list (if it is a working day).
  await cards.nth(7).click();
  await page.getByRole('group', { name: 'Modo de asistencia' }).getByRole('button', { name: 'Ausente' }).click();
  await page.getByRole('radiogroup', { name: 'Motivo de ausencia' }).getByRole('radio', { name: 'Médico' }).click();
  await chooseTime(page, hoursPerDay);
  await page.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(page.getByText('Ausencia registrada exitosamente')).toBeVisible();
  uriels[addDays(TODAY, -3)] = hoursPerDay * 60;
  await expectUriel(page);

  // Deleting today's load: back to 0h, red.
  await cards.nth(10).click();
  const entries = page.getByRole('region', { name: 'Cargas del día' });
  await entries.getByRole('listitem').filter({ hasText: `Barra lateral ${run}` }).getByRole('button', { name: 'Borrar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText('Registro eliminado')).toBeVisible();
  uriels[TODAY] = 0;
  await expectUriel(page);

  // Deleting the absence brings today−3 back.
  await cards.nth(7).click();
  await entries.getByRole('listitem').filter({ hasText: 'Ausente → Médico' }).getByRole('button', { name: 'Borrar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText('Ausencia eliminada')).toBeVisible();
  uriels[addDays(TODAY, -3)] = 0;
  await expectUriel(page);
  expect(navigations, 'the page was not reloaded').toBe(0);

  // Opening another screen reads again: a load made elsewhere (here, in the database) shows.
  await seedWorked(uriel, addDays(TODAY, -1), 120);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Proyectos' }).click();
  await expect(page).toHaveURL(/\/projects/);
  await expectUriel(page);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-24] [HOR-27] an administrator sees his own Persona, and a load to another person does not change it', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await page.goto('/worked-times');
  await expect(page.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeVisible();

  // Ana's own state, from the database.
  const own = await minutesByDay(ana, WINDOW[0], TODAY);
  const missing = missingOf(own);
  await expectSidebar(page, missing, own[TODAY] ?? 0);

  // Ana loads «horas por día» to Uriel today: her sidebar does not move.
  const [{ name }] = await query<{ name: string }>("SELECT first_name || ' ' || last_name AS name FROM people WHERE id = $1", [uriel]);
  await page.getByRole('combobox', { name: 'Persona' }).click();
  await page.getByLabel('Buscar en Persona').fill(name);
  await page.getByRole('option', { name, exact: true }).click();
  await page.getByRole('combobox', { name: /Proyecto \/ Requisito \/ Tarea/ }).click();
  await page.getByLabel('Buscar en Proyecto / Requisito / Tarea').fill(`Barra lateral ${run}`);
  await page.getByRole('option', { name: new RegExp(`^Proyectos — Barra lateral ${run}`) }).click();
  await chooseTime(page, hoursPerDay);
  await page.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(page.getByText('Horas cargadas exitosamente')).toBeVisible();
  const [{ count }] = await query<{ count: string }>(
    'SELECT count(*) FROM worked_times WHERE person_id = $1 AND project_id = $2 AND date = $3::date',
    [uriel, projectId, TODAY]
  );
  expect(Number(count)).toBe(1);
  await expectSidebar(page, missing, own[TODAY] ?? 0);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Proyectos' }).click();
  await expectSidebar(page, missing, own[TODAY] ?? 0);
  await query('DELETE FROM worked_times WHERE person_id = $1 AND project_id = $2 AND date = $3::date', [uriel, projectId, TODAY]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-E23] a Persona that must not load hours sees no counter, alert or hours of today, and no error', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await query('UPDATE people SET must_charge_worked_time = false WHERE id = $1', [uriel]);
  try {
    await signIn(page, 'user');
    await page.goto('/projects');
    await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(counter(page)).toHaveCount(0);
    await expect(alertLink(page)).toHaveCount(0);
    await expect(today(page)).toHaveCount(0);
    await expect(sidebar(page).getByRole('link', { name: 'Carga de horas', exact: true })).toBeVisible();
  } finally {
    await query('UPDATE people SET must_charge_worked_time = true WHERE id = $1', [uriel]);
  }
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-E24] a failed read of the hours hides the sidebar\'s hours, the screen works, and the next screen tries again', async ({ page }) => {
  await signIn(page, 'user');
  // The sidebar's read (the gestor's `GET /api/sidebar-hours`) fails while `failing` holds.
  let failing = true;
  let refused = 0;
  await page.route('**/api/sidebar-hours?*', async (route) => {
    if (!failing) return route.continue();
    refused++;
    return route.fulfill({ status: 502, contentType: 'application/json', body: '{"code":"bad_gateway"}' });
  });

  await page.goto('/projects');
  await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible();
  await expect.poll(() => refused).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  await expect(counter(page)).toHaveCount(0);
  await expect(alertLink(page)).toHaveCount(0);
  await expect(today(page)).toHaveCount(0);
  // The rest of the screen works: the projects list and the menu.
  await expect(page.getByRole('table').or(page.getByText('No hay proyectos'))).toBeVisible();
  await sidebar(page).getByRole('link', { name: 'Requisitos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Requisitos' })).toBeVisible();

  // The read answers again: opening another screen shows it.
  failing = false;
  await sidebar(page).getByRole('link', { name: 'Proyectos' }).click();
  await expect(page).toHaveURL(/\/projects/);
  await expectUriel(page);
});

test('[HOR-E24] a read of the hours that does not answer: nothing shown, the screens keep working, and the next screen tries again', async ({ page }) => {
  await signIn(page, 'user');
  // The sidebar's read (the gestor's `GET /api/sidebar-hours`) is held open, unanswered, while `silent` holds.
  let silent = true;
  let held = 0;
  await page.route('**/api/sidebar-hours?*', async (route) => {
    if (!silent) return route.continue();
    held++;
    // Never answered: the browser gives up on it (the next screen aborts it, or its timeout).
  });

  for (const [link, heading] of [
    ['Proyectos', 'Proyectos'],
    ['Requisitos', 'Requisitos'],
    ['Tareas', 'Tareas'],
  ] as const) {
    if (link === 'Proyectos') await page.goto('/projects');
    else await sidebar(page).getByRole('link', { name: link }).click();
    // The screen works while the read hangs. Under the load of the whole suite a navigation can
    // take more than the default 5 s (it failed once that way in requirement 792's verification):
    // the claim is that the screen opens, not how fast.
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
      timeout: 15_000,
    });
    await expect(counter(page)).toHaveCount(0);
    await expect(alertLink(page)).toHaveCount(0);
    await expect(today(page)).toHaveCount(0);
  }
  // Each screen read again instead of waiting on the read before.
  await expect.poll(() => held).toBeGreaterThanOrEqual(3);

  // The read answers again: the next screen shows it.
  silent = false;
  await sidebar(page).getByRole('link', { name: 'Proyectos' }).click();
  await expect(page).toHaveURL(/\/projects/);
  await expectUriel(page);
});
