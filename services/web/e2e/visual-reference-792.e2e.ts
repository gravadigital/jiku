import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SCREENS } from './visual/screens';
import { createSeed, removeSeed, type Seed } from './visual/seed';

/**
 * Requirement 792 · Screenshots of the screens of its visual reference (792-AC-01), to put each
 * one next to its reference: in `reports/screenshots/792/`, `documento`, `documento-nuevo`,
 * `documento-editar`, `requisitos-detalle`, `tareas-detalle` and `proyectos-detalle` with their
 * dark versions (the whole screen at 1440 px, the width of the references) plus each one at
 * 1200 px, and the references in `referencias/`. For the three details only the «Documentos» card
 * is compared. The state of the specification: Ana Admin (`admin`); a public document with one
 * attachment, related to the seeded actor, project, requirement and task, which the fake docs
 * module keeps while this file runs (`PUT /test/store`).
 *
 * Test data: `visual/seed.ts` (the seed of requirement 134), removed in the after hook (#704).
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-792`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/792');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };
const run = `v${Date.now().toString(36).slice(-6)}`;
const DOCUMENT_ID = `01KE2E792${String(Date.now())}`.padEnd(26, '0').slice(0, 26);
const ATTACHMENT_ID = `01KE2E7920${String(Date.now())}`.padEnd(26, '0').slice(0, 26);
const NAMES = [
  'documento',
  'documento-oscuro',
  'documento-nuevo',
  'documento-nuevo-oscuro',
  'documento-editar',
  'documento-editar-oscuro',
  'requisitos-detalle',
  'requisitos-detalle-oscuro',
  'tareas-detalle',
  'tareas-detalle-oscuro',
  'proyectos-detalle',
  'proyectos-detalle-oscuro',
];

let seed: Seed;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  seed = await createSeed(run);
  const response = await fetch(`${FAKE_DOCS_URL}/test/store`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      {
        id: DOCUMENT_ID,
        title: 'Arquitectura de videoconferencia',
        version: 10,
        visibility: 'public',
        topics: ['arquitectura', 'videollamadas', 'integracion'],
        updatedByName: 'Otra persona',
        body:
          '## Arquitectura\n\nEl módulo de llamadas usa LiveKit. La integración con aduana no aplica todavía.\n\n' +
          '## Grabaciones\n\nLas grabaciones se guardan en el bucket de pruebas. Nota agregada por user. cambio con lock\n\n' +
          `![diagrama.png](http://localhost:3000/docs/attachments/${ATTACHMENT_ID})\n`,
        clients: [seed.clientId],
        projects: [seed.projectId],
        requirements: [seed.requirementId],
        tasks: [seed.taskId],
        attachments: [
          { id: ATTACHMENT_ID, fileName: 'diagrama.png', mimeType: 'image/png', sizeBytes: 245760 },
        ],
      },
    ]),
  });
  expect(response.status, 'the fake docs module takes the document').toBe(204);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await fetch(`${FAKE_DOCS_URL}/test/store`, { method: 'DELETE' });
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
  test(`[792-AC-01] ${screen.name}`, async ({ browser }) => {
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
      const route = screen.name.startsWith('documento') && screen.action !== 'new-document'
        ? `/docs/${DOCUMENT_ID}`
        : screen.route(seed);
      await page.goto(route);
      if (screen.action === 'new-document') {
        await page.getByRole('button', { name: 'Nuevo documento', exact: true }).click();
        // The state of the specification: title, client, project and one topic.
        const dialog = page.getByRole('dialog', { name: 'Nuevo documento' });
        await expect(dialog).toBeVisible();
        await dialog.getByRole('textbox', { name: 'Título' }).fill('Guía de despliegue');
        await dialog.getByRole('combobox', { name: 'Proyecto' }).click();
        await dialog.getByRole('option').filter({ hasNotText: 'Sin proyecto' }).first().click();
        await expect(dialog.getByRole('button', { name: 'Quitar Cliente' })).toBeVisible();
        await dialog.getByRole('combobox', { name: 'Temas' }).fill('arquitectura');
        await dialog.getByRole('combobox', { name: 'Temas' }).press('Enter');
        await dialog.getByRole('textbox', { name: 'Título' }).click();
      } else if (screen.action === 'edit-document') {
        await page.getByRole('button', { name: 'Editar', exact: true }).click();
        await expect(page.getByRole('toolbar', { name: 'Formato' })).toBeVisible();
      } else if (screen.name.startsWith('documento')) {
        await expect(page.getByRole('heading', { name: 'Adjuntos 1' })).toBeVisible();
      } else {
        // The «Documentos» card with the related document and «Vincular».
        await expect(page.getByRole('button', { name: 'Vincular' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Arquitectura de videoconferencia' })).toBeVisible();
      }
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
