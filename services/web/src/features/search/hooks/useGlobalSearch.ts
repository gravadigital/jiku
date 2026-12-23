'use client';

import { useQuery } from '@tanstack/react-query';
import { MIN_SEARCH_LENGTH } from '../types/search.types';
import type { DocumentsSearchResponse, GlobalSearchResponse } from '../types/search.types';

/** Fetches one of the two route handlers of the global search; any answer but 200 is an error. */
async function read<T>(path: string, text: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${path}?q=${encodeURIComponent(text)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

/**
 * The two searches of the global search (requirement 787, DEC-49), asked in parallel for the same
 * text: projects, requirements, tasks and actors from the api, and the documents only with the docs
 * module installed (BSQ-E5). Each answer belongs to its text (the query key): a later text never
 * shows the results of an earlier one, and an earlier request is cancelled (BSQ-02). A failed
 * search is not retried: the panel says so and the person searches again (BSQ-E3, BSQ-E4).
 */
export function useGlobalSearch(text: string, withDocuments: boolean) {
  const enabled = text.length >= MIN_SEARCH_LENGTH;
  const records = useQuery({
    queryKey: ['global-search', 'records', text],
    queryFn: ({ signal }) => read<GlobalSearchResponse>('/api/search', text, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  const documents = useQuery({
    queryKey: ['global-search', 'documents', text],
    queryFn: ({ signal }) => read<DocumentsSearchResponse>('/api/search/documents', text, signal),
    enabled: enabled && withDocuments,
    retry: false,
    staleTime: 30_000,
  });
  return { records, documents };
}
