import React, { Suspense } from 'react';
import { ObjectivesTable, TaskListBar } from '@/features/objectives';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader, ViewHeader } from '@/shared/components/ui';
import styles from './styles.module.scss';

export const dynamic = 'force-dynamic';

/**
 * «Tareas» (TAR-21): the listing reads its filters, search, order, page and size from the
 * address (LIS-04); opened without filters it applies «Activas».
 */
export default function Objectives() {
  return (
    <>
      <ViewHeader
        variant="list"
        title="Tareas"
        action={{ children: 'Nueva tarea', href: '/objectives/new', iconName: 'plus' }}
      />
      <div className={styles.listing}>
        <Suspense fallback={<Loader label="Cargando tareas..." />}>
          <TaskListBar />
          {/* TAR-32 (requirement 708): the team time zone, read on the server. */}
          <ObjectivesTable timeZone={teamTimeZone()} />
        </Suspense>
      </div>
    </>
  );
}
