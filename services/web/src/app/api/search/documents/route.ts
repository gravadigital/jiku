import { NextRequest, NextResponse } from 'next/server';
import { RESULTS_PER_GROUP, type DocumentsSearchResponse } from '@/features/search/types/search.types';
import { badGateway, SEARCH_TIMEOUT_MS, searchText } from '@/features/search/utils/searchRoute';
import { apiClient } from '@/lib/axios';
import type { DocsSearchResponse } from '@/features/docs/types/docs.types';

/**
 * GET /api/search/documents?q — the «Documentos» group of the global search (requirement 787,
 * BSQ-07): the docs search that already exists (DOC-04, `GET /api/docs/search` of the api) with one
 * result more than the group shows, to know whether it has more (BSQ-08). The module decides what
 * the person may read (DOC-03); the results keep its order.
 *
 * 401 without a session; 400 with less than 2 or more than 200 characters; 502 when the module is
 * unavailable or slow (DOC-E2, DOC-E15) or the api fails or does not answer within
 * `SEARCH_TIMEOUT_MS` (BSQ-E4). The manager does not ask it without the module (BSQ-E5).
 */
export const GET = async (request: NextRequest) => {
  const text = await searchText(request);
  if (text instanceof NextResponse) return text;
  try {
    const response = await apiClient.get<DocsSearchResponse>('/docs/search', {
      params: { q: text, limit: RESULTS_PER_GROUP + 1 },
      timeout: SEARCH_TIMEOUT_MS,
    });
    const hits = response.data.items ?? [];
    const body: DocumentsSearchResponse = {
      items: hits.slice(0, RESULTS_PER_GROUP).map((hit) => ({
        id: hit.documentId,
        title: hit.title,
        related: [
          ...(hit.projectRefs ?? []).map((ref) => ref.name ?? `#${ref.id}`),
          ...(hit.clientRefs ?? []).map((ref) => ref.name ?? `#${ref.id}`),
        ],
      })),
      hasMore: hits.length > RESULTS_PER_GROUP,
    };
    return NextResponse.json(body);
  } catch (error) {
    return badGateway('GET /api/search/documents', error);
  }
};
