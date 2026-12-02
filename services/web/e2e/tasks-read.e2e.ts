import { expect, test } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #628 · TAR-28: reading tasks now needs the `user` or `admin` role in the api. A person of the
 * team with the `user` role still sees the task list, a task's detail and «Tareas por proyecto»
 * in the internal frontend, and every one of those reads answers 200.
 *
 * Test data: the project and the task are created through the api by an admin, as the team does.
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

test('[TAR-28] a team member reads the tasks, a task and «Tareas por proyecto»', async ({ page }) => {
  const admin = await tokenOf('admin');
  const projectName = `Tareas e2e ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName, code: `T${run}`.slice(0, 10).toUpperCase(), status: 'activo',
    type: 'comercial', description: 'e2e #628', initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const taskTitle = `Tarea e2e ${run}`;
  const task = (await api(admin, 'POST', '/objectives', {
    title: taskTitle, state: 'activo', area: 'desarrollo', priority: 1, projectId: project.id, personIds: [],
  })) as { id: number };

  const errors = collectBrowserErrors(page);
  // Every task read the browser makes must succeed: a 403 here is the regression TAR-28 forbids.
  const taskReads: Array<{ url: string; status: number }> = [];
  page.on('response', (response) => {
    if (/\/objectives(\?|\/\d+|$)|\/projects\/objectives-summary/.test(response.url())) {
      taskReads.push({ url: response.url(), status: response.status() });
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);

  await page.goto('/objectives/by-project');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(projectName).first()).toBeVisible();

  await page.goto(`/objectives?projectId=${project.id}`);
  await page.waitForLoadState('networkidle');

  await page.goto(`/objectives/${task.id}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(taskTitle).first()).toBeVisible();

  expect(taskReads.length, 'the pages read tasks').toBeGreaterThan(0);
  expect(taskReads.filter((r) => r.status !== 200), JSON.stringify(taskReads)).toEqual([]);
  expect(errors, errors.join('\n')).toEqual([]);
});
