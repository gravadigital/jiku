import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Requirement 786 · Screenshots of the screens of its visual reference (786-AC-01), for
 * `jflow.py visual-pairs 786` to put each one next to its reference: in `reports/screenshots/786/`,
 * each listing light and dark (the whole screen at 1440 px, the width of `pantallas/*.html`) plus
 * each one at 1200 px, and the references in `referencias/`.
 *
 * The state of the specification: Ana Admin (`admin`) on each listing with its default quick
 * filter, local data (whatever the local stack holds; this file creates nothing).
 * «documentacion-por-proyecto» is `/docs` with the label of the first project of the list, as
 * «Ver todos» of a project opens it.
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-786`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/786');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };

type Screen = {
  name: string;
  dark: boolean;
  route: () => string;
  ready: (page: Page) => Promise<void>;
};

let projectId = 0;

const heading = (name: string) => async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 60_000 });
};

const SCREENS: Screen[] = [];
for (const [name, route, title] of [
  ['actores', '/clients', 'Actores'],
  ['proyectos', '/projects', 'Proyectos'],
  ['requisitos', '/requirements', 'Requisitos'],
  ['tareas', '/objectives', 'Tareas'],
  ['documentacion', '/docs', 'Documentación'],
] as const) {
  for (const dark of [false, true]) {
    SCREENS.push({
      name: dark ? `${name}-oscuro` : name,
      dark,
      route: () => route,
      ready: heading(title),
    });
  }
}
for (const dark of [false, true]) {
  SCREENS.push({
    name: dark ? 'documentacion-por-proyecto-oscuro' : 'documentacion-por-proyecto',
    dark,
    route: () => `/docs?proyecto=${projectId}&origen=proyecto`,
    ready: heading('Documentación'),
  });
}

test.beforeAll(async () => {
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  const admin = (
    (await (await fetch(`${IDP_URL}/test/token?user=admin`)).json()) as { access_token: string }
  ).access_token;
  const response = await fetch(`${API_URL}/api/projects?state=activo&limit=1`, {
    headers: { Authorization: `Bearer ${admin}` },
  });
  const projects = (await response.json()) as Array<{ id: number }>;
  expect(projects.length, 'the local stack has an active project').toBeGreaterThan(0);
  projectId = projects[0].id;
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
  test(`[786-AC-01] ${screen.name}`, async ({ browser }) => {
    for (const old of [`${screen.name}.png`, `${screen.name}-1200.png`]) {
      fs.rmSync(path.join(SHOTS, old), { force: true });
    }
    if (fs.existsSync(path.join(REFERENCES, `${screen.name}.html`)))
      await captureReference(browser, screen.name);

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
      await page.goto(screen.route());
      await screen.ready(page);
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
