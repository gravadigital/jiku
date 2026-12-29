import React, { Suspense } from 'react';
import { WeeklyAllocationTable } from '@/features/time-allocation';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader } from '@/shared/components/ui';

export const dynamic = 'force-dynamic';

export default async function TimeAllocation() {
  // A client user never gets here: the authenticated layout sends every `external-user` session to
  // «Acceso no autorizado» (ACC-07, ASG-11, GAR-34).
  // The screen draws its own header: its subtitle and its week switcher follow the week shown.
  return (
    <>
      <Suspense fallback={<Loader label="Cargando asignaciones..." />}>
        <WeeklyAllocationTable timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
