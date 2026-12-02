import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #631 · A client user attaches a Markdown file to a requirement it creates from the portal. The
 * portal lets `.md` through its own check (ARC-26), deduces `text/markdown` from the extension
 * when the browser reports no type (ARC-33), and the link takes exactly the file's bytes
 * (ARC-05, GAR-37).
 *
 * Test data through the api as an admin; the client's project permission, which the product does
 * not write, in the database.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project and file this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);
const EXTERNAL = { sub: '300000000000000003', username: 'external', name: 'Elena Externa', email: 'external@jiku.test' };
const SHOTS = '../../reports/screenshots/631';
const MARKDOWN = '# Pedido del cliente\n\nAcción, ñandú y café ✓\n';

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
  const filesOfRun = 'SELECT id FROM files WHERE strpos(file_name, $1) > 0';
  const fileIds = (await query<{ id: number }>(filesOfRun, [run])).map((f) => f.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), fileIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query(filesOfRun, [run])).toEqual([]);
});

test('[ARC-26] [ARC-33] [ARC-05] a client user attaches a Markdown file the browser gives no type to a requirement it creates', async ({ page }) => {
  const projectName = `Portal 631 ${run}`;
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `R${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'Proyecto del cliente', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  await query(
    `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
     VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
    [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
  );
  await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL.sub, project.id]);

  const errors = collectBrowserErrors(page);

  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3001\/projects\/\d+\/requirements/);
  await page.goto(`/projects/${project.id}/requirements`);
  await expect(page.getByText(projectName).first()).toBeVisible();

  const title = `Con notas 631 ${run}`;
  const fileName = `pedido-${run}.md`;
  await page.getByRole('button', { name: 'Nuevo requisito' }).click();
  await page.getByLabel('Título del requisito').fill(title);
  await page.getByPlaceholder('Agregar descripción...').fill('Adjunto las notas ');
  // An empty `mimeType`: the File reaches the page with `type === ''`.
  await page.getByTestId('desc-file-input').setInputFiles({ name: fileName, mimeType: '', buffer: Buffer.from(MARKDOWN, 'utf-8') });
  // The upload ended: the attachment shows as a chip under the description.
  await expect(page.getByText(fileName)).toBeVisible();
  await expect(page.getByText('Ese tipo de archivo no está permitido')).toHaveCount(0);
  await shoot(page, 'portal-markdown-attached');
  await page.getByRole('button', { name: 'Crear elemento' }).click();
  await expect(page.getByText('Elemento creado')).toBeVisible();

  const [file] = await query<{ id: number; mime_type: string; file_size: number; byte_status: string }>(
    'SELECT id, mime_type, file_size, byte_status FROM files WHERE file_name = $1',
    [fileName]
  );
  expect(file).toMatchObject({ mime_type: 'text/markdown', file_size: Buffer.byteLength(MARKDOWN), byte_status: 'uploaded' });

  const preview = await fetch(`${API_URL}/api/files/${file.id}/preview`, {
    headers: { Authorization: `Bearer ${admin}` },
    redirect: 'manual',
  });
  const stored = await fetch(preview.headers.get('location')!);
  expect(stored.status).toBe(200);
  expect(await stored.text()).toBe(MARKDOWN);

  expect(errors, errors.join('\n')).toEqual([]);
});
