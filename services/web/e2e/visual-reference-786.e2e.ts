import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { createSeed, removeSeed, type Seed } from './visual/seed';

/**
 * Requirement 786 · Screenshots of the screens of its visual reference (786-AC-01), for
 * `jflow.py visual-pairs 786` to put each one next to its reference: in `reports/screenshots/786/`,
 * each listing light and dark (the whole screen at 1440 px, the width of `pantallas/*.html`) plus
 * each one at 1200 px, and the references in `referencias/`.
 *
 * The state of the specification: Ana Admin (`admin`) on each listing with its default quick
 * filter, over the local data plus the seed of the visual reference of requirement 134
 * (`visual/seed.ts`: actors with active projects, requirements in every state, tasks), removed at
 * the end (#704), and twelve documents the fake docs module answers while this file runs. «documentacion-por-proyecto» is `/docs` with the label of the seed's project,
 * the address «Ver todos» of that project opens.
 *
 * Only this file: `make test-e2e S=web ARGS=visual-reference-786`.
 */
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const ROOT = path.resolve(process.cwd(), '../..');
const SHOTS = path.join(ROOT, 'reports/screenshots/786');
const REFERENCES = path.join(ROOT, 'local/jiku-redesign/pantallas');
const HOST = new URL(process.env.BASE_URL || 'http://localhost:3000').hostname;
// The test endpoints of the fake docs module of the local stack (deploy/test/fake-docs).
const FAKE_DOCS_URL = process.env.FAKE_DOCS_TEST_URL || 'http://localhost:9500';
const DOCUMENT_TITLES = [
  'Arquitectura de videoconferencia',
  'Videoconferencia / Arquitectura NATS',
  'Relevamiento Call module - Videoconferencia',
  'Videoconferencia / Arquitectura del sistema base',
  'Integrar homescreen en la app de videoconferencia',
  'Untitled',
  'Videoconferencia / Problemas en Linux',
  'Arquitectura propuesta + cambios en Videoconferencia',
  'Lógica reutilizable de app anterior',
  'Nuevos flujos para videoconferencia',
  'Cambios para módulo de Videoconferencia',
  'Notas de despliegue',
];

/**
 * The documents of the reference's rows (title, topics, visibility, actor · project, updated and
 * by whom), which the fake docs module answers while this file runs (`PUT /test/documents`).
 */
async function putDocuments(projectId: number, clientId: number) {
  const documents = DOCUMENT_TITLES.map((title, i) => {
    const updatedAt = new Date(Date.UTC(2026, 9, 24 - i * 6, 12)).toISOString();
    return {
      id: `01KE2E786${String(i).padStart(17, '0')}`,
      title,
      version: 1,
      visibility: i === 0 ? 'public' : 'internal',
      createdAt: updatedAt,
      updatedAt,
      createdByName: 'Otra persona',
      updatedByName: 'Otra persona',
      clients: [clientId],
      projects: [projectId],
      topics: i === 0 ? ['Arquitectura', 'Videollamadas', 'Integración'] : [],
    };
  });
  const response = await fetch(`${FAKE_DOCS_URL}/test/documents`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(documents),
  });
  expect(response.status, 'the fake docs module takes the documents').toBe(204);
}
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1200, height: 900 };

type Screen = {
  name: string;
  dark: boolean;
  route: () => string;
  ready: (page: Page) => Promise<void>;
};

const run = `v${Date.now().toString(36).slice(-6)}`;
let seed: Seed;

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
    route: () => seed.docsOfProjectHref,
    ready: heading('Documentación'),
  });
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  fs.mkdirSync(path.join(SHOTS, 'referencias'), { recursive: true });
  seed = await createSeed(run);
  await putDocuments(seed.projectId, seed.clientId);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await fetch(`${FAKE_DOCS_URL}/test/documents`, { method: 'DELETE' });
  expect(await removeSeed(run), 'what the run left behind').toEqual([]);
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
