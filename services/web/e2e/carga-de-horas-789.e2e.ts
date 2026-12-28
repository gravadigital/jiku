import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { addDays, dayIn, weekdayOf } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 789 · the load rules of the redesign in «Carga de horas», signed in as Uriel Usuario
 * (`user`): the 11 days of the load window with «Hoy» chosen (HOR-08), the state of each day
 * (HOR-09) and the alert of the short working days (HOR-21) for the seeded loads, a load with a
 * note (HOR-12, HOR-23, HOR-13), its edit (HOR-22) — saved, failed over the daily cap and
 * cancelled — and an absence with a note and its edit (AUS-12, AUS-11).
 *
 * Test data: a project and a requirement with the run marker (the worked times hang from the
 * project and go with it), Uriel's Persona when the database has none (removed at the end), and
 * the absences the run records (removed by id in the after hook). The seeded loads, relative to
 * the team's today: today−7 8h, today−4 3h, today−2 7h 30m, today−1 4h.
 *
 * Screenshots: `reports/screenshots/789/web-worked-times-789-{1440,1200}.png` (not named after
 * the screen, so `jflow.py visual-pairs` keeps pairing only the 789-AC-01 capture).
 */
test.describe.configure({ mode: 'serial' });

const run = Date.now().toString(36);
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const SHOTS = path.resolve(process.cwd(), '../../reports/screenshots/789');
const URIEL_USER_ID = '300000000000000002';
const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SHORT_DAY_NAMES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

const PROJECT_NAME = `Carga 789 ${run}`;
const REQUIREMENT_TITLE = `Revisar el diseño ${run}`;
const NOTE = `Revisé el diseño ${run}`;
const EDITED_NOTE = `Ajusté los colores ${run}`;
const ABSENCE_NOTE = `Turno médico ${run}`;
const EDITED_ABSENCE_NOTE = `Turno médico y estudios ${run}`;

const today = dayIn(new Date(), TEAM_TZ);
const SEEDED: Record<string, number> = {
  [addDays(today, -7)]: 480,
  [addDays(today, -4)]: 180,
  [addDays(today, -2)]: 450,
  [addDays(today, -1)]: 240,
};

let admin = '';
let uriel = 0;
let projectId = 0;
let hoursPerDay = 6;
const createdPersonIds: number[] = [];
let absenceIdsBefore: number[] = [];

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

