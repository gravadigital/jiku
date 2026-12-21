'use client';

import React from 'react';
import { ChipButton } from '@/shared/components/ui/ChipButton';
import type { ProjectType } from '@/features/projects/types/project.types';

interface ProjectTypeFilterDropdownProps {
  readonly value: ProjectType[];
  readonly onChange: (types: ProjectType[]) => void;
}

const PROJECT_TYPE_OPTIONS: { label: string; value: ProjectType }[] = [
  { label: 'Comercial', value: 'comercial' },
  { label: 'Interno', value: 'interno' },
  { label: 'Investigación', value: 'investigacion' },
  { label: 'Propuesta', value: 'propuesta' },
];

/**
 * The project type filter of the report (HOR-16) as a chip of the report's bar (requirement 134):
 * one line with the other controls, no label above it; several types stay checked at once.
 */
export function ProjectTypeFilterDropdown({ value, onChange }: ProjectTypeFilterDropdownProps) {
  return (
    <ChipButton
      multiple
      label="Tipo de proyecto"
      emptyText="Todos"
      options={PROJECT_TYPE_OPTIONS}
      value={value}
      onChange={(next) => onChange(next as ProjectType[])}
    />
  );
}
