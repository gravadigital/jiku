import { expect, test } from '@playwright/test';

/**
 * #628 · TAR-28: reading tasks now needs the `user` or `admin` role in the api. A person of the
 * team with the `user` role still sees the task list, a task's detail and «Tareas por proyecto»
 * in the internal frontend, and every one of those reads answers 200.
 *
 * Test data: the project and the task are created through the api by an admin, as the team does.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';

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

test('[TAR-28] a team member reads the tasks, a task and «Tareas por proyecto»', async ({ page }) => {
  const run = Date.now().toString(36);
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

  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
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
