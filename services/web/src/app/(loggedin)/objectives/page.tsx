import React, { Suspense } from 'react';
import { ObjectivesTable, TaskListBar } from '@/features/objectives';
import { Loader, ViewHeader } from '@/shared/components/ui';
import styles from './styles.module.scss';
import type { ObjectiveFilters } from '@/features/objectives';

export const dynamic = 'force-dynamic';

export default async function Objectives({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const filters: ObjectiveFilters = {
    area: resolvedSearchParams.area || null,
    limit: resolvedSearchParams.limit ? parseInt(resolvedSearchParams.limit, 10) : 20,
    page: resolvedSearchParams.page ? parseInt(resolvedSearchParams.page, 10) : 1,
    personId: resolvedSearchParams.personId || null,
    projectId: resolvedSearchParams.projectId || null,
    projectName: resolvedSearchParams.projectName || null,
    search: resolvedSearchParams.search || null,
    sort: resolvedSearchParams.sort || '-createdAt',
    state: resolvedSearchParams.state || 'activo',
  };

  return (
    <>
      <ViewHeader
        variant="list"
        title="Tareas"
        action={{ children: 'Nueva tarea', href: '/objectives/new', iconName: 'plus' }}
      />
      <div className={styles.listing}>
        <TaskListBar />
        <Suspense key={JSON.stringify(filters)} fallback={<Loader label="Cargando tareas..." />}>
          <ObjectivesTable filters={filters} />
        </Suspense>
      </div>
    </>
  );
}
