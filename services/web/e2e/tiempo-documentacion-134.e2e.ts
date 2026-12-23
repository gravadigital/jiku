import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 134 · the time and documentation screens of the redesign: «Carga de horas» with its
 * 11 day cards of the load window (requirement 789) and the presence / absence control (HOR-08, AUS-09), «Reporte de horas» with its
 * period, grouping and metric cards (HOR-16), «Documentación» opening on the list of every document
 * with no grouped home (DOC-04), the document and its editor (the fake docs module grants the edit
 * reservation), and the «Nuevo documento» dialog on the dark tokens.
 *
 * Test data: the absence AUS-09 records, for the signed-in administrator on the day the screen
 * opens with; it is removed through the screen («Borrar») and, if the test stops before, by the
 * after hook (the absences created after the run started, of that person and day). No project is
 * created; the after hook still checks that nothing carries the run marker (#704).
 */
const run = Date.now().toString(36);
// The one document of the fake docs module (deploy/test/fake-docs), the only one it can lock.
const FAKE_DOCUMENT_ID = '01KE2E00000000000000000D0C';
const FAKE_DOCUMENT_TITLE = 'Documento público de prueba';
let absenceIdsBefore: number[] = [];
// The fake-idp administrator's Persona: «Carga de horas» loads for it by default (HOR-02). A clean
// database has none, so the suite creates one with its run marker and removes it at the end.
const ADMIN_USER_ID = '300000000000000001';
const createdPersonIds: number[] = [];

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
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

async function absenceIds(): Promise<number[]> {
  return (await query<{ id: number }>('SELECT id FROM unworked_times')).map((row) => row.id);
}

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

test.beforeAll(async () => {
  absenceIdsBefore = await absenceIds();
  const existing = await query<{ id: number }>('SELECT id FROM people WHERE user_id = $1 LIMIT 1', [
    ADMIN_USER_ID,
  ]);
  if (!existing[0]) {
    const [person] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
       VALUES ('Ana', $1, true, true, '2026-01-01', now(), now(), $2) RETURNING id`,
      [`Admin ${run}`, ADMIN_USER_ID]
    );
    createdPersonIds.push(person.id);
  }
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  const created = (await absenceIds()).filter((id) => !absenceIdsBefore.includes(id));
  if (created.length > 0) {
    await query('DELETE FROM unworked_times WHERE id = ANY($1::int[])', [created]);
  }
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds: createdPersonIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect((await absenceIds()).filter((id) => !absenceIdsBefore.includes(id))).toEqual([]);
});

test('[HOR-08] [AUS-09] «Carga de horas» offers the 11 days of the window and records an absence with the reason chips', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/worked-times');

  await expect(page.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeVisible();
  const days = page.getByRole('radiogroup', { name: 'Elegir día a cargar' });
  await expect(days.getByRole('radio')).toHaveCount(11);
  // HOR-08 (requirement 789): the team's current day, the last card, is the default.
  await expect(days.getByRole('radio').nth(10)).toHaveAttribute('aria-checked', 'true');
  await expect(days.getByRole('radio').nth(10)).toContainText('Hoy');

  // AUS-09: «Ausente» chooses the reason and the time with the same buttons.
  const mode = page.getByRole('group', { name: 'Modo de asistencia' });
  await mode.getByRole('button', { name: 'Ausente' }).click();
  const reasons = page.getByRole('radiogroup', { name: 'Motivo de ausencia' });
  await expect(reasons.getByRole('radio')).toHaveCount(9);
  await reasons.getByRole('radio').first().click();
  await expect(reasons.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  await page
    .getByRole('radiogroup', { name: 'Minutos' })
    .getByRole('radio', { name: '10' })
    .click();
  await page.getByRole('button', { name: 'Cargar', exact: true }).click();

  await expect(page.getByText('Ausencia registrada exitosamente')).toBeVisible();
  // On save the screen goes back to «Presente».
  await expect(mode.getByRole('button', { name: 'Presente' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // The absence is in the day's loads; it is removed through the screen, with its confirmation.
  const loads = page.getByRole('region', { name: 'Cargas del día' });
  const absence = loads.getByRole('button', { name: /Borrar/ }).last();
  await absence.click();
  await page
    .getByRole('dialog', { name: 'Eliminar ausencia' })
    .getByRole('button', { name: 'Eliminar' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Eliminar ausencia' })).toHaveCount(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[HOR-16] «Reporte de horas» opens on «Esta semana», grouped by person, with the four metric cards', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/worked-times/report');

  await expect(page.getByRole('heading', { level: 1, name: 'Reporte de horas' })).toBeVisible();
  const bar = page.getByRole('toolbar', { name: 'Opciones del reporte' });
  await expect(bar.getByRole('button', { name: /^Período/ })).toContainText('Esta semana');
  await expect(bar.getByRole('button', { name: 'Por persona' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(bar.getByRole('button', { name: 'Por proyecto' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  for (const label of ['Total horas', 'Personas', 'Proyectos', 'Promedio / persona']) {
    await expect(page.getByRole('main').getByText(label, { exact: true })).toBeVisible();
  }

  // The five periods are the options of the «Período» menu.
  await bar.getByRole('button', { name: /^Período/ }).click();
  for (const name of [
    'Esta semana',
    'Semana pasada',
    'Este mes',
    'Mes pasado',
    'Rango personalizado',
  ]) {
    await expect(page.getByRole('menuitemradio', { name })).toBeVisible();
  }
  await page.keyboard.press('Escape');

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-04] «Documentación» opens on the list of every document, with no grouped home', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto('/docs');

  await expect(page.getByRole('heading', { level: 1, name: 'Documentación' })).toBeVisible();
  await expect(page.getByPlaceholder(/^Buscá texto/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solo visibles para el cliente' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await expect(page.getByRole('button', { name: /Ordenar por.*Más recientes/ })).toBeVisible();
  await expect(page.getByText('En mis proyectos activos')).toHaveCount(0);
  await expect(page.getByText('Editados recientemente')).toHaveCount(0);
  // The fake docs module lists no document: the list invites to create the first one.
  await expect(
    page.getByText('Todavía no hay documentos. Creá el primero con «Nuevo documento».')
  ).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[134-AC-01] the «Nuevo documento» dialog follows the dark tokens', async ({ page }) => {
  await signIn(page);
  await page.goto('/docs');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.getByRole('button', { name: 'Nuevo documento' }).click();

  const dialog = page.getByRole('dialog', { name: 'Nuevo documento' });
  await expect(dialog).toBeVisible();
  const colors = await dialog.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.background = 'var(--raised)';
    probe.style.color = 'var(--text)';
    document.body.appendChild(probe);
    const expected = getComputedStyle(probe);
    const shown = getComputedStyle(element);
    const result = {
      background: shown.backgroundColor,
      raised: expected.backgroundColor,
      color: shown.color,
      text: expected.color,
    };
    probe.remove();
    return result;
  });
  expect(colors.background).toBe(colors.raised);
  expect(colors.background).not.toBe('rgb(255, 255, 255)');
  expect(colors.color).toBe(colors.text);
  await page.keyboard.press('Escape');
});

test('[134-AC-01] the document opens its editor: the fake docs module grants the edit reservation', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/docs/${FAKE_DOCUMENT_ID}`);

  await expect(page.getByRole('heading', { level: 1, name: FAKE_DOCUMENT_TITLE })).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Información del documento' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Editar' }).click();

  // The notice of the design: «Estás editando.» in bold, then the rest.
  const editingNotice = page.locator('p', {
    hasText: 'Nadie más puede guardar este documento hasta que guardes o canceles.',
  });
  await expect(editingNotice).toBeVisible();
  await expect(editingNotice.locator('b')).toHaveText('Estás editando.');
  // «Cancelar» and «Guardar» are in the header, beside the title (requirement 134).
  const header = page.locator('header').filter({ has: page.getByRole('heading', { level: 1 }) });
  await expect(header.getByRole('button', { name: 'Guardar' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Cancelar' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Editor markdown' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Vista previa' })).toBeVisible();

  // Nothing changed: «Cancelar» releases the reservation and goes back to reading.
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible();

  expect(errors, errors.join('\n')).toEqual([]);
});
