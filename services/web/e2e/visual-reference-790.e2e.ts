import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { mondayOfWeekIn } from '../src/shared/utils/team-time-zone';
import { query } from './visual/seed';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 790 · Screenshots of the screens of its visual reference (790-AC-01), for
 * `jflow.py visual-pairs 790` to put each one next to its reference: in `reports/screenshots/790/`,
 * `asignacion.png` and `asignacion-oscuro.png` (the whole screen at 1440 px, the width of
 * `pantallas/asignacion.html`) plus each one at 1200 px, and the references in `referencias/`.
 *
 * The state of the specification: Ana Admin (`admin`) on `/time-allocation`, the current week with
 * allocations, «En análisis» folded (as the screen opens). The allocations of the run's people are
 * merged into what the current week already had, through the api (saving replaces the week).
 *
 * Test data: four people whose last name carries the run marker and six projects named with it,
 * removed at the end with their allocations (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-790`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/790');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;

const SCREENS = [
  { name: 'asignacion', dark: false },
  { name: 'asignacion-oscuro', dark: true },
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
  for (const [name, code, status, type] of [
    [`8Ag - QA Automatization ${run}`, `Q${run}`, 'activo', 'comercial'],
    [`EXO - Videoconferencia ${run}`, `E${run}`, 'activo', 'comercial'],
    [`Gestión interna ${run}`, `G${run}`, 'activo', 'interno'],
    [`Telescopio ${run}`, `T${run}`, 'activo', 'investigacion'],
    [`Propuesta Acme ${run}`, `P${run}`, 'analisis', 'propuesta'],
    [`Sensores ${run}`, `S${run}`, 'analisis', 'comercial'],
  ] as const) {
    await api(admin, 'POST', '/projects', {
      name,
      code: code.slice(0, 10).toUpperCase(),
      status,
      type,
      description: 'Visual reference of requirement 790.',
      initDate: '2026-01-01',
    });
    const [{ id }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [name]);
    projects.push(id);
  }
  for (const first of ['Lautaro', 'Andrés', 'Darío', 'Luca']) {
    const [{ id }] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, $2, true, true, '2026-01-01', now(), now()) RETURNING id`,
      [first, `Ejemplo ${run}`]
    );
    createdPersonIds.push(id);
  }
  // Hours of each person in each active project (multiples of 3 h, the menu's steps): Luca is over
  // his 30 h; Lautaro is short.
  const hours = [
    [12, 0, 6, 0],
    [9, 12, 0, 6],
    [0, 12, 12, 0],
    [15, 0, 9, 12],
  ];
  const monday = mondayOfWeekIn(new Date(), TEAM_TZ);
  const current = (await api(admin, 'GET', `/week-assigned-times?weekStart=${monday}`)) as {
    allocations: Array<{ personId: number; projectId: number; minutes: number }>;
  };
  const ours = hours.flatMap((row, p) =>
    row.flatMap((h, j) => (h > 0 ? [{ personId: createdPersonIds[p], projectId: projects[j], minutes: h * 60 }] : []))
  );
  const keep = current.allocations.map(({ personId, projectId, minutes }) => ({ personId, projectId, minutes }));
  await api(admin, 'PUT', '/week-assigned-times', { weekStart: monday, allocations: [...keep, ...ours] });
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
  test(`[790-AC-01] ${screen.name}`, async ({ browser }) => {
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
      await page.goto('/time-allocation');
      await expect(page.getByRole('rowheader', { name: `EXO - Videoconferencia ${run}` })).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole('button', { name: /^En análisis/ })).toHaveAttribute('aria-expanded', 'false');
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
