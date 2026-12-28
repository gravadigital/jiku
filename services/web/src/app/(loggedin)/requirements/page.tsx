import React, { Suspense } from 'react';
import { RequirementList } from '@/features/requirements';
import { Loader, ViewHeader } from '@/shared/components/ui';

export const dynamic = 'force-dynamic';

/**
 * «Requisitos» (REQ-25): the listing reads its filters, search, order, page and size from the
 * address (LIS-04); opened without filters it applies «En curso».
 */
export default function Requirements() {
  return (
    <>
      <ViewHeader
        variant="list"
        title="Requisitos"
        action={{ children: 'Nuevo requisito', href: '/requirements/new', iconName: 'plus' }}
      />
      <Suspense fallback={<Loader label="Cargando..." />}>
        <RequirementList />
      </Suspense>
    </>
  );
}
