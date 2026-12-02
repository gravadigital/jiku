import { expect, test } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
import { PORTAL_ALLOWED_EXTENSIONS, resolveMimeType } from '../src/features/attachments/utils/fileTypes';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #670 · The portal offers only file types the server allows: no .ppt / .pptx (ARC-26, DEC-28),
 * and every extension it lets through gets an upload permit from the running installation
 * (670-AC-01), so a client never picks a file that is refused after choosing it.
 * #706 · And it offers every one the server allows: .txt and .csv are attached from the portal with
 * the type the browser reports, `application/vnd.ms-excel` for a .csv included (DEC-32, 706-AC-02).
 *
 * Test data through the api as an admin; the client's project permission, which the product does
 * not write, in the database.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project and file this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);
const EXTERNAL = { sub: '300000000000000003', username: 'external', name: 'Elena Externa', email: 'external@jiku.test' };
const SHOTS = '../../reports/screenshots/670';
const SHOTS_706 = '../../reports/screenshots/706';

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function call(token: string, method: string, path: string, body?: unknown) {
  return fetch(`${API_URL}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function api(token: string, method: string, path: string, body?: unknown) {
  const response = await call(token, method, path, body);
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

async function ensureExternalUser() {
  await query(
    `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
     VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
    [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
  );
}

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const filesOfRun = 'SELECT id FROM files WHERE strpos(file_name, $1) > 0';
  const fileIds = (await query<{ id: number }>(filesOfRun, [run])).map((f) => f.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), fileIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query(filesOfRun, [run])).toEqual([]);
});

test('[670-AC-01] every extension the portal lets through gets an upload permit from the installation, and PowerPoint does not', async () => {
  await ensureExternalUser();
  const external = await tokenOf('external');

  for (const extension of PORTAL_ALLOWED_EXTENSIONS) {
    const fileName = `tipos-${run}.${extension}`;
    const mimeType = resolveMimeType(new File(['x'], fileName, { type: '' }));
    const response = await call(external, 'POST', '/opus/attachments', { fileName, mimeType, fileSize: 1 });
    expect(response.status, `.${extension} (${mimeType}) answered ${response.status}`).toBe(201);
  }

  // Why the portal stopped offering them: the server refuses them (ARC-E3).
  for (const [extension, mimeType] of [
    ['ppt', 'application/vnd.ms-powerpoint'],
    ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ]) {
    const response = await call(external, 'POST', '/opus/attachments', { fileName: `tipos-${run}.${extension}`, mimeType, fileSize: 1 });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe('file_type_not_allowed');
  }
});

