import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 134 · the task screens of the redesign: the detail changes the state from its chip
 * and with «Pasar a …» (TAR-33), edits the description in place, takes files in «Adjuntos»
 * (ARC-34, TAR-27), and «Tareas por proyecto» and «Tareas por responsable» are gone (134-AC-02).
 *
 * Test data: the project and the task through the api, as an admin; the screens as an admin too.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project and file this file creates carries the run in its name: the cleanup finds them by it.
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

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const fileIds = (await query<{ id: number }>(filesOfRun, [run])).map((file) => file.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), fileIds });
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

/** A project and a task in it, through the api; the task is «Activa». */
async function createTask(suffix: string): Promise<{ id: number; title: string }> {
  const admin = await tokenOf('admin');
  const projectName = `Tareas 134 ${suffix} ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `K${suffix}${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 134',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const title = `Tarea 134 ${suffix} ${run}`;
  const task = (await api(admin, 'POST', '/objectives', {
    title,
    state: 'activo',
    area: 'desarrollo',
    priority: 1,
    projectId: project.id,
    personIds: [],
    description: 'Descripción inicial',
  })) as { id: number };
  return { id: task.id, title };
}

async function taskRow(id: number) {
  const [row] = await query<{ state: string; description: string | null }>(
    'SELECT state, description FROM objectives WHERE id = $1',
    [id]
  );
  return row;
}

test('[TAR-33] the state changes from its chip and with «Pasar a …»', async ({ page }) => {
  const task = await createTask('E');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/${task.id}`);
  await expect(page.getByRole('heading', { level: 1, name: task.title })).toBeVisible();

  await page.getByRole('button', { name: 'Estado: Activa' }).click();
  await page.getByRole('menuitemradio', { name: 'Backlog' }).click();
  await expect(page.getByRole('button', { name: 'Estado: Backlog' })).toBeVisible();
  await expect.poll(async () => (await taskRow(task.id)).state).toBe('backlog');

  await page.getByRole('button', { name: 'Pasar a Activa' }).click();
  await expect(page.getByRole('button', { name: 'Estado: Activa' })).toBeVisible();
  await page.getByRole('button', { name: 'Pasar a En revisión' }).click();
  await expect(page.getByRole('button', { name: 'Estado: En revisión' })).toBeVisible();
  await expect.poll(async () => (await taskRow(task.id)).state).toBe('en_revision');
  // The rest of the task travels with every change (TAR-08): the description is still there.
  expect((await taskRow(task.id)).description).toBe('Descripción inicial');

  await page.getByRole('button', { name: 'Pasar a Finalizada' }).click();
  await expect(page.getByRole('button', { name: 'Estado: Finalizada' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pasar a / })).toHaveCount(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[TAR-33] the description is edited in place', async ({ page }) => {
  const task = await createTask('D');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/${task.id}`);

  const card = page.getByRole('region', { name: 'Descripción de la tarea' });
  await expect(card).toContainText('Descripción inicial');
  await card.getByRole('button', { name: 'Editar' }).click();
  await card.getByRole('textbox', { name: 'Descripción' }).fill(`Descripción nueva ${run}`);
  await card.getByRole('button', { name: 'Guardar' }).click();

  await expect(card).toContainText(`Descripción nueva ${run}`);
  await expect
    .poll(async () => (await taskRow(task.id)).description)
    .toBe(`Descripción nueva ${run}`);
  expect((await taskRow(task.id)).state).toBe('activo');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ARC-34] [TAR-27] a file is attached to the task from «Adjuntos»', async ({ page }) => {
  const task = await createTask('A');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives/${task.id}`);

  const panel = page.getByRole('region', { name: 'Adjuntos' });
  const fileName = `nota-${run}.txt`;
  await panel
    .getByLabel('Elegir archivos para adjuntar')
    .setInputFiles({
      name: fileName,
      mimeType: 'text/plain',
      buffer: Buffer.from('Hola 134', 'utf-8'),
    });

  await expect(panel.getByText(fileName)).toBeVisible();
  await expect
    .poll(async () =>
      query<{ id: number }>(
        `SELECT a.id FROM attachments a JOIN files f ON f.id = a.file_id
          WHERE a.entity_type = 'objective' AND a.entity_id = $1 AND f.file_name = $2`,
        [task.id, fileName]
      )
    )
    .toHaveLength(1);

  expect(errors, errors.join('\n')).toEqual([]);
});

for (const path of ['/objectives/by-project', '/objectives/by-responsible']) {
  test(`[134-AC-02] ${path} is gone`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    await expect(page.getByText('No encontramos esta página')).toBeVisible();
  });
}
