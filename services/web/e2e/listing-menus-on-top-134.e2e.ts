import { expect, test, type Locator, type Page } from '@playwright/test';
import { createSeed, removeSeed, type Seed } from './visual/seed';

/**
 * The menus of a listing bar open over everything under them: with filters in use, the line
 * «Filtrando por» sits right below the bar and was painted over the open menu (#134).
 * The page size menu of the foot was cut by its card, with no option in sight.
 */
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const run = Date.now().toString(36);
const SHOTS = '../../reports/screenshots/134/menus-on-top';

let seed: Seed;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  seed = await createSeed(run);
  // One document: a card with a single row is shorter than the menu.
  const response = await fetch(`${FAKE_DOCS_URL}/test/documents`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      {
        id: '01KE2E134M0000000000000001',
        title: `Documento ${run}`,
        version: 1,
        visibility: 'internal',
        createdAt: '2026-10-24T12:00:00.000Z',
        updatedAt: '2026-10-24T12:00:00.000Z',
        createdByName: 'Otra persona',
        updatedByName: 'Otra persona',
        clients: [seed.clientId],
        projects: [seed.projectId],
        topics: [],
      },
    ]),
  });
  expect(response.status, 'the fake docs module takes the document').toBe(204);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await fetch(`${FAKE_DOCS_URL}/test/documents`, { method: 'DELETE' });
  expect(await removeSeed(run), 'what the run left behind').toEqual([]);
});

async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

/** What the browser paints over the panel: a grid of points of it whose top element is not its own. */
async function coveredBy(panel: Locator): Promise<string[]> {
  return panel.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const covered = new Set<string>();
    for (let y = box.top + 4; y < Math.min(box.bottom, window.innerHeight) - 4; y += 6) {
      for (let x = box.left + 4; x < Math.min(box.right, window.innerWidth) - 4; x += 12) {
        const top = document.elementFromPoint(x, y);
        if (top && !element.contains(top)) covered.add((top.textContent || top.tagName).slice(0, 40));
      }
    }
    return [...covered];
  });
}

for (const [name, path] of [
  ['Proyectos', '/projects'],
  ['Requisitos', '/requirements'],
  ['Tareas', '/objectives'],
] as const) {
  test(`[LIS-02] [LIS-07] «${name}»: the menus of the bar open over «Filtrando por»`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    // The filters the listing opens with are already on the line.
    const line = page.getByRole('main').getByText('Filtrando por').locator('..');
    await expect(line).toBeVisible();

    for (const [trigger, panel] of [
      [page.getByRole('button', { name: /^Filtro rápido/ }), page.getByRole('menu', { name: 'Filtro rápido' })],
      [page.getByRole('main').getByRole('combobox').first(), page.getByRole('main').getByRole('menu', { name: /^(Actor|Proyecto)$/ })],
      [page.getByRole('button', { name: /^Filtros/ }), page.getByRole('dialog', { name: 'Más filtros' })],
      [page.getByRole('button', { name: /^Ordenar/ }), page.getByRole('menu', { name: 'Ordenar' })],
    ] as const) {
      await trigger.click();
      await expect(panel).toBeVisible();
      expect(await coveredBy(panel)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
    }

    await page.getByRole('button', { name: /^Filtro rápido/ }).click();
    await page.screenshot({ path: `${SHOTS}/${path.slice(1)}.png` });
  });
}

for (const [name, path] of [
  ['Actores', '/clients'],
  ['Proyectos', '/projects'],
  ['Requisitos', '/requirements'],
  ['Tareas', '/objectives'],
  ['Documentación', '/docs'],
] as const) {
  test(`[LIS-09] «${name}»: every option of the rows per page is in sight`, async ({ page }) => {
    await signIn(page);
    // A search that leaves one row or none: the card is as short as it gets.
    await page.goto(path === '/clients' || path === '/docs' ? path : `${path}?search=${run}`);
    await page.getByRole('combobox', { name: 'Cantidad por página' }).click();
    const menu = page.getByRole('listbox');
    await expect(menu.getByRole('option')).toHaveCount(3);
    await expect(menu).toBeInViewport({ ratio: 1 });
    expect(await coveredBy(menu)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/${path.slice(1)}-foot.png` });
  });
}

test('[LIS-09] the rows per page of the tasks of a requirement stay inside their card', async ({ page }) => {
  await signIn(page);
  await page.goto(`/requirements/${seed.requirementId}`);
  await page.getByRole('combobox', { name: 'Cantidad por página' }).click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  // To the very edge: the card cut its last pixels.
  const cut = await menu.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.right - 1.5, box.top + box.height / 2);
    return !element.parentElement?.contains(top);
  });
  expect(cut).toBe(false);
  expect(await coveredBy(menu)).toEqual([]);
});
