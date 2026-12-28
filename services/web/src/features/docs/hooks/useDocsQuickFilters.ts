'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { getProjects } from '@/features/projects/services/projectsApi';
import { listDocuments, searchDocuments } from '../services/docsApi';
import { unwrap } from '../utils/docsResult';
import {
  activeDocsQuick,
  applyDocsQuick,
  DOCS_QUICK_FILTERS,
  toListFilters,
  toSearchQuery,
  viewOf,
  type DocsQuickId,
  type DocsSearchState,
} from '../utils/docsSearchParams';

export interface DocsQuickOption {
  readonly id: DocsQuickId;
  readonly label: string;
  /** Absent while it loads or when it failed (LIS-E1). */
  readonly count?: number;
  readonly disabled: boolean;
}

/** How many documents a state gives: the list's total, or the text results (up to 50). */
async function countOf(state: DocsSearchState): Promise<number> {
  if (viewOf(state).mode === 'texto') {
    return unwrap(await searchDocuments(toSearchQuery(state))).items.length;
  }
  const page = unwrap(await listDocuments({ ...toListFilters(state), limit: 1, count: true }));
  return page.page.total ?? 0;
}

/**
 * The quick filters of «Documentación» (DOC-04): «Mis proyectos activos» needs the active projects
 * of whoever signed in (PRY-19); each option counts with the text searched (LIS-05), with the total
 * the documentation module already gives (DEC-46).
 */
export function useDocsQuickFilters(state: DocsSearchState, enabled: boolean) {
  const mine = useQuery({
    queryKey: ['projects', 'mine', 'activo'],
    queryFn: () => getProjects({ mine: 'true', state: 'activo' }),
    enabled,
  });
  const myProjectIds = (mine.data ?? []).flatMap((project) => (project.id ? [project.id] : []));

  const counts = useQueries({
    queries: DOCS_QUICK_FILTERS.map(({ id }) => {
      const applied = applyDocsQuick(state, id, myProjectIds);
      const noProjects = id === 'misProyectos' && myProjectIds.length === 0;
      return {
        queryKey: ['docs', 'quick-count', id, applied.tokens, viewOf(applied).mode],
        queryFn: () => countOf(applied),
        enabled: enabled && !noProjects && (id !== 'misProyectos' || mine.isSuccess),
        retry: false,
      };
    }),
  });

  const options: DocsQuickOption[] = DOCS_QUICK_FILTERS.map(({ id, label }, index) => {
    const noProjects = id === 'misProyectos' && mine.isSuccess && myProjectIds.length === 0;
    const query = counts[index];
    return {
      id,
      label,
      count: noProjects ? 0 : query.isSuccess ? query.data : undefined,
      // «Mis proyectos activos» without any: shown with 0 and it cannot be chosen (DOC-04).
      disabled: noProjects || (id === 'misProyectos' && !mine.isSuccess),
    };
  });

  return {
    options,
    myProjectIds,
    active: activeDocsQuick(state, myProjectIds),
  };
}
