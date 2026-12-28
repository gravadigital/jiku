import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { MAX_SEARCH_LENGTH, MIN_SEARCH_LENGTH } from '../types/search.types';

/**
 * How long each read of the api may take: a search that does not answer in time is a failed one
 * (BSQ-E3, BSQ-E4). The client of `src/lib/axios.ts` has no timeout of its own.
 */
export const SEARCH_TIMEOUT_MS = 10_000;

/**
 * What both route handlers of the global search check first: a session (401) and a text of 2 to 200
 * characters after trimming (400, BSQ-E2). Returns the text, or the response to give.
 */
export async function searchText(request: NextRequest): Promise<string | NextResponse> {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ code: 'unauthorized', message: 'Unauthorized' }, { status: 401 });
  }
  const text = (request.nextUrl.searchParams.get('q') ?? '').trim();
  if (text.length < MIN_SEARCH_LENGTH || text.length > MAX_SEARCH_LENGTH) {
    return NextResponse.json({ code: 'invalid_fields', message: 'Invalid field - q' }, { status: 400 });
  }
  return text;
}

/** 502 with the api's error code: the panel only needs to know that the group failed. */
export function badGateway(where: string, error: unknown): NextResponse {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  console.error(`${where}: the search of the api failed`, { status, code });
  return NextResponse.json({ code: code ?? 'bad_gateway', message: 'Bad gateway' }, { status: 502 });
}
