import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SCREENS } from './visual/screens';
import { createSeed, removeSeed, type Seed } from './visual/seed';

/**
 * Requirement 793 · Screenshots of the screens of its visual reference (793-AC-02), to put each
 * one next to its reference: in `reports/screenshots/793/`, `tareas-nueva`, `tareas-editar` and
 * `tareas-detalle` with their dark versions (the whole screen at 1440 px, the width of the
 * references) plus each one at 1200 px, and the references in `referencias/`. The state of the
 * specification: Ana Admin (`admin`); «Nueva tarea» empty with «Inicio» on the current day; an
 * existing task with start and estimated finish in «Editar tarea»; in the detail, an active task
 * of a requirement with one responsable, start, finish and attachments.
 *
 * Test data: `visual/seed.ts` (the seed of requirement 134), removed in the after hook (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-793`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/793');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;
const NAMES = [
  'tareas-nueva',
  'tareas-nueva-oscuro',
  'tareas-editar',
  'tareas-editar-oscuro',
  'tareas-detalle',
  'tareas-detalle-oscuro',
];

let seed: Seed;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  seed = await createSeed(run);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  expect(await removeSeed(run), 'what the run left behind').toEqual([]);
});

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(700);
}

/** The app scrolls inside its main column: the viewport grows to the tallest scrolling content. */
async function growToContent(page: Page, width: number) {
  for (let i = 0; i < 3; i++) {
    const { height } = page.viewportSize() ?? { height: 900 };
    const needed = await page.evaluate(() => {
      let extra = 0;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const style = getComputedStyle(el);
        if (!/(auto|scroll)/.test(style.overflowY) || el.getAttribute('role') === 'dialog')
          continue;
        extra = Math.max(extra, el.scrollHeight - el.clientHeight);
      }
      return Math.max(document.documentElement.scrollHeight, window.innerHeight + extra);
    });
    if (needed <= height) return;
    await page.setViewportSize({ width, height: Math.min(needed, 8000) });
    await page.waitForTimeout(300);
  }
}

async function captureReference(browser: Browser, name: string, reference: string) {
  const context = await browser.newContext({ viewport: WIDE });
  try {
    const page = await context.newPage();
    await page.goto(`file://${path.join(REFERENCES, reference)}`);
    await settle(page);
    await page.screenshot({ path: path.join(SHOTS, 'referencias', `${name}.png`), fullPage: true });
  } finally {
    await context.close();
  }
}

for (const screen of SCREENS.filter((s) => NAMES.includes(s.name))) {
  test(`[793-AC-02] ${screen.name}`, async ({ browser }) => {
    for (const old of [`${screen.name}.png`, `${screen.name}-1200.png`]) {
      fs.rmSync(path.join(SHOTS, old), { force: true });
    }
    if (fs.existsSync(path.join(REFERENCES, screen.reference))) {
      await captureReference(browser, screen.name, screen.reference);
    }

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
      await page.goto(screen.route(seed));
      // «Inicio» is what this requirement adds to the three screens.
      await expect(page.getByText('Inicio', { exact: true }).first()).toBeVisible();
      if (screen.dark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await settle(page);
      await growToContent(page, WIDE.width);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}.png`), fullPage: true });
      await page.setViewportSize(NARROW);
      await settle(page);
      await growToContent(page, NARROW.width);
      await page.screenshot({ path: path.join(SHOTS, `${screen.name}-1200.png`), fullPage: true });
    } finally {
      await context.close();
    }
  });
}