test('[ARC-26] the portal pickers (new requirement and comment) offer .txt and .csv and do not offer PowerPoint, and a .pptx or .ppt chosen anyway is refused before asking the upload permit', async ({ page }) => {
  const projectName = `Portal 670 ${run}`;
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `P${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'Proyecto del cliente', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const publicReq = (await api(admin, 'POST', '/requirements', {
    title: `Público 670 ${run}`, description: 'Para comentar desde el portal', projectId: project.id, visibilityLevel: 'public',
  })) as { id: number };
  await ensureExternalUser();
  await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL.sub, project.id]);

  const errors = collectBrowserErrors(page);
  const permits: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/opus/attachments')) permits.push(request.url());
  });

  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3001\/projects\/\d+\/requirements/);
  await page.goto(`/projects/${project.id}/requirements`);
  await expect(page.getByText(projectName).first()).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo requisito' }).click();
  const picker = page.getByTestId('desc-file-input');
  const accepted = ((await picker.getAttribute('accept')) ?? '').split(',');
  expect(accepted).toContain('.docx');
  expect(accepted).toEqual(expect.arrayContaining(['.txt', '.csv']));
  expect(accepted).not.toContain('.ppt');
  expect(accepted).not.toContain('.pptx');

  const fileName = `presentacion-${run}.pptx`;
  await picker.setInputFiles({
    name: fileName,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('PK presentación'),
  });
  await expect(page.getByText('Ese tipo de archivo no está permitido')).toBeVisible();
  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS}/portal-pptx-refused-${size}.png`, fullPage: true });
  }

  // The comment box of a requirement: the same list.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/projects/${project.id}/requirements/${publicReq.id}`);
  const commentBox = page.getByTestId('comment-input');
  await expect(commentBox).toBeVisible();
  const commentPicker = commentBox.locator('input[type="file"]');
  const commentAccepted = ((await commentPicker.getAttribute('accept')) ?? '').split(',');
  expect(commentAccepted).toContain('.docx');
  expect(commentAccepted).toEqual(expect.arrayContaining(['.txt', '.csv']));
  expect(commentAccepted).not.toContain('.ppt');
  expect(commentAccepted).not.toContain('.pptx');
  const commentFileName = `presentacion-${run}.ppt`;
  await commentPicker.setInputFiles({
    name: commentFileName,
    mimeType: 'application/vnd.ms-powerpoint',
    buffer: Buffer.from('presentación vieja'),
  });
  await expect(commentBox.getByText('Ese tipo de archivo no está permitido')).toBeVisible();
  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS}/portal-comment-ppt-refused-${size}.png`, fullPage: true });
  }

  expect(permits).toEqual([]);
  expect(await query('SELECT id FROM files WHERE file_name = ANY($1)', [[fileName, commentFileName]])).toEqual([]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ARC-26] [706-AC-02] a client user attaches a .txt and a .csv (as text/csv and as application/vnd.ms-excel) from the portal, and they are stored with that type', async ({ page }) => {
  const projectName = `Portal 706 ${run}`;
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `T${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'Proyecto del cliente', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const publicReq = (await api(admin, 'POST', '/requirements', {
    title: `Público 706 ${run}`, description: 'Para comentar desde el portal', projectId: project.id, visibilityLevel: 'public',
  })) as { id: number };
  await ensureExternalUser();
  await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL.sub, project.id]);

  const errors = collectBrowserErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3001\/projects\/\d+\/requirements/);
  await page.goto(`/projects/${project.id}/requirements`);
  await expect(page.getByText(projectName).first()).toBeVisible();

  // New requirement: a .txt and a .csv the way Windows with Excel reports it.
  const txtName = `notas-${run}.txt`;
  const excelCsvName = `datos-excel-${run}.csv`;
  await page.getByRole('button', { name: 'Nuevo requisito' }).click();
  await page.getByLabel('Título del requisito').fill(`Con datos 706 ${run}`);
  await page.getByPlaceholder('Agregar descripción...').fill('Adjunto los datos ');
  const picker = page.getByTestId('desc-file-input');
  await picker.setInputFiles({ name: txtName, mimeType: 'text/plain', buffer: Buffer.from('notas del cliente\n') });
  await expect(page.getByText(txtName)).toBeVisible();
  await picker.setInputFiles({ name: excelCsvName, mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('a;b\n1;2\n') });
  await expect(page.getByText(excelCsvName)).toBeVisible();
  await expect(page.getByText('Ese tipo de archivo no está permitido')).toHaveCount(0);
  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS_706}/portal-txt-csv-attached-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Crear elemento' }).click();
  await expect(page.getByText('Elemento creado')).toBeVisible();

  // A comment: a .csv as text/csv.
  const csvName = `datos-${run}.csv`;
  await page.goto(`/projects/${project.id}/requirements/${publicReq.id}`);
  const commentBox = page.getByTestId('comment-input');
  await expect(commentBox).toBeVisible();
  await page.getByPlaceholder('Escribe un comentario...').fill(`Van los datos ${run} `);
  await commentBox.locator('input[type="file"]').setInputFiles({ name: csvName, mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await expect(commentBox.getByText(csvName)).toBeVisible();
  await expect(commentBox.getByText('Ese tipo de archivo no está permitido')).toHaveCount(0);
  for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS_706}/portal-comment-csv-attached-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Enviar comentario' }).click();
  await expect(page.getByText(`Van los datos ${run}`)).toBeVisible();
  await page.waitForLoadState('networkidle');

  const stored = await query<{ file_name: string; mime_type: string; byte_status: string }>(
    'SELECT file_name, mime_type, byte_status FROM files WHERE file_name = ANY($1) ORDER BY file_name',
    [[txtName, excelCsvName, csvName]]
  );
  expect(stored).toEqual(
    expect.arrayContaining([
      { file_name: txtName, mime_type: 'text/plain', byte_status: 'uploaded' },
      { file_name: excelCsvName, mime_type: 'application/vnd.ms-excel', byte_status: 'uploaded' },
      { file_name: csvName, mime_type: 'text/csv', byte_status: 'uploaded' },
    ])
  );
  expect(stored).toHaveLength(3);
  expect(errors, errors.join('\n')).toEqual([]);
});
