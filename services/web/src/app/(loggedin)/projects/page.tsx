import React, { Suspense } from 'react';
import { ProjectListFilters, ProjectsBoard } from '@/features/projects';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader, ViewHeader } from '@/shared/components/ui';
import styles from './styles.module.scss';

export const dynamic = 'force-dynamic';

/**
 * «Proyectos» (PRY-01): the listing reads its filters, search, order, page and size from the
 * address (LIS-04); opened without filters it applies «Activos».
 */
export default function Projects() {
  return (
    <>
      <ViewHeader
        variant="list"
        title="Proyectos"
        action={{ children: 'Nuevo proyecto', href: '/projects/new', iconName: 'plus' }}
      />
      <div className={styles.listing}>
        <Suspense fallback={<Loader label="Cargando..." />}>
          <ProjectListFilters />
          <ProjectsBoard timeZone={teamTimeZone()} />
        </Suspense>
      </div>
    </>
  );
}
