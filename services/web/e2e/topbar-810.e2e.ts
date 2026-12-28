import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectBrowserErrors } from './browser-errors';

/**
 * Incidencia 810 · the crumbs of the top bar when they do not fit (ACC-20): at 1200 px the
 * intermediate segments are shortened with «…» before the last one is cut, and the last one, the
 * current page, stays readable; at 1440 px nothing is shortened.
 *
 * The document lives in the fake docs module while this file runs (`PUT /test/store`), and the
 * store is emptied at the end. No data in the database.
 */
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const run = Date.now().toString(36);
const digits = String(Date.now());
/** A ULID of this run: digits only, so every character is in Crockford's alphabet. */
const ulid = (tag: string) => `01KE2E${tag}${digits}`.padEnd(26, '0').slice(0, 26);

const DOCUMENT = ulid('8101');
const TITLE = `Arquitectura del portal de clientes ${run}`;
const LONG_DOCUMENT = ulid('8102');
const LONG_TITLE = `Guía de operación de la integración con el sistema de facturación electrónica y sus contingencias ${run}`;

test.describe.configure({ mode: 'serial' });

test.beforeEach(async () => {
  const response = await fetch(`${FAKE_DOCS_URL}/test/store`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      { id: DOCUMENT, title: TITLE, body: 'Primera línea\n' },
      { id: LONG_DOCUMENT, title: LONG_TITLE, body: 'Primera línea\n' },
    ]),
  });
  expect(response.status, 'the fake docs module takes the document').toBe(204);
});

test.afterAll(async () => {
  await fetch(`${FAKE_DOCS_URL}/test/store`, { method: 'DELETE' });
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

async function openEditor(page: Page) {
  await page.goto(`/docs/${DOCUMENT}`);
  await page.getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown' })).toBeVisible();
}

/** Whether the text of a segment is cut (its content is wider than the box that shows it). */
const isCut = (locator: Locator) => locator.evaluate((el) => el.scrollWidth > el.clientWidth);

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, 'the element is laid out').not.toBeNull();
  return found!;
}

function crumbsOf(page: Page) {
  const nav = page.getByRole('banner').getByRole('navigation', { name: 'Ruta' });
  return {
    nav,
    conectores: nav.getByText('Conectores', { exact: true }),
    docs: nav.getByRole('link', { name: 'Documentación' }),
    document: nav.getByRole('link', { name: TITLE }),
    current: nav.locator('[aria-current="page"]'),
  };
}

test('[ACC-20] at 1200 px the intermediate segments are shortened with «…» and the current page stays readable', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await openEditor(page);
  await page.setViewportSize({ width: 1200, height: 900 });

  const crumbs = crumbsOf(page);
  await expect(crumbs.current).toHaveText('Editar');
  // The last segment, whole and inside the route: it is not cut, nor hidden by the route's edge.
  await expect.poll(() => isCut(crumbs.current)).toBe(false);
  const nav = await box(crumbs.nav);
  const current = await box(crumbs.current);
  expect(current.width).toBeGreaterThan(0);
  expect(current.x + current.width).toBeLessThanOrEqual(nav.x + nav.width + 0.5);
  // The document's segment gave up its width first, with «…», and keeps its whole name as title.
  expect(await isCut(crumbs.document)).toBe(true);
  await expect(crumbs.document).toHaveCSS('text-overflow', 'ellipsis');
  await expect(crumbs.document).toHaveAttribute('title', TITLE);
  // The route does not run under the search.
  const search = await box(page.getByRole('banner').getByRole('combobox'));
  expect(nav.x + nav.width).toBeLessThanOrEqual(search.x + 0.5);

  expect(errors).toEqual([]);
});

test('[ACC-20] at 1200 px a current page too long for the route is cut with «…» only after the segments before it', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/docs/${LONG_DOCUMENT}`);
  await page.setViewportSize({ width: 1200, height: 900 });

  const nav = page.getByRole('banner').getByRole('navigation', { name: 'Ruta' });
  const current = nav.locator('[aria-current="page"]');
  const docs = nav.getByRole('link', { name: 'Documentación' });
  await expect(current).toHaveText(LONG_TITLE);
  await expect(current).toHaveAttribute('title', LONG_TITLE);
  // The current page is cut with «…», inside the route…
  await expect.poll(() => isCut(current)).toBe(true);
  await expect(current).toHaveCSS('text-overflow', 'ellipsis');
  const route = await box(nav);
  const last = await box(current);
  expect(last.x + last.width).toBeLessThanOrEqual(route.x + route.width + 0.5);
  // …and it takes most of it: the segments before it are already shortened, yet still there.
  expect(await isCut(docs)).toBe(true);
  expect((await box(docs)).width).toBeGreaterThan(0);
  expect(last.width).toBeGreaterThan(route.width / 2);

  expect(errors).toEqual([]);
});

test('[ACC-20] at 1440 px the route is shown whole', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await openEditor(page);

  const crumbs = crumbsOf(page);
  await expect(crumbs.current).toHaveText('Editar');
  for (const segment of [crumbs.conectores, crumbs.docs, crumbs.document, crumbs.current]) {
    await expect(segment).toBeVisible();
    expect(await isCut(segment)).toBe(false);
  }

  expect(errors).toEqual([]);
});
