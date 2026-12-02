import { encode } from '@auth/core/jwt';
import { expect, test, type Page, type Request } from '@playwright/test';
import { Client } from 'pg';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
const { clientsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * The person's access token never reaches the browser of the internal frontend (ACC-17): the
 * session the application hands it has only the identity and the expiry, no request that
 * leaves the browser carries the token, and the cookie that holds it is out of reach of the
 * page's JavaScript. A session opened before the change keeps working (630-AC-01).
 */
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// The compose default (`docker-compose.yml`), the secret `make up` gives web.
const WEB_AUTH_SECRET = process.env.WEB_AUTH_SECRET || 'local-only-web-auth-secret-change-me';
const COOKIE = 'authjs.session-token';
const JWT = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/;
// The client this file creates carries the run in its name: the cleanup finds it by it.
const run = Date.now().toString(36);

function watchRequests(page: Page) {
  const leaks: string[] = [];
  page.on('request', (request: Request) => {
    const headers = request.headers();
    if (headers.authorization)
      leaks.push(`${request.method()} ${request.url()} carries Authorization`);
    if (JWT.test(request.url())) leaks.push(`${request.url()} carries a token in the URL`);
    if (JWT.test(request.postData() ?? ''))
      leaks.push(`${request.method()} ${request.url()} carries a token in the body`);
  });
  return leaks;
}

async function expectSessionWithoutToken(page: Page) {
  const response = await page.request.get('/api/auth/session');
  expect(response.ok()).toBe(true);
  const session = await response.json();
  const text = JSON.stringify(session);
  expect(text).not.toMatch(JWT);
  expect(Object.keys(session).sort()).toEqual(['expires', 'user']);
  for (const key of Object.keys(session.user)) {
    expect(['id', 'zitadelId', 'roles', 'name', 'email']).toContain(key);
  }
  return session;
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

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, { clientIds: await clientsNamed(query, run) });
  expect(await clientsNamed(query, run)).toEqual([]);
});

test('[ACC-17] the session of the internal frontend never hands the access token to the browser', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const leaks = watchRequests(page);

  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  // The screens still get their data: the server adds the token on its calls to the api.
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
  await page.goto('/requirements');
  await page.waitForLoadState('networkidle');

  const session = await expectSessionWithoutToken(page);
  expect(session.user.zitadelId).toBe('300000000000000001');
  expect(session.user.roles).toEqual(['admin']);
  // The cookie that holds the token is httpOnly: the page's JavaScript cannot read it.
  expect(await page.evaluate(() => document.cookie)).not.toContain(COOKIE);
  // Each size is loaded at that size and captured as the viewport shows it: a full-page capture
  // of a page wider than the viewport leaves most of the image blank.
  for (const [suffix, size] of [
    ['', { width: 1440, height: 900 }],
    ['-mobile', { width: 390, height: 844 }],
  ] as const) {
    await page.setViewportSize(size);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `../../reports/screenshots/630/web-requirements${suffix}.png` });
  }

  expect(leaks, leaks.join('\n')).toEqual([]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[630-AC-01] a session opened before the change keeps working and no longer hands the token to the browser', async ({
  page,
  context,
}) => {
  const leaks = watchRequests(page);
  const response = await fetch(`${IDP_URL}/test/token?user=admin`);
  const accessToken = ((await response.json()) as { access_token: string }).access_token;
  const exp = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString())
    .exp as number;

  // The cookie exactly as the code before #630 wrote it at sign-in.
  const cookie = await encode({
    secret: WEB_AUTH_SECRET,
    salt: COOKIE,
    token: {
      sub: 'b6d1f0f2-6f43-4b0e-9a55-1f0c0e7a6a01',
      user: { id: 'b6d1f0f2-6f43-4b0e-9a55-1f0c0e7a6a01', roles: ['admin'] },
      accessToken,
      expiresAt: exp,
      zitadelSub: '300000000000000001',
    },
    maxAge: 12 * 60 * 60,
  });
  await context.addCookies([
    { name: COOKIE, value: cookie, url: 'http://localhost:3000', httpOnly: true, sameSite: 'Lax' },
  ]);

  await page.goto('/');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
  // A route handler of web that calls the api with the token taken from the cookie.
  const created = await page.request.post('/api/clients', {
    data: { name: `Cliente 630 ${run}`, description: '' },
  });
  expect(created.status(), await created.text()).toBeLessThan(300);

  await expectSessionWithoutToken(page);
  expect(leaks, leaks.join('\n')).toEqual([]);
});

/**
 * #634 · An id the browser puts in a route of the internal frontend's server stays inside its
 * api route (634-AC-01). Next decodes the param, so `..%2Fclients%3F` arrives as `../clients?`:
 * forwarded as is, the preview of an attachment would become the api's client list, read with
 * the person's token. Now the id travels encoded and the api answers for an invalid id.
 */
test('[634-AC-01] a manipulated attachment id does not take the session token to another api route', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);

  const response = await page.request.get('/api/attachments/..%2Fclients%3F/preview', {
    maxRedirects: 0,
  });

  // Before the fix: 200 and the list of clients.
  expect(response.status()).toBe(400);
  const body = await response.json();
  expect(Array.isArray(body)).toBe(false);
  expect(body.code).toBe('invalid_id');
});
