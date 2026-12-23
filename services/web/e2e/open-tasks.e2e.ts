import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #357 · A team member resolves or cancels a requirement that still has open tasks: the internal
 * frontend says how many and closes them only when confirmed (REQ-39, REQ-40), and a resolved
 * requirement is no longer offered for new tasks (REQ-27, TAR-06).
 *
 * Test data: the project, the requirement and its tasks are created through the api, as the team
 * does; what was written is read back from the database.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const run = Date.now().toString(36);
const SHOTS = '../../reports/screenshots/357';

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

/** The screen at two sizes, with `target` in view (the large one is 1440 px wide). */
async function shoot(page: Page, name: string, target: Locator) {
  for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/**
 * The refusal of REQ-E20 is an HTTP 409 by design: the browser logs it as a failed resource, once
 * per refusal. Those lines, and only those, are expected; anything else is an error.
 */
const CONFLICT = 'the server responded with a status of 409 (Conflict)';
function expectOnlyRefusals(errors: string[], refusals: number) {
  expect(errors.filter((e) => !e.includes(CONFLICT))).toEqual([]);
  expect(errors.filter((e) => e.includes(CONFLICT))).toHaveLength(refusals);
}

const stateOf = async (table: 'requirements' | 'objectives', id: number) =>
  (await query<{ state: string }>(`SELECT state FROM ${table} WHERE id = $1`, [id]))[0].state;

test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run) });
  expect(await projectsNamed(query, run)).toEqual([]);
});

async function setUp(user: string, title: string) {
  const admin = await tokenOf('admin');
  const projectName = `Tareas abiertas 357 ${title} ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `T${title.slice(0, 2)}${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'e2e #357', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const projectId = projects.find((p) => p.name === projectName)!.id;
  const requirement = (await api(user, 'POST', '/requirements', {
    title: `Requisito ${title} 357 ${run}`, description: 'x', projectId, type: 'funcionalidad', state: 'desarrollo',
  })) as { id: number; title: string };
  const task = async (state: string) =>
    ((await api(user, 'POST', '/objectives', {
      title: `Tarea ${state} ${run}`, state, area: 'desarrollo', priority: 1, projectId, personIds: [], requirementId: requirement.id,
    })) as { id: number }).id;
  return { projectId, requirement, tasks: [await task('activo'), await task('backlog')] };
}

/**
 * #709 · Right after a navigation the page can hold, for a few hundred milliseconds, two copies of
 * the screen: the server-rendered one, still inside React's hidden streaming container, and the
 * one the browser rendered. Only one is ever visible. Wait until the visible one is there and the
 * hidden one is gone before acting, or the locator matches both (strict mode).
 */
async function settled(locator: Locator): Promise<Locator> {
  await expect(locator.filter({ visible: true })).toHaveCount(1);
  await expect(locator).toHaveCount(1);
  return locator;
}

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

test('[REQ-40] [REQ-39] [REQ-27] [TAR-06] resolving with open tasks asks, closes them on confirmation, and the requirement takes no more tasks', async ({ page }) => {
  const user = await tokenOf('user');
  const { projectId, requirement, tasks } = await setUp(user, 'Resolver');
  const errors = collectBrowserErrors(page);
  await signIn(page);

  await page.goto(`/requirements/${requirement.id}`);
  // Requirement 134: «Resolver» is in «…» of the detail header.
  const more = page.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' });
  await (await settled(more)).click();
  await page.getByRole('menuitem', { name: 'Resolver' }).click();

  const dialog = page.getByRole('dialog', { name: 'Resolver el requisito' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('El requisito tiene 2 tareas abiertas.');
  await shoot(page, 'web-dialog-resolve', dialog);

  // «Cancelar» leaves everything as it was.
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  expect(await stateOf('requirements', requirement.id)).toBe('desarrollo');
  expect(await stateOf('objectives', tasks[0])).toBe('activo');

  await more.click();
  await page.getByRole('menuitem', { name: 'Resolver' }).click();
  await dialog.getByRole('button', { name: 'Cerrar tareas y continuar' }).click();
  await expect.poll(() => stateOf('requirements', requirement.id)).toBe('resuelto');
  for (const id of tasks) expect(await stateOf('objectives', id)).toBe('finalizado');

  // The resolved requirement does not offer «Nueva tarea».
  await expect(page.getByRole('link', { name: 'Nueva tarea' })).toHaveCount(0);
  await shoot(page, 'web-resolved-without-new-task', page.getByRole('heading', { name: 'Tareas' }));

  // «Nueva tarea» of the project does not list it among the requirements.
  const other = (await api(user, 'POST', '/requirements', {
    title: `Abierto 357 ${run}`, description: 'x', projectId, state: 'desarrollo',
  })) as { id: number; title: string };
  await page.goto(`/objectives/new?projectId=${projectId}`);
  await (await settled(page.getByRole('combobox', { name: 'Requisito', exact: true }))).click();
  await expect(page.getByRole('option', { name: other.title })).toBeVisible();
  await expect(page.getByRole('option', { name: requirement.title })).toHaveCount(0);
  await shoot(page, 'web-new-task-requirements', page.getByRole('option', { name: other.title }));

  // Two refusals: the one answered with «Cancelar» and the one answered with «Cerrar tareas y continuar».
  expectOnlyRefusals(errors, 2);
});

test('[REQ-40] [REQ-39] saving «Editar» as Cancelado with open tasks asks and cancels them on confirmation', async ({ page }) => {
  const user = await tokenOf('user');
  const { requirement, tasks } = await setUp(user, 'Cancelar');
  const errors = collectBrowserErrors(page);
  await signIn(page);

  await page.goto(`/requirements/${requirement.id}/edit`);
  await (await settled(page.getByLabel(/^Estado/))).click();
  await page.getByRole('option', { name: 'Cancelado' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();

  const dialog = page.getByRole('dialog', { name: 'Cancelar el requisito' });
  await expect(dialog).toContainText('El requisito tiene 2 tareas abiertas.');
  await shoot(page, 'web-dialog-cancel-edit', dialog);
  await dialog.getByRole('button', { name: 'Cerrar tareas y continuar' }).click();

  await expect(page).toHaveURL(new RegExp(`/requirements/${requirement.id}$`));
  expect(await stateOf('requirements', requirement.id)).toBe('cancelado');
  for (const id of tasks) expect(await stateOf('objectives', id)).toBe('cancelado');
  expectOnlyRefusals(errors, 1);
});
