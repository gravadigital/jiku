import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cleanup = require('../../../deploy/test/e2e-cleanup.js');
const { clientsNamed, projectsNamed, removeE2eData } = cleanup;

/**
 * Requirement 786 · the manager's listings (block LIS): quick filters with their counts, the
 * «Filtros» panel with counts, «Filtrando por», the empty state, the foot with 10 / 25 / 50 rows,
 * the order, `/` to the search and touching a project or an actor to filter by it, on «Proyectos»,
 * «Requisitos», «Tareas», «Documentación» and «Actores».
 *
 * Test data through the api, as an admin, named with the run; the screens as an admin too, each
 * listing narrowed to the run with its search.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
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

const clientName = `Actor 786 ${run}`;
const activeName = `Listado 786 activo ${run}`;
const analysisName = `Listado 786 analisis ${run}`;
let clientId = 0;
let activeId = 0;
let analysisId = 0;
const requirementIds: Record<string, number> = {};
// The Persona of Uriel Usuario (`user` of the fake identity provider, sub 300000000000000002): the
// existing one, or one of this run that goes at the end.
const URIEL_SUB = '300000000000000002';
let uriel = { id: 0, name: '' };
const createdPeople: number[] = [];

function isoDay(offset: number): string {
  const day = new Date(Date.now() + offset * 86_400_000);
  return day.toISOString().slice(0, 10);
}

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/clients', { name: clientName, description: '' });
  const clients = (await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>;
  clientId = clients.find((c) => c.name === clientName)!.id;
  for (const [name, status, type] of [
    [activeName, 'activo', 'interno'],
    [analysisName, 'analisis', 'comercial'],
  ]) {
    await api(admin, 'POST', '/projects', {
      name,
      code: `W${status[0]}${run}`.slice(0, 10).toUpperCase(),
      clientId,
      status,
      type,
      description: 'e2e requirement 786',
      initDate: '2026-01-01',
    });
  }
  const projects = (await api(admin, 'GET', `/projects?search=${run}`)) as Array<{
    id: number;
    name: string;
  }>;
  activeId = projects.find((p) => p.name === activeName)!.id;
  analysisId = projects.find((p) => p.name === analysisName)!.id;
  for (const [key, projectId, state, priority] of [
    ['urgente', activeId, 'desarrollo', 'urgente'],
    ['alta', activeId, 'revision', 'alta'],
    ['baja', activeId, 'desarrollo', 'baja'],
    ['analisis', analysisId, 'analisis', 'media'],
  ] as const) {
    const created = (await api(admin, 'POST', '/requirements', {
      title: `R786 ${key} ${run}`,
      description: 'x',
      projectId,
      state,
      priority,
      visibilityLevel: 'internal',
    })) as { id: number };
    requirementIds[key] = created.id;
  }
  for (const [title, state, finish] of [
    [`T786 vencida ${run}`, 'activo', isoDay(-5)],
    [`T786 futura ${run}`, 'activo', isoDay(30)],
    [`T786 revision ${run}`, 'en_revision', null],
  ] as const) {
    await api(admin, 'POST', '/objectives', {
      title,
      state,
      area: 'desarrollo',
      priority: 1,
      projectId: activeId,
      personIds: [],
      ...(finish ? { estimatedFinishDate: finish } : {}),
    });
  }

  // Uriel takes part in the active project (PRY-19) and is responsible for one requirement (LIS-11).
  const [existing] = await query<{ id: number; name: string }>(
    "SELECT id, first_name || ' ' || last_name AS name FROM people WHERE user_id = $1 ORDER BY id LIMIT 1",
    [URIEL_SUB]
  );
  if (existing) uriel = existing;
  else {
    const [created] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
       VALUES ('Uriel', $1, true, true, '2026-01-01', now(), now(), $2) RETURNING id`,
      [`Usuario ${run}`, URIEL_SUB]
    );
    uriel = { id: created.id, name: `Uriel Usuario ${run}` };
    createdPeople.push(created.id);
  }
  await query(
    'INSERT INTO projects_persons (project_id, person_id, created_at, updated_at) VALUES ($1, $2, now(), now())',
    [activeId, uriel.id]
  );
  const mine = (await api(admin, 'POST', '/requirements', {
    title: `R786 mio ${run}`,
    description: 'x',
    projectId: analysisId,
    state: 'analisis',
    priority: 'media',
    visibilityLevel: 'internal',
    responsiblePersonIds: [uriel.id],
  })) as { id: number };
  requirementIds.mio = mine.id;
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
    personIds: createdPeople,
    fileIds: [],
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page, user: 'admin' | 'user' = 'admin') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const quickMenu = (page: Page) => page.getByRole('menu', { name: 'Filtro rápido' });

test('[PRY-01] [LIS-02] [LIS-03] [LIS-05] [PRY-18] «Proyectos»: the quick filters fill the panel, with their counts', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/projects?search=${run}`);

  const table = page.getByRole('table', { name: 'Proyectos' });
  await expect(table.getByRole('link', { name: new RegExp(activeName) })).toBeVisible();
  await expect(table.getByRole('link', { name: new RegExp(analysisName) })).toHaveCount(0);
  const quick = page.getByRole('button', { name: 'Filtro rápido: Activos' });
  await expect(quick).toContainText('1');

  await quick.click();
  const menu = quickMenu(page);
  await expect(menu.getByRole('menuitemradio', { name: /En análisis/ })).toContainText('1');
  await expect(menu.getByRole('menuitemradio', { name: /Internos/ })).toContainText('1');
  await expect(menu).toContainText('Cada filtro rápido completa varios filtros a la vez.');
  await menu.getByRole('menuitemradio', { name: /En análisis/ }).click();
  await expect(page).toHaveURL(/state=analisis/);
  await expect(table.getByRole('link', { name: new RegExp(analysisName) })).toBeVisible();

  // A panel chip unmarks the quick filter and the panel counts the other groups' results.
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await expect(
    page.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: /Comercial/ })
  ).toContainText('1');
  await page
    .getByRole('group', { name: 'Estado' })
    .getByRole('button', { name: /^Activo/ })
    .click();
  await expect(page.getByRole('button', { name: 'Filtro rápido' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Filtros/ })).toContainText('1');
  await page.keyboard.press('Escape');

  // «Limpiar» removes every filter and keeps the search.
  await page.getByRole('button', { name: 'Limpiar', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`state=all&search=${run}`));
  await expect(table.getByRole('link', { name: new RegExp(activeName) })).toBeVisible();
  await expect(table.getByRole('link', { name: new RegExp(analysisName) })).toBeVisible();
  await expect(page.getByText('1–2 de 2 proyectos')).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[LIS-10] [PRY-01] touching the actor of a project filters «Proyectos» by it', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/projects?search=${run}`);
  const row = page
    .getByRole('table', { name: 'Proyectos' })
    .getByRole('row', { name: new RegExp(activeName) });
  await row.getByRole('button', { name: clientName }).click();
  await expect(page).toHaveURL(new RegExp(`clientId=${clientId}`));
  await expect(
    page.getByRole('button', { name: `Quitar filtro Actor: ${clientName}` }).first()
  ).toBeVisible();
});

test('[REQ-25] [DEC-48] [LIS-09] «Requisitos»: «Prioridad alta» is Urgente and Alta, sorted by priority, in pages', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements?search=${run}`);

  const table = page.getByRole('region', { name: 'Tabla de requisitos' });
  // «En curso» by default: the requirement in analysis is not there.
  await expect(page.getByRole('button', { name: 'Filtro rápido: En curso' })).toContainText('3');
  await expect(table.getByRole('link', { name: `R786 analisis ${run}` })).toHaveCount(0);

  await page.getByRole('button', { name: /Filtro rápido/ }).click();
  await expect(
    quickMenu(page).getByRole('menuitemradio', { name: /Prioridad alta/ })
  ).toContainText('2');
  await quickMenu(page)
    .getByRole('menuitemradio', { name: /Prioridad alta/ })
    .click();
  await expect(page).toHaveURL(/priority=urgente%2Calta|priority=urgente,alta/);
  await expect(table.getByRole('link')).toHaveCount(2);

  await page.getByRole('button', { name: /^Ordenar:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Prioridad' }).click();
  await expect(table.getByRole('link').first()).toHaveText(`R786 urgente ${run}`);

  // 10 per page: the foot says the range.
  await page.getByRole('combobox', { name: 'Cantidad por página' }).click();
  await page.getByRole('option', { name: '10 por página' }).click();
  await expect(page).toHaveURL(/limit=10/);
  await expect(page.getByText('1–2 de 2 requisitos')).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[REQ-22] [LIS-01] «Requisitos»: «/» goes to the search, which finds a requirement by «#id»', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/requirements?state=all');
  await page.getByRole('heading', { level: 1, name: 'Requisitos' }).click();
  await page.keyboard.press('/');
  const search = page.getByRole('searchbox', { name: 'Buscar requisito' });
  await expect(search).toBeFocused();
  await search.fill(`#${requirementIds.analisis}`);
  const table = page.getByRole('region', { name: 'Tabla de requisitos' });
  await expect(table.getByRole('link', { name: `R786 analisis ${run}` })).toBeVisible();
  await expect(table.getByRole('link')).toHaveCount(1);
});

test('[TAR-21] [TAR-34] [LIS-06] «Tareas»: «Vencidas», the panel counts and touching a project', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/objectives?search=${run}`);

  const table = page.getByRole('region', { name: 'Tabla de tareas' });
  await expect(page.getByRole('button', { name: 'Filtro rápido: Activas' })).toContainText('2');
  await page.getByRole('button', { name: /Filtro rápido/ }).click();
  await expect(quickMenu(page).getByRole('menuitemradio', { name: /Vencidas/ })).toContainText('1');
  await expect(quickMenu(page).getByRole('menuitemradio', { name: /En revisión/ })).toContainText(
    '1'
  );
  await quickMenu(page)
    .getByRole('menuitemradio', { name: /Vencidas/ })
    .click();
  await expect(table.getByRole('link', { name: `T786 vencida ${run}` })).toBeVisible();
  await expect(table.getByRole('link', { name: `T786 futura ${run}` })).toHaveCount(0);

  await page.getByRole('button', { name: /^Filtros/ }).click();
  const finish = page.getByRole('group', { name: 'Finalización' });
  await expect(finish.getByRole('button', { name: /Más adelante/ })).toContainText('1');
  await expect(finish.getByRole('button', { name: /Sin fecha/ })).toContainText('1');
  await page.keyboard.press('Escape');

  await table.getByRole('button', { name: activeName }).click();
  await expect(page).toHaveURL(new RegExp(`projectId=${activeId}`));
  await expect(page.getByRole('button', { name: 'Filtro rápido' })).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[LIS-08] «Tareas» without results: «Ninguna tarea coincide» and «Limpiar filtros y búsqueda»', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/objectives?search=zzz${run}`);
  await expect(page.getByText('Ninguna tarea coincide')).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros y búsqueda' }).click();
  await expect(page).not.toHaveURL(/search=/);
  await expect(page.getByRole('button', { name: /Filtro rápido: Activas/ })).toBeVisible();
});

test('[DOC-04] «Documentación» offers its four quick filters with their counts', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/docs');
  await page.getByRole('button', { name: /Filtro rápido: Todos/ }).click();
  const menu = quickMenu(page);
  await expect(menu.getByRole('menuitemradio')).toHaveCount(4);
  await expect(menu).toContainText('Mis proyectos activos');
  await menu.getByRole('menuitemradio', { name: /Sin tema/ }).click();
  await expect(page).toHaveURL(/sinTema=1/);
  await expect(page.getByRole('button', { name: /Filtro rápido: Sin tema/ })).toBeVisible();
});

test('[CLI-04] «Actores» pages its list with the foot, without «Ver más»', async ({ page }) => {
  await signIn(page);
  await page.goto('/clients?limit=10');
  await expect(page.getByRole('navigation', { name: 'Paginación' })).toBeVisible();
  await expect(page.getByText(/^1–\d+ de \d+ actores$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver más' })).toHaveCount(0);
});

test('[LIS-04] reload and back keep the filters, the search, the order and the page size', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements?search=${run}`);
  await page.getByRole('button', { name: /Filtro rápido/ }).click();
  await quickMenu(page)
    .getByRole('menuitemradio', { name: /Prioridad alta/ })
    .click();
  await page.getByRole('button', { name: /^Ordenar:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Prioridad' }).click();
  await page.getByRole('combobox', { name: 'Cantidad por página' }).click();
  await page.getByRole('option', { name: '10 por página' }).click();
  await expect(page).toHaveURL(/limit=10/);
  const address = page.url();

  const kept = async () => {
    await expect(page.getByRole('button', { name: /Filtro rápido: Prioridad alta/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ordenar: Prioridad' })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Buscar requisito' })).toHaveValue(run);
    await expect(page.getByRole('combobox', { name: 'Cantidad por página' })).toContainText('10');
    const table = page.getByRole('region', { name: 'Tabla de requisitos' });
    await expect(table.getByRole('link', { name: `R786 urgente ${run}` })).toBeVisible();
  };
  await page.reload();
  expect(page.url()).toBe(address);
  await kept();

  await page
    .getByRole('region', { name: 'Tabla de requisitos' })
    .getByRole('link', { name: `R786 urgente ${run}` })
    .click();
  await expect(page).toHaveURL(new RegExp(`/requirements/${requirementIds.urgente}$`));
  await page.goBack();
  expect(page.url()).toBe(address);
  await kept();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[LIS-07] [LIS-03] removing a filter of «Filtrando por» with its × unmarks the quick filter', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/requirements?search=${run}`);
  const table = page.getByRole('region', { name: 'Tabla de requisitos' });
  await expect(table.getByRole('link', { name: `R786 analisis ${run}` })).toHaveCount(0);
  await page
    .getByRole('button', {
      name: 'Quitar filtro Estado: Planificación, En cola, Desarrollo, Revisión',
    })
    .click();
  await expect(page).toHaveURL(/state=all/);
  await expect(page.getByRole('button', { name: 'Filtro rápido' })).toBeVisible();
  await expect(table.getByRole('link', { name: `R786 analisis ${run}` })).toBeVisible();
});

test('[LIS-09] an address with a page past the end shows the last one', async ({ page }) => {
  await signIn(page);
  await page.goto(`/requirements?search=${run}&state=all&limit=10&page=9`);
  await expect(page.getByText('1–5 de 5 requisitos')).toBeVisible();
  await expect(page).not.toHaveURL(/page=9/);
  await expect(
    page
      .getByRole('region', { name: 'Tabla de requisitos' })
      .getByRole('link', { name: `R786 urgente ${run}` })
  ).toBeVisible();
});

test('[LIS-10] [PRY-01] touching the rest of a project row opens its detail', async ({ page }) => {
  await signIn(page);
  await page.goto(`/projects?search=${run}`);
  const row = page
    .getByRole('table', { name: 'Proyectos' })
    .getByRole('row', { name: new RegExp(activeName) });
  // The description cell: the row's link covers it, so a click there is the person's click.
  const box = await row.getByText('e2e requirement 786').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page).toHaveURL(new RegExp(`/projects/${activeId}$`));
});

test('[LIS-11] [REQ-25] a team member sees «(yo)» first in Responsable and «Asignados a mí» shows «Yo»', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await page.goto(`/requirements?search=${run}`);

  await page.getByRole('button', { name: /^Filtros/ }).click();
  await page.getByPlaceholder('Responsable: escribí para buscar').click();
  const first = page.getByRole('menu', { name: 'Responsable' }).getByRole('menuitem').first();
  await expect(first).toHaveText(`${uriel.name} (yo)`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /Filtro rápido/ }).click();
  await quickMenu(page)
    .getByRole('menuitemradio', { name: /Asignados a mí/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`personId=${uriel.id}`));
  await expect(page.getByRole('button', { name: 'Quitar filtro Responsable: Yo' })).toBeVisible();
  const table = page.getByRole('region', { name: 'Tabla de requisitos' });
  await expect(table.getByRole('link', { name: `R786 mio ${run}` })).toBeVisible();
  await expect(table.getByRole('link')).toHaveCount(1);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-04] [PRY-19] «Mis proyectos activos» puts a label per active project of the person who signed in', async ({
  page,
}) => {
  await signIn(page, 'user');
  await page.goto('/docs');
  await page.getByRole('button', { name: /Filtro rápido: Todos/ }).click();
  const option = quickMenu(page).getByRole('menuitemradio', { name: /Mis proyectos activos/ });
  await expect(option).toBeEnabled();
  await expect(option).toContainText('0');
  await option.click();
  await expect(page).toHaveURL(new RegExp(`proyecto=${activeId}(&|$)`));
  await expect(
    page.getByRole('button', { name: /Filtro rápido: Mis proyectos activos/ })
  ).toBeVisible();
  // The project in analysis is not an active project of the person.
  await expect(page).not.toHaveURL(new RegExp(`proyecto=${analysisId}(&|$)`));
});
