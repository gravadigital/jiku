import { encode } from '@auth/core/jwt';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from '@playwright/test';
import { Client } from 'pg';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #638 · «Cerrar sesión» in the client portal ends the person's session in the identity provider
 * too, so the next «Iniciar sesión» asks for the credentials again (ACC-13). The fake provider
 * keeps a session per browser, as Zitadel does, until its end session is called.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// The project and the client this file creates carry the run in their names: the cleanup finds them by it.
const run = Date.now().toString(36);
const OPUS_AUTH_SECRET = process.env.OPUS_AUTH_SECRET || 'local-only-opus-auth-secret-change-me';
const COOKIE = 'authjs.session-token';
const JWT = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/;
const EXTERNAL = {
  sub: '300000000000000003',
  username: 'external',
  name: 'Elena Externa',
  email: 'external@jiku.test',
};
const SIZES = [
  ['', { width: 1440, height: 900 }],
  ['-mobile', { width: 390, height: 844 }],
] as const;

interface EndSession {
  method: string;
  hintIn: 'url' | 'body' | null;
  clientId: string | null;
  postLogoutRedirectUri?: string;
  ended: boolean;
}

async function endSessions(): Promise<EndSession[]> {
  const response = await fetch(`${IDP_URL}/test/end-sessions`);
  return (await response.json()) as EndSession[];
}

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

async function withDb<T>(work: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
  return withDb(async (db) => (await db.query(sql, params)).rows as T[]);
}

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
  });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await clientsNamed(query, run)).toEqual([]);
});

async function ensureExternalUser(db: Client) {
  await db.query(
    `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
     VALUES ($1, $2, $3, $4, '["external-user"]', 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
    [EXTERNAL.sub, EXTERNAL.name, EXTERNAL.username, EXTERNAL.email]
  );
}

/** A project of a new client, with the client's user allowed on it. */
async function projectForExternal() {
  const admin = await tokenOf('admin');
  await api(admin, 'POST', '/clients', { name: `Cliente logout ${run}`, description: '' });
  const clients = (await api(admin, 'GET', '/clients')) as Array<{ id: number; name: string }>;
  const client = clients.find((c) => c.name === `Cliente logout ${run}`)!;
  await api(admin, 'POST', '/projects', {
    name: `Logout e2e ${run}`,
    code: `L${run}`.slice(0, 10).toUpperCase(),
    clientId: client.id,
    status: 'activo',
    type: 'comercial',
    description: 'Proyecto para cerrar sesión',
    initDate: '2026-01-01',
  });
  const projects = (await api(admin, 'GET', '/projects')) as Array<{ id: number; name: string }>;
  const project = projects.find((p) => p.name === `Logout e2e ${run}`)!;
  await withDb(async (db) => {
    await ensureExternalUser(db);
    await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [
      EXTERNAL.sub,
      project.id,
    ]);
  });
  return project;
}

async function signIn(page: Page, username: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${username}"]`).click();
  await page.waitForURL(/localhost:3001\/(?!login)/);
  // The portal may open the first project by itself: let it settle.
  await page.waitForLoadState('networkidle');
}

/** «Iniciar sesión» shows the provider's user picker: it asks for the credentials again. */
async function expectProviderAsksAgain(page: Page) {
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await expect(page.getByRole('heading', { name: 'Ingresar como' })).toBeVisible();
}

async function expectNoAppSession(page: Page) {
  const response = await page.request.get('/api/auth/session');
  expect(await response.json()).toBeNull();
}

function watchTokens(page: Page) {
  const seen: string[] = [];
  page.on('request', (request: Request) => {
    if (JWT.test(request.url())) seen.push(`url ${request.method()} ${request.url()}`);
    if (JWT.test(request.postData() ?? ''))
      seen.push(`body ${request.method()} ${request.url().split('?')[0]}`);
    if (request.headers().authorization) seen.push(`authorization ${request.url()}`);
  });
  return seen;
}

