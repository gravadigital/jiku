import type { ApiError } from '@/lib/axios';

/**
 * What a server action of this feature answers instead of throwing (HOR-22, AUS-11). In a
 * production build Next.js replaces the message of an error thrown by a server action with a
 * generic one, so the screen could not say «the message received»: the action catches the
 * interceptor's `ApiError` and returns it, and the hook throws it again in the browser.
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; status: number } };

const isApiError = (value: unknown): value is ApiError =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as ApiError).message === 'string' &&
  typeof (value as { code?: unknown }).code === 'string';

export async function toResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (isApiError(error)) {
      return { ok: false, error: { code: error.code, message: error.message, status: error.status ?? 500 } };
    }
    return { ok: false, error: { code: 'internal_error', message: 'Internal error', status: 500 } };
  }
}

/** In the browser: throws the error again so `useMutation` treats it as one. */
export function unwrap<T>(result: ActionResult<T>): T {
  if (result.ok) return result.data;
  throw result.error;
}
