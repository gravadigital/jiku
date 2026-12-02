import { expect, test } from '@playwright/test';
import { Client } from 'pg';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #628 · What a client user reaches of attachments from the portal (ARC-21, ARC-E12).
 *
 * The client user signs in to the portal in the browser and opens attachments through the
 * portal's own preview route (`/api/attachments/{id}/preview`, which forwards with the session's
 * token to the api's portal route): the attachment of a public requirement of its project
 * redirects to the signed link; those of an internal requirement and of a public task's comment
 * of the same project answer 403 `access_denied`.
 *
 * Test data through the api as an admin; the client's project permission, which the product does
 * not write, in the database.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// Every project this file creates carries the run in its name: the cleanup finds them by it.
const run = Date.now().toString(36);
const EXTERNAL = { sub: '300000000000000003', username: 'external', name: 'Elena Externa', email: 'external@jiku.test' };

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

test('[ARC-21] [ARC-E12] a client user opens from the portal the attachment of a public requirement, not those of an internal requirement or a task', async ({ page }) => {
  const admin = await tokenOf('admin');
  const projectName = `Adjuntos portal ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `A${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'e2e #628', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const projectId = projects.find((p) => p.name === projectName)!.id;

  const upload = async () =>
    ((await api(admin, 'POST', '/attachments', { fileName: 'e2e.pdf', mimeType: 'application/pdf', fileSize: 10 })) as { fileId: number }).fileId;
  const linkOf = async (entityType: string, entityId: number) =>
    ((await api(admin, 'GET', `/attachments?entityType=${entityType}&entityId=${entityId}`)) as Array<{ id: number }>)[0].id;

  const publicReq = (await api(admin, 'POST', '/requirements', {
    title: 'Requisito público portal', description: 'x', projectId, visibilityLevel: 'public', fileIds: [await upload()],
  })) as { id: number };
  const internalReq = (await api(admin, 'POST', '/requirements', {
    title: 'Requisito interno portal', description: 'x', projectId, visibilityLevel: 'internal', fileIds: [await upload()],
  })) as { id: number };
  const task = (await api(admin, 'POST', '/objectives', {
    title: 'Tarea pública portal', state: 'activo', area: 'desarrollo', priority: 1, projectId, personIds: [], visibilityLevel: 'public',
  })) as { id: number };
  const taskComment = (await api(admin, 'POST', `/objectives/${task.id}/comments`, {
    comment: 'comentario público', visibilityLevel: 'public', fileIds: [await upload()],
  })) as { id: number };

  const publicLink = await linkOf('requirement', publicReq.id);
  const internalLink = await linkOf('requirement', internalReq.id);
  const taskLink = await linkOf('objective_comment', taskComment.id);

  const db = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
       VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
      [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
    );
    await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL.sub, projectId]);
  } finally {
    await db.end();
  }

  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3001\/projects/);

  // The browser's session: the same request an <img src> or a link of the portal makes.
  const preview = (id: number) => page.request.get(`/api/attachments/${id}/preview`, { maxRedirects: 0 });

  const allowed = await preview(publicLink);
  expect(allowed.status()).toBe(302);
  expect(allowed.headers()['location']).toMatch(/^http/);

  for (const refused of [internalLink, taskLink]) {
    const response = await preview(refused);
    expect(response.status(), `link ${refused}`).toBe(403);
    expect((await response.json()).code).toBe('access_denied');
  }
});
