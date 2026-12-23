import React from 'react';
import { ClientsScreen } from '@/features/clients';
import type { ClientDialogTarget } from '@/features/clients/components/ClientDialog';
import type { ClientFilters } from '@/features/clients/types/client.types';

export const dynamic = 'force-dynamic';

function dialogFrom(params: Record<string, string | undefined>): ClientDialogTarget {
  if (params.new) return 'new';
  const editId = Number(params.edit);
  return Number.isInteger(editId) && editId > 0 ? editId : null;
}

/** «Actores» (CLI-01). The header (ViewHeader) is drawn by `ClientsScreen`, with its counts. */
export default async function Clients({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const filters: ClientFilters = {
    search: params.search || undefined,
    sort: params.sort || 'status-name',
    status: (params.status as ClientFilters['status']) || undefined,
    page: Number(params.page) >= 1 ? Math.floor(Number(params.page)) : 1,
    limit: [10, 25, 50].includes(Number(params.limit)) ? Number(params.limit) : 25,
  };

  return <ClientsScreen filters={filters} initialDialog={dialogFrom(params)} />;
}
