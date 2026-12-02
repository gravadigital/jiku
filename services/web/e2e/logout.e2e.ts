import { encode } from '@auth/core/jwt';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from '@playwright/test';

/**
 * #638 · «Cerrar sesión» in the internal frontend ends the person's session in the identity
 * provider too, so the next «Iniciar sesión» asks for the credentials again (ACC-13). The fake
 * provider keeps a session per browser, as Zitadel does: a second sign-in in the same browser
 * goes straight in, without the user picker, until its end session is called.
 */
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const WEB_AUTH_SECRET = process.env.WEB_AUTH_SECRET || 'local-only-web-auth-secret-change-me';
const COOKIE = 'authjs.session-token';
const JWT = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/;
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

async function signIn(page: Page, username: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator(`a[data-user="${username}"]`).click();
}

/** «Iniciar sesión» shows the provider's user picker: it asks for the credentials again. */
async function expectProviderAsksAgain(page: Page) {
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await expect(page.getByRole('heading', { name: 'Ingresar como' })).toBeVisible();
}

async function expectNoAppSession(page: Page) {
  const response = await page.request.get('/api/auth/session');
  expect(await response.json()).toBeNull();
}

/** Every request that leaves the browser and carries a token, with where it carries it. */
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

test('[ACC-13] [ACC-17] «Cerrar sesión» in the sidebar ends the provider session and the next sign-in asks for credentials', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // Before: the provider keeps the session of this browser. Without the application's cookie
  // (what «Cerrar sesión» used to delete, and nothing else), «Iniciar sesión» goes straight in.
  await signIn(page, 'admin');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await page.goto('about:blank');
  await context.clearCookies({ domain: 'localhost' });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);

  const tokens = watchTokens(page);
  const before = (await endSessions()).length;
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();

  await expect(page).toHaveURL('http://localhost:3000/login');
  const [call] = (await endSessions()).slice(before);
  expect(call).toMatchObject({
    method: 'POST',
    hintIn: 'body',
    postLogoutRedirectUri: 'http://localhost:3000/login',
    ended: true,
  });
  // ACC-17: the identity token leaves the browser only once, in the body of the end session.
  expect(tokens).toEqual(['body POST http://idp.localhost:9400/oidc/v1/end_session']);
  await expectNoAppSession(page);

  for (const [suffix, size] of SIZES) {
    await page.setViewportSize(size);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `../../reports/screenshots/638/web-login-after-logout${suffix}.png` });
  }
  await page.setViewportSize(SIZES[0][1]);
  await expectProviderAsksAgain(page);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('[ACC-13] «Cerrar sesión» from «Acceso no autorizado» lets another account sign in', async ({
  page,
}) => {
  await signIn(page, 'external');
  await expect(page).toHaveURL(/localhost:3000\/unauthorized/);
  for (const [suffix, size] of SIZES) {
    await page.setViewportSize(size);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `../../reports/screenshots/638/web-unauthorized${suffix}.png` });
  }
  await page.setViewportSize(SIZES[0][1]);

  const before = (await endSessions()).length;
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();

  await expect(page).toHaveURL('http://localhost:3000/login');
  expect((await endSessions()).slice(before)).toMatchObject([{ method: 'POST', ended: true }]);
  await expectProviderAsksAgain(page);
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
});

/** The session cookie as the code before #638 wrote it: no identity token inside. */
async function sessionWithoutIdToken(context: BrowserContext) {
  const response = await fetch(`${IDP_URL}/test/token?user=admin&client_id=jiku-web`);
  const accessToken = ((await response.json()) as { access_token: string }).access_token;
  const exp = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString())
    .exp as number;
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
}

test('[ACC-E9] a session without identity token also ends the provider session, naming only the application', async ({
  page,
  context,
}) => {
  // The browser has a session in the provider, and the application's session predates #638.
  await signIn(page, 'admin');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await page.goto('about:blank');
  await context.clearCookies({ domain: 'localhost' });
  await sessionWithoutIdToken(context);
  await page.goto('/projects');
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();

  const tokens = watchTokens(page);
  const before = (await endSessions()).length;
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();

  await expect(page).toHaveURL('http://localhost:3000/login');
  expect((await endSessions()).slice(before)).toMatchObject([
    { method: 'GET', hintIn: null, clientId: 'jiku-web', ended: true },
  ]);
  expect(tokens).toEqual([]);
  await expectNoAppSession(page);
  await expectProviderAsksAgain(page);
});

test('[ACC-E10] the provider does not answer the end session: the person is already out of the application', async ({
  page,
}) => {
  await signIn(page, 'admin');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await page.route('**/oidc/v1/end_session**', (route) => route.abort('connectionrefused'));

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();

  // The browser shows the provider's error (Chromium's page for a refused connection).
  await expect(page).toHaveURL(/chrome-error:|idp\.localhost:9400\/oidc\/v1\/end_session/);
  await page.unroute('**/oidc/v1/end_session**');
  await page.goto('http://localhost:3000/projects');
  await expect(page).toHaveURL('http://localhost:3000/login');
  await expectNoAppSession(page);
});

/**
 * #701 · A response that sets the session cookie again, sent with the cookie before «Cerrar
 * sesión» and arriving after it, brings the deleted session back: the person returns to the
 * application signed in. `/api/auth/session` did that, asked by every page load. Once signed
 * in, no response of the application sets the session cookie, so nothing in flight can.
 */
test('[ACC-E10] [ACC-13] once signed in, loading the application never sets the session cookie again', async ({
  page,
}) => {
  await signIn(page, 'admin');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  await page.waitForLoadState('networkidle');

  const setters: string[] = [];
  page.on('response', async (response) => {
    const cookies = (await response.headersArray()).filter(
      ({ name, value }) => name.toLowerCase() === 'set-cookie' && /^authjs\.session-token(\.\d+)?=[^;]/.test(value)
    );
    if (cookies.length) setters.push(`${response.request().method()} ${response.url()}`);
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.goto('/requirements');
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Proyectos' }).click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);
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
    await page.screenshot({ path: `../../reports/screenshots/638/web-logout-page${suffix}.png` });
  }
  await context.close();
}

test('[ACC-13] the page that sends the end session to the provider, with its button when JavaScript is off', async ({
  page,
  browser,
}) => {
  await signIn(page, 'admin');
  await expect(page).toHaveURL(/localhost:3000\/projects/);
  const response = await page.request.post('/api/logout', { headers: { origin: 'http://localhost:3000' } });

  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  const html = await response.text();
  expect(html).toContain('action="http://idp.localhost:9400/oidc/v1/end_session"');
  await captureLogoutPage(browser, html);
});
