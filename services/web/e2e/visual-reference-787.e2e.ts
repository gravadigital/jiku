import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Requirement 787 · Screenshots of the screens of its visual reference (787-AC-01), for the pairs
 * of `jflow.py visual-pairs 787`: in `reports/screenshots/787/`, `layout.png` and
 * `layout-oscuro.png`, the topbar alone (the state of the specification: «solo la barra superior
 * con el campo de búsqueda cerrado»), at 1440 px (`-1200` at 1200 px), and the topbar of the
 * references in `referencias/`.
 *
 * Ana Admin (`admin`) on `/projects`, with the docs module of the local stack present. No test
 * data: the topbar of `/projects` shows only its crumb.
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-787`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/787');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };

const SCREENS = [
  { name: 'layout', dark: false },
  { name: 'layout-oscuro', dark: true },
] as const;

test.beforeAll(() => {
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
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
    await page.locator('header.topbar').screenshot({ path: path.join(SHOTS, 'referencias', `${name}.png`) });
  } finally {
    await context.close();
  }
}

for (const screen of SCREENS) {
  test(`[787-AC-01] ${screen.name}`, async ({ browser }) => {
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
      await page.goto('/projects');
      const topbar = page.getByRole('banner');
      // The docs module is present: the field names the documents.
      await expect(
        topbar.getByRole('combobox', { name: 'Buscar proyectos, requisitos, tareas, actores o documentos' })
      ).toBeVisible();
      if (screen.dark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await settle(page);

      await topbar.screenshot({ path: path.join(SHOTS, `${screen.name}.png`) });
      await page.setViewportSize(NARROW);
      await settle(page);
      await topbar.screenshot({ path: path.join(SHOTS, `${screen.name}-1200.png`) });
    } finally {
      await context.close();
    }
  });
}
