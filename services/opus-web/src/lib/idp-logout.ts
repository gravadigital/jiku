import { createHash } from 'node:crypto';
import { getToken } from 'next-auth/jwt';

/**
 * «Cerrar sesión» ends the person's session in the identity provider too (ACC-13, DEC-27), from
 * a route handler of this frontend (`POST /api/logout`): it deletes the application's session
 * cookie and sends the browser to the provider's end session (OIDC RP-initiated logout).
 *
 * - With the identity token in the session, the browser POSTs it to the provider as the hint,
 *   in the body of a form (DEC-T38): never in a URL, where it would stay in the history of a
 *   shared computer (ACC-17). Zitadel ends the session the hint names (its `sid`), so it works
 *   even though a cross-site POST does not carry the provider's `SameSite=Lax` cookie.
 * - Without it (a session opened before #638, or none), a GET with only the client id: the
 *   provider finds the session by its cookie, which a top-level GET does carry (ACC-E9).
 *
 * The application's session is deleted in the same response that sends the browser to the
 * provider, so if the provider fails the person is already out of the application (ACC-E10).
 */

// The names Auth.js gives the session cookie (`__Secure-` behind https), and the `.N` chunks it
// splits a large one into.
const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token(\.\d+)?$/;
const COOKIE_VARIANTS = [true, false];
// Zitadel's end session, when its discovery does not answer: the browser still goes there, and
// shows the provider's error if it is down (ACC-E10).
const FALLBACK_END_SESSION_PATH = '/oidc/v1/end_session';
const DISCOVERY_TIMEOUT_MS = 3000;

let endSessionEndpointCache: string | null = null;

/** For the tests: forget the address read from the discovery. */
export function resetEndSessionEndpoint() {
  endSessionEndpointCache = null;
}

/** The provider's `end_session_endpoint`, from its discovery; cached once it was read. */
export async function endSessionEndpoint(issuer: string): Promise<string> {
  const base = issuer.replace(/\/+$/, '');
  if (endSessionEndpointCache) return endSessionEndpointCache;
  try {
    const response = await fetch(`${base}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (response.ok) {
      const { end_session_endpoint: endpoint } = (await response.json()) as {
        end_session_endpoint?: unknown;
      };
      if (typeof endpoint === 'string' && /^https?:\/\//.test(endpoint)) {
        endSessionEndpointCache = endpoint;
        return endpoint;
      }
    }
  } catch {
    // The discovery failed: the fixed path below, not cached, so the next logout tries again.
  }
  return `${base}${FALLBACK_END_SESSION_PATH}`;
}

/**
 * The identity token kept in the encrypted session cookie, read only from the cookie. Unlike
 * the access token, it is read even when the session is over: it is only a hint for the
 * provider, which accepts an expired one.
 */
export async function readIdToken(cookieHeader: string | null): Promise<string | null> {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!cookieHeader || !secret) return null;
  for (const secureCookie of COOKIE_VARIANTS) {
    try {
      const token = await getToken({
        req: { headers: { cookie: cookieHeader } },
        secret,
        secureCookie,
      });
      if (typeof token?.idToken === 'string' && token.idToken) return token.idToken;
    } catch {
      // An unreadable cookie gives no hint: the logout goes on naming only the application.
    }
  }
  return null;
}

/** The names of the session cookies the request carries, chunks included. */
export function sessionCookieNames(cookieHeader: string | null): string[] {
  if (!cookieHeader) return [];
  return cookieHeader
    .split(';')
    .map((part) => part.split('=')[0].trim())
    .filter((name) => SESSION_COOKIE.test(name));
}

/** The public origin of this frontend: its configured URL, or the one the request came to. */
export function appOrigin(request: Request, configured?: string): string {
  const url = configured || new URL(request.url).origin;
  return new URL(url).origin;
}

/** A logout only from this frontend's own pages: a browser always sends `Origin` on a POST. */
export function isSameOrigin(request: Request, origin: string): boolean {
  return request.headers.get('origin') === origin;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SUBMIT_SCRIPT = "document.getElementById('end-session').submit();";
const SUBMIT_SCRIPT_HASH = createHash('sha256').update(SUBMIT_SCRIPT).digest('base64');
// The page is only on screen while the provider answers: a centered line in the system font,
// light or dark as the device.
const PAGE_STYLE =
  ':root{color-scheme:light dark}body{margin:0;min-height:100vh;display:flex;align-items:center;' +
  'justify-content:center;font-family:system-ui,sans-serif;font-size:16px}' +
  'form{text-align:center;padding:0 16px}button{margin-top:12px;font:inherit;padding:8px 16px}';
const PAGE_STYLE_HASH = createHash('sha256').update(PAGE_STYLE).digest('base64');

function logoutPage(endpoint: string, fields: Record<string, string>): string {
  const inputs = Object.entries(fields)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`
    )
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Cerrando sesión</title><style>${PAGE_STYLE}</style></head>
<body><form method="post" action="${escapeHtml(endpoint)}" id="end-session">${inputs}<p>Cerrando sesión…</p><noscript><button type="submit">Continuar</button></noscript></form><script>${SUBMIT_SCRIPT}</script></body></html>`;
}

interface LogoutResponseOptions {
  readonly endpoint: string;
  readonly idToken: string | null;
  readonly clientId: string;
  readonly returnTo: string;
  readonly cookiesToClear: string[];
}

/** The response that deletes the session cookies and sends the browser to the end session. */
export function logoutResponse({
  endpoint,
  idToken,
  clientId,
  returnTo,
  cookiesToClear,
}: LogoutResponseOptions): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  for (const name of cookiesToClear) {
    const secure = name.startsWith('__Secure-') ? '; Secure' : '';
    headers.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
  }

  if (!idToken) {
    const target = new URL(endpoint);
    if (clientId) target.searchParams.set('client_id', clientId);
    target.searchParams.set('post_logout_redirect_uri', returnTo);
    headers.set('Location', target.toString());
    return new Response(null, { status: 303, headers });
  }

  const fields: Record<string, string> = {
    id_token_hint: idToken,
    post_logout_redirect_uri: returnTo,
  };
  if (clientId) fields.client_id = clientId;
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'sha256-${SUBMIT_SCRIPT_HASH}'; style-src 'sha256-${PAGE_STYLE_HASH}'; base-uri 'none'; frame-ancestors 'none'`
  );
  return new Response(logoutPage(endpoint, fields), { status: 200, headers });
}

/** The whole `POST /api/logout`, given this frontend's configured URL. */
export async function handleLogout(request: Request, configuredUrl?: string): Promise<Response> {
  const origin = appOrigin(request, configuredUrl);
  if (!isSameOrigin(request, origin)) {
    return Response.json({ code: 'forbidden', message: 'Forbidden' }, { status: 403 });
  }
  const cookie = request.headers.get('cookie');
  return logoutResponse({
    endpoint: await endSessionEndpoint(process.env.ZITADEL_ISSUER ?? ''),
    idToken: await readIdToken(cookie),
    clientId: process.env.ZITADEL_CLIENT_ID ?? '',
    returnTo: `${origin}/login`,
    cookiesToClear: sessionCookieNames(cookie),
  });
}
