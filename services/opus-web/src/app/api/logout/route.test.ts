// @vitest-environment node
import { encode } from 'next-auth/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEndSessionEndpoint } from '@/lib/idp-logout';
import { POST } from './route';

const SECRET = 'unit-test-opus-secret';
const COOKIE = 'authjs.session-token';
const SECURE_COOKIE = '__Secure-authjs.session-token';
const ORIGIN = 'https://portal.example.test';
const ISSUER = 'https://idp.example.test';
const END_SESSION = `${ISSUER}/oidc/v1/end_session`;
const JWT = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/;

async function sessionCookie(name: string, token: Record<string, unknown>) {
  return encode({ secret: SECRET, salt: name, token });
}

const opened = {
  user: { id: 'ff4c1e2a-uuid', roles: ['external-user'] },
  accessToken: 'person-access-token',
  idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzaWQiOiJhYmMifQ.c2lnbmF0dXJl',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};

function logout(headers: Record<string, string> = {}) {
  return POST(
    new Request(`${ORIGIN}/api/logout`, {
      method: 'POST',
      headers: { origin: ORIGIN, ...headers },
    })
  );
}

function discovery(endSession = END_SESSION) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ issuer: ISSUER, end_session_endpoint: endSession }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

/** The hidden fields of the page's form, and where it posts them. */
function form(html: string) {
  const action = html.match(/<form method="post" action="([^"]+)"/)?.[1];
  const fields = Object.fromEntries(
    [...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [
      m[1],
      m[2],
    ])
  );
  return { action, fields };
}

function clearedCookies(response: Response) {
  return response.headers
    .getSetCookie()
    .filter((c) => /Max-Age=0/.test(c))
    .map((c) => c.split('=')[0]);
}

describe('POST /api/logout', () => {
  beforeEach(() => {
    vi.stubEnv('NEXTAUTH_SECRET', SECRET);
    vi.stubEnv('NEXTAUTH_URL', ORIGIN);
    vi.stubEnv('ZITADEL_ISSUER', ISSUER);
    vi.stubEnv('ZITADEL_CLIENT_ID', 'jiku-web');
    resetEndSessionEndpoint();
    global.fetch = discovery();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('[ACC-13] deletes the application session and sends the end session to the provider, back to the login of the portal', async () => {
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, opened)}`;

    const response = await logout({ cookie });

    expect(clearedCookies(response)).toEqual([COOKIE]);
    expect(response.status).toBe(200);
    const { action, fields } = form(await response.text());
    expect(action).toBe(END_SESSION);
    expect(fields.post_logout_redirect_uri).toBe(`${ORIGIN}/login`);
    expect(fields.id_token_hint).toBe(opened.idToken);
  });

  it('[ACC-13] clears every chunk of a session cookie that Auth.js split, and the secure one of the installations', async () => {
    const value = await sessionCookie(SECURE_COOKIE, opened);
    const cookie = `${SECURE_COOKIE}.0=${value.slice(0, 100)}; ${SECURE_COOKIE}.1=${value.slice(100)}; other=1`;

    const response = await logout({ cookie });

    expect(clearedCookies(response).sort()).toEqual([`${SECURE_COOKIE}.0`, `${SECURE_COOKIE}.1`]);
    for (const set of response.headers.getSetCookie()) expect(set).toMatch(/; Secure/);
    expect(form(await response.text()).fields.id_token_hint).toBe(opened.idToken);
  });

  it('[ACC-17] puts the identity token only in the body of the POST to the provider, never in a URL', async () => {
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, opened)}`;

    const response = await logout({ cookie });

    expect(response.headers.get('Location')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    const html = await response.text();
    const { action } = form(html);
    expect(action).not.toMatch(JWT);
    expect(html).not.toContain(opened.accessToken);
  });

  it('[ACC-E9] a session without identity token asks the provider to end it by GET, naming only the application', async () => {
    const before: Record<string, unknown> = { ...opened };
    delete before.idToken;
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, before)}`;

    const response = await logout({ cookie });

    expect(clearedCookies(response)).toEqual([COOKIE]);
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get('Location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(END_SESSION);
    expect(location.searchParams.get('client_id')).toBe('jiku-web');
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(`${ORIGIN}/login`);
    expect(location.searchParams.has('id_token_hint')).toBe(false);
    expect(location.toString()).not.toMatch(JWT);
  });

  it('[ACC-E9] with no session cookie at all, it still ends the session in the provider naming only the application', async () => {
    const response = await logout();

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('Location') ?? '').searchParams.get('client_id')).toBe(
      'jiku-web'
    );
  });

  it('[ACC-E10] the provider does not answer its discovery: the session is deleted all the same and the browser goes to its end session', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, opened)}`;

    const response = await logout({ cookie });

    expect(clearedCookies(response)).toEqual([COOKIE]);
    expect(form(await response.text()).action).toBe(END_SESSION);
  });

  it('takes the end session address from the discovery of the provider', async () => {
    global.fetch = discovery(`${ISSUER}/custom/logout`);

    const response = await logout({ cookie: `${COOKIE}=${await sessionCookie(COOKIE, opened)}` });

    expect(form(await response.text()).action).toBe(`${ISSUER}/custom/logout`);
  });

  it('refuses a request from another site without touching the session', async () => {
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, opened)}`;

    const crossSite = await logout({ cookie, origin: 'https://evil.example.test' });
    const noOrigin = await POST(
      new Request(`${ORIGIN}/api/logout`, { method: 'POST', headers: { cookie } })
    );

    for (const response of [crossSite, noOrigin]) {
      expect(response.status).toBe(403);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it('escapes the values it writes into the page', async () => {
    const cookie = `${COOKIE}=${await sessionCookie(COOKIE, { ...opened, idToken: 'a"><script>x</script>' })}`;

    const html = await (await logout({ cookie })).text();

    expect(html).not.toContain('<script>x</script>');
  });
});
