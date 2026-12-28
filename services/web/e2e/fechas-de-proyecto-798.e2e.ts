import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { addDays, dayIn } from '../src/shared/utils/team-time-zone';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 798 · the start date and the estimated close of a project are calendar days (PRY-20,
 * DEC-63): the same day with a browser west and east of UTC in «Proyectos», the detail and the form
 * of the project and the detail of the actor; «Editar» without touching them keeps them
 * (798-AC-02); and only a close before the team's day is overdue (PRY-01).
 *
 * The two browsers are 25 hours apart, so at any moment at least one is on another day than the team.
 */
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const SHOTS = '../../reports/screenshots/798';
// Every actor and project this file creates carries the run in its name: the cleanup finds them.
const run = Date.now().toString(36);

async function api(method: string, path: string, body?: unknown) {
  const { access_token: token } = await (await fetch(`${IDP_URL}/test/token?user=admin`)).json();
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

/** The stored instants, as text in UTC: the driver would convert them to the zone of this process. */
const storedDates = (name: string) =>
  query<{ init: string; end: string | null }>(
    `SELECT to_char(init_date AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.MS') AS init,
            to_char(end_date AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.MS') AS "end"
       FROM projects WHERE name = $1`,
    [name]
  );

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

async function shoot(page: Page, name: string) {
  for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

const display = (day: string) => day.split('-').reverse().join('/');

for (const [where, timezoneId] of [['oeste', 'Pacific/Pago_Pago'], ['este', 'Pacific/Kiritimati']] as const) {
  test.describe(`with the browser in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('[PRY-20] [798-AC-02] the day chosen is the one stored and shown everywhere, and «Editar» without touching it keeps it', async ({ page }) => {
      const clientName = `Actor 798 ${where} ${run}`;
      await api('POST', '/clients', { name: clientName, description: '' });
      const client = ((await api('GET', '/clients')) as Array<{ id: number; name: string }>).find((c) => c.name === clientName)!;
      const name = `Proyecto 798 ${where} ${run}`;
      const errors = collectBrowserErrors(page);
      await signIn(page);

      await page.goto(`/projects/new?clientId=${client.id}`);
      await expect(page.getByRole('combobox', { name: /^Cliente/ })).toContainText(clientName);
      await page.getByRole('textbox', { name: /^Nombre/ }).fill(name);
      await page.getByRole('textbox', { name: /^Código/ }).fill('F798');
      await page.getByRole('textbox', { name: /^Descripción/ }).fill('Días de calendario');
      await page.getByRole('combobox', { name: /^Tipo/ }).click();
      await page.getByRole('option', { name: 'Interno' }).click();
      await page.getByLabel(/^Fecha de inicio/).fill('2026-03-02');
      await page.getByLabel(/^Fecha de cierre estimada/).fill('2026-06-01');
      await page.getByRole('button', { name: 'Crear proyecto' }).click();
      await expect(page).toHaveURL(/\/projects\/\d+$/);
      const stored = [{ init: '2026-03-02 00:00:00.000', end: '2026-06-01 00:00:00.000' }];
      expect(await storedDates(name)).toEqual(stored);

      // The detail: «Desde», «Inicio» and «Cierre estimado».
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(page.getByRole('main').getByText('02/03/2026')).toHaveCount(2);
      await expect(page.getByRole('main').getByText('01/06/2026')).toHaveCount(1);
      await shoot(page, `proyecto-detalle-${where}`);

      // The form: the same days; saving without touching them changes nothing.
      await page.getByRole('link', { name: 'Editar' }).click();
      await expect(page.getByLabel(/^Fecha de inicio/)).toHaveValue('2026-03-02');
      await expect(page.getByLabel(/^Fecha de cierre estimada/)).toHaveValue('2026-06-01');
      await shoot(page, `proyecto-editar-${where}`);
      await page.getByRole('textbox', { name: /^Descripción/ }).fill('Editado sin tocar las fechas');
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.getByText('Proyecto editado con éxito')).toBeVisible();
      await expect
        .poll(async () => query<{ description: string }>('SELECT description FROM projects WHERE name = $1', [name]))
        .toEqual([{ description: 'Editado sin tocar las fechas' }]);
      expect(await storedDates(name)).toEqual(stored);

      // «Proyectos» and the detail of the actor.
      await page.goto(`/projects?state=analisis&search=${encodeURIComponent(name)}`);
      const row = page.getByRole('table', { name: 'Proyectos' }).getByRole('row', { name: new RegExp(name) });
      await expect(row).toContainText('02/03/2026');
      await expect(row).toContainText('01/06/2026');
      await shoot(page, `proyectos-${where}`);
      await page.goto(`/clients/${client.id}`);
      await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
      const ofActor = page.getByRole('table', { name: 'Proyectos del actor' }).getByRole('row', { name: new RegExp(name) });
      await expect(ofActor).toContainText('02/03/2026');
      await expect(ofActor).toContainText('01/06/2026');
      await shoot(page, `actor-detalle-${where}`);

      expect(errors, errors.join('\n')).toEqual([]);
    });

    test('[PRY-01] [PRY-20] a project that closes on the team day is not overdue; one that closed the day before is, by one day', async ({ page }) => {
      const today = dayIn(new Date(), TEAM_TZ);
      const yesterday = addDays(today, -1);
      const project = (what: string, endDate: string) =>
        api('POST', '/projects', {
          name: `Cierra ${what} 798 ${where} ${run}`, code: 'C798', status: 'activo', type: 'comercial',
          description: 'e2e requirement 798', initDate: '2026-01-01', endDate,
        });
      await project('hoy', today);
      await project('ayer', yesterday);
      const errors = collectBrowserErrors(page);
      await signIn(page);

      await page.goto(`/projects?search=${encodeURIComponent(`798 ${where} ${run}`)}`);
      const table = page.getByRole('table', { name: 'Proyectos' });
      const closesToday = table.getByRole('row', { name: /Cierra hoy/ });
      await expect(closesToday).toContainText(display(today));
      await expect(closesToday.locator('[title^="Vencida hace"]')).toHaveCount(0);
      const closedYesterday = table.getByRole('row', { name: /Cierra ayer/ });
      await expect(closedYesterday).toContainText(display(yesterday));
      await expect(closedYesterday.locator('[title="Vencida hace 1 día"]')).toBeVisible();
      await shoot(page, `proyectos-vencido-${where}`);
      expect(dayIn(new Date(), TEAM_TZ), 'the team day changed while the test ran').toBe(today);

      expect(errors, errors.join('\n')).toEqual([]);
    });
  });
}
