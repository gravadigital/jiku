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
 * #788 · Screenshots of the screens of its visual reference (788-AC-01), for
 * `jflow.py visual-pairs 788` to put each one next to its reference: in `reports/screenshots/788/`,
 * `sidebar.png` (the sidebar alone, 240 × 900 as `pantallas/sidebar.html`), `layout.png` and
 * `layout-oscuro.png` (the whole screen at 1440 px) plus each one at 1200 px, and the references
 * themselves in `referencias/`.
 *
 * The state of the specification: Uriel Usuario (`user`) on `/projects` on a Friday with 3 h on
 * Monday, nothing on Tuesday, 7 h 30 m on Wednesday, 4 h on Thursday, nothing today and the other
 * working days of the window complete, «horas por día» = 6. The browser's clock is fixed on the
 * most recent Friday of the team's calendar (the sidebar counts its days in the browser, in the
 * team time zone); the loads are seeded in the database relative to that Friday.
 *
 * Test data: one project with the run marker, from which the worked times hang (they go with it),
 * and Uriel's Persona when the database has none (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-788`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/788');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const URIEL_USER_ID = '300000000000000002';
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const SIDEBAR = { width: 240, height: 900 };
const run = `w${Date.now().toString(36).slice(-6)}`;

const today = dayIn(new Date(), TEAM_TZ);
const FRIDAY = addDays(today, -((weekdayOf(today) - 5 + 7) % 7));
/** Noon of the Friday in the team's zone: the same calendar day in every zone from UTC−11 to UTC+8. */
const FRIDAY_NOON = new Date(`${FRIDAY}T15:00:00Z`);

const SCREENS = [
  { name: 'sidebar', dark: false, sidebarOnly: true },
  { name: 'layout', dark: false, sidebarOnly: false },
  { name: 'layout-oscuro', dark: true, sidebarOnly: false },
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

  const existing = await query<{ id: number }>('SELECT id FROM people WHERE user_id = $1 ORDER BY id LIMIT 1', [
    URIEL_USER_ID,
  ]);
  let uriel = existing[0]?.id;
  if (!uriel) {
    [{ id: uriel }] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
       VALUES ('Uriel', $1, true, true, '2026-01-01', now(), now(), $2) RETURNING id`,
      [`Usuario ${run}`, URIEL_USER_ID]
    );
    createdPersonIds.push(uriel);
  }
  const [{ count }] = await query<{ count: string }>(
    `SELECT (SELECT count(*) FROM worked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3)
          + (SELECT count(*) FROM unworked_times WHERE person_id = $1 AND date BETWEEN $2 AND $3) AS count`,
    [uriel, addDays(FRIDAY, -10), FRIDAY]
  );
  expect(Number(count), 'Uriel Usuario has loads of his own in the window: the capture would not be the state').toBe(0);

  const name = `Portal de socios ${run}`;
  await api(admin, 'POST', '/projects', {
    name,
    code: `PS${run}`.slice(0, 10).toUpperCase(),
    status: 'activo',
    type: 'comercial',
    description: 'Portal web para que los socios consulten su cuenta.',
    initDate: '2026-03-02',
  });
  const [{ id: projectId }] = await query<{ id: number }>('SELECT id FROM projects WHERE name = $1', [name]);
  // The week before complete (Tuesday to Friday of the window), then Monday 3h, Wednesday 7h 30m, Thursday 4h.
  const loads: [number, number][] = [[-10, 360], [-9, 360], [-8, 360], [-7, 360], [-4, 180], [-2, 450], [-1, 240]];
  for (const [back, minutes] of loads) {
    await query(
      `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
       VALUES ($1::date, $2, $3, $4, now(), now())`,
      [addDays(FRIDAY, back), minutes, projectId, uriel]
    );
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

async function captureReference(browser: Browser, name: string, viewport: { width: number; height: number }) {
  const context = await browser.newContext({ viewport });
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
  test(`[788-AC-01] ${screen.name}`, async ({ browser }) => {
    for (const old of fs.readdirSync(SHOTS).filter((f) => f === `${screen.name}.png` || f.startsWith(`${screen.name}-1200`))) {
      fs.rmSync(path.join(SHOTS, old), { force: true });
    }
    await captureReference(browser, screen.name, screen.sidebarOnly ? SIDEBAR : WIDE);

    const theme = screen.dark ? 'dark' : 'light';
    const context = await browser.newContext({ viewport: WIDE });
    await context.addCookies([{ name: 'jiku.theme', value: theme, domain: HOST, path: '/' }]);
    await context.addInitScript((value) => window.localStorage.setItem('jiku.theme', value), theme);
    try {
      const page = await context.newPage();
      await page.goto('/login');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await page.locator('a[data-user="user"]').click();
      await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
      // The browser lives on the Friday of the reference; the server keeps its own clock.
      await page.clock.setFixedTime(FRIDAY_NOON);
      await page.goto('/projects');
      const nav = page.getByRole('navigation', { name: 'Navegación principal' });
      // The state: three days short (not today, DEC-40) and «0h / 6h».
      await expect(nav.getByTitle('Días con horas faltantes')).toHaveText('3');
      await expect(nav.getByRole('group', { name: 'Horas de hoy' })).toContainText('0h / 6h');
      if (screen.dark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await settle(page);

      if (screen.sidebarOnly) {
        await nav.screenshot({ path: path.join(SHOTS, `${screen.name}.png`) });
        return;
      }
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}.png`) });
      await page.setViewportSize(NARROW);
      await settle(page);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}-1200.png`) });
    } finally {
      await context.close();
    }
  });
}
