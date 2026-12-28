'use client';

import { useQueries } from '@tanstack/react-query';
import { getRequirementsCount } from '@/features/requirements/services/requirementsApi';
import { OPEN_STATES, REQUIREMENT_STATES } from '../utils/requirementDisplay';
import type { RequirementState } from '@/features/requirements/types/requirement.types';

export interface ProjectRequirementCounts {
  readonly byState: Readonly<Record<RequirementState, number>>;
  readonly open: number;
  readonly total: number;
  readonly isLoading: boolean;
}

/**
 * How many requirements of a project are in each state (one count per state, the same queries
 * the metrics and the tabs of the detail share), plus the open ones and all of them (PRY-13).
 */
export function useProjectRequirementCounts(projectId: number): ProjectRequirementCounts {
  const results = useQueries({
    queries: REQUIREMENT_STATES.map((state) => ({
      queryKey: ['requirements-count', { projectId, state }],
      queryFn: () => getRequirementsCount({ projectId, state }),
    })),
  });

  const byState = Object.fromEntries(
    REQUIREMENT_STATES.map((state, index) => [
      state,
      results[index].isError ? 0 : Number(results[index].data ?? 0),
    ])
  ) as Record<RequirementState, number>;

  return {
    byState,
    open: OPEN_STATES.reduce((sum, state) => sum + byState[state], 0),
    total: REQUIREMENT_STATES.reduce((sum, state) => sum + byState[state], 0),
    isLoading: results.some((result) => result.isLoading),
  };
}
