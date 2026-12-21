import React, { Suspense } from 'react';
import { LoadWindowSubtitle, WorkedTimesPage } from '@/features/worked-times';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader, ViewHeader } from '@/shared/components/ui';

export const dynamic = 'force-dynamic';

export default async function WorkedTimes() {
  // A client user never gets here: the authenticated layout sends every `external-user` session to
  // «Acceso no autorizado» (ACC-07, HOR-20, GAR-34).
  return (
    <>
      <ViewHeader
        variant="list"
        title="Carga de horas"
        // HOR-08: the load window and the minimum of a working day («horas por día», read in the browser).
        subtitle={<LoadWindowSubtitle />}
      />
      <Suspense fallback={<Loader label="Cargando horas..." />}>
        <WorkedTimesPage timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
