import { expect, test, type Page, type Route } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 795 · «Adjuntar» in the description of the task forms (TAR-35, TAR-E18): «Nueva
 * tarea» with two blocks (the second added with «Clonar otra tarea»), «Editar tarea» and the
 * in-place edit of the description in the detail upload the file through the usual permit and PUT
 * to the storage, insert its reference, and the save links each task to the files its own
 * description still references. The links are read in the database.
 *
 * Test data: a project and a person named with the run marker, through the api and the database,
 * and files named with it; all removed at the end (#704). The screens as an admin.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const run = `t${Date.now().toString(36)}`;
const personIds: number[] = [];
let projectId = 0;
const PERSON = `Ruth Adjunta ${run}`;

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

const filesOfRun = 'SELECT id FROM files WHERE strpos(file_name, $1) > 0';

/** The names of the files linked to a task, sorted. */
async function linkedFiles(taskId: number): Promise<string[]> {
  const rows = await query<{ file_name: string }>(
    `SELECT f.file_name FROM attachments a JOIN files f ON f.id = a.file_id
      WHERE a.entity_type = 'objective' AND a.entity_id = $1 ORDER BY f.file_name`,
    [taskId]
  );
  return rows.map((row) => row.file_name);
}

async function taskNamed(title: string): Promise<{ id: number; description: string | null }> {
  const [row] = await query<{ id: number; description: string | null }>(
    'SELECT id, description FROM objectives WHERE title = $1',
    [title]
  );
  return row;
}

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  const name = `Tareas 795 ${run}`;
  await api(admin, 'POST', '/projects', {
    name,
    code: `A${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 795',
    initDate: '2026-01-01',
  });
  [{ id: projectId }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [
    name,
  ]);
  const [{ id }] = await query<{ id: number }>(
    `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
     VALUES ('Ruth', $1, true, false, '2026-01-01', now(), now()) RETURNING id`,
    [`Adjunta ${run}`]
  );
  personIds.push(id);
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const fileIds = (await query<{ id: number }>(filesOfRun, [run])).map((file) => file.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), fileIds, personIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query(filesOfRun, [run])).toEqual([]);
});

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const text = (name: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(`Archivo ${name}`, 'utf-8'),
});

/** A task created through the api in the run's project, with a description. */
async function createTask(title: string, description: string): Promise<number> {
  const admin = await tokenOf('admin');
  const task = (await api(admin, 'POST', '/objectives', {
    title,
    state: 'activo',
    area: 'desarrollo',
    priority: 1,
    projectId,
    personIds,
    description,
  })) as { id: number };
  return task.id;
}

/** Holds the PUTs to the storage until `release` is called: the upload stays in progress. */
async function holdUploads(page: Page) {
  const held: Route[] = [];
  let holding = true;
  await page.route(/storage\.localhost/, async (route) => {
    if (holding && route.request().method() === 'PUT') held.push(route);
    else await route.continue();
  });
  return {
    waitHeld: () => expect.poll(() => held.length).toBeGreaterThan(0),
    release: async () => {
      holding = false;
      for (const route of held.splice(0)) await route.continue();
    },
  };
}

test('[TAR-35] [TAR-E18] «Nueva tarea» links each block to the files its own description references', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/new?projectId=${projectId}`);

  const first = `Primera 795 ${run}`;
  await page.getByPlaceholder('Qué hay que hacer, en una línea').fill(first);
  await page.getByRole('combobox', { name: 'Responsables' }).click();
  await page.getByRole('option', { name: PERSON }).click();
  await page.keyboard.press('Escape');
  const description = page.getByRole('textbox', { name: 'Descripción' });
  await description.fill('Ver ');

  // An upload in progress: «Adjuntar» says «Subiendo...» and «Crear tarea» waits (TAR-E18).
  const uploads = await holdUploads(page);
  await page.getByLabel('Adjuntar archivo').setInputFiles(text(`plan-${run}.txt`));
  await uploads.waitHeld();
  await expect(page.getByRole('button', { name: 'Subiendo...' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Crear tarea' })).toBeDisabled();
  await uploads.release();
  await expect(description).toHaveValue(/^Ver \[file:\d+\]$/);
  await expect(page.getByRole('button', { name: 'Crear tarea' })).toBeEnabled();
  const kept = await description.inputValue();

  // A second file whose reference is deleted before saving is not linked.
  await page.getByLabel('Adjuntar archivo').setInputFiles(text(`borrado-${run}.txt`));
  await expect(description).toHaveValue(/^Ver \[file:\d+\]\[file:\d+\]$/);
  await description.fill(kept);

  // The block added with «Clonar otra tarea» brings the description without the references.
  await page.getByRole('button', { name: 'Clonar otra tarea' }).click();
  const second = page.getByRole('region', { name: 'Tarea 2' });
  const secondDescription = second.getByRole('textbox', { name: 'Descripción' });
  await expect(secondDescription).toHaveValue('Ver ');
  const secondTitle = `Segunda 795 ${run}`;
  await second.getByPlaceholder('Qué hay que hacer, en una línea').fill(secondTitle);
  await second.getByLabel('Adjuntar archivo').setInputFiles(text(`segunda-${run}.txt`));
  await expect(secondDescription).toHaveValue(/^Ver \[file:\d+\]$/);
  await page.getByRole('button', { name: 'Crear tareas' }).click();
  await expect(page).toHaveURL(/\/objectives$/);

  const created = await taskNamed(first);
  expect(created.description).toBe(kept);
  expect(await linkedFiles(created.id)).toEqual([`plan-${run}.txt`]);
  expect(await linkedFiles((await taskNamed(secondTitle)).id)).toEqual([`segunda-${run}.txt`]);
  // The file whose reference was deleted exists, uploaded and linked to nothing (ARC-29).
  const [orphan] = await query<{ id: number }>('SELECT id FROM files WHERE file_name = $1', [
    `borrado-${run}.txt`,
  ]);
  expect(orphan).toBeDefined();
  expect(
    await query('SELECT id FROM attachments WHERE file_id = $1', [orphan.id])
  ).toEqual([]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-35] [TAR-E18] «Editar tarea» links the attached file on «Guardar cambios»', async ({
  page,
}) => {
  const taskId = await createTask(`Editar 795 ${run}`, 'Descripción inicial ');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/edit/${taskId}`);

  const description = page.getByRole('textbox', { name: 'Descripción' });
  await expect(description).toHaveValue('Descripción inicial ');
  const uploads = await holdUploads(page);
  await page.getByLabel('Adjuntar archivo').setInputFiles({
    name: `captura-${run}.png`,
    mimeType: 'image/png',
    // A 1x1 PNG.
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    ),
  });
  await uploads.waitHeld();
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  await uploads.release();
  await expect(description).toHaveValue(/^Descripción inicial !\[file:\d+\]$/);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(new RegExp(`/objectives/${taskId}$`));

  await expect.poll(() => linkedFiles(taskId)).toEqual([`captura-${run}.png`]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-35] [TAR-E18] the in-place edit of the description attaches, and «Cancelar» links nothing', async ({
  page,
}) => {
  const taskId = await createTask(`Detalle 795 ${run}`, 'Texto del detalle');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/${taskId}`);
  const card = page.getByRole('region', { name: 'Descripción de la tarea' });

  // Attached and cancelled: nothing is linked.
  await card.getByRole('button', { name: 'Editar' }).click();
  await card.getByLabel('Adjuntar archivo').setInputFiles(text(`cancelado-${run}.txt`));
  await expect(card.getByRole('textbox', { name: 'Descripción' })).toHaveValue(
    /^Texto del detalle\[file:\d+\]$/
  );
  await card.getByRole('button', { name: 'Cancelar' }).click();

  await card.getByRole('button', { name: 'Editar' }).click();
  const uploads = await holdUploads(page);
  await card.getByLabel('Adjuntar archivo').setInputFiles(text(`detalle-${run}.txt`));
  await uploads.waitHeld();
  await expect(card.getByRole('button', { name: 'Subiendo...' })).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await uploads.release();
  await expect(card.getByRole('textbox', { name: 'Descripción' })).toHaveValue(
    /^Texto del detalle\[file:\d+\]$/
  );
  await card.getByRole('button', { name: 'Guardar' }).click();

  await expect.poll(() => linkedFiles(taskId)).toEqual([`detalle-${run}.txt`]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-35] an upload the storage refuses shows its error under the description (ARC-28)', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/new?projectId=${projectId}`);
  await page.route(/storage\.localhost/, (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 403 }) : route.continue()
  );

  await page.getByLabel('Adjuntar archivo').setInputFiles(text(`vencido-${run}.txt`));

  await expect(
    page.getByRole('alert').filter({ hasText: 'La URL de subida venció' })
  ).toHaveText('La URL de subida venció. Volvé a intentarlo.');
  await expect(page.getByRole('textbox', { name: 'Descripción' })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Adjuntar' })).toBeEnabled();
  // The browser logs the refused PUT; it is the answer this test asks for.
  expect(errors.filter((error) => !/403/.test(error))).toEqual([]);
});
