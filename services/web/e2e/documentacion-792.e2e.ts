import { expect, test, type Page } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * Requirement 792 · the documentation of the manager: the editor's formatting bar, «Adjuntar» and
 * ⌘S / Ctrl+S (DOC-25), the attachments of the reading (DOC-26), the whole «Vinculado a» (DOC-27)
 * and «Vincular» from the detail cards (DOC-28), with their failures (DOC-E28 to DOC-E30).
 *
 * The client, project, requirement and task go through the api as an admin, named with the run;
 * the documents live in the fake docs module while this file runs (`PUT /test/store`: they are
 * read, saved, related and attached to like in the real module).
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const FAKE_DOCS_URL = process.env.FAKE_DOCS_URL || 'http://localhost:9500';
const run = Date.now().toString(36);
const digits = String(Date.now());
/** A ULID of this run: digits only, so every character is in Crockford's alphabet. */
const ulid = (tag: string) => `01KE2E${tag}${digits}`.padEnd(26, '0').slice(0, 26);

const EDITED = ulid('7921');
const READ = ulid('7922');
const TO_LINK = ulid('7923');
const LOCKED = ulid('7924');
const DENIED = ulid('7925');
const BUMPED = ulid('7926');
const SHOWN_ATTACHMENT = ulid('7927');
const DENIED_ATTACHMENT = ulid('7928');
const GONE_ATTACHMENT = ulid('7929');

const projectName = `Videoconferencia 792 ${run}`;
const clientName = `Actor 792 ${run}`;
const requirementTitle = `Salida a producción 792 ${run}`;
const taskTitle = `Mejoras de llamadas 792 ${run}`;
let projectId = 0;
let clientId = 0;
let requirementId = 0;
let taskId = 0;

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
  const text = await response.text();
  return text ? JSON.parse(text) : null;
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

interface StoredDocument {
  version: number;
  body: string;
  content: string;
  clients: number[];
  projects: number[];
  requirements: number[];
  tasks: number[];
  attachments: Array<{ id: string; fileName: string }>;
}

async function stored(id: string): Promise<StoredDocument> {
  const response = await fetch(`${FAKE_DOCS_URL}/test/store/${id}`);
  expect(response.status, `the fake docs module keeps ${id}`).toBe(200);
  return (await response.json()) as StoredDocument;
}

function documents() {
  return [
    {
      id: EDITED,
      title: `Arquitectura editada ${run}`,
      body: 'Primera línea del documento\n',
      clients: [clientId],
      projects: [projectId],
    },
    {
      id: READ,
      title: `Manual con adjuntos ${run}`,
      body: `Mirá el diagrama: ![diagrama.png](http://localhost:3000/docs/attachments/${SHOWN_ATTACHMENT})\n`,
      projects: [projectId],
      clients: [clientId],
      attachments: [
        { id: SHOWN_ATTACHMENT, fileName: 'diagrama.png', mimeType: 'image/png', sizeBytes: 2048 },
        { id: DENIED_ATTACHMENT, fileName: 'contrato.pdf', mimeType: 'application/pdf', deny: true },
        { id: GONE_ATTACHMENT, fileName: 'borrador.txt', mimeType: 'text/plain' },
      ],
    },
    { id: TO_LINK, title: `Guía para vincular ${run}` },
    {
      id: LOCKED,
      title: `Guía reservada ${run}`,
      lockedBy: { holder: 'sub-ana', holderName: 'Ana Admin' },
    },
    { id: DENIED, title: `Guía ajena ${run}`, deny: true },
    { id: BUMPED, title: `Guía cambiada ${run}` },
  ];
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/clients', { name: clientName, description: '' });
  clientId = ((await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>).find(
    (c) => c.name === clientName
  )!.id;
  await api(admin, 'POST', '/projects', {
    name: projectName,
    code: `D${run}`.slice(0, 10).toUpperCase(),
    clientId,
    status: 'activo',
    type: 'comercial',
    description: 'e2e requirement 792',
    initDate: '2026-01-01',
  });
  projectId = ((await api(admin, 'GET', `/projects?search=${run}&clientId=${clientId}`)) as Array<{ id: number }>)[0].id;
  requirementId = (
    (await api(admin, 'POST', '/requirements', {
      title: requirementTitle,
      description: 'x',
      projectId,
      state: 'analisis',
      priority: 'media',
      visibilityLevel: 'internal',
    })) as { id: number }
  ).id;
  await api(admin, 'POST', '/objectives', {
    title: taskTitle,
    state: 'backlog',
    area: 'desarrollo',
    priority: 1,
    projectId,
    personIds: [],
  });
  taskId = ((await api(admin, 'GET', `/objectives?projectId=${projectId}`)) as Array<{ id: number }>)[0].id;
});

test.beforeEach(async () => {
  const response = await fetch(`${FAKE_DOCS_URL}/test/store`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(documents()),
  });
  expect(response.status, 'the fake docs module takes the documents').toBe(204);
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await fetch(`${FAKE_DOCS_URL}/test/store`, { method: 'DELETE' });
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
    personIds: [],
    fileIds: [],
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
});

