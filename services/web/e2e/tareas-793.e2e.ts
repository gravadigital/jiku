import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { dayIn } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 793 · The task start date, «Responsable» and «Equipo», and «Clonar otra tarea»:
 * «Nueva tarea» creates one task in Backlog with «Inicio» on the team's current day (TAR-06,
 * TAR-37), says when the estimated finish date is before the start (TAR-E19), and fills the form
 * from an existing task (TAR-38, without the file references, TAR-35); the detail shows the leader
 * as «Responsable» and the others as «Equipo», each changed from its row, and changes «Inicio»
 * (TAR-33, TAR-36). What the screen saves is read in the database.
 *
 * Test data: a project and three people named with the run marker, through the api and the
 * database; all removed at the end (#704). The screens as an admin.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const run = `t${Date.now().toString(36)}`;
const START_AFTER_FINISH = 'La fecha estimada de finalización no puede ser anterior al inicio';
let projectId = 0;
let projectName = '';
const people: Record<'leader' | 'member' | 'other', { id: number; name: string }> = {
  leader: { id: 0, name: `Lía Líder ${run}` },
  member: { id: 0, name: `Pablo Equipo ${run}` },
  other: { id: 0, name: `Sara Otra ${run}` },
};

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

async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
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

interface TaskRow {
  id: number;
  state: string;
  area: string;
  priority: number;
  visibility_level: string;
  description: string | null;
  start_date: string | null;
  estimated_finish_date: string | null;
  project_id: number;
}

async function taskNamed(title: string): Promise<TaskRow | undefined> {
  const [row] = await query<TaskRow>(
    `SELECT id, state, area, priority, visibility_level, description, start_date,
            estimated_finish_date, project_id
       FROM objectives WHERE title = $1`,
    [title]
  );
  return row;
}

async function startOf(taskId: number): Promise<string | null> {
  const [row] = await query<{ start_date: string | null }>(
    'SELECT start_date FROM objectives WHERE id = $1',
    [taskId]
  );
  return row.start_date;
}

/** The responsables of a task, the leader first. */
async function responsables(taskId: number): Promise<number[]> {
  const rows = await query<{ person_id: number }>(
    `SELECT person_id FROM people_objectives WHERE objective_id = $1
      ORDER BY is_leader DESC, person_id`,
    [taskId]
  );
  return rows.map((row) => row.person_id);
}

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  projectName = `Tareas 793 ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `C${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 793',
    initDate: '2026-01-01',
  });
  [{ id: projectId }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [
    projectName,
  ]);
  for (const person of Object.values(people)) {
    const [first, ...last] = person.name.split(' ');
    const [{ id }] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, $2, true, false, '2026-01-01', now(), now()) RETURNING id`,
      [first, last.join(' ')]
    );
    person.id = id;
  }
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    personIds: Object.values(people).map((person) => person.id),
  });
  expect(await projectsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/** A task created through the api in the run's project. */
async function createTask(title: string, extra: object = {}): Promise<number> {
  const admin = await tokenOf('admin');
  const task = (await api(admin, 'POST', '/objectives', {
    title,
    state: 'activo',
    area: 'desarrollo',
    priority: 1,
    projectId,
    personIds: [people.leader.id],
    ...extra,
  })) as { id: number };
  return task.id;
}

async function chooseResponsable(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Responsables' }).click();
  await page.getByRole('option', { name }).click();
  await page.keyboard.press('Escape');
}

test('[TAR-06] [TAR-37] «Nueva tarea» creates one task in Backlog, starting on the team day', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/new?projectId=${projectId}`);

  await expect(page.getByText('Se crea en estado Backlog.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Estado' })).toHaveCount(0);
  const today = dayIn(new Date(), TEAM_TZ);
  await expect(page.getByLabel('Inicio', { exact: true })).toHaveValue(today);
  await expect(page.getByRole('button', { name: 'Quitar' })).toHaveCount(0);

  const title = `Nueva 793 ${run}`;
  await page.getByPlaceholder('Qué hay que hacer, en una línea').fill(title);
  await chooseResponsable(page, people.leader.name);
  await page.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page).toHaveURL(/\/objectives$/);

  const created = await taskNamed(title);
  expect(created).toMatchObject({ state: 'backlog', start_date: today });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-E19] an estimated finish date before «Inicio» is said in the form and nothing is created', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/objectives/new?projectId=${projectId}`);

  const title = `Fechas 793 ${run}`;
  await page.getByPlaceholder('Qué hay que hacer, en una línea').fill(title);
  await chooseResponsable(page, people.leader.name);
  await page.getByLabel('Inicio', { exact: true }).fill('2026-03-20');
  await page.getByLabel('Finalización estimada', { exact: true }).fill('2026-03-10');
  await expect(page.getByText(START_AFTER_FINISH)).toBeVisible();
  await page.getByRole('button', { name: 'Crear tarea' }).click();

  await expect(page.getByText('* Campos incompletos')).toBeVisible();
  await expect(page).toHaveURL(/\/objectives\/new/);
  expect(await taskNamed(title)).toBeUndefined();
});

