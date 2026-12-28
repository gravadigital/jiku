import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 787 · the global search of the manager's topbar (block BSQ): the field and its
 * shortcut, the panel grouped in Proyectos, Requisitos, Tareas, Actores and Documentos, the keyboard
 * and the mouse, «hay más», nothing found, and the failures of each search.
 *
 * Test data through the api as an admin, named with the run (accented, to search it without
 * accents); the documents are answered by the fake docs module while this file runs
 * (`PUT /test/documents`: its `documents.search` finds them by title).
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const run = Date.now().toString(36);
const SHOTS = path.resolve(process.cwd(), '../../reports/screenshots/787');

const WITH_DOCUMENTS = 'Buscar proyectos, requisitos, tareas, actores o documentos';
const DOCUMENT_ID = `01KE2E787${run.toUpperCase().padStart(17, '0')}`.slice(0, 26);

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
  const text = await response.text();
  return text ? JSON.parse(text) : null;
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

// Long, so that its crumb makes the search shrink on the task detail (ACC-20).
const projectName = `Portal de autogestión de clientes y proveedores, rediseño ${run}`;
const projectCode = `B${run}`.slice(0, 10).toUpperCase();
const clientName = `Estudio diseño ${run}`;
let projectId = 0;
let clientId = 0;
let requirementId = 0;
let taskId = 0;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/clients', { name: clientName, description: '' });
  clientId = ((await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>).find(
    (c) => c.name === clientName
  )!.id;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: projectCode,
    clientId,
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 787',
    initDate: '2026-01-01',
  });
  projectId = ((await api(admin, 'GET', `/projects?search=${run}&clientId=${clientId}`)) as Array<{ id: number }>)[0].id;
  requirementId = (
    (await api(admin, 'POST', '/requirements', {
      title: `Cotización de diseño ${run}`,
      description: 'x',
      projectId,
      state: 'cancelado',
      priority: 'media',
      visibilityLevel: 'internal',
    })) as { id: number }
  ).id;
  for (let n = 1; n <= 6; n += 1) {
    await api(admin, 'POST', '/requirements', {
      title: `Lote ${n} ${run}`,
      description: 'x',
      projectId,
      state: 'analisis',
      priority: 'media',
      visibilityLevel: 'internal',
    });
  }
  await api(admin, 'POST', '/objectives', {
    title: `Maquetar diseño ${run}`,
    state: 'backlog',
    area: 'diseño',
    priority: 1,
    projectId,
    personIds: [],
  });
  taskId = ((await api(admin, 'GET', `/objectives?projectId=${projectId}`)) as Array<{ id: number }>)[0].id;

  const response = await fetch(`${FAKE_DOCS_URL}/test/documents`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      {
        id: DOCUMENT_ID,
        title: `Manual de diseno ${run}`,
        version: 1,
        visibility: 'internal',
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z',
        updatedBy: 'e2e',
        clients: [clientId],
        projects: [projectId],
        topics: [],
      },
    ]),
  });
  expect(response.status, 'the fake docs module takes the documents').toBe(204);
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await fetch(`${FAKE_DOCS_URL}/test/documents`, { method: 'DELETE' });
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
    personIds: [],
    fileIds: [],
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page, user: 'admin' | 'user' = 'admin') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const field = (page: Page) => page.getByRole('combobox', { name: WITH_DOCUMENTS });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Búsqueda global' });
const group = (page: Page, name: string) => panel(page).getByRole('group', { name });

test('[ACC-20] [BSQ-01] [BSQ-02] [BSQ-03] [BSQ-04] [BSQ-05] [BSQ-07] [BSQ-11] [BSQ-12] Ctrl K opens the search, which finds every group without accents', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/projects?search=${run}`);

  const topbar = page.getByRole('banner');
  await expect(topbar.getByRole('combobox', { name: WITH_DOCUMENTS })).toBeVisible();
  await expect(topbar.getByText('Ctrl K')).toBeVisible();

  // From another text field: the listing's search.
  await page.getByRole('searchbox', { name: 'Buscar proyecto' }).focus();
  await page.keyboard.press('Control+k');
  await expect(field(page)).toBeFocused();
  await expect(panel(page)).toContainText('Escribí al menos 2 caracteres para buscar');

  await page.keyboard.type('d');
  await expect(panel(page)).toContainText('Escribí al menos 2 caracteres para buscar');
  await page.keyboard.type(`ISENO ${run}`);

  const projects = group(page, 'Proyectos');
  await expect(projects.getByRole('option')).toHaveCount(1);
  await expect(projects.getByRole('option')).toContainText(projectName);
  await expect(projects.getByRole('option')).toContainText(projectCode);
  await expect(projects.getByRole('option')).toContainText(clientName);
  await expect(projects.getByRole('option')).toContainText('Activo');
  const requirement = group(page, 'Requisitos').getByRole('option');
  await expect(requirement).toHaveCount(1);
  await expect(requirement).toContainText(`#${requirementId}`);
  await expect(requirement).toContainText(`Cotización de diseño ${run}`);
  await expect(requirement).toContainText('Cancelado');
  const task = group(page, 'Tareas').getByRole('option');
  await expect(task).toContainText(`#${taskId}`);
  await expect(task).toContainText(projectName);
  await expect(task).toContainText('Backlog');
  await expect(group(page, 'Actores').getByRole('option')).toContainText(`${clientName}1 proyecto`);
  const document = group(page, 'Documentos').getByRole('option');
  await expect(document).toContainText(`Manual de diseno ${run}`);
  await expect(document).toContainText(`${projectName}, ${clientName}`);
  await expect(document).toHaveAttribute('href', `/docs/${DOCUMENT_ID}`);

  const heads = await panel(page)
    .getByRole('group')
    .evaluateAll((groups) => groups.map((g) => g.firstElementChild?.textContent));
  expect(heads).toEqual(['Proyectos', 'Requisitos', 'Tareas', 'Actores', 'Documentos']);

  // The panel open, at the two sizes, for the record (`reports/screenshots/787/`).
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'panel.png') });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'panel-1200.png') });
  expect(errors).toEqual([]);
});

