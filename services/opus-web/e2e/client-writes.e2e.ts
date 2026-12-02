import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #629 · A client user writes only through the portal, and the portal keeps working (629-AC-01).
 *
 * The client user signs in to the portal in the browser, creates a requirement choosing as
 * subscriber a colleague with permission on the project (POR-12), and comments a public
 * requirement (POR-13). Core stores what the portal does: a public requirement in analysis and a
 * public comment (CON-09, INV-19).
 *
 * Test data through the api as an admin; the project permissions and the colleague, which the
 * product does not write, in the database.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project and user this file creates carries the run in its name or id: the cleanup finds them by it.
const run = Date.now().toString(36);
const EXTERNAL = { sub: '300000000000000003', username: 'external', name: 'Elena Externa', email: 'external@jiku.test' };
const SHOTS = '../../reports/screenshots/629';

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

async function shoot(page: Page, name: string) {
  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const usersOfRun = 'SELECT id FROM users WHERE strpos(id, $1) > 0';
  const userIds = (await query<{ id: string }>(usersOfRun, [run])).map((u) => u.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), userIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query(usersOfRun, [run])).toEqual([]);
});

test('[629-AC-01] [POR-12] [POR-13] [CON-09] a client user creates with a subscriber and comments from the portal, as a public requirement in analysis and a public comment', async ({ page }) => {
  const projectName = `Portal 629 ${run}`;
  const colleague = { sub: `629-colega-${run}`, name: `Colega 629 ${run}` };
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `Q${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'Proyecto del cliente',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const publicReq = (await api(admin, 'POST', '/requirements', {
    title: `Público 629 ${run}`, description: 'Para comentar desde el portal', projectId: project.id, visibilityLevel: 'public',
  })) as { id: number };

  for (const [sub, name, username] of [
    [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username],
    [colleague.sub, colleague.name, `colega-${run}`],
  ]) {
    await query(
      `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
       VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
      [sub, name, username, `${username}@jiku.test`]
    );
    await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [sub, project.id]);
  }

  const errors = collectBrowserErrors(page);

  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3001\/projects\/\d+\/requirements/);
  await page.goto(`/projects/${project.id}/requirements`);
  await expect(page.getByText(projectName).first()).toBeVisible();

  // Create, choosing the colleague as subscriber.
  const title = `Desde el portal 629 ${run}`;
  await page.getByRole('button', { name: 'Nuevo requisito' }).click();
  await page.getByLabel('Título del requisito').fill(title);
  await page.getByPlaceholder('Agregar descripción...').fill('Lo pide el cliente');
  await page.getByRole('button', { name: 'Seleccionar suscriptor' }).click();
  await page.getByRole('option', { name: colleague.name }).click();
  await shoot(page, 'portal-create-requirement');
  await page.getByRole('button', { name: 'Crear elemento' }).click();
  await expect(page.getByText('Elemento creado')).toBeVisible();

  const [created] = await query<{ id: number; state: string; visibility_level: string }>(
    'SELECT id, state, visibility_level FROM requirements WHERE title = $1', [title]
  );
  expect(created).toMatchObject({ state: 'analisis', visibility_level: 'public' });
  const subscribers = await query<{ user_id: string }>(
    'SELECT user_id FROM requirement_subscriptors WHERE requirement_id = $1 ORDER BY user_id', [created.id]
  );
  expect(subscribers.map((s) => s.user_id).sort()).toEqual([EXTERNAL.sub, colleague.sub].sort());

  // Comment a public requirement: the comment is public.
  await page.goto(`/projects/${project.id}/requirements/${publicReq.id}`);
  const comment = `Comentario del cliente ${run}`;
  await page.getByPlaceholder('Escribe un comentario...').fill(comment);
  await page.getByRole('button', { name: 'Enviar comentario' }).click();
  await expect(page.getByText(comment)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shoot(page, 'portal-comment-requirement');

  const [activity] = await query<{ visibility_level: string }>(
    'SELECT visibility_level FROM requirement_activity WHERE requirement_id = $1 AND new_value = $2', [publicReq.id, comment]
  );
  expect(activity.visibility_level).toBe('public');
  expect(errors, errors.join('\n')).toEqual([]);
});
