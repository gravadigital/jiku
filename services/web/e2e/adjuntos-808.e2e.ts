import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectBrowserErrors } from './browser-errors';

/**
 * Requirement 808 · who uploaded each attachment of a document (DOC-29): every row of «Adjuntos» in
 * the reading says «{size} · {person} · {date}», with «vos» for the person reading, the name the docs
 * module gives (`uploadedByName`, DEC-60), and «—» when it gives none: a name it cannot resolve
 * (`null`) or a module older than the field (the key absent).
 *
 * The document lives in the fake docs module while this file runs (`PUT /test/store`): it resolves
 * the name of whoever uploads an attachment from the person's identity, as the real module does.
 * Nothing is written to the database, so there is nothing of this run to clean up there.
 */
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const run = Date.now().toString(36);
const digits = String(Date.now());
/** A ULID of this run: digits only, so every character is in Crockford's alphabet. */
const ulid = (tag: string) => `01KE2E${tag}${digits}`.padEnd(26, '0').slice(0, 26);

const DOC = ulid('8081');
// The fake identity provider's people (deploy/test/fake-idp/users.json).
const ANA = '300000000000000001';
const URIEL = '300000000000000002';
// Someone who is neither of the two readers.
const OTHER = '300000000000000999';
const CREATED = '2026-10-24T15:00:00.000Z';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const response = await fetch(`${FAKE_DOCS_URL}/test/store`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      {
        id: DOC,
        title: `Manual con adjuntos 808 ${run}`,
        body: 'Los adjuntos dicen quién los subió.\n',
        attachments: [
          {
            id: ulid('8082'),
            fileName: 'propuesta.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 245760,
            uploadedBy: ANA,
            uploadedByName: 'Ana Admin',
            createdAt: CREATED,
          },
          {
            id: ulid('8083'),
            fileName: 'minuta.txt',
            mimeType: 'text/plain',
            sizeBytes: 2048,
            uploadedBy: URIEL,
            uploadedByName: 'Uriel Usuario',
            createdAt: CREATED,
          },
          {
            id: ulid('8084'),
            fileName: 'sin-nombre.csv',
            mimeType: 'text/csv',
            sizeBytes: 512,
            uploadedBy: 'sub-que-ya-no-existe',
            uploadedByName: null,
            createdAt: CREATED,
          },
          // A module older than the field: the attachment comes without `uploadedByName`.
          {
            id: ulid('8085'),
            fileName: 'anterior.txt',
            mimeType: 'text/plain',
            sizeBytes: 100,
            uploadedBy: OTHER,
            createdAt: CREATED,
          },
        ],
      },
    ]),
  });
  expect(response.status, 'the fake docs module takes the document').toBe(204);
});

test.afterAll(async () => {
  await fetch(`${FAKE_DOCS_URL}/test/store`, { method: 'DELETE' });
});

async function signIn(page: Page, user: 'admin' | 'user') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const attachmentsOf = (page: Page) =>
  page.getByRole('complementary', { name: 'Información del documento' });
/** The caption of a row: the line under the file's name. */
const caption = (side: Locator, fileName: string) =>
  side
    .getByRole('link', { name: fileName, exact: true })
    .locator('xpath=following-sibling::span[1]');

/** Every caption shows its whole text: nothing is cut with «…» nor hidden, at the size on screen. */
async function expectNothingCut(side: Locator) {
  const cut = await side
    .locator('li span:has(> a) > span')
    .evaluateAll((captions) =>
      captions.flatMap((caption) =>
        [caption, ...Array.from(caption.children)]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent ?? '')
      )
    );
  expect(cut, `captions cut on screen: ${cut.join(' | ')}`).toEqual([]);
}

/**
 * Grows the viewport to the content: the logged-in shell is `100vh` with an inner scroll, so a full
 * page screenshot alone would stop at the window and cut the «Adjuntos» panel.
 */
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

async function capture(page: Page, name: string) {
  for (const [suffix, size] of [
    ['', { width: 1440, height: 900 }],
    ['-1200', { width: 1200, height: 800 }],
  ] as const) {
    await page.setViewportSize(size);
    await expectNothingCut(attachmentsOf(page));
    await growToContent(page, size.width);
    // The whole panel, down to its drop area, is on screen.
    await expect(
      attachmentsOf(page).locator('input[type=file]').locator('xpath=..')
    ).toBeInViewport();
    await page.screenshot({
      path: `../../reports/screenshots/808/${name}${suffix}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('[DOC-29] a team member sees who uploaded each attachment: «vos», the name, or «—»', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'user');
  await page.goto(`/docs/${DOC}`);
  const side = attachmentsOf(page);
  await expect(side.getByRole('heading', { name: 'Adjuntos 4' })).toBeVisible();

  await expect(caption(side, 'propuesta.pdf')).toHaveText('240 KB · Ana Admin · 24/10/2026');
  await expect(caption(side, 'minuta.txt')).toHaveText('2 KB · vos · 24/10/2026');
  await expect(caption(side, 'sin-nombre.csv')).toHaveText('512 B · — · 24/10/2026');
  await expect(caption(side, 'anterior.txt')).toHaveText('100 B · — · 24/10/2026');

  // One uploaded now, from the reading: the module names its uploader, who reads «vos».
  await side
    .locator('input[type=file]')
    .setInputFiles([{ name: 'acta.txt', mimeType: 'text/plain', buffer: Buffer.alloc(20, 'a') }]);
  await expect(side.getByRole('heading', { name: 'Adjuntos 5' })).toBeVisible();
  await expect(caption(side, 'acta.txt')).toHaveText(/^20 B · vos · \d{2}\/\d{2}\/\d{4}$/);

  await capture(page, 'documento-adjuntos-user');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-29] another person sees the uploader by name, and their own uploads as «vos»', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page, 'admin');
  await page.goto(`/docs/${DOC}`);
  const side = attachmentsOf(page);
  await expect(side.getByRole('heading', { name: 'Adjuntos 5' })).toBeVisible();

  await expect(caption(side, 'propuesta.pdf')).toHaveText('240 KB · vos · 24/10/2026');
  await expect(caption(side, 'minuta.txt')).toHaveText('2 KB · Uriel Usuario · 24/10/2026');
  // The one the team member uploaded in the previous test, named by the module from its identity.
  await expect(caption(side, 'acta.txt')).toHaveText(
    /^20 B · Uriel Usuario · \d{2}\/\d{2}\/\d{4}$/
  );
  await expect(caption(side, 'anterior.txt')).toHaveText('100 B · — · 24/10/2026');

  await capture(page, 'documento-adjuntos-admin');
  expect(errors, errors.join('\n')).toEqual([]);
});
