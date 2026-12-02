/**
 * `GET /api/auth/session` (asked by `SessionProvider` on every page load and every time the
 * window gets the focus back) answers, in Auth.js, with the session cookie written again with a
 * new expiry. That renewal is what let a deleted session come back: a session read sent with the
 * cookie just before «Cerrar sesión», and answered just after it, set the cookie again, and the
 * person was back in the portal (ACC-E10, ACC-13, #703). The portal session is not renewed anyway
 * (ACC-11): the read keeps answering the session, and only stops writing the cookie.
 *
 * Only a renewal is dropped: when Auth.js deletes the cookie (an expired or unreadable session)
 * the deletion goes through. The same guard as the internal frontend's (#701).
 */

// The names Auth.js gives the session cookie (`__Secure-` behind https), and the `.N` chunks it
// splits a large one into.
const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token(\.\d+)?=/;
const WRITES_A_VALUE = /^[^=]+=[^;]/;
const SESSION_PATH = /\/session\/?$/;

/** The response without the renewal of the session cookie, if it carried one. */
export function dropSessionRenewal(response: Response): Response {
  const cookies = response.headers.getSetCookie();
  const session = cookies.filter((cookie) => SESSION_COOKIE.test(cookie));
  if (!session.some((cookie) => WRITES_A_VALUE.test(cookie))) return response;

  const headers = new Headers(response.headers);
  headers.delete('set-cookie');
  for (const cookie of cookies) {
    if (!SESSION_COOKIE.test(cookie)) headers.append('set-cookie', cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** The Auth.js `GET` handler, with its session read never writing the session cookie. */
export function withoutSessionRenewal<A extends [Request, ...unknown[]]>(
  handler: (...args: A) => Promise<Response>
): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    const response = await handler(...args);
    if (!SESSION_PATH.test(new URL(args[0].url).pathname)) return response;
    return dropSessionRenewal(response);
  };
}
