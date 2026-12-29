'use client';

import React, { useCallback, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader, ViewHeader } from '@/shared/components/ui';
import { useClients } from '../../hooks/useClients';
import { countClientsByStatus, plural } from '../../utils/clientList';
import { ClientDialog, type ClientDialogTarget } from '../ClientDialog';
import { ClientListFilters } from '../ClientListFilters/ClientListFilters';
import { ClientsBoard } from '../ClientsBoard/ClientsBoard';
import type { ClientFilters } from '../../types/client.types';

interface ClientsScreenProps {
  readonly filters: ClientFilters;
  /** The dialog the URL asks for: `?new=1` («Nuevo actor») or `?edit={id}` («Editar actor»). */
  readonly initialDialog?: ClientDialogTarget;
}

/** «Actores» (CLI-01): the header with its counts, the filters, the list and the actor dialog. */
export function ClientsScreen({ filters, initialDialog = null }: ClientsScreenProps) {
  const { data: clients, isLoading } = useClients();
  const [dialog, setDialog] = useState<ClientDialogTarget>(initialDialog);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const closeDialog = useCallback(() => {
    setDialog(null);
    // The dialog opened from the URL leaves it: a reload does not open it again.
    if (searchParams?.has('new') || searchParams?.has('edit')) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('new');
      params.delete('edit');
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : (pathname ?? '/clients'));
    }
  }, [pathname, router, searchParams]);

  const counts = clients ? countClientsByStatus(clients) : null;

  return (
    <>
      <ViewHeader
        title="Actores"
        subtitle={
          counts ? (
            <>
              <span>{plural(counts.active, 'activo', 'activos')}</span>
              <span aria-hidden="true">·</span>
              <span>{plural(counts.inactive, 'inactivo', 'inactivos')}</span>
            </>
          ) : undefined
        }
        action={{ children: 'Nuevo actor', iconName: 'plus', onClick: () => setDialog('new') }}
      />
      <ClientListFilters />
      {isLoading || !clients ? (
        <Loader label="Cargando actores..." />
      ) : (
        <ClientsBoard
          clients={clients}
          filters={filters}
          onEdit={(client) => setDialog(client.id ?? null)}
          onCreate={() => setDialog('new')}
        />
      )}
      <ClientDialog target={dialog} onClose={closeDialog} />
    </>
  );
}
