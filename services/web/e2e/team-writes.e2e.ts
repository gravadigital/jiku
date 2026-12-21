import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #629 · Every write of the team api now needs the `user` or `admin` role (DEC-23). A person of the
 * team with the `user` role still creates a requirement and comments it from the internal
 * frontend, and both are kept (629-AC-01, REQ-34). The frontend calls the api from its server,
 * so the test reads back what was written through the api.
 *
 * Test data: the project is created through the api by an admin, as the team does.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);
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

/**
 * The screen at two sizes, with `target` in view. The internal frontend is laid out for wide
 * screens: the large size is 1440 px wide.
 */
async function shoot(page: Page, name: string, target: Locator) {
  for (const [size, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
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

test('[629-AC-01] [REQ-34] a team member still creates and comments a requirement from the internal frontend', async ({
  page,
}) => {
  const admin = await tokenOf('admin');
  const projectName = `Escrituras 629 ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `W${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e #629',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;

  const errors = collectBrowserErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);

  const title = `Del equipo 629 ${run}`;
  await page.goto(`/requirements/new?projectId=${project.id}`);
  await page.getByRole('textbox', { name: 'Título', exact: true }).fill(title);
  await page
    .getByPlaceholder('Describí el requisito: qué pidió el cliente o qué detectó el equipo.')
    .filter({ visible: true })
    .first()
    .fill('Lo crea el equipo');
  await shoot(
    page,
    'web-create-requirement',
    page.getByRole('button', { name: 'Crear requisito' })
  );
  await page.getByRole('button', { name: 'Crear requisito' }).click();
  // Back to the list, whose default filter hides `analisis`: the new requirement is opened by its id.
  await expect(page).toHaveURL(/\/requirements$/);
  await expect(page.getByText('Requisito creado correctamente')).toBeVisible();
  const listed = (await api(admin, 'GET', `/requirements?projectId=${project.id}`)) as
    { data?: Array<{ id: number; title: string }> } | Array<{ id: number; title: string }>;
  const rows = Array.isArray(listed) ? listed : (listed.data ?? []);
  const created = rows.find((r) => r.title === title)!;
  expect(created, JSON.stringify(listed)).toBeTruthy();
  await page.goto(`/requirements/${created.id}`);
  await expect(page.getByText(title).first()).toBeVisible();

  const comment = `Comentario del equipo ${run}`;
  await page
    .getByPlaceholder('Escribí un comentario…')
    .filter({ visible: true })
    .first()
    .fill(comment);
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  // The notice shows only once the api answered (the form's onSuccess): the comment is saved.
  await expect(page.getByText('Comentario agregado')).toBeVisible();
  await expect(page.getByText(comment).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shoot(page, 'web-comment-requirement', page.getByText(comment).first());
  // What was written, read back through the api. Not by reloading the page: the detail renders
  // «hace N min» on the server and again in the browser, and a reload near the minute mark breaks
  // the hydration (an existing bug, recorded out of scope).
  const saved = JSON.stringify(await api(admin, 'GET', `/requirements/${created.id}`));
  expect(saved).toContain(title);
  expect(saved).toContain(comment);

  expect(errors, errors.join('\n')).toEqual([]);
});