/** «2h 30m», «6h»: as the screen says hours. */
function hours(minutes: number): string {
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 60)}h ${rest}m`;
}

const isWorkingDay = (day: string) => weekdayOf(day) !== 0 && weekdayOf(day) !== 6;
const shortLabel = (day: string) => `${SHORT_DAY_NAMES[weekdayOf(day)]} ${Number(day.slice(8, 10))}`;
const windowDays = () => Array.from({ length: 11 }, (_, i) => addDays(today, i - 10));

test.beforeAll(async () => {
  admin = await tokenOf('admin');
  absenceIdsBefore = await absenceIds();
  hoursPerDay = (await api<{ hoursPerDay: number }>(admin, 'GET', '/settings/hours-per-day')).hoursPerDay;

  const existing = await query<{ id: number }>(
    'SELECT id FROM people WHERE user_id = $1 ORDER BY id LIMIT 1',
    [URIEL_USER_ID]
  );
  if (existing[0]) {
    uriel = existing[0].id;
  } else {
    const [person] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
       VALUES ('Uriel', $1, true, true, '2026-01-01', now(), now(), $2) RETURNING id`,
      [`Usuario ${run}`, URIEL_USER_ID]
    );
    uriel = person.id;
    createdPersonIds.push(uriel);
  }

  // The states and the alert below are those of the seeded loads only.
  const window = windowDays();
  const [{ count }] = await query<{ count: string }>(
    `SELECT (SELECT count(*) FROM worked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3)
          + (SELECT count(*) FROM unworked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3) AS count`,
    [uriel, window[0], window[10]]
  );
  expect(Number(count), 'Uriel Usuario has loads of his own in the window: clean them before running').toBe(0);

  await api(admin, 'POST', '/projects', {
    name: PROJECT_NAME,
    code: `C${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 789',
    initDate: '2026-01-01',
  });
  [{ id: projectId }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [PROJECT_NAME]);
  await api(admin, 'POST', '/requirements', {
    title: REQUIREMENT_TITLE,
    projectId,
    state: 'desarrollo',
    priority: 'media',
    type: 'funcionalidad',
    description: 'e2e requirement 789',
    responsiblePersonIds: [uriel],
  });
  for (const [date, minutes] of Object.entries(SEEDED)) {
    await api(admin, 'POST', '/worked-times', { personId: uriel, date, minutes, projectId });
  }
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const created = (await absenceIds()).filter((id) => !absenceIdsBefore.includes(id));
  if (created.length > 0) await query('DELETE FROM unworked_times WHERE id = ANY($1::int[])', [created]);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds: createdPersonIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect((await absenceIds()).filter((id) => !absenceIdsBefore.includes(id))).toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

async function openScreen(page: Page) {
  await signIn(page);
  await page.goto('/worked-times');
  await expect(page.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeVisible();
}

const loads = (page: Page) => page.getByRole('region', { name: 'Cargas del día' });
const form = (page: Page) => page.getByRole('region', { name: /^(Nueva carga|Editar carga)$/ });
const noteField = (page: Page) => page.getByLabel('Nota · opcional');
const row = (page: Page, text: string): Locator => loads(page).getByRole('listitem').filter({ hasText: text });

async function chooseDestination(page: Page, search: string, option: RegExp) {
  await page.getByRole('combobox', { name: /Proyecto \/ Requisito \/ Tarea/ }).click();
  await page.getByLabel('Buscar en Proyecto / Requisito / Tarea').fill(search);
  await page.getByRole('option', { name: option }).click();
}

async function chooseTime(page: Page, hoursValue: number, minutes: number) {
  const hoursGroup = page.getByRole('radiogroup', { name: 'Horas' });
  if (hoursValue <= hoursPerDay) {
    await hoursGroup.getByRole('radio', { name: String(hoursValue), exact: true }).click();
  } else {
    await hoursGroup.getByRole('radio', { name: 'Otro' }).click();
    for (let h = hoursPerDay + 1; h < hoursValue; h++) {
      await page.getByRole('button', { name: 'Una hora más' }).click();
    }
  }
  await page
    .getByRole('radiogroup', { name: 'Minutos' })
    .getByRole('radio', { name: String(minutes), exact: true })
    .click();
}

test('[HOR-08] [HOR-09] [HOR-21] the 11 days of the window with «Hoy» chosen, their states and the alert', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await openScreen(page);

  await expect(page.getByText(`Podés cargar hasta 10 días hacia atrás · mínimo ${hoursPerDay} h por día hábil`)).toBeVisible();

  const minimum = hoursPerDay * 60;
  const cards = page.getByRole('radiogroup', { name: 'Elegir día a cargar' }).getByRole('radio');
  await expect(cards).toHaveCount(11);
  const days = windowDays();
  const short: string[] = [];
  for (const [i, day] of days.entries()) {
    const card = cards.nth(i);
    const minutes = SEEDED[day] ?? 0;
    await expect(card).toContainText(`${DAY_NAMES[weekdayOf(day)]} ${Number(day.slice(8, 10))}`);
    await expect(card).toContainText(hours(minutes));
    if (!isWorkingDay(day)) {
      await expect(card).toContainText('No laborable');
    } else if (minutes >= minimum) {
      await expect(card).toContainText('Completo');
    } else {
      await expect(card).toContainText(`Faltan ${hours(minimum - minutes)}`);
      short.push(`${shortLabel(day)} (faltan ${hours(minimum - minutes)})`);
    }
  }
  await expect(cards.nth(10)).toContainText('Hoy');
  await expect(cards.nth(10)).toHaveAttribute('aria-checked', 'true');

  // HOR-21: the alert above the form, oldest first.
  const alert = page.getByRole('alert').filter({ hasText: 'Te faltan horas en' });
  if (short.length === 0) {
    await expect(alert).toHaveCount(0);
  } else {
    const count = short.length === 1 ? '1 día' : `${short.length} días`;
    await expect(alert).toHaveText(
      `Te faltan horas en ${count}: ${short.join(', ')}. Cada día hábil necesita al menos ${hoursPerDay} h.`
    );
  }

  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-1200.png'), fullPage: true });

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-12] [HOR-23] [HOR-13] a load with a note shows in «Cargas del día» with its note', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await openScreen(page);

  const load = page.getByRole('button', { name: 'Cargar', exact: true });
  await expect(load).toBeDisabled();
  await chooseDestination(page, PROJECT_NAME, new RegExp(`^Proyectos — ${PROJECT_NAME}`));
  await chooseTime(page, 2, 30);
  await expect(form(page).getByText('2h 30m', { exact: true })).toBeVisible();
  await noteField(page).fill(`  ${NOTE}  `);
  await load.click();
  await expect(page.getByText('Horas cargadas exitosamente')).toBeVisible();

  const entry = row(page, NOTE);
  await expect(entry).toContainText(`Presente → ${PROJECT_NAME}`);
  await expect(entry).toContainText('2h 30m');
  await expect(entry.getByRole('button', { name: 'Editar' })).toBeVisible();
  await expect(entry.getByRole('button', { name: 'Borrar' })).toBeVisible();
  await expect(loads(page)).toContainText(`2h 30m / ${hoursPerDay}h`);
  const [{ note }] = await query<{ note: string }>(
    'SELECT note FROM worked_times WHERE project_id = $1 AND date = $2',
    [projectId, today]
  );
  expect(note).toBe(NOTE);
  if (isWorkingDay(today) && hoursPerDay * 60 > 150) {
    await expect(loads(page)).toContainText(
      `Faltan ${hours(hoursPerDay * 60 - 150)} para llegar a las ${hoursPerDay} h de este día`
    );
  }
  // The day's list with records, their notes, «Editar» / «Borrar», the total bar and the foot.
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-list-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-list-1200.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-22] «Editar» changes the destination, the time and the note: «Carga actualizada»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await openScreen(page);

  await row(page, NOTE).getByRole('button', { name: 'Editar' }).click();
  await expect(form(page).getByRole('heading', { name: `Editar carga del ${shortLabel(today)}` })).toBeVisible();
  await expect(noteField(page)).toHaveValue(NOTE);
  await expect(page.getByRole('radiogroup', { name: 'Horas' }).getByRole('radio', { name: '2', exact: true })).toHaveAttribute('aria-checked', 'true');
  // The mode is not edited (DEC-37).
  await expect(page.getByRole('group', { name: 'Modo de asistencia' }).getByRole('button', { name: 'Ausente' })).toBeDisabled();
  // The form in edit mode: its title, «Guardar cambios», «Cancelar» and the locked mode.
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-edit-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-edit-1200.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await chooseDestination(page, REQUIREMENT_TITLE, new RegExp(`^Requisitos — ${REQUIREMENT_TITLE}`));
  await chooseTime(page, 3, 0);
  await noteField(page).fill(EDITED_NOTE);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Carga actualizada')).toBeVisible();

  // Back to a new load; the record shows its new destination, time and note.
  await expect(form(page).getByRole('heading', { name: `Cargar en el ${shortLabel(today)}` })).toBeVisible();
  const entry = row(page, EDITED_NOTE);
  await expect(entry).toContainText(`Presente → ${PROJECT_NAME} → ${REQUIREMENT_TITLE}`);
  await expect(entry).toContainText('3h');
  await expect(row(page, NOTE)).toHaveCount(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-22] a failed edit says the message received and stays in edit mode; «Cancelar» leaves it', async ({ page }) => {
  // 20 h more on today: the 3h record edited to 5h would make 25h, over the 24h cap (HOR-04).
  await api(admin, 'POST', '/worked-times', { personId: uriel, date: today, minutes: 1200, projectId });
  const [{ id: bigLoad }] = await query<{ id: number }>(
    'SELECT id FROM worked_times WHERE project_id = $1 AND date = $2 AND minutes = 1200',
    [projectId, today]
  );
  try {
    await openScreen(page);
    await row(page, EDITED_NOTE).getByRole('button', { name: 'Editar' }).click();
    await chooseTime(page, 5, 0);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(
      page.getByText('Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: 240')
    ).toBeVisible();
    const heading = form(page).getByRole('heading', { name: `Editar carga del ${shortLabel(today)}` });
    await expect(heading).toBeVisible();
    await expect(noteField(page)).toHaveValue(EDITED_NOTE);

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(form(page).getByRole('heading', { name: `Cargar en el ${shortLabel(today)}` })).toBeVisible();
    await expect(noteField(page)).toHaveValue('');
    await expect(row(page, EDITED_NOTE)).toContainText('3h');
  } finally {
    await api(admin, 'DELETE', `/worked-times/${bigLoad}`);
  }
});

test('[AUS-12] [AUS-11] an absence with a note, edited: «Ausencia actualizada»', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await openScreen(page);

  const mode = page.getByRole('group', { name: 'Modo de asistencia' });
  await mode.getByRole('button', { name: 'Ausente' }).click();
  const reasons = page.getByRole('radiogroup', { name: 'Motivo de ausencia' });
  await expect(reasons.getByRole('radio')).toHaveCount(9);
  await reasons.getByRole('radio', { name: 'Médico' }).click();
  await chooseTime(page, 1, 0);
  await noteField(page).fill(ABSENCE_NOTE);
  // «Ausente» with the nine reasons and a note.
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-absent-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.screenshot({ path: path.join(SHOTS, 'web-worked-times-789-absent-1200.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(page.getByText('Ausencia registrada exitosamente')).toBeVisible();

  const absence = row(page, ABSENCE_NOTE);
  await expect(absence).toContainText('Ausente → Médico');
  await expect(absence).toContainText('1h');

  await absence.getByRole('button', { name: 'Editar' }).click();
  await expect(form(page).getByRole('heading', { name: `Editar carga del ${shortLabel(today)}` })).toBeVisible();
  await expect(mode.getByRole('button', { name: 'Ausente' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mode.getByRole('button', { name: 'Presente' })).toBeDisabled();
  await expect(reasons.getByRole('radio', { name: 'Médico' })).toHaveAttribute('aria-checked', 'true');
  await expect(noteField(page)).toHaveValue(ABSENCE_NOTE);

  // Reason, time and note change.
  await reasons.getByRole('radio', { name: 'Estudio' }).click();
  await chooseTime(page, 1, 30);
  await noteField(page).fill(EDITED_ABSENCE_NOTE);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Ausencia actualizada')).toBeVisible();

  const edited = row(page, EDITED_ABSENCE_NOTE);
  await expect(edited).toContainText('Ausente → Estudio');
  await expect(edited).toContainText('1h 30m');
  await expect(mode.getByRole('button', { name: 'Presente' })).toHaveAttribute('aria-pressed', 'true');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-22] [AUS-11] an admin chooses the person and edits that person\'s load and absence', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  const [{ name }] = await query<{ name: string }>(
    "SELECT first_name || ' ' || last_name AS name FROM people WHERE id = $1",
    [uriel]
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
  await page.goto('/worked-times');
  await expect(page.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Persona' }).click();
  await page.getByLabel('Buscar en Persona').fill(name);
  await page.getByRole('option', { name, exact: true }).click();

  const ADMIN_NOTE = `Corregido por admin ${run}`;
  await row(page, EDITED_NOTE).getByRole('button', { name: 'Editar' }).click();
  await expect(noteField(page)).toHaveValue(EDITED_NOTE);
  await chooseTime(page, 2, 30);
  await noteField(page).fill(ADMIN_NOTE);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Carga actualizada')).toBeVisible();
  await expect(row(page, ADMIN_NOTE)).toContainText('2h 30m');

  const ADMIN_ABSENCE_NOTE = `Ausencia corregida por admin ${run}`;
  await row(page, EDITED_ABSENCE_NOTE).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('radiogroup', { name: 'Motivo de ausencia' }).getByRole('radio', { name: 'Médico' }).click();
  await noteField(page).fill(ADMIN_ABSENCE_NOTE);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Ausencia actualizada')).toBeVisible();
  await expect(row(page, ADMIN_ABSENCE_NOTE)).toContainText('Ausente → Médico');

  // Stored on Uriel's records, not the admin's.
  const [{ count }] = await query<{ count: string }>(
    `SELECT (SELECT count(*) FROM worked_times WHERE person_id = $1 AND note = $2)
          + (SELECT count(*) FROM unworked_times WHERE person_id = $1 AND note = $3) AS count`,
    [uriel, ADMIN_NOTE, ADMIN_ABSENCE_NOTE]
  );
  expect(Number(count)).toBe(2);

  expect(errors, errors.join('\n')).toEqual([]);
});
