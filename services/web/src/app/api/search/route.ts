import { NextRequest, NextResponse } from 'next/server';
import { badGateway, SEARCH_TIMEOUT_MS, searchText } from '@/features/search/utils/searchRoute';
import { apiClient } from '@/lib/axios';
import type { GlobalSearchResponse } from '@/features/search/types/search.types';

/**
 * GET /api/search?q — projects, requirements, tasks and actors of the global search (requirement
 * 787, DEC-49): `GET /api/search` of the api, as it answers.
 *
 * A route handler, not a Server Action: the browser asks it in parallel with the documents
 * (`/api/search/documents`, BSQ-07), and it dispatches Server Actions one at a time.
 *
 * 401 without a session; 400 with less than 2 or more than 200 characters (BSQ-E2); 502 when the api
 * fails or does not answer within `SEARCH_TIMEOUT_MS` (BSQ-E3).
 */
export const GET = async (request: NextRequest) => {
  const text = await searchText(request);
  if (text instanceof NextResponse) return text;
  try {
    const response = await apiClient.get<GlobalSearchResponse>('/search', {
      params: { q: text },
      timeout: SEARCH_TIMEOUT_MS,
    });
    return NextResponse.json(response.data);
  } catch (error) {
    return badGateway('GET /api/search', error);
  }
};