test('[BSQ-09] [ACC-20] the arrows and Enter open the marked result; a click opens another; Esc keeps the text', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/projects');
  await field(page).click();
  await page.keyboard.type(`diseno ${run}`);
  await expect(group(page, 'Requisitos').getByRole('option')).toHaveCount(1);
  await expect(panel(page).getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(group(page, 'Requisitos').getByRole('option')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/requirements/${requirementId}$`));
  await expect(panel(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue('');

  await field(page).click();
  await page.keyboard.type(`#${taskId}`);
  await group(page, 'Tareas').getByRole('option', { name: new RegExp(`Maquetar diseño ${run}`) }).click();
  await expect(page).toHaveURL(new RegExp(`/objectives/${taskId}$`));

  // [ACC-20] With long crumbs on a narrow window, the crumbs are cut and the search shrinks, without overlapping.
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(page.getByRole('navigation', { name: 'Ruta' })).toContainText(projectName);
  const crumbsBox = (await page.getByRole('navigation', { name: 'Ruta' }).boundingBox())!;
  const searchBox = (await field(page).locator('xpath=../..').boundingBox())!;
  const hoursBox = (await page.getByRole('banner').getByRole('link', { name: 'Cargar horas' }).boundingBox())!;
  expect(crumbsBox.x + crumbsBox.width).toBeLessThanOrEqual(searchBox.x);
  expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(hoursBox.x);
  expect(searchBox.width).toBeGreaterThanOrEqual(220);
  expect(searchBox.width).toBeLessThan(360);
  await page.setViewportSize({ width: 1440, height: 900 });

  await field(page).click();
  await page.keyboard.type(`estudio diseno ${run}`);
  await group(page, 'Actores').getByRole('option').click();
  await expect(page).toHaveURL(new RegExp(`/clients/${clientId}$`));

  await field(page).click();
  await page.keyboard.type(`zzz ${run}`);
  await expect(panel(page)).toContainText(`No encontramos nada para «zzz ${run}».`);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue(`zzz ${run}`);
  await page.keyboard.type('z');
  await expect(panel(page)).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue(`zzz ${run}z`);
  expect(errors).toEqual([]);
});

test('[BSQ-08] [BSQ-06] a group with more than five says so, and a team member searches too', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await page.goto('/projects');
  await field(page).click();
  await page.keyboard.type(`lote 1 ${run}`);
  await expect(group(page, 'Requisitos').getByRole('option')).toHaveCount(1);
  await field(page).fill(`${run}`);
  const requirements = group(page, 'Requisitos');
  await expect(requirements.getByRole('option')).toHaveCount(5);
  await expect(requirements).toContainText('Hay más resultados: escribí más para afinar la búsqueda');
  // The six open ones, newest first, before the cancelled one.
  await expect(requirements.getByRole('option').first()).toContainText(`Lote 6 ${run}`);
  await expect(group(page, 'Proyectos')).not.toContainText('Hay más resultados');
  expect(errors).toEqual([]);
});

test('[BSQ-E3] [BSQ-E4] when one search fails the panel says so and shows the other', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/projects');

  const records = (url: URL) => url.pathname === '/api/search';
  const documents = (url: URL) => url.pathname === '/api/search/documents';
  await page.route(records, (route) => route.fulfill({ status: 502, body: '{"code":"bad_gateway"}' }));
  await field(page).click();
  await page.keyboard.type(`diseno ${run}`);
  await expect(panel(page)).toContainText('No pudimos buscar. Probá de nuevo.');
  await expect(group(page, 'Documentos').getByRole('option')).toContainText(`Manual de diseno ${run}`);
  await expect(group(page, 'Proyectos')).toHaveCount(0);
  await page.unroute(records);

  await page.route(documents, (route) => route.fulfill({ status: 502, body: '{"code":"module_unavailable"}' }));
  await field(page).fill(`rediseno ${run}`);
  await expect(group(page, 'Documentos')).toContainText('La documentación no está disponible en este momento.');
  await expect(group(page, 'Proyectos').getByRole('option')).toContainText(projectName);
  // The browser logs each 502 the test answered itself: those are the expected ones.
  expect(errors.filter((e) => !e.includes('502'))).toEqual([]);
});
