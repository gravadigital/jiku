import { encode } from '@auth/core/jwt';
import { expect, test, type Page, type Request } from '@playwright/test';

/**
 * The person's access token never reaches the browser of the client portal (ACC-17): the
 * session the application hands it has only the identity and the expiry, the calls of the
 * browser to its proxy carry no token (the proxy takes it from the session cookie on the
 * server), and that cookie is out of reach of the page's JavaScript. A session opened before
 * the change keeps working (630-AC-01).
 */
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
// The compose default (`docker-compose.yml`), the secret `make up` gives opus-web.
const OPUS_AUTH_SECRET = process.env.OPUS_AUTH_SECRET || 'local-only-opus-auth-secret-change-me';
const COOKIE = 'authjs.session-token';
const JWT = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/;

function watchRequests(page: Page) {
  const leaks: string[] = [];
  const proxyCalls: string[] = [];
  page.on('request', (request: Request) => {
    const headers = request.headers();
    if (request.url().includes('/api/opus/')) proxyCalls.push(request.url());
    if (headers.authorization)
      leaks.push(`${request.method()} ${request.url()} carries Authorization`);
    if (JWT.test(request.url())) leaks.push(`${request.url()} carries a token in the URL`);
    if (JWT.test(request.postData() ?? ''))
      leaks.push(`${request.method()} ${request.url()} carries a token in the body`);
  });
  return { leaks, proxyCalls };
}

async function expectSessionWithoutToken(page: Page) {
  const response = await page.request.get('/api/auth/session');
  expect(response.ok()).toBe(true);
  const session = await response.json();
  expect(JSON.stringify(session)).not.toMatch(JWT);
  expect(Object.keys(session).sort()).toEqual(['expires', 'expiresAt', 'user']);
  expect(Object.keys(session.user).sort()).toEqual(['email', 'id', 'name', 'roles']);
  return session;
}

test('[ACC-17] the session of the portal never hands the access token to the browser, and its calls to the proxy do not carry it', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const { leaks, proxyCalls } = watchRequests(page);

  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await page.locator('a[data-user="user"]').click();
  await expect(page).toHaveURL(/localhost:3001\/(?!login)/);
  await page.waitForLoadState('networkidle');

  // The browser talked to the proxy, without the token, and the proxy answered with data.
  const projects = await page.request.get('/api/opus/projects');
  expect(projects.status()).toBe(200);
  expect(proxyCalls.length).toBeGreaterThan(0);

  const session = await expectSessionWithoutToken(page);
  expect(session.user).toMatchObject({ id: '300000000000000002', roles: ['user'] });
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
    await page.screenshot({ path: `../../reports/screenshots/630/opus-web-home${suffix}.png` });
  }

  expect(leaks, leaks.join('\n')).toEqual([]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[630-AC-01] a portal session opened before the change keeps working and no longer hands the token to the browser', async ({
  page,
  context,
}) => {
  const { leaks } = watchRequests(page);
  const response = await fetch(`${IDP_URL}/test/token?user=user`);
  const accessToken = ((await response.json()) as { access_token: string }).access_token;
  const exp = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString())
    .exp as number;

  // The cookie exactly as the code before #630 wrote it at sign-in.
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

  await page.goto('/');
  await expect(page).toHaveURL(/localhost:3001\/(?!login)/);
  const projects = await page.request.get('/api/opus/projects');
  expect(projects.status()).toBe(200);

  const session = await expectSessionWithoutToken(page);
  expect(session.user).toMatchObject({ id: '300000000000000002', name: 'Uriel Usuario' });
  expect(leaks, leaks.join('\n')).toEqual([]);
});

/**
 * #634 · The portal's proxy never leaves `/api/opus/*` (DEC-T09). Next decodes each segment of
 * the catch-all, so `..%2F..%2Fclients` arrives as `../../clients`: joined as is, the target would
 * be the team's `/api/clients`, read with the session's token. Now each segment travels encoded
 * and the request stays a portal route, which does not exist.
 */
test('[DEC-T09] a manipulated segment does not take the portal proxy out of the portal routes', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  // A team member, who may read the clients through the team api: the escape would answer 200.
  await page.locator('a[data-user="user"]').click();
  await page.waitForURL(/localhost:3001\/(?!login)/);

  const response = await page.request.get('/api/opus/projects/..%2F..%2Fclients');

  // Before the fix: 200 and the list of clients.
  expect(response.status()).toBe(404);
});
