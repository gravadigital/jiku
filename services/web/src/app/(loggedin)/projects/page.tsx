import React, { Suspense } from 'react';
import { ProjectListFilters, ProjectsBoard } from '@/features/projects';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader, ViewHeader } from '@/shared/components/ui';
import type { ProjectFilters } from '@/shared/types';

export const dynamic = 'force-dynamic';

/** «Proyectos» (PRY-01): the filters and the table of projects. */
export default async function Projects({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const filters: ProjectFilters = {
    search: resolvedSearchParams.search || undefined,
    sort: resolvedSearchParams.sort || '-initDate',
    state: resolvedSearchParams.state || 'activo',
    type: resolvedSearchParams.type || undefined,
  };

  return (
    <>
      <ViewHeader
        variant="list"
        title="Proyectos"
        action={{ children: 'Nuevo proyecto', href: '/projects/new', iconName: 'plus' }}
      />
      <ProjectListFilters />
      <Suspense fallback={<Loader label="Cargando..." />}>
        <ProjectsBoard filters={filters} timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
