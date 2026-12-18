import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectBrowserErrors } from './browser-errors';

/**
 * Requirement 781 · The `mermaid` blocks of a document are drawn as diagrams in the internal app
 * (DOC-23), open full screen (DOC-24) and fall back to their code with a notice when they cannot
 * be drawn (DOC-E26); a document without them does not download the diagram library (781-AC-01).
 *
 * The document is the fixed one of the fake jiku-docs module (deploy/test/fake-docs): a flowchart,
 * a sequence diagram, a block with a syntax error and a plain code block. The module also grants
 * its edit lock, so the editor and its preview open; nothing is saved.
 */
const DIAGRAMS = process.env.FAKE_DOCS_DIAGRAM_DOCUMENT_ID || '01KE2E000000000000000D1AGR';
const PLAIN = process.env.FAKE_DOCS_PUBLIC_DOCUMENT_ID || '01KE2E00000000000000000D0C';
const NOTICE = 'No se pudo dibujar el diagrama.';
// The internal app declares only the desktop viewport (_jflow/prd/index.md).
const DESKTOP = { width: 1440, height: 900 };

async function signIn(page: Page, username: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator(`a[data-user="${username}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const diagrams = (page: Page) => page.getByRole('button', { name: 'Ampliar diagrama' });

/** The drawing without its generated id, which changes every time it is drawn again. */
const drawing = async (page: Page) =>
  (await diagrams(page).first().innerHTML()).replace(/mermaid-[a-zA-Z0-9]+/g, 'mermaid-id');

/** How a drawn diagram sits in its column: its width, its natural width and whether its box scrolls. */
const measure = (diagram: Locator) =>
  diagram.evaluate((button) => {
    const svg = button.querySelector('svg')!;
    const box = button.parentElement!;
    return {
      width: svg.getBoundingClientRect().width,
      natural: parseFloat(svg.style.maxWidth),
      column: box.clientWidth,
      scrolls: box.scrollWidth > box.clientWidth + 1,
    };
  });

/** A warning code of Mermaid's core: the script that carries it is the diagram library. */
const LIBRARY_MARK = 'CONFIG_SECURE_KEY';

const scripts = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => new URL(name).pathname.endsWith('.js'))
  );

// The actors of the internal app (testing.md): an administrator (U-01) and a team member (U-02).
for (const username of ['admin', 'user']) {
  test(`[DOC-23] [DOC-E26] ${username} sees the mermaid blocks of a document as diagrams, and the code of the one with an error`, async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    await signIn(page, username);

    {
      await page.setViewportSize(DESKTOP);
      await page.goto(`/docs/${DIAGRAMS}`);
      await expect(
        page.getByRole('heading', { name: 'Documento con diagramas', level: 1 })
      ).toBeVisible();

      // The two valid blocks are drawings, not code.
      await expect(diagrams(page)).toHaveCount(2);
      for (const diagram of await diagrams(page).all()) {
        await expect(diagram.locator('svg')).toBeVisible();
      }
      await expect(diagrams(page).first()).toContainText('Revisión');
      await expect(diagrams(page).nth(1)).toContainText('Abre el documento');
      await expect(page.getByText('Cliente->>Portal')).toHaveCount(0);
      await expect(page.getByText('flowchart LR')).toHaveCount(1);

      // Static: nothing in a diagram is a link.
      expect(await page.locator('[data-mermaid="ready"] a').count()).toBe(0);

      // In the document column the wide flowchart shrinks to fit, without scrolling, and stays
      // above 60% of its natural size; the small sequence diagram keeps its natural size.
      const flow = await measure(diagrams(page).first());
      expect(flow.natural, 'the fixture flowchart is wider than the column').toBeGreaterThan(
        flow.column
      );
      expect(flow.width).toBeLessThanOrEqual(flow.column + 1);
      expect(flow.width).toBeGreaterThanOrEqual(flow.natural * 0.6 - 1);
      expect(flow.scrolls, 'it fits: its box does not scroll').toBe(false);
      const sequence = await measure(diagrams(page).nth(1));
      expect(Math.abs(sequence.width - sequence.natural)).toBeLessThanOrEqual(1);
      expect(sequence.scrolls).toBe(false);

      // [DOC-E26] The block with the error: its code and the notice, and the rest untouched.
      await expect(page.getByText(NOTICE)).toHaveCount(1);
      await expect(page.locator('[data-mermaid="error"] pre')).toContainText('Inicio --');
      await expect(page.locator('[data-mermaid="error"]').getByRole('button')).toHaveCount(0);
      // Every other code block is still code.
      await expect(page.locator('pre', { hasText: 'const respuesta = 42;' })).toBeVisible();

      await page.waitForLoadState('networkidle');
      await page.screenshot({
        path: `../../reports/screenshots/781/web-document-diagrams-${username}.png`,
        fullPage: true,
      });
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('[DOC-23] the diagram follows the theme of the screen', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await page.goto(`/docs/${DIAGRAMS}`);
  await expect(diagrams(page)).toHaveCount(2);
  const light = await drawing(page);

  await page.getByRole('radio', { name: 'Oscuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => drawing(page)).not.toBe(light);
  await expect(diagrams(page)).toHaveCount(2);
  await page.screenshot({
    path: '../../reports/screenshots/781/web-document-diagrams-dark.png',
    fullPage: true,
  });

  await page.getByRole('radio', { name: 'Claro' }).click();
  await expect.poll(() => drawing(page)).toBe(light);
  expect(errors, errors.join('\n')).toEqual([]);
});

for (const username of ['admin', 'user']) {
  test(`[DOC-24] ${username} opens a diagram full screen with a click or the keyboard and closes it with «Cerrar» or Escape, back in the document`, async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const viewport = DESKTOP;
    await page.setViewportSize(viewport);
    await signIn(page, username);
    await page.goto(`/docs/${DIAGRAMS}`);
    const diagram = diagrams(page).nth(1);
    await expect(diagram).toBeVisible();
    const enlarged = page.getByRole('dialog', { name: 'Diagrama ampliado' });
    await expect(enlarged).toHaveCount(0);

    // With a click; it takes the whole screen.
    await diagram.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await diagram.click();
    await expect(enlarged).toBeVisible();
    await expect(enlarged.locator('svg')).toBeVisible();
    // Larger than in the document, and whole on the screen.
    const inline = (await diagram.locator('svg').boundingBox())!;
    const large = (await enlarged.locator('svg').boundingBox())!;
    expect(large.width).toBeGreaterThan(inline.width);
    expect(large.width).toBeLessThanOrEqual(viewport.width);
    expect(large.y + large.height).toBeLessThanOrEqual(viewport.height);
    const box = (await enlarged.boundingBox())!;
    expect(Math.round(box.width)).toBe(viewport.width);
    expect(Math.round(box.height)).toBe(viewport.height);
    await page.screenshot({
      path: `../../reports/screenshots/781/web-diagram-enlarged-${username}.png`,
    });

    // «Cerrar» goes back to the document, in the same place and on the same diagram.
    await enlarged.getByRole('button', { name: 'Cerrar' }).click();
    await expect(enlarged).toHaveCount(0);
    await expect(diagram).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // With the keyboard, and Escape to close.
    await page.keyboard.press('Enter');
    await expect(enlarged).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(enlarged).toHaveCount(0);
    await expect(diagram).toBeFocused();

    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('[DOC-23] [DOC-E26] the preview of the editor draws the diagrams as they are written', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, 'user');
  await page.goto(`/docs/${DIAGRAMS}`);
  await page.getByRole('button', { name: 'Editar' }).click();

  const preview = page
    .locator('section, div', { has: page.getByRole('heading', { name: 'Vista previa' }) })
    .last();
  await expect(preview.getByRole('button', { name: 'Ampliar diagrama' })).toHaveCount(2);
  await expect(preview.getByText(NOTICE)).toHaveCount(1);

  // The preview column is narrower than 60% of the flowchart: it keeps that size and its own box
  // scrolls sideways, instead of shrinking until it cannot be read.
  const flow = await measure(preview.getByRole('button', { name: 'Ampliar diagrama' }).first());
  expect(
    flow.natural * 0.6,
    'the preview column is narrower than 60% of the flowchart'
  ).toBeGreaterThan(flow.column);
  expect(Math.abs(flow.width - flow.natural * 0.6)).toBeLessThanOrEqual(2);
  expect(flow.scrolls, 'its box scrolls sideways').toBe(true);

  // A new block appears as a diagram once it is valid; while it is not, as code with the notice.
  const editor = page.getByLabel('Markdown');
  await editor.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n```mermaid\nflowchart TD\n  Nuevo --');
  await expect(preview.getByText(NOTICE)).toHaveCount(2);
  await page.keyboard.type('> Agregado\n```\n');
  await expect(preview.getByRole('button', { name: 'Ampliar diagrama' })).toHaveCount(3);
  await expect(preview.getByText(NOTICE)).toHaveCount(1);
  await expect(preview.getByRole('button', { name: 'Ampliar diagrama' }).nth(2)).toContainText(
    'Agregado'
  );
  await page.screenshot({
    path: '../../reports/screenshots/781/web-editor-preview.png',
    fullPage: true,
  });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-23] a previous version of a document draws its mermaid blocks too', async ({ page }) => {
  const errors = collectBrowserErrors(page);
  await page.setViewportSize(DESKTOP);
  await signIn(page, 'user');
  await page.goto(`/docs/${DIAGRAMS}?version=1`);
  await expect(
    page.getByRole('heading', { name: 'Documento con diagramas', level: 1 })
  ).toBeVisible();
  // Version 1 has one diagram, which the current version does not have.
  await expect(diagrams(page)).toHaveCount(1);
  await expect(diagrams(page).first().locator('svg')).toBeVisible();
  await expect(diagrams(page).first()).toContainText('Borrador del flujo');
  await expect(page.getByText('flowchart TD')).toHaveCount(0);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: '../../reports/screenshots/781/web-document-previous-version.png',
    fullPage: true,
  });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[781-AC-01] a document without mermaid blocks does not download the diagram library', async ({
  page,
}) => {
  await signIn(page, 'user');

  await page.goto(`/docs/${PLAIN}`);
  await expect(
    page.getByRole('heading', { name: 'Documento público de prueba', level: 1 })
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  const plain = new Set(await scripts(page));

  await page.goto(`/docs/${DIAGRAMS}`);
  await expect(diagrams(page)).toHaveCount(2);
  await page.waitForLoadState('networkidle');
  const withDiagrams = await scripts(page);

  // The library's core is among what only the document with diagrams downloaded, and in nothing the
  // plain document downloaded. Its mark is a warning code only Mermaid's core carries.
  const body = async (url: string) => (await page.request.get(url)).text();
  const library = withDiagrams.filter((name) => !plain.has(name));
  const libraryBodies = await Promise.all(library.map(body));
  expect(
    libraryBodies.some((text) => text.includes(LIBRARY_MARK)),
    'the diagram library is downloaded for a document with diagrams'
  ).toBe(true);
  expect(plain.size).toBeGreaterThan(0);
  const plainBodies = await Promise.all([...plain].map(body));
  expect(
    plainBodies.filter((text) => text.includes(LIBRARY_MARK)).length,
    'no script of the plain document carries the diagram library'
  ).toBe(0);
});