test('[ACC-13] [ACC-17] «Cerrar sesión» in the portal sidebar ends the provider session and the next sign-in asks for credentials', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const project = await projectForExternal();

  // Before: without the portal's cookie, «Iniciar sesión» goes straight in (the provider's
  // session of this browser is alive).
  // The portal opens the first project by itself: let it, before leaving the page.
  await signIn(page, 'external');
  await page.waitForURL(/\/projects\/\d+\/requirements/);
  // Off the portal first: its screens react to the session going away by navigating themselves.
  await page.goto('about:blank');
  await context.clearCookies({ domain: 'localhost' });
  await page.goto('/login');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.waitForURL(/\/projects\/\d+\/requirements/);
  await page.goto(`/projects/${project.id}/requirements?view=list`);
  await page.waitForLoadState('networkidle');

  const tokens = watchTokens(page);
  const before = (await endSessions()).length;
  await page.getByTitle('Cerrar sesión').click();

  await expect(page).toHaveURL('http://localhost:3001/login');
  expect((await endSessions()).slice(before)).toMatchObject([
    {
      method: 'POST',
      hintIn: 'body',
      postLogoutRedirectUri: 'http://localhost:3001/login',
      ended: true,
    },
  ]);
  expect(tokens).toEqual(['body POST http://idp.localhost:9400/oidc/v1/end_session']);
  await expectNoAppSession(page);

  for (const [suffix, size] of SIZES) {
    await page.setViewportSize(size);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: `../../reports/screenshots/638/opus-login-after-logout${suffix}.png`,
    });
  }
  await page.setViewportSize(SIZES[0][1]);
  await expectProviderAsksAgain(page);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ACC-13] «Cerrar sesión» of the portal without projects ends the provider session', async ({
  page,
}) => {
  // The client's user with no project: the portal shows its no-projects screen.
  await withDb(async (db) => {
    await ensureExternalUser(db);
    await db.query('DELETE FROM user_project_permissions WHERE user_id = $1', [EXTERNAL.sub]);
  });
  await signIn(page, 'external');
  // The screen's own button, in the main content (the sidebar has one too).
  const logout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' });
  await expect(logout).toBeVisible();
  for (const [suffix, size] of SIZES) {
    await page.setViewportSize(size);
    await page.reload();
    await expect(logout).toBeVisible();
    await page.screenshot({ path: `../../reports/screenshots/638/opus-no-projects${suffix}.png` });
  }

  const before = (await endSessions()).length;
  await logout.click();

  await expect(page).toHaveURL('http://localhost:3001/login');
  expect((await endSessions()).slice(before)).toMatchObject([{ method: 'POST', ended: true }]);
  await expectNoAppSession(page);
  await page.setViewportSize(SIZES[0][1]);
  await expectProviderAsksAgain(page);
});

/** The portal's session cookie as the code before #638 wrote it: no identity token inside. */
async function sessionWithoutIdToken(context: BrowserContext) {
  const accessToken = await tokenOf('user');
  const exp = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString())
    .exp as number;
  const cookie = await encode({
    secret: OPUS_AUTH_SECRET,
    salt: COOKIE,
    token: {
      name: 'Uriel Usuario',
      email: 'user@jiku.test',
      sub: '0b8e3f3e-0d0b-4c55-9c39-6d0a3f1e7b02',
      user: {
        id: '0b8e3f3e-0d0b-4c55-9c39-6d0a3f1e7b02',
        name: 'Uriel Usuario',
        email: 'user@jiku.test',
        roles: ['user'],
      },
      accessToken,
      expiresAt: exp * 1000,
      identitySub: '300000000000000002',
      error: null,
    },
  });
  await context.addCookies([
    { name: COOKIE, value: cookie, url: 'http://localhost:3001', httpOnly: true, sameSite: 'Lax' },
  ]);
}

