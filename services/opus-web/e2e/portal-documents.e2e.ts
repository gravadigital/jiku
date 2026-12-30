import { expect, test } from '@playwright/test';
import { Client } from 'pg';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #636 · A public document in the portal is read in the name of the person (DOC-19, DOC-E19,
 * 636-AC-01).
 *
 * The client user signs in to the portal in the browser and opens the fixed public document of the
 * fake jiku-docs module (deploy/test/fake-docs) and downloads its attachment through the portal's
 * own route; the fake module's `GET /test/calls` shows the api called it with the client user's
 * identity, never as the service. A document the module does not return shows the not-found screen.
 *
 * Whether a client user may read a document of a project is the real module's rule (jiku-docs): the
 * fake one returns its document to anyone, so the refusal itself is not exercised here.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const DOCS_TEST_URL = process.env.FAKE_DOCS_TEST_URL || 'http://localhost:9500';
const DOC = process.env.FAKE_DOCS_PUBLIC_DOCUMENT_ID || '01KE2E00000000000000000D0C';
const ATT = process.env.FAKE_DOCS_PUBLIC_ATTACHMENT_ID || '01KE2E00000000000000000A77';
const MISSING = '01KE2E00000000000000000000';
// The fake jiku-docs module answers `permission_denied` for this one (#683).
const DENIED = process.env.FAKE_DOCS_DENIED_DOCUMENT_ID || '01KE2E0000000000000000DENY';
// A public document with `mermaid` blocks: two valid diagrams, one with a syntax error (requirement 781).
const DIAGRAMS = process.env.FAKE_DOCS_DIAGRAM_DOCUMENT_ID || '01KE2E000000000000000D1AGR';
const EXTERNAL = {
  sub: '300000000000000003',
  username: 'external',
  name: 'Elena Externa',
  email: 'external@jiku.test',
};
// The portal's actors (testing.md): the client user (U-03) and a team member (U-02).
const PEOPLE = [
  { username: 'external', sub: EXTERNAL.sub, roles: ['external-user'] },
  { username: 'user', sub: '300000000000000002', roles: ['user'] },
] as const;
const SIZES = [
  ['', { width: 1440, height: 900 }],
  ['-mobile', { width: 390, height: 844 }],
] as const;

// The runs of this file's tests: every project they create carries its run in its name.
const runs: string[] = [];

type Call = {
  seq: number;
  kind: string;
  method: string;
  actor: { id: string; roles: string[] } | null;
};

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function api(token: string, method: string, path: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(response.ok, `${method} ${path} answered ${response.status}`).toBe(true);
  return response.json();
}

async function moduleCalls(): Promise<Call[]> {
  const response = await fetch(`${DOCS_TEST_URL}/test/calls`);
  expect(response.status).toBe(200);
  return (await response.json()) as Call[];
}

/**
 * The number of the module's last call: the calls a test made are the ones above it. Not the
 * length of the list, which stops growing once the module keeps only its last calls (#687).
 */
async function lastCallSeq(): Promise<number> {
  return (await moduleCalls()).at(-1)?.seq ?? 0;
}

async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
  const db = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

// What this file created goes when it ends, and nothing with its runs is left behind (704-AC-02).
test.afterAll(async () => {
  for (const run of runs) {
    await removeE2eData(query, { projectIds: await projectsNamed(query, run) });
    expect(await projectsNamed(query, run)).toEqual([]);
  }
});

