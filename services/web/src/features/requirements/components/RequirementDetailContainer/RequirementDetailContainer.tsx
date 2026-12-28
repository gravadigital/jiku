'use client';

import React from 'react';
import { useRequirement } from '../../hooks/useRequirement';
import { RequirementDetail } from '../RequirementDetail';
import type { RequirementDetail as RequirementDetailType } from '../../types/requirement.types';

interface RequirementDetailContainerProps {
  readonly reqid: number;
  readonly initialRequirement: RequirementDetailType;
  /** «Zona horaria del equipo», read on the server. */
  readonly timeZone?: string;
}

export function RequirementDetailContainer({
  reqid,
  initialRequirement,
  timeZone,
}: RequirementDetailContainerProps) {
  const { data: requirement } = useRequirement(reqid, { initialData: initialRequirement });

  return <RequirementDetail requirement={requirement ?? initialRequirement} timeZone={timeZone} />;
}
