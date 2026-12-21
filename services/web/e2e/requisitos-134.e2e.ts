import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 134 · the requirement screens of the redesign: the detail changes its state from
 * the «Estado» chip and with «Pasar a …» (REQ-15), edits its texts in tabs and its estimated close
 * in «Detalles» (REQ-15), its properties and tags (REQ-18), takes files in «Adjuntos» (ARC-34) that
 * the edit keeps (REQ-32); «Requisitos» filters by a client (REQ-25); the report is gone (REQ-30).
 *
 * Test data through the api, as an admin; the screens as an admin too.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every client, project and file this file creates carries the run in its name: the cleanup
// finds them by it.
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
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
    fileIds,
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
  expect(await query(filesOfRun, [run])).toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/**
 * #709 · Right after a navigation the page can hold two copies of the screen for a moment (the
 * server one, hidden, and the browser one). Wait until only the visible one is left.
 */
async function settled(locator: Locator): Promise<Locator> {
  await expect(locator.filter({ visible: true })).toHaveCount(1);
  await expect(locator).toHaveCount(1);
  return locator;
}

/** A project (of a client, when given) and a requirement in it, through the api. */
async function createRequirement(
  suffix: string,
  extra: Record<string, unknown> = {},
  clientId?: number
): Promise<{ id: number; title: string; projectId: number }> {
  const admin = await tokenOf('admin');
  const projectName = `Requisitos 134 ${suffix} ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `R${suffix}${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 134',
    initDate: '2026-01-01',
    ...(clientId ? { clientId } : {}),
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const title = `Requisito 134 ${suffix} ${run}`;
  const requirement = (await api(admin, 'POST', '/requirements', {
    title,
    description: 'Contexto inicial',
    projectId: project.id,
    type: 'funcionalidad',
    ...extra,
  })) as { id: number };
  return { id: requirement.id, title, projectId: project.id };
}

async function requirementRow(id: number) {
  const [row] = await query<{
    state: string;
    priority: string;
    scope: string | null;
    estimated_finish_date: string | null;
  }>(
    `SELECT state, priority, scope, to_char(estimated_finish_date, 'YYYY-MM-DD') AS estimated_finish_date
       FROM requirements WHERE id = $1`,
    [id]
  );
  return row;
}

async function linkedFiles(id: number): Promise<string[]> {
  const rows = await query<{ file_name: string }>(
    `SELECT f.file_name FROM attachments a JOIN files f ON f.id = a.file_id
      WHERE a.entity_type = 'requirement' AND a.entity_id = $1
      ORDER BY f.file_name`,
    [id]
  );
  return rows.map((row) => row.file_name);
}

test('[REQ-15] [REQ-18] the state changes from its chip and with «Pasar a …», and the priority from its chip', async ({ page }) => {
  const requirement = await createRequirement('E');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirement.id}`);
  await expect(await settled(page.getByRole('heading', { level: 1, name: requirement.title }))).toBeVisible();

  await page.getByRole('button', { name: 'Pasar a Planificación' }).click();
  await expect(page.getByRole('button', { name: 'Estado: Planificación' })).toBeVisible();
  await expect.poll(async () => (await requirementRow(requirement.id)).state).toBe('planificacion');

  await page.getByRole('button', { name: 'Estado: Planificación' }).click();
  await page.getByRole('menuitemradio', { name: 'Desarrollo' }).click();
  await expect.poll(async () => (await requirementRow(requirement.id)).state).toBe('desarrollo');
  await page.getByRole('button', { name: 'Pasar a Revisión' }).click();
  await expect(page.getByRole('button', { name: 'Estado: Revisión' })).toBeVisible();
  // From «Revisión» there is no next step: it is resolved from «…».
  await expect(page.getByRole('button', { name: /^Pasar a / })).toHaveCount(0);

  await page.getByRole('button', { name: /^Prioridad: / }).click();
  await page.getByRole('menuitemradio', { name: 'Urgente' }).click();
  await expect.poll(async () => (await requirementRow(requirement.id)).priority).toBe('urgente');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[REQ-15] a text is completed in its tab and the estimated close is set in «Detalles»', async ({ page }) => {
  const requirement = await createRequirement('T');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirement.id}`);

  const texts = await settled(page.getByRole('region', { name: 'Textos del requisito' }));
  await texts.getByRole('tab', { name: /Alcance/ }).click();
  await texts.getByRole('button', { name: 'Completar' }).click();
  await texts.getByRole('textbox', { name: 'Alcance' }).fill(`Alcance ${run}`);
  await texts.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(async () => (await requirementRow(requirement.id)).scope).toBe(`Alcance ${run}`);

  await page.getByRole('button', { name: 'Cambiar cierre estimado' }).click();
  await page.getByRole('textbox', { name: 'Cierre estimado' }).fill('2027-03-15');
  await page.getByRole('dialog', { name: 'Cierre estimado' }).getByRole('button', { name: 'Guardar' }).click();
  await expect
    .poll(async () => (await requirementRow(requirement.id)).estimated_finish_date)
    .toBe('2027-03-15');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[REQ-18] a tag is added and removed in «Etiquetas»', async ({ page }) => {
  const requirement = await createRequirement('G');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirement.id}`);

  const tags = await settled(page.getByRole('region', { name: 'Etiquetas' }));
  await tags.getByRole('button', { name: 'Agregar' }).click();
  await tags.getByLabel('Clave').fill('sprint');
  await tags.getByLabel('Valor').fill(run);
  await tags.getByRole('button', { name: 'Agregar' }).click();
  await expect(tags.getByText(`sprint: ${run}`)).toBeVisible();
  // The tags are a list of {key, value} in the requirement itself.
  const saved = async () =>
    Number(
      (
        await query<{ n: string }>(
          "SELECT jsonb_array_length(coalesce(tags, '[]'::jsonb)) AS n FROM requirements WHERE id = $1",
          [requirement.id]
        )
      )[0].n
    );
  await expect.poll(saved).toBe(1);

  await tags.getByRole('button', { name: `Eliminar etiqueta sprint:${run}` }).click();
  await expect(tags.getByText('Sin etiquetas registradas.')).toBeVisible();
  await expect.poll(saved).toBe(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ARC-34] [REQ-32] a file attached from «Adjuntos» stays linked after «Editar» is saved', async ({ page }) => {
  const requirement = await createRequirement('A');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirement.id}`);

  const panel = await settled(page.getByRole('region', { name: 'Adjuntos' }));
  const fileName = `nota-${run}.txt`;
  await panel.getByLabel('Elegir archivos para adjuntar').setInputFiles({
    name: fileName,
    mimeType: 'text/plain',
    buffer: Buffer.from('Hola 134', 'utf-8'),
  });
  await expect(panel.getByText(fileName)).toBeVisible();
  await expect.poll(() => linkedFiles(requirement.id)).toEqual([fileName]);

  // The edit form does not reference the file in «Contexto»: it still keeps it linked (REQ-32).
  await page.goto(`/requirements/${requirement.id}/edit`);
  await (await settled(page.getByRole('textbox', { name: 'Título', exact: true }))).fill(
    `${requirement.title} editado`
  );
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(new RegExp(`/requirements/${requirement.id}$`));
  expect(await linkedFiles(requirement.id)).toEqual([fileName]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[REQ-25] «Requisitos» with ?clientId shows only that client\'s requirements, as a removable filter', async ({ page }) => {
  const admin = await tokenOf('admin');
  const clientName = `Actor 134 R ${run}`;
  await api(admin, 'POST', '/clients', { name: clientName, description: '' });
  const clients = (await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>;
  const client = clients.find((c) => c.name === clientName)!;
  const mine = await createRequirement('C', { state: 'desarrollo' }, client.id);
  const other = await createRequirement('O', { state: 'desarrollo' });

  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements?clientId=${client.id}&search=${run}`);

  const table = page.getByRole('region', { name: 'Tabla de requisitos' });
  await expect(table.getByRole('link', { name: mine.title })).toBeVisible();
  await expect(table.getByRole('link', { name: other.title })).toHaveCount(0);

  await page.getByRole('button', { name: `Quitar filtro Cliente: ${clientName}` }).click();
  await expect(page).not.toHaveURL(/clientId=/);
  await expect(table.getByRole('link', { name: other.title })).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[134-AC-02] [REQ-30] /requirements/report is gone', async ({ page }) => {
  await signIn(page);
  await page.goto('/requirements/report');
  await expect(page.getByText('No encontramos esta página')).toBeVisible();
});

test('[REQ-15] the requirement detail does not overflow horizontally at 1200px', async ({ page }) => {
  const requirement = await createRequirement('W');
  await signIn(page);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`/requirements/${requirement.id}`);
  await settled(page.getByRole('heading', { level: 1, name: requirement.title }));

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
