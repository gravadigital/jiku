import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 134 · the actor and project screens of the redesign: «Actores» with the actor dialog
 * (CLI-01, CLI-06, CLI-07), the actor detail (CLI-14, CLI-E16), «Proyectos» as a table (PRY-01),
 * the one project form (PRY-06, PRY-11), the project detail (PRY-13) and its attachments (ARC-15).
 *
 * Test data: the actor through the screens, the rest through the api as an admin; the screens as
 * an admin too.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every actor, project and file this file creates carries the run in its name: the cleanup finds them.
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

/** A client and an active project of it, through the api. */
async function createClientWithProject(suffix: string) {
  const admin = await tokenOf('admin');
  const clientName = `Actor 134 ${suffix} ${run}`;
  await api(admin, 'POST', '/clients', { name: clientName, description: '' });
  const clients = (await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>;
  const client = clients.find((c) => c.name === clientName)!;
  const projectName = `Proyecto 134 ${suffix} ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `P${suffix}${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 134',
    initDate: '2026-01-01',
    clientId: client.id,
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  return { client, project, projectName, clientName };
}

test('[CLI-01] [CLI-06] [CLI-07] «Actores» creates and edits an actor in its dialog', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/clients');
  await expect(page.getByRole('heading', { level: 1, name: 'Actores' })).toBeVisible();

  // With no actor yet the empty state has its own «Nuevo actor»: the header's is the first.
  await page.getByRole('button', { name: 'Nuevo actor' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Nuevo actor' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();

  const name = `Actor 134 dialogo ${run}`;
  await page.getByRole('button', { name: 'Nuevo actor' }).first().click();
  await dialog.getByRole('textbox', { name: /^Nombre/ }).fill(name);
  await dialog.getByRole('textbox', { name: 'Descripción' }).fill('Creado por el e2e');
  await dialog.getByRole('button', { name: 'Crear actor' }).click();
  await expect(page.getByText('Actor creado con éxito')).toBeVisible();
  await page.getByRole('textbox', { name: 'Búsqueda' }).fill(run);
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();

  await page.getByRole('button', { name: `Editar ${name}` }).click();
  await expect(dialog.getByRole('heading', { name: 'Editar actor' })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: /^Nombre/ })).toHaveValue(name);
  await dialog.getByRole('textbox', { name: 'Descripción' }).fill('Editado por el e2e');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Actor actualizado con éxito')).toBeVisible();
  await expect
    .poll(async () => query<{ description: string }>('SELECT description FROM clients WHERE name = $1', [name]))
    .toEqual([{ description: 'Editado por el e2e' }]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[CLI-06] [CLI-07] the old addresses open the actor dialog over «Actores»', async ({ page }) => {
  await signIn(page);
  await page.goto('/clients/new');
  await expect(page).toHaveURL(/\/clients(\?|$)/);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Nuevo actor' })).toBeVisible();
});

test('[CLI-14] the actor detail shows its projects and leads to a project of it', async ({ page }) => {
  const { client, projectName } = await createClientWithProject('det');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/clients/${client.id}`);

  await expect(page.getByRole('heading', { level: 1, name: client.name })).toBeVisible();
  // Text locators scoped to the content: while the page streams, React keeps a copy of the
  // streamed segment in a hidden `<div id="S:0">` at the end of <body> for a few milliseconds,
  // and an unscoped getByText (which also counts hidden elements) can resolve to both.
  const content = page.getByRole('main');
  await expect(content.getByText('1 proyecto activo')).toBeVisible();
  await expect(content.getByText('Este actor todavía no tiene descripción.')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Proyectos del actor' }).getByText(projectName)).toBeVisible();
  await expect(page.getByRole('link', { name: /Ver en Requisitos/ })).toHaveAttribute(
    'href',
    `/requirements?clientId=${client.id}`
  );

  await page.getByRole('link', { name: 'Nuevo proyecto' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/new\\?clientId=${client.id}`));
  await expect(page.getByRole('combobox', { name: /^Cliente/ })).toContainText(client.name);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[CLI-E16] an actor that does not exist shows the page of an address that does not exist', async ({ page }) => {
  await signIn(page);
  await page.goto('/clients/2147483000');
  await expect(page.getByText('No encontramos esta página')).toBeVisible();
});

test('[PRY-01] [PRY-13] «Proyectos» lists the project and its detail shows it', async ({ page }) => {
  const { project, projectName, clientName } = await createClientWithProject('pry');
  const errors = collectBrowserErrors(page);
  await signIn(page);

  await page.goto(`/projects?search=${encodeURIComponent(run)}`);
  const table = page.getByRole('table', { name: 'Proyectos' });
  const row = table.getByRole('row', { name: new RegExp(projectName) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(clientName);
  await row.getByRole('link', { name: new RegExp(projectName) }).click();

  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
  await expect(page.getByRole('heading', { level: 1, name: projectName })).toBeVisible();
  for (const section of ['Requisitos', 'Tareas', 'Información general', 'Enlaces', 'Archivos adjuntos']) {
    await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: /Ver en Requisitos/ })).toHaveAttribute(
    'href',
    `/requirements?projectId=${project.id}`
  );

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[PRY-06] [PRY-11] the one project form creates and edits a project', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/projects/new');
  await expect(page.getByRole('combobox', { name: /^Estado/ })).toContainText('En análisis');

  const name = `Proyecto 134 form ${run}`;
  await page.getByRole('textbox', { name: /^Nombre/ }).fill(name);
  await page.getByRole('textbox', { name: /^Código/ }).fill(`F${run}`.slice(0, 10).toUpperCase());
  await page.getByRole('textbox', { name: /^Descripción/ }).fill('Desde el formulario');
  await page.getByRole('combobox', { name: /^Tipo/ }).click();
  await page.getByRole('option', { name: 'Interno' }).click();
  await page.getByLabel(/^Fecha de inicio/).fill('2026-03-02');
  await page.getByRole('textbox', { name: 'Mattermost group name' }).fill(`mm-${run}`);
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expect(page.getByText('Proyecto creado con éxito')).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(`mm-${run}`)).toBeVisible();

  await page.getByRole('link', { name: 'Editar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Editar proyecto' })).toBeVisible();
  await page.getByRole('combobox', { name: /^Estado/ }).click();
  await page.getByRole('option', { name: 'Activo', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Proyecto editado con éxito')).toBeVisible();
  await expect
    .poll(async () => query<{ status: string }>('SELECT status FROM projects WHERE name = $1', [name]))
    .toEqual([{ status: 'activo' }]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ARC-15] «Subir» in a project links the uploaded file to it', async ({ page }) => {
  const { project } = await createClientWithProject('adj');
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/projects/${project.id}`);

  const card = page.getByTestId('project-attachments');
  await expect(card.getByText('Sin archivos · arrastrá acá para subir')).toBeVisible();
  const fileName = `anexo-${run}.txt`;
  await card
    .getByLabel('Elegir archivos para subir al proyecto')
    .setInputFiles({ name: fileName, mimeType: 'text/plain', buffer: Buffer.from('Hola 134', 'utf-8') });

  await expect(card.getByText(fileName)).toBeVisible();
  await expect
    .poll(async () =>
      query<{ id: number }>(
        `SELECT a.id FROM attachments a JOIN files f ON f.id = a.file_id
          WHERE a.entity_type = 'project' AND a.entity_id = $1 AND f.file_name = $2`,
        [project.id, fileName]
      )
    )
    .toHaveLength(1);

  expect(errors, errors.join('\n')).toEqual([]);
});
