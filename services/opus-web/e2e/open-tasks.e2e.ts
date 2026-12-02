import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #357 · POR-18: a team member changes the state of a requirement in the portal to Resuelto or
 * Cancelado while it still has open tasks: the portal says how many and closes them only when
 * confirmed (REQ-39).
 *
 * Test data through the api as the team; what was written is read back from the database.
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

async function shoot(page: Page, name: string) {
  for (const [size, viewport] of [
    ['desktop', { width: 1280, height: 800 }],
    ['mobile', { width: 390, height: 844 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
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

test('[POR-18] [REQ-39] a team member cancels from the portal a requirement with open tasks only confirming, and the tasks are cancelled', async ({
  page,
}) => {
  const admin = await tokenOf('admin');
  const user = await tokenOf('user');
  const projectName = `Portal 357 ${run}`;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `P357${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'e2e #357',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === projectName)!;
  const title = `Con tareas 357 ${run}`;
  const requirement = (await api(user, 'POST', '/requirements', {
    title,
    description: 'x',
    projectId: project.id,
    state: 'desarrollo',
    visibilityLevel: 'public',
  })) as { id: number };
  const task = (await api(user, 'POST', '/objectives', {
    title: `Tarea 357 ${run}`,
    state: 'activo',
    area: 'desarrollo',
    priority: 1,
    projectId: project.id,
    personIds: [],
    requirementId: requirement.id,
  })) as { id: number };

  const errors = collectBrowserErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3001\//);
  await page.goto(`/projects/${project.id}/requirements`);

  // The board opens as a list grouped by state: the state pill of the row is the only button
  // named exactly «Desarrollo» (the group header carries its count too).
  await expect(page.getByText(title)).toBeVisible();
  const changeTo = async (label: string) => {
    await page.getByRole('button', { name: 'Desarrollo', exact: true }).click();
    await page.getByRole('listbox').getByRole('button', { name: label, exact: true }).click();
  };

  await changeTo('Cancelado');
  const dialog = page.getByRole('dialog').filter({ hasText: 'Cancelar el requisito' });
  await expect(dialog).toContainText('El requisito tiene 1 tarea abierta.');
  // The state is changed from the desktop board (the phone board has no state control), so the
  // dialog is captured at that size; the result is captured at both.
  await page.screenshot({ path: `${SHOTS}/portal-dialog-cancel-desktop.png`, fullPage: true });

  // «Cancelar» leaves the requirement as it was.
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await stateOf('requirements', requirement.id)).toBe('desarrollo');
  expect(await stateOf('objectives', task.id)).toBe('activo');

  await changeTo('Cancelado');
  await dialog.getByRole('button', { name: 'Cerrar tareas y continuar' }).click();
  await expect(page.getByText('Requisito actualizado correctamente')).toBeVisible();
  expect(await stateOf('requirements', requirement.id)).toBe('cancelado');
  expect(await stateOf('objectives', task.id)).toBe('cancelado');
  // The click in the dialog did not open the requirement.
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}/requirements$`));

  await shoot(page, 'portal-cancelled-with-tasks');

  // Two refusals: the one answered with «Cancelar» and the one answered with «Cerrar tareas y continuar».
  expectOnlyRefusals(errors, 2);
});