test('[DOC-E27] when the diagram library cannot be downloaded every mermaid block shows its code with the notice, and reloading the page tries again', async ({
  page,
}) => {
  await signIn(page, 'user');

  // Which scripts are the diagram library: what only a document with diagrams downloads.
  await page.goto(`/docs/${PLAIN}`);
  await page.waitForLoadState('networkidle');
  const plain = new Set(await scripts(page));
  await page.goto(`/docs/${DIAGRAMS}`);
  await expect(diagrams(page)).toHaveCount(2);
  await page.waitForLoadState('networkidle');
  const library = new Set((await scripts(page)).filter((name) => !plain.has(name)));
  expect(library.size).toBeGreaterThan(0);

  // The download fails, as without a connection.
  const blocked = (url: URL) => library.has(url.href);
  await page.route(blocked, (route) => route.abort('internetdisconnected'));
  await page.goto(`/docs/${DIAGRAMS}`);
  await expect(
    page.getByRole('heading', { name: 'Documento con diagramas', level: 1 })
  ).toBeVisible();
  await expect(page.getByText(NOTICE)).toHaveCount(3);
  await expect(diagrams(page)).toHaveCount(0);
  await expect(page.getByText('Cliente->>Portal')).toBeVisible();
  // The rest of the document is there.
  await expect(page.locator('pre', { hasText: 'const respuesta = 42;' })).toBeVisible();
  await page.screenshot({
    path: '../../reports/screenshots/781/web-document-diagrams-offline.png',
    fullPage: true,
  });

  // The connection is back: reloading the page downloads it and draws the diagrams.
  await page.unroute(blocked);
  await page.reload();
  await expect(diagrams(page)).toHaveCount(2);
  await expect(page.getByText(NOTICE)).toHaveCount(1);
});
