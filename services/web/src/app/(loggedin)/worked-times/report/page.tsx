import React, { Suspense } from 'react';
import { ReportPage } from '@/features/worked-times';
import { teamTimeZone } from '@/lib/team-time-zone';
import { Loader } from '@/shared/components/ui';

export const dynamic = 'force-dynamic';

export default async function WorkedTimesReport() {
  // A client user never gets here: the authenticated layout sends every `external-user` session to
  // «Acceso no autorizado» (ACC-07, HOR-20, GAR-34).
  return (
    <>
      {/* The screen draws its own header: its subtitle follows the period and the hours shown. */}
      <Suspense fallback={<Loader label="Cargando el reporte..." />}>
        <ReportPage timeZone={teamTimeZone()} />
      </Suspense>
    </>
  );
}
