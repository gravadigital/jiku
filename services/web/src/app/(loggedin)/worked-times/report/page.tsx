import React, { Suspense } from 'react';
import { ReportPage } from '@/features/worked-times';
import { Loader, ViewHeader } from '@/shared/components/ui';
import { teamTimeZone } from '@/lib/team-time-zone';

export const dynamic = 'force-dynamic';

export default async function WorkedTimesReport() {
  // A client user never gets here: the authenticated layout sends every `external-user` session to
  // «Acceso no autorizado» (ACC-07, HOR-20, GAR-34).
  return (
    <>
      <ViewHeader variant="list" title="Visualización de Horas" />
      <Suspense fallback={<Loader label="Cargando visualización..." />}>
        <ReportPage timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
