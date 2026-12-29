import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 134 · the shell of the internal app: the sidebar in its groups with the active option
 * and the theme switch (ACC-14), the top bar with its crumbs and «Cargar horas» (ACC-20), and the
 * page of an address that does not exist, outside the shell (ACC-21).
 *
 * Test data (one project and one requirement) through the api, as an admin; the screens as an
 * admin too.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project this file creates carries the run in its name: the cleanup finds them by it.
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

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run) });
  expect(await projectsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/** A project and a requirement in it, through the api. */
async function createRequirement(): Promise<{ id: number; title: string }> {
  const admin = await tokenOf('admin');
  const projectName = `Shell 134 ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `S${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 134',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const title = `Requisito shell 134 ${run}`;
  const requirement = (await api(admin, 'POST', '/requirements', {
    title,
    description: 'Contexto inicial',
    projectId: project.id,
    type: 'funcionalidad',
  })) as { id: number };
  return { id: requirement.id, title };
}

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Navegación principal' });

async function expectActive(page: Page, label: string) {
  const current = sidebar(page).locator('[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveAccessibleName(label);
}

async function expectItems(group: Locator, labels: string[]) {
  await expect(group.getByRole('link')).toHaveCount(labels.length);
  for (const label of labels) await expect(group.getByRole('link', { name: label })).toBeVisible();
}

test('[ACC-14] the sidebar groups the menu, marks the active option and switches the theme', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/projects');
  await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible();

  const nav = sidebar(page);
  await expectItems(nav.getByRole('list', { name: 'Trabajo' }), ['Actores', 'Proyectos', 'Requisitos', 'Tareas']);
  await expectItems(nav.getByRole('list', { name: 'Tiempo' }), ['Carga de horas', 'Asignación', 'Reporte de horas']);
  // The documentation module of the local stack (fake-docs) is installed: «Conectores» shows it.
  await expectItems(nav.getByRole('list', { name: 'Conectores' }), ['Documentación']);
  await expectActive(page, 'Proyectos');

  await nav.getByRole('link', { name: 'Requisitos' }).click();
  await expect(page).toHaveURL(/\/requirements(\?|$)/);
  await expectActive(page, 'Requisitos');

  await nav.getByRole('link', { name: 'Reporte de horas' }).click();
  await expect(page).toHaveURL(/\/worked-times\/report/);
  await expectActive(page, 'Reporte de horas');

  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await nav.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await nav.getByRole('button', { name: 'Cambiar a modo claro' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(nav.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ACC-20] the crumbs lead to their screen and «Cargar horas» opens «Carga de horas»', async ({ page }) => {
  const requirement = await createRequirement();
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirement.id}`);
  await expect(page.getByRole('heading', { level: 1, name: requirement.title })).toBeVisible();

  const crumbs = page.getByRole('navigation', { name: 'Ruta' });
  await expect(crumbs.getByText(`#${requirement.id}`)).toHaveAttribute('aria-current', 'page');
  await crumbs.getByRole('link', { name: 'Requisitos' }).click();
  await expect(page).toHaveURL(/\/requirements(\?|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Requisitos' })).toBeVisible();

  await page.getByRole('banner').getByRole('link', { name: 'Cargar horas' }).click();
  await expect(page).toHaveURL(/\/worked-times(\?|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test.describe('[ACC-21] an address that does not exist', () => {
  const address = `/no-existe-${run}`;

  async function openNotFound(page: Page) {
    await signIn(page);
    await page.goto('/objectives');
    await expect(page.getByRole('heading', { level: 1, name: 'Tareas' })).toBeVisible();
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, name: 'No encontramos esta página' })).toBeVisible();
  }

  test('[ACC-21] says so with the address, outside the shell', async ({ page }) => {
    await openNotFound(page);
    await expect(page.getByText(address, { exact: true })).toBeVisible();
    // Standalone, as the reference draws it: no sidebar and no top bar in the DOM.
    await expect(sidebar(page)).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Ruta' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Cargar horas' })).toHaveCount(0);
  });

  test('[ACC-21] a screen that answers not found is outside the shell too', async ({ page }) => {
    await signIn(page);
    await page.goto('/clients/2147483000');
    await expect(page.getByRole('heading', { level: 1, name: 'No encontramos esta página' })).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
  });

  test('[ACC-21] «Ir a Proyectos» goes to «Proyectos»', async ({ page }) => {
    await openNotFound(page);
    await page.getByRole('link', { name: 'Ir a Proyectos' }).click();
    await expect(page).toHaveURL(/\/projects(\?|$)/);
    await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible();
  });

  test('[ACC-21] «Volver» returns to the previous screen', async ({ page }) => {
    await openNotFound(page);
    await page.getByRole('button', { name: 'Volver' }).click();
    await expect(page).toHaveURL(/\/objectives(\?|$)/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tareas' })).toBeVisible();
  });

  test('[ACC-21] a direct link leads to its screen', async ({ page }) => {
    await openNotFound(page);
    const shortcuts = page.getByRole('navigation', { name: 'Accesos directos' });
    for (const name of ['Requisitos', 'Tareas', 'Carga de horas', 'Documentación']) {
      await expect(shortcuts.getByRole('link', { name })).toBeVisible();
    }
    await shortcuts.getByRole('link', { name: 'Tareas' }).click();
    await expect(page).toHaveURL(/\/objectives(\?|$)/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tareas' })).toBeVisible();
  });
});
