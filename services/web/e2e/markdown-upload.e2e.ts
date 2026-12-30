import { expect, test, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #631 · A team member attaches a Markdown file whose type the browser does not report: the
 * internal frontend deduces `text/markdown` from the extension before asking the upload permit
 * (ARC-33), the link takes exactly the file's bytes (ARC-05, GAR-37), and the file opens in the
 * browser as UTF-8 text (ARC-18, ARC-32).
 *
 * Test data: the project and the requirement through the api, as an admin. The database is read on
 * `DATABASE_PORT`, which `make test-e2e` passes to the container: run with the local stack's database
 * on another port, it proves the test reaches that database (672-AC-03, 673-AC-01).
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project and file this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);
const SHOTS = '../../reports/screenshots/631';
const MARKDOWN = '# Notas del equipo\n\nÑandú, acción y café ✓\n';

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

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const filesOfRun = 'SELECT id FROM files WHERE strpos(file_name, $1) > 0';
  const fileIds = (await query<{ id: number }>(filesOfRun, [run])).map((f) => f.id);
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), fileIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query(filesOfRun, [run])).toEqual([]);
});

test('[ARC-33] [ARC-05] [ARC-18] [ARC-32] [672-AC-03] [673-AC-01] a team member attaches a Markdown file the browser gives no type, and it opens as UTF-8 text', async ({
  page,
}) => {
  const admin = await tokenOf('admin');
  const projectName = `Markdown 631 ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `MD${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e #631',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const requirement = (await api(admin, 'POST', '/requirements', {
    title: `Con notas 631 ${run}`,
    description: 'x',
    projectId: project.id,
    visibilityLevel: 'internal',
  })) as { id: number };

  const errors = collectBrowserErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);

  await page.goto(`/requirements/${requirement.id}`);
  const fileName = `notas-${run}.md`;
  const form = page
    .locator('form')
    .filter({ has: page.getByRole('button', { name: 'Enviar', exact: true }) });
  await form.scrollIntoViewIfNeeded();
  // An empty `mimeType`: the File reaches the page with `type === ''`, as on systems that do not
  // know `.md`.
  await form
    .getByLabel('Adjuntar archivo')
    .setInputFiles({ name: fileName, mimeType: '', buffer: Buffer.from(MARKDOWN, 'utf-8') });
  // Uploaded: the permit was asked with the deduced type and the PUT was accepted (the button is
  // enabled again once the upload ends).
  await expect
    .poll(
      async () =>
        (
          await query<{ n: string }>('SELECT count(*) AS n FROM files WHERE file_name = $1', [
            fileName,
          ])
        )[0].n
    )
    .toBe('1');
  await expect(form.getByRole('button', { name: 'Enviar', exact: true })).toBeEnabled();
  await form
    .getByPlaceholder('Escribí un comentario…')
    .filter({ visible: true })
    .first()
    .pressSequentially(' notas adjuntas');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Comentario agregado')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shoot(page, 'web-markdown-attached', form);

  const [file] = await query<{ id: number; mime_type: string; file_size: number }>(
    'SELECT id, mime_type, file_size FROM files WHERE file_name = $1',
    [fileName]
  );
  expect(file).toMatchObject({
    mime_type: 'text/markdown',
    file_size: Buffer.byteLength(MARKDOWN),
  });

  // The stored bytes, through the same read link the browser opens.
  const preview = await fetch(`${API_URL}/api/files/${file.id}/preview`, {
    headers: { Authorization: `Bearer ${admin}` },
    redirect: 'manual',
  });
  const shown = await fetch(preview.headers.get('location')!);
  expect(shown.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  expect(shown.headers.get('content-disposition')).toMatch(/^inline;/);
  expect(await shown.text()).toBe(MARKDOWN);

  expect(errors, errors.join('\n')).toEqual([]);
});
