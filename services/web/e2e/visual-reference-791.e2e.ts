import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDays, dayIn, weekdayOf } from '../src/shared/utils/team-time-zone';
import { query } from './visual/seed';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 791 · Screenshots of the screens of its visual reference (791-AC-01), for
 * `jflow.py visual-pairs 791` to put each one next to its reference: in `reports/screenshots/791/`,
 * `reporte-de-horas.png` and `reporte-de-horas-oscuro.png` (the whole screen at 1440 px, the width of
 * `pantallas/reporte-de-horas.html`) plus each one at 1200 px, and the references in `referencias/`.
 *
 * The state of the specification: Ana Admin (`admin`) on `/worked-times/report`, «Esta semana»,
 * «Por persona», no filter nor search, with people below «horas por día» on working days already
 * over and days without loads. The loads are seeded in the database for this week, relative to the
 * team's today (only the days before it can be red; on a Monday none is).
 *
 * Test data: three people whose last name carries the run marker and two projects named with it,
 * removed at the end (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-791`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/791');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;

const today = dayIn(new Date(), TEAM_TZ);
const MONDAY = addDays(today, -((weekdayOf(today) + 6) % 7));

const SCREENS = [
  { name: 'reporte-de-horas', dark: false },
  { name: 'reporte-de-horas-oscuro', dark: true },
] as const;

const createdPersonIds: number[] = [];

async function api(token: string, method: string, url: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url} answered ${response.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

test.beforeAll(async () => {
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  const admin = ((await (await fetch(`${IDP_URL}/test/token?user=admin`)).json()) as { access_token: string })
    .access_token;
  const { hoursPerDay } = (await api(admin, 'GET', '/settings/hours-per-day')) as { hoursPerDay: number };
  expect(hoursPerDay, 'the state of the reference is «horas por día» = 6').toBe(6);

  const projects: number[] = [];
  for (const [name, code, type] of [
    [`Videoconferencia ${run}`, `V${run}`, 'comercial'],
    [`Gestión interna ${run}`, `G${run}`, 'interno'],
  ] as const) {
    await api(admin, 'POST', '/projects', {
      name,
      code: code.slice(0, 10).toUpperCase(),
      status: 'activo',
      type,
      description: 'Visual reference of requirement 791.',
      initDate: '2026-01-01',
    });
    const [{ id }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [name]);
    projects.push(id);
  }
  // Each person's minutes from Monday to Friday of this week, only up to today: Lautaro short and
  // with empty days, Andrés complete but one short day, Lucía complete.
  const week: [string, number[][]][] = [
    ['Lautaro', [[180, 0], [0, 0], [300, 150], [240, 0], [0, 0]]],
    ['Andrés', [[480, 0], [300, 180], [180, 0], [300, 0], [420, 0]]],
    ['Lucía', [[360, 120], [240, 240], [480, 0], [360, 120], [480, 0]]],
  ];
  for (const [first, days] of week) {
    const [{ id }] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, $2, true, true, '2026-01-01', now(), now()) RETURNING id`,
      [first, `Ejemplo ${run}`]
    );
    createdPersonIds.push(id);
    for (let offset = 0; offset < days.length; offset++) {
      const date = addDays(MONDAY, offset);
      if (date > today) break;
      for (let p = 0; p < projects.length; p++) {
        if (days[offset][p] === 0) continue;
        await query(
          `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
           VALUES ($1::date, $2, $3, $4, now(), now())`,
          [date, days[offset][p], projects[p], id]
        );
      }
    }
  }
});

test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds: createdPersonIds });
  expect(await projectsNamed(query, run)).toEqual([]);
});

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(700);
}

async function captureReference(browser: Browser, name: string) {
  const context = await browser.newContext({ viewport: WIDE });
  try {
    const page = await context.newPage();
    await page.goto(`file://${path.join(REFERENCES, `${name}.html`)}`);
    await settle(page);
    await page.screenshot({ path: path.join(SHOTS, 'referencias', `${name}.png`), fullPage: true });
  } finally {
    await context.close();
  }
}

for (const screen of SCREENS) {
  test(`[791-AC-01] ${screen.name}`, async ({ browser }) => {
    for (const old of fs.readdirSync(SHOTS).filter((f) => f.startsWith(screen.name) && f.endsWith('.png'))) {
      if (old === `${screen.name}.png` || old === `${screen.name}-1200.png`) fs.rmSync(path.join(SHOTS, old));
    }
    if (fs.existsSync(path.join(REFERENCES, `${screen.name}.html`))) await captureReference(browser, screen.name);

    const theme = screen.dark ? 'dark' : 'light';
    const context = await browser.newContext({ viewport: WIDE });
    await context.addCookies([{ name: 'jiku.theme', value: theme, domain: HOST, path: '/' }]);
    await context.addInitScript((value) => window.localStorage.setItem('jiku.theme', value), theme);
    try {
      const page = await context.newPage();
      await page.goto('/login');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await page.locator('a[data-user="admin"]').click();
      await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
      await page.goto('/worked-times/report');
      await expect(page.getByRole('button', { name: /Lautaro Ejemplo/ })).toBeVisible();
      await expect(page.getByRole('group', { name: 'Encabezado' })).toContainText('Lun');
      if (screen.dark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await settle(page);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}.png`), fullPage: true });
      await page.setViewportSize(NARROW);
      await settle(page);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}-1200.png`), fullPage: true });
    } finally {
      await context.close();
    }
  });
}
