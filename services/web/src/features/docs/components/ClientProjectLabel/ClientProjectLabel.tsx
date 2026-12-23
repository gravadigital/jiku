import React from 'react';
import { RowFilter } from '@/features/requirements/components/WorkKit';
import type { DocsClientRef, DocsProjectRef } from '../../types/docs.types';

interface ClientProjectLabelProps {
  readonly clientRefs?: readonly DocsClientRef[];
  readonly projectRefs?: readonly DocsProjectRef[];
  readonly clients?: readonly number[];
  readonly projects?: readonly number[];
  readonly show?: 'both' | 'client';
  /** With it, the project is a button that filters by it (LIS-10, DOC-04). */
  readonly onProject?: (id: number, label: string) => void;
  /** The class of that button. */
  readonly projectClassName?: string;
}

const labelOf = (
  ref: { id: number; name: string | null } | undefined,
  ids: readonly number[] | undefined,
  empty: string
): string => {
  if (ref) return ref.name ?? `#${ref.id}`;
  const id = ids?.[0];
  return id === undefined ? empty : `#${id}`;
};

/** Primer cliente y primer proyecto del documento (el primero es el principal); `#id` si no hay nombre. */
export function ClientProjectLabel({
  clientRefs,
  projectRefs,
  clients,
  projects,
  show = 'both',
  onProject,
  projectClassName,
}: ClientProjectLabelProps) {
  const client = labelOf(clientRefs?.[0], clients, 'Sin cliente');
  if (show === 'client') return <>{client}</>;
  const project = labelOf(projectRefs?.[0], projects, 'Sin proyecto');
  const projectId = projectRefs?.[0]?.id ?? projects?.[0];
  if (onProject && projectId !== undefined) {
    return (
      <>
        {`${client} · `}
        <RowFilter
          className={projectClassName}
          title={`Filtrar por ${project}`}
          onClick={() => onProject(projectId, project)}
        >
          {project}
        </RowFilter>
      </>
    );
  }
  return <>{`${client} · ${project}`}</>;
}
