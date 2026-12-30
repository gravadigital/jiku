import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDays, dayIn } from '../src/shared/utils/team-time-zone';
import { query } from './visual/seed';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #789 · Screenshots of the screens of its visual reference (789-AC-01), for
 * `jflow.py visual-pairs 789` to put each one next to its reference:
 * `reports/screenshots/789/{carga-de-horas,carga-de-horas-oscuro}.png` at 1440 px wide, full page,
 * and the references themselves in `reports/screenshots/789/referencias/`.
 *
 * The state of the specification: Uriel Usuario (`user`) on «Carga de horas» with today chosen,
 * and his loads relative to the team's today (the reference's dates differ: a decided
 * difference): today−7 8h, today−4 3h, today−3 none, today−2 7h 30m, today−1 4h, today none.
 *
 * Test data: one project with the run marker, from which the worked times hang (they go with
 * it), and Uriel's Persona when the database has none (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-789`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/789');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
const URIEL_USER_ID = '300000000000000002';
const WIDE = { width: 1440, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;

const SCREENS = [
  { name: 'carga-de-horas', dark: false },
  { name: 'carga-de-horas-oscuro', dark: true },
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
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  const admin = ((await (await fetch(`${IDP_URL}/test/token?user=admin`)).json()) as { access_token: string })
    .access_token;
  const today = dayIn(new Date(), TEAM_TZ);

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
    [uriel, addDays(today, -10), today]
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
  const loads: [number, number][] = [
    [-7, 480],
    [-4, 180],
    [-2, 450],
    [-1, 240],
  ];
  for (const [back, minutes] of loads) {
    await api(admin, 'POST', '/worked-times', { personId: uriel, date: addDays(today, back), minutes, projectId });
  }
});

test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds: createdPersonIds });
  expect(await projectsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(700);
}

/** The app scrolls inside its main column: the viewport grows to the content, as the reference shows it whole. */
async function growToContent(page: Page) {
  for (let i = 0; i < 3; i++) {
    const { height } = page.viewportSize() ?? WIDE;
    const needed = await page.evaluate(() => {
      let extra = 0;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
        extra = Math.max(extra, el.scrollHeight - el.clientHeight);
      }
      return Math.max(document.documentElement.scrollHeight, window.innerHeight + extra);
    });
    if (needed <= height) return;
    await page.setViewportSize({ width: WIDE.width, height: Math.min(needed, 8000) });
    await page.waitForTimeout(300);
  }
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
  test(`[789-AC-01] ${screen.name}`, async ({ browser }) => {
    fs.rmSync(path.join(SHOTS, `${screen.name}.png`), { force: true });
    if (fs.existsSync(path.join(REFERENCES, `${screen.name}.html`))) await captureReference(browser, screen.name);

    const theme = screen.dark ? 'dark' : 'light';
    const context = await browser.newContext({ viewport: WIDE });
    await context.addCookies([{ name: 'jiku.theme', value: theme, domain: HOST, path: '/' }]);
    await context.addInitScript((value) => window.localStorage.setItem('jiku.theme', value), theme);
    try {
      const page = await context.newPage();
      await signIn(page);
      await page.goto('/worked-times');
      await settle(page);
      // The state: today chosen, the window's days and the alert drawn.
      const cards = page.getByRole('radiogroup', { name: 'Elegir día a cargar' }).getByRole('radio');
      await expect(cards).toHaveCount(11);
      await expect(cards.nth(10)).toHaveAttribute('aria-checked', 'true');
      if (screen.dark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await growToContent(page);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}.png`), fullPage: true });
    } finally {
      await context.close();
    }
  });
}