test('[TAR-38] [TAR-35] «Clonar otra tarea» fills the form from a task, without its file references', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  const source = `Origen 793 ${run}`;
  await createTask(source, {
    state: 'finalizado',
    area: 'diseño',
    priority: 3,
    visibilityLevel: 'public',
    personIds: [people.leader.id, people.member.id],
    description: 'Ver el boceto [file:1] y la captura ![file:2]',
    startDate: '2026-01-05',
    estimatedFinishDate: '2026-01-20',
  });
  await signIn(page);
  await page.goto('/objectives/new');

  await page.getByRole('button', { name: 'Clonar otra tarea' }).click();
  await page.getByRole('textbox', { name: 'Buscar tarea' }).fill(source);
  const option = page.getByRole('menuitem', { name: new RegExp(source) });
  await expect(option).toContainText(projectName);
  await option.click();

  const title = page.getByPlaceholder('Qué hay que hacer, en una línea');
  await expect(title).toHaveValue(source);
  await expect(page.getByRole('textbox', { name: 'Descripción' })).toHaveValue(
    'Ver el boceto  y la captura '
  );
  const today = dayIn(new Date(), TEAM_TZ);
  await expect(page.getByLabel('Inicio', { exact: true })).toHaveValue(today);
  await expect(page.getByLabel('Finalización estimada', { exact: true })).toHaveValue('');

  const copy = `Copia 793 ${run}`;
  await title.fill(copy);
  await page.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page).toHaveURL(/\/objectives$/);

  const created = await taskNamed(copy);
  expect(created).toMatchObject({
    state: 'backlog',
    area: 'diseño',
    priority: 3,
    visibility_level: 'public',
    description: 'Ver el boceto  y la captura ',
    start_date: today,
    estimated_finish_date: null,
    project_id: projectId,
  });
  expect(await responsables(created!.id)).toEqual([people.leader.id, people.member.id]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-33] [TAR-36] the detail changes «Responsable», «Equipo» and «Inicio» from their rows', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  const taskId = await createTask(`Detalle 793 ${run}`, {
    personIds: [people.leader.id, people.member.id],
    startDate: '2026-02-01',
    estimatedFinishDate: '2026-02-20',
  });
  await signIn(page);
  await page.goto(`/objectives/${taskId}`);
  const details = page.getByRole('region', { name: 'Detalles' });

  await expect(details.getByRole('button', { name: 'Cambiar responsable' })).toContainText(
    people.leader.name
  );
  const team = details.getByRole('button', { name: 'Cambiar equipo' });
  await expect(team).toContainText(people.member.name);
  await expect(details.getByRole('term').filter({ hasText: 'Creación' })).toHaveCount(0);

  // Another «Responsable» goes first and the previous one leaves the task (TAR-36).
  await details.getByRole('button', { name: 'Cambiar responsable' }).click();
  await page.getByRole('menuitemradio', { name: people.other.name }).click();
  await expect.poll(() => responsables(taskId)).toEqual([people.other.id, people.member.id]);
  await expect(details.getByRole('button', { name: 'Cambiar responsable' })).toContainText(
    people.other.name
  );

  // «Equipo» takes the member out: only the responsable is left.
  await team.click();
  await page.getByRole('menuitemcheckbox', { name: people.member.name }).click();
  await expect.poll(() => responsables(taskId)).toEqual([people.other.id]);
  await page.keyboard.press('Escape');
  await expect(team).toContainText('Solo el responsable');

  // «Inicio» after the estimated finish date is said and not saved (TAR-E19); a valid one is.
  await details.getByRole('button', { name: 'Cambiar inicio' }).click();
  const panel = page.getByRole('dialog', { name: 'Inicio' });
  const start = panel.getByLabel('Inicio', { exact: true });
  await start.fill('2026-02-25');
  // On «Finalización estimada», shown in the open panel: visible, not behind it.
  await expect(panel.getByRole('alert')).toHaveText(START_AFTER_FINISH);
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(panel.getByText('Finalización estimada')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await start.fill('2026-02-10');
  await panel.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(() => startOf(taskId)).toBe('2026-02-10');
  await expect(details.getByRole('button', { name: 'Cambiar inicio' })).toContainText('10/02/2026');

  expect(errors, errors.join('\n')).toEqual([]);
});
