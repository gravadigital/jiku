import { NextResponse } from 'next/server';

/**
 * One value received from the browser, ready to be a single segment of an api URL.
 *
 * Next decodes route params, so `..%2Fpersons` arrives as `../persons`: interpolated as is, the
 * URL resolves to another api route and the request carries the person's token there — out of
 * `/api/opus/*`, the only routes the portal uses (DEC-T09). `encodeURIComponent` keeps `/`, `?`
 * and `#` inside the segment, but cannot neutralize `.` and `..`: the URL parser treats them (and
 * `%2e`, `%2e%2e`) as dot segments either way. Those, and an empty value, are no id at all:
 * `null`, and the caller answers 404 without calling the api.
 */
export function apiPathSegment(value: string): string | null {
  if (value === '' || value === '.' || value === '..') return null;
  return encodeURIComponent(value);
}

/** The 404 a handler answers for an id that cannot be one, in the api's `{ code, message }` shape. */
export function notFound(method?: string) {
  if (method === 'HEAD') return new NextResponse(null, { status: 404 });
  return NextResponse.json({ code: 'not_found', message: 'Not found' }, { status: 404 });
}