test('[ACC-E9] a portal session without identity token also ends the provider session, naming only the application', async ({
  page,
  context,
}) => {
  await signIn(page, 'user');
  await page.goto('about:blank');
  await context.clearCookies({ domain: 'localhost' });
  await sessionWithoutIdToken(context);
  await page.goto('/');
  await page.waitForURL(/localhost:3001\/(?!login)/);
  await page.waitForLoadState('networkidle');

  const tokens = watchTokens(page);
  const before = (await endSessions()).length;
  // The sidebar (projects) or the no-projects screen, whichever the team member gets.
  await page
    .getByTitle('Cerrar sesión')
    .or(page.getByRole('button', { name: 'Cerrar sesión' }))
    .first()
    .click();

  await expect(page).toHaveURL('http://localhost:3001/login');
  expect((await endSessions()).slice(before)).toMatchObject([
    { method: 'GET', hintIn: null, clientId: 'jiku-web', ended: true },
  ]);
  expect(tokens).toEqual([]);
  await expectNoAppSession(page);
  await expectProviderAsksAgain(page);
});

test('[ACC-E10] the provider does not answer the end session: the person is already out of the portal', async ({
  page,
}) => {
  await signIn(page, 'user');
  await page.waitForLoadState('networkidle');
  await page.route('**/oidc/v1/end_session**', (route) => route.abort('connectionrefused'));

  await page
    .getByTitle('Cerrar sesión')
    .or(page.getByRole('button', { name: 'Cerrar sesión' }))
    .first()
    .click();

  await expect(page).toHaveURL(/chrome-error:|idp\.localhost:9400\/oidc\/v1\/end_session/);
  await page.unroute('**/oidc/v1/end_session**');
  await page.goto('http://localhost:3001/projects');
  await expect(page).toHaveURL('http://localhost:3001/login');
  await expectNoAppSession(page);
});

/**
 * #703 · A response that sets the session cookie again, sent with the cookie before «Cerrar
 * sesión» and arriving after it, brings the deleted session back: the person returns to the
 * portal signed in. `/api/auth/session` did that, asked on every page load and every time the
 * window gets the focus back. Once signed in, no response of the portal sets the session cookie,
 * so nothing in flight can.
 */
test('[ACC-E10] [ACC-13] once signed in, loading the portal or coming back to its window never sets the session cookie again', async ({
  page,
}) => {
  await signIn(page, 'user');

  const setters: string[] = [];
  page.on('response', async (response) => {
    const cookies = (await response.headersArray()).filter(
      ({ name, value }) =>
        name.toLowerCase() === 'set-cookie' &&
        /^(__Secure-)?authjs\.session-token(\.\d+)?=[^;]/.test(value)
    );
    if (cookies.length) setters.push(`${response.request().method()} ${response.url()}`);
  });
  const sessionRead = () =>
    page.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/session');

  // A page load asks the session.
  let read = sessionRead();
  await page.reload();
  await read;
  await page.waitForLoadState('networkidle');
  await page.goto('/');
  await page.waitForURL(/localhost:3001\/(?!login)/);
  await page.waitForLoadState('networkidle');

  // The window getting the focus back asks it again (SessionProvider refetches on visibility).
  read = sessionRead();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await read;
  await page.waitForLoadState('networkidle');

  expect(setters).toEqual([]);
});

/**
 * The page `POST /api/logout` answers while the provider's end session loads: captured as the
 * browser shows it without JavaScript, with its «Continuar» button. With JavaScript it posts
 * itself at once and the person sees it only while the provider answers.
 */
async function captureLogoutPage(browser: Browser, html: string) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const [suffix, size] of SIZES) {
    await page.setViewportSize(size);
    await page.setContent(html);
    await expect(page.getByText('Cerrando sesión…')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
    await page.screenshot({ path: `../../reports/screenshots/638/opus-logout-page${suffix}.png` });
  }
  await context.close();
}

test('[ACC-13] the page that sends the end session to the provider, with its button when JavaScript is off', async ({
  page,
  browser,
}) => {
  await signIn(page, 'user');
  const response = await page.request.post('/api/logout', {
    headers: { origin: 'http://localhost:3001' },
  });

  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  const html = await response.text();
  expect(html).toContain('action="http://idp.localhost:9400/oidc/v1/end_session"');
  await captureLogoutPage(browser, html);
});
