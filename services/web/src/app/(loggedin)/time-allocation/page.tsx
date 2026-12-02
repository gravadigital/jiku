import React, { Suspense } from 'react';
import { WeeklyAllocationTable } from '@/features/time-allocation';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader, ViewHeader } from '@/shared/components/ui';

export const dynamic = 'force-dynamic';

export default async function TimeAllocation() {
  // A client user never gets here: the authenticated layout sends every `external-user` session to
  // «Acceso no autorizado» (ACC-07, ASG-11, GAR-34).
  return (
    <>
      <ViewHeader variant="list" title="Asignación de Tiempo" />
      <Suspense fallback={<Loader label="Cargando asignaciones..." />}>
        <WeeklyAllocationTable timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