for (const person of PEOPLE) {
  test(`[636-AC-01] [DOC-19] [DOC-E19] [DOC-30] ${person.username} opens a public document and its attachment in the portal, read with its own identity`, async ({
    page,
  }) => {
    const run = Date.now().toString(36);
    runs.push(run);
    const admin = await tokenOf('admin');
    const projectName = `Documentos portal ${run}`;
    await api(admin, 'POST', '/projects', {
      name: projectName,
      code: `D${run}`.slice(0, 10).toUpperCase(),
      status: 'activo',
      type: 'comercial',
      description: 'e2e #636',
      initDate: '2026-01-01',
    });
    const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
    const projectId = projects.find((p) => p.name === projectName)!.id;

    const db = new Client({
      host: process.env.DATABASE_HOST || 'localhost',
      port: Number(process.env.DATABASE_PORT || 5432),
      user: process.env.DATABASE_USER || 'jiku',
      password: process.env.DATABASE_PASSWORD || 'jiku',
      database: process.env.DATABASE_NAME || 'jiku',
    });
    await db.connect();
    try {
      await db.query(
        `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
       VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
        [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
      );
      await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [
        EXTERNAL.sub,
        projectId,
      ]);
    } finally {
      await db.end();
    }

    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');
    await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
    await page.locator(`a[data-user="${person.username}"]`).click();
    await page.waitForURL(/localhost:3001\/(?!login)/);

    // [DOC-30] The fake module names who uploaded its attachment («Ana Admin», #808): nothing the
    // browser receives from the portal carries it (listened to after the sign-in, whose user picker
    // lists her).
    const UPLOADER = 'Ana Admin';
    const received: string[] = [];
    page.on('response', async (response) => {
      const type = response.headers()['content-type'] ?? '';
      if (!/json|text|javascript|x-component/.test(type)) return;
      const body = await response.text().catch(() => '');
      if (body.includes(UPLOADER)) received.push(response.url());
    });

    const before = await lastCallSeq();
    for (const [suffix, size] of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/projects/${projectId}/docs/${DOC}`);
      await expect(
        page.getByRole('heading', { name: 'Documento público de prueba', level: 1 })
      ).toBeVisible();
      await expect(page.getByText('prueba.txt')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.content()).not.toContain(UPLOADER);
      await page.screenshot({
        path: `../../reports/screenshots/636/opus-web-document-${person.username}${suffix}.png`,
      });
      // #808: the same reading, its «Adjuntos» without who uploaded them (DOC-30).
      await page.screenshot({
        path: `../../reports/screenshots/808/opus-web-document-${person.username}${suffix}.png`,
      });
    }

    // The portal's own download route, with the session: a redirect to the module's download link.
    const download = await page.request.get(`/api/docs/documents/${DOC}/attachments/${ATT}`, {
      maxRedirects: 0,
    });
    expect(download.status()).toBe(302);
    expect(download.headers()['location']).toBeTruthy();

    const made = (await moduleCalls())
      .filter((c) => c.seq > before)
      .filter((c) => c.method === 'documents.get' || c.method.endsWith('.request-download'));
    expect(made.map((c) => c.method)).toContain(`attachments.${ATT}.request-download`);
    expect(made.length).toBeGreaterThanOrEqual(3);
    for (const call of made) {
      expect(call.actor, `${call.method} carried the person's identity, not the service's`).toEqual(
        { id: person.sub, roles: [...person.roles] }
      );
    }

    for (const [suffix, size] of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/projects/${projectId}/docs/${MISSING}`);
      await expect(
        page.getByText('Este documento no existe o no está compartido con vos.')
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.screenshot({
        path: `../../reports/screenshots/636/opus-web-document-not-found-${person.username}${suffix}.png`,
      });
      // [DOC-E19] #683: a document the module refuses reads exactly as one that does not exist.
      await page.goto(`/projects/${projectId}/docs/${DENIED}`);
      await expect(
        page.getByText('Este documento no existe o no está compartido con vos.')
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.screenshot({
        path: `../../reports/screenshots/683/opus-web-document-denied-${person.username}${suffix}.png`,
      });
    }

    expect(received, `responses that carried the uploader name: ${received.join(', ')}`).toEqual(
      []
    );
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

/**
 * Requirement 781 · In the portal, the `mermaid` blocks of a public document are drawn as diagrams
 * (DOC-23), open full screen (DOC-24), and the one with an error shows its code with the notice
 * (DOC-E26); a document without them does not download the diagram library (781-AC-01).
 */
for (const person of PEOPLE) {
  test(`[DOC-23] [DOC-24] [DOC-E26] [781-AC-01] ${person.username} sees the diagrams of a public document in the portal and opens one full screen`, async ({
    page,
  }) => {
    const run = Date.now().toString(36);
    runs.push(run);
    const admin = await tokenOf('admin');
    const projectName = `Diagramas portal ${run}`;
    await api(admin, 'POST', '/projects', {
      name: projectName,
      code: `G${run}`.slice(0, 10).toUpperCase(),
      status: 'activo',
      type: 'comercial',
      description: 'e2e #781',
      initDate: '2026-01-01',
    });
    const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
    const projectId = projects.find((p) => p.name === projectName)!.id;

    const db = new Client({
      host: process.env.DATABASE_HOST || 'localhost',
      port: Number(process.env.DATABASE_PORT || 5432),
      user: process.env.DATABASE_USER || 'jiku',
      password: process.env.DATABASE_PASSWORD || 'jiku',
      database: process.env.DATABASE_NAME || 'jiku',
    });
    await db.connect();
    try {
      await db.query(
        `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
       VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
        [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
      );
      await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [
        EXTERNAL.sub,
        projectId,
      ]);
    } finally {
      await db.end();
    }

    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');
    await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
    await page.locator(`a[data-user="${person.username}"]`).click();
    await page.waitForURL(/localhost:3001\/(?!login)/);

    const diagrams = page.getByRole('button', { name: 'Ampliar diagrama' });
    const enlarged = page.getByRole('dialog', { name: 'Diagrama ampliado' });
    const scripts = () =>
      page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((name) => new URL(name).pathname.endsWith('.js'))
      );

    // [781-AC-01] The plain document first: what it downloads has no diagram library.
    await page.goto(`/projects/${projectId}/docs/${DOC}`);
    await expect(
      page.getByRole('heading', { name: 'Documento público de prueba', level: 1 })
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    const plain = new Set(await scripts());

    for (const [suffix, size] of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/projects/${projectId}/docs/${DIAGRAMS}`);
      await expect(
        page.getByRole('heading', { name: 'Documento con diagramas', level: 1 })
      ).toBeVisible();

      // [DOC-23] The two valid blocks are drawings, not code, and none is a link.
      await expect(diagrams).toHaveCount(2);
      await expect(diagrams.first().locator('svg')).toBeVisible();
      await expect(diagrams.first()).toContainText('Revisión');
      await expect(diagrams.nth(1)).toContainText('Abre el documento');
      await expect(page.getByText('Cliente->>Portal')).toHaveCount(0);
      expect(await page.locator('[data-mermaid="ready"] a').count()).toBe(0);
      // The wide flowchart: on the desktop it shrinks to its column without scrolling; on the phone,
      // where the column is narrower than 60% of it, it keeps that size and its own box scrolls
      // sideways. The page itself never scrolls sideways.
      const flow = await diagrams.first().evaluate((button) => {
        const svg = button.querySelector('svg')!;
        const box = button.parentElement!;
        return {
          width: svg.getBoundingClientRect().width,
          natural: parseFloat(svg.style.maxWidth),
          column: box.clientWidth,
          scrolls: box.scrollWidth > box.clientWidth + 1,
        };
      });
      if (suffix === '-mobile') {
        expect(
          flow.natural * 0.6,
          'the column is narrower than 60% of the flowchart'
        ).toBeGreaterThan(flow.column);
        expect(Math.abs(flow.width - flow.natural * 0.6)).toBeLessThanOrEqual(2);
        expect(flow.scrolls, 'its box scrolls sideways').toBe(true);
      } else {
        expect(flow.width).toBeLessThanOrEqual(flow.column + 1);
        expect(flow.width).toBeGreaterThanOrEqual(flow.natural * 0.6 - 1);
        expect(flow.scrolls, 'it fits: its box does not scroll').toBe(false);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, 'the page does not scroll sideways').toBeLessThanOrEqual(0);

      // [DOC-E26] The block with the error: its code and the notice; the other code block as code.
      await expect(page.getByText('No se pudo dibujar el diagrama.')).toHaveCount(1);
      await expect(page.locator('[data-mermaid="error"] pre')).toContainText('Inicio --');
      await expect(page.locator('pre', { hasText: 'const respuesta = 42;' })).toBeVisible();

      await page.waitForLoadState('networkidle');
      await page.screenshot({
        path: `../../reports/screenshots/781/opus-web-document-diagrams-${person.username}${suffix}.png`,
        fullPage: true,
      });

      // [DOC-24] Full screen with a click, «Cerrar» goes back to the diagram; then the keyboard and Escape.
      const diagram = diagrams.nth(1);
      await diagram.click();
      await expect(enlarged).toBeVisible();
      const box = (await enlarged.boundingBox())!;
      expect(Math.round(box.width)).toBe(size.width);
      expect(Math.round(box.height)).toBe(size.height);
      await page.screenshot({
        path: `../../reports/screenshots/781/opus-web-diagram-enlarged-${person.username}${suffix}.png`,
      });
      await enlarged.getByRole('button', { name: 'Cerrar' }).click();
      await expect(enlarged).toHaveCount(0);
      await expect(diagram).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(enlarged).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(enlarged).toHaveCount(0);
      await expect(diagram).toBeFocused();
    }

    // [781-AC-01] The library's core (the script with a warning code only Mermaid's core carries) is
    // among what only the document with diagrams downloaded, and in nothing the plain one downloaded.
    const mark = 'CONFIG_SECURE_KEY';
    const body = async (url: string) => (await page.request.get(url)).text();
    const library = (await scripts()).filter((name) => !plain.has(name));
    const libraryBodies = await Promise.all(library.map(body));
    expect(
      libraryBodies.some((text) => text.includes(mark)),
      'the diagram library is downloaded for a document with diagrams'
    ).toBe(true);
    expect(plain.size).toBeGreaterThan(0);
    const plainBodies = await Promise.all([...plain].map(body));
    expect(
      plainBodies.filter((text) => text.includes(mark)).length,
      'no script of the plain document carries the diagram library'
    ).toBe(0);

    expect(errors, errors.join('\n')).toEqual([]);
  });
}