async function signIn(page: Page, user: 'admin' | 'user' = 'user') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${user}"]`).click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
}

const markdown = (page: Page) => page.getByRole('textbox', { name: 'Markdown' });
const file = (name: string, size: number, mimeType = 'text/plain') => ({
  name,
  mimeType,
  buffer: Buffer.alloc(size, 'a'),
});

async function openEditor(page: Page, id: string) {
  await page.goto(`/docs/${id}`);
  await page.getByRole('button', { name: 'Editar' }).click();
  await expect(markdown(page)).toBeVisible();
}

test('[DOC-25] [DOC-E28] the toolbar formats the selection, «Adjuntar» uploads up to 10 MB and Ctrl+S saves', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await openEditor(page, EDITED);

  // The formatting bar on the selection: «Primera» in bold.
  await markdown(page).evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(0, 'Primera'.length);
  });
  await page.getByRole('toolbar', { name: 'Formato' }).getByRole('button', { name: 'Negrita' }).click();
  await expect(markdown(page)).toHaveValue(/^\*\*Primera\*\* línea del documento/);
  // …and at the cursor, with nothing selected: a numbered list on the line.
  await page.getByRole('button', { name: 'Lista numerada' }).click();
  await expect(markdown(page)).toHaveValue(/^1\. \*\*Primera\*\*/);
  await expect(page.getByText(/\d+ líneas? · \d+ caracteres/)).toBeVisible();

  // «Adjuntar»: two files at once, one over 10 MB, which is not uploaded.
  await markdown(page).evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Adjuntar', { exact: true }).click();
  await (await chooser).setFiles([
    file('notas.txt', 12),
    file('video.mp4', 10 * 1024 * 1024 + 1, 'video/mp4'),
  ]);
  await expect(page.getByText('El archivo supera 10 MB (video.mp4)')).toBeVisible();
  await expect(markdown(page)).toHaveValue(/\[notas\.txt\]\(http:\/\/localhost:3000\/docs\/attachments\/[0-9A-Z]{26}\)/);

  // Ctrl+S saves as «Guardar» does.
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Guardaste la versión 2.')).toBeVisible();
  const saved = await stored(EDITED);
  expect(saved.version).toBe(2);
  expect(saved.body).toContain('1. **Primera** línea del documento');
  expect(saved.attachments.map((a) => a.fileName)).toEqual(['notas.txt']);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-27] «Vinculado a» adds a requirement by number and a task by title, and removes the project', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await openEditor(page, EDITED);

  const links = page.getByRole('list', { name: 'Vínculos del documento' });
  await expect(links).toContainText(`Cliente ${clientName}`);
  await expect(links).toContainText(`Proyecto ${projectName}`);

  const field = page.getByRole('combobox', { name: 'Vinculado a' });
  await field.fill(`#${requirementId}`);
  await page.getByRole('option', { name: `Requisito #${requirementId} · ${requirementTitle}` }).click();
  await field.fill(taskTitle);
  await page.getByRole('option', { name: `Tarea #${taskId} · ${taskTitle}` }).click();
  await page.getByRole('button', { name: `Quitar Proyecto ${projectName}` }).click();
  await expect(links).toContainText(`Requisito #${requirementId}`);
  await expect(links).toContainText(`Tarea #${taskId}`);

  await page.getByRole('button', { name: /Guardar/ }).click();
  await expect(page.getByText('Guardaste la versión 2.')).toBeVisible();
  const saved = await stored(EDITED);
  expect(saved.requirements).toEqual([requirementId]);
  expect(saved.tasks).toEqual([taskId]);
  expect(saved.projects).toEqual([]);
  expect(saved.clients).toEqual([clientId]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-26] [DOC-E28] [DOC-E29] the reading attaches, downloads and removes attachments without the editor', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/docs/${READ}`);
  const side = page.getByRole('complementary', { name: 'Información del documento' });
  await expect(side.getByRole('heading', { name: 'Adjuntos 3' })).toBeVisible();
  await expect(side.getByRole('link', { name: 'Descargar diagrama.png' })).toHaveAttribute(
    'href',
    `/docs/attachments/${SHOWN_ATTACHMENT}`
  );
  await expect(side).not.toContainText('Ruta de almacenamiento');

  // Attach from the reading: one file, and one over 10 MB that is not uploaded.
  await side.locator('input[type=file]').setInputFiles([
    file('minuta.txt', 20),
    file('grande.zip', 10 * 1024 * 1024 + 1, 'application/zip'),
  ]);
  await expect(side.getByText('El archivo supera 10 MB (grande.zip)')).toBeVisible();
  await expect(side.getByRole('link', { name: 'minuta.txt', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible();
  expect((await stored(READ)).attachments.map((a) => a.fileName)).toContain('minuta.txt');

  // «Quitar» of the image the text shows: confirmation with the warning, then it goes.
  await side.getByRole('button', { name: 'Quitar diagrama.png' }).click();
  const dialog = page.getByRole('dialog', { name: 'Quitar adjunto' });
  await expect(dialog).toContainText('El texto del documento lo muestra');
  await dialog.getByRole('button', { name: 'Quitar' }).click();
  await expect(side.getByRole('link', { name: 'diagrama.png', exact: true })).toHaveCount(0);
  expect((await stored(READ)).attachments.map((a) => a.id)).not.toContain(SHOWN_ATTACHMENT);

  // The module refuses one: it stays, and the panel says so.
  await side.getByRole('button', { name: 'Quitar contrato.pdf' }).click();
  await expect(dialog).not.toContainText('El texto del documento lo muestra');
  await dialog.getByRole('button', { name: 'Quitar' }).click();
  await expect(side.getByText('No tenés permiso para quitar este adjunto.')).toBeVisible();
  await expect(side.getByRole('link', { name: 'contrato.pdf', exact: true })).toBeVisible();

  // One that someone else removed meanwhile: the list refreshes without it, with no message.
  await fetch(`${FAKE_DOCS_URL}/test/store/${READ}/attachments/${GONE_ATTACHMENT}`, { method: 'DELETE' });
  await side.getByRole('button', { name: 'Quitar borrador.txt' }).click();
  await dialog.getByRole('button', { name: 'Quitar' }).click();
  await expect(side.getByRole('link', { name: 'borrador.txt', exact: true })).toHaveCount(0);
  await expect(side.getByText('No tenés permiso para quitar este adjunto.')).toHaveCount(0);

  expect(errors, errors.join('\n')).toEqual([]);
});

async function linkFrom(page: Page, card: ReturnType<Page['locator']>, title: string) {
  await card.getByRole('button', { name: 'Vincular' }).click();
  const dialog = page.getByRole('dialog', { name: 'Vincular documento' });
  await dialog.getByRole('textbox', { name: 'Buscar documento' }).fill(title);
  await dialog.getByRole('button', { name: new RegExp(title) }).click();
  await expect(dialog).toBeHidden();
}

test('[DOC-28] [DOC-E30] «Vincular» from the requirement relates a document, and says why when it cannot', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  await page.goto(`/requirements/${requirementId}`);
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Documentos', exact: true }) });
  await expect(card).toContainText('No hay documentos vinculados a este requisito.');

  await linkFrom(page, card, `Guía para vincular ${run}`);
  await expect(card.getByRole('link', { name: `Guía para vincular ${run}` })).toBeVisible();
  expect((await stored(TO_LINK)).requirements).toEqual([requirementId]);

  await linkFrom(page, card, `Guía reservada ${run}`);
  await expect(card).toContainText('Ana Admin está editando este documento. Probá de nuevo cuando termine.');
  expect((await stored(LOCKED)).requirements).toEqual([]);

  await linkFrom(page, card, `Guía ajena ${run}`);
  await expect(card).toContainText('No tenés permiso para editar este documento.');
  expect((await stored(DENIED)).requirements).toEqual([]);

  // It changed after the search found it: it links on the current version.
  await card.getByRole('button', { name: 'Vincular' }).click();
  const dialog = page.getByRole('dialog', { name: 'Vincular documento' });
  await dialog.getByRole('textbox', { name: 'Buscar documento' }).fill(`Guía cambiada ${run}`);
  const result = dialog.getByRole('button', { name: new RegExp(`Guía cambiada ${run}`) });
  await expect(result).toBeVisible();
  await fetch(`${FAKE_DOCS_URL}/test/store/${BUMPED}/bump`, { method: 'POST' });
  await result.click();
  await expect(card.getByRole('link', { name: `Guía cambiada ${run}` })).toBeVisible();
  await expect(card).not.toContainText('No se pudo vincular');
  expect((await stored(BUMPED)).requirements).toEqual([requirementId]);

  expect(errors, errors.join('\n')).toEqual([]);
});

test('[DOC-28] «Vincular» from the task, the project and the actor relates the document to each', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  await signIn(page);
  const title = `Guía para vincular ${run}`;

  await page.goto(`/objectives/${taskId}`);
  const taskCard = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Documentos', exact: true }) });
  await linkFrom(page, taskCard, title);
  await expect(taskCard.getByRole('link', { name: title })).toBeVisible();

  await page.goto(`/projects/${projectId}`);
  const projectCard = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Documentación/ }) });
  await linkFrom(page, projectCard, title);
  await expect(projectCard.getByRole('link', { name: title })).toBeVisible();

  await page.goto(`/clients/${clientId}`);
  const actorCard = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Documentación', exact: true }) });
  await linkFrom(page, actorCard, title);
  await expect(actorCard.getByRole('link', { name: title })).toBeVisible();

  const linked = await stored(TO_LINK);
  expect(linked.tasks).toEqual([taskId]);
  expect(linked.projects).toEqual([projectId]);
  expect(linked.clients).toEqual([clientId]);

  expect(errors, errors.join('\n')).toEqual([]);
});
