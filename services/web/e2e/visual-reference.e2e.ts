import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { SCREENS, type Role, type Screen } from './visual/screens';
import { createSeed, removeSeed, type Seed } from './visual/seed';

/**
 * #134 · Screenshots of every screen of the visual reference (the «Referencia visual» table of the
 * specification), for `jflow.py visual-pairs 134` to put each one next to its reference
 * (134-AC-01): `reports/screenshots/134/{screen}.png` at 1440 px wide, full page, in the theme of
 * the row, plus `{screen}-1200.png` for the light screens. `sidebar` is the sidebar alone. The
 * references themselves are rendered too, to `reports/screenshots/134/referencias/{screen}.png`,
 * at the same size.
 *
 * Each screen is its own test and never fails for a control or a route that does not exist yet:
 * it is skipped with the reason, and the list of what could not be captured is written to
 * `reports/screenshots/134/capture.log`.
 *
 * Test data: `visual/seed.ts`, removed in the after hook (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference`.
 */
test.describe.configure({ timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/134');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;

let seed: Seed;
const sessions = new Map<Exclude<Role, null>, Awaited<ReturnType<BrowserContext['storageState']>>>();
const log: string[] = [];

test.beforeAll(async () => {
  test.setTimeout(300_000);
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  seed = await createSeed(run);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  fs.writeFileSync(path.join(SHOTS, 'capture.log'), `${log.join('\n')}\n`);
  console.warn(`\n#134 capture (run ${run}):\n${log.join('\n')}`);
  expect(await removeSeed(run), 'what the run left behind').toEqual([]);
});

async function signIn(page: Page, role: Exclude<Role, null>) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator(`a[data-user="${role}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/** A context with the theme of the row (the cookie the root layout reads, and localStorage) and the role's session. */
async function contextFor(browser: Browser, screen: Screen): Promise<BrowserContext> {
  const theme = screen.dark ? 'dark' : 'light';
  const context = await browser.newContext({
    viewport: WIDE,
    storageState: screen.role ? sessions.get(screen.role) : undefined,
  });
  await context.addCookies([{ name: 'jiku.theme', value: theme, domain: HOST, path: '/' }]);
  await context.addInitScript((value) => window.localStorage.setItem('jiku.theme', value), theme);
  if (screen.role && !sessions.has(screen.role)) {
    const page = await context.newPage();
    await signIn(page, screen.role);
    sessions.set(screen.role, await context.storageState());
    await page.close();
  }
  return context;
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(700);
}

async function open(page: Page, screen: Screen): Promise<number> {
  const response = await page.goto(screen.route(seed));
  // A session that expired: sign in again and go back.
  if (screen.role && /\/login/.test(page.url()) && !/\/login/.test(screen.route(seed))) {
    await signIn(page, screen.role);
    sessions.set(screen.role, await page.context().storageState());
    return (await page.goto(screen.route(seed)))?.status() ?? 0;
  }
  return response?.status() ?? 0;
}

/** Opens what the row's state asks for. Throws with a readable reason when the control is missing. */
async function act(page: Page, screen: Screen): Promise<string> {
  const find = async (what: string, ...candidates: ReturnType<Page['locator']>[]) => {
    for (const candidate of candidates) {
      if (await candidate.first().isVisible().catch(() => false)) return candidate.first();
    }
    throw new Error(`no ${what} on the screen`);
  };
  switch (screen.action) {
    case 'edit-client': {
      const pencil = await find(
        'edit pencil of an actor («Editar …»)',
        page.getByRole('button', { name: new RegExp(`^Editar .*${run}`) }),
        page.getByRole('link', { name: new RegExp(`^Editar .*${run}`) }),
        page.getByRole('button', { name: /^Editar/ }),
        page.getByRole('link', { name: /^Editar/ })
      );
      await pencil.click();
      // The reference opens a dialog; until the screen does, the pencil goes to the edit page.
      await expect
        .poll(async () => (await page.getByRole('dialog').isVisible()) || /\/clients\/edit\//.test(page.url()), {
          timeout: 15_000,
        })
        .toBe(true)
        .catch(() => {
          throw new Error('the pencil opened neither a «Editar actor» dialog nor the edit page');
        });
      if (!(await page.getByRole('dialog').isVisible())) return 'NOTE: the pencil opens the edit page, not a dialog';
      break;
    }
    case 'new-document': {
      const button = await find(
        '«Nuevo documento» button',
        page.getByRole('button', { name: 'Nuevo documento', exact: true }),
        page.getByRole('button', { name: /Nuevo documento/ })
      );
      await button.click();
      await find('«Nuevo documento» dialog', page.getByRole('dialog'));
      break;
    }
    case 'edit-document': {
      const button = await find(
        '«Editar» button of the document',
        page.getByRole('button', { name: 'Editar', exact: true }),
        page.getByRole('link', { name: 'Editar', exact: true })
      );
      await button.click();
      // Edit mode holds the edit reservation and hides «Editar»; without it the screen stays in reading mode.
      await button.waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
      if (await button.isVisible()) {
        const notice = (await page.getByRole('alert').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ').trim();
        throw new Error(`edit mode not reached${notice ? ` («${notice}»)` : ''}`);
      }
      break;
    }
    default:
      break;
  }
  return '';
}

/**
 * The app scrolls inside its main column, so a full-page screenshot of a 900 px viewport would cut
 * the content: the viewport grows to the tallest scrolling content (the page, or any element that
 * scrolls vertically), like the reference shows the whole screen.
 */
async function growToContent(page: Page, width: number) {
  for (let i = 0; i < 3; i++) {
    const { height } = page.viewportSize() ?? { height: 900 };
    const needed = await page.evaluate(() => {
      let extra = 0;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const style = getComputedStyle(el);
        if (!/(auto|scroll)/.test(style.overflowY) || el.getAttribute('role') === 'dialog') continue;
        extra = Math.max(extra, el.scrollHeight - el.clientHeight);
      }
      return Math.max(document.documentElement.scrollHeight, window.innerHeight + extra);
    });
    if (needed <= height) return;
    await page.setViewportSize({ width, height: Math.min(needed, 8000) });
    await page.waitForTimeout(300);
  }
}

/** Removes the screenshots of an earlier run, so a screen that is not captured now shows as missing. */
function removeOld(screen: Screen) {
  for (const name of [`${screen.name}.png`, `${screen.name}-1200.png`]) fs.rmSync(path.join(SHOTS, name), { force: true });
}

async function captureReference(browser: Browser, screen: Screen) {
  const file = path.join(REFERENCES, screen.reference);
  if (!fs.existsSync(file)) return `reference ${screen.reference} not found`;
  const context = await browser.newContext({ viewport: WIDE });
  try {
    const page = await context.newPage();
    await page.goto(`file://${file}`);
    await settle(page);
    await page.screenshot({ path: path.join(SHOTS, 'referencias', `${screen.name}.png`), fullPage: true });
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    return `reference ${size[0]}x${size[1]}`;
  } catch (error) {
    return `reference not rendered: ${(error as Error).message.split('\n')[0]}`;
  } finally {
    await context.close();
  }
}

for (const screen of SCREENS) {
  test(`[134-AC-01] ${screen.name}`, async ({ browser }) => {
    removeOld(screen);
    const reference = await captureReference(browser, screen);
    const context = await contextFor(browser, screen);
    const page = await context.newPage();
    try {
      const status = await open(page, screen);
      if (status === 404 && !screen.expectNotFound) throw new Error(`${screen.route(seed)} answers 404 (the screen does not exist yet)`);
      if (status >= 500) throw new Error(`${screen.route(seed)} answers ${status}`);
      await settle(page);
      const note = await act(page, screen);
      await settle(page);
      const theme = await page.evaluate(() => document.documentElement.dataset.theme ?? '(none)');

      if (screen.action === 'sidebar') {
        const sidebar = page.locator('aside').filter({ has: page.getByRole('link', { name: 'Proyectos' }) }).first();
        const target = (await sidebar.isVisible()) ? sidebar : page.locator('aside').first();
        await target.screenshot({ path: path.join(SHOTS, `${screen.name}.png`) });
      } else {
        await growToContent(page, WIDE.width);
        await page.screenshot({ path: path.join(SHOTS, `${screen.name}.png`), fullPage: true });
        if (!screen.dark) {
          await page.setViewportSize(NARROW);
          await settle(page);
          await growToContent(page, NARROW.width);
          await page.screenshot({ path: path.join(SHOTS, `${screen.name}-1200.png`), fullPage: true });
        }
      }
      log.push(`ok       ${screen.name}  ${page.url().replace(/^https?:\/\/[^/]+/, '')}  status ${status}, data-theme ${theme}; ${reference}${note ? `; ${note}` : ''}`);
    } catch (error) {
      const reason = (error as Error).message.split('\n')[0];
      log.push(`MISSING  ${screen.name}  ${reason}; ${reference}`);
      test.skip(true, `not captured: ${reason}`);
    } finally {
      await context.close();
    }
  });
}
