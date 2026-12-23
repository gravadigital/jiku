'use client';

import React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ListFooter } from '@/features/requirements/components/WorkKit';
import { EmptyState } from '@/shared/components/ui';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '@/shared/utils/listingState';
import { applyClientFilters } from '../../utils/clientList';
import { ClientRow } from '../ClientRow';
import styles from './ClientsBoard.module.scss';
import type { Client, ClientFilters } from '../../types/client.types';

interface ClientsBoardProps {
  readonly clients: Client[];
  readonly filters: ClientFilters;
  readonly onEdit: (client: Client) => void;
  readonly onCreate: () => void;
}

/**
 * The list of «Actores» (CLI-01, CLI-03, CLI-04): one card per actor, filtered, sorted and paged
 * in the browser (DEC-47). The foot says «{desde}–{hasta} de {total} actores», with the pager and
 * 10, 25 or 50 per page; the page and its size live in the address (LIS-04).
 */
export function ClientsBoard({ clients, filters, onEdit, onCreate }: ClientsBoardProps) {
  const router = useRouter();
  const pathname = usePathname() ?? '/clients';
  const searchParams = useSearchParams();
  const filtered = applyClientFilters(clients, filters);
  const hasActiveFilters = Boolean(filters.search || filters.status);

  const navigate = (changes: Record<string, number | null>) => {
    const params = new URLSearchParams(searchParams?.toString());
    Object.entries(changes).forEach(([name, value]) => {
      if (value === null) params.delete(name);
      else params.set(name, String(value));
    });
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  if (filtered.length === 0) {
    return (
      <EmptyState
        variant={hasActiveFilters ? 'filtered' : 'list'}
        message={
          hasActiveFilters
            ? 'No hay actores que coincidan con estos filtros.'
            : 'Todavía no hay actores.'
        }
        action={hasActiveFilters ? undefined : { children: 'Nuevo actor', onClick: onCreate }}
      />
    );
  }

  const limit = filters.limit ?? DEFAULT_PAGE_SIZE;
  // A page that no longer exists (an old link) shows the last one (LIS-09).
  const lastPage = Math.max(1, Math.ceil(filtered.length / limit));
  const page = Math.min(filters.page ?? 1, lastPage);
  const visible = filtered.slice((page - 1) * limit, page * limit);

  return (
    <div className={styles.list}>
      {visible.map((client) => (
        <ClientRow key={client.id} client={client} onEdit={onEdit} />
      ))}
      <div className={styles.foot}>
        <ListFooter
          total={filtered.length}
          page={page}
          limit={limit}
          noun="actores"
          pageSizeOptions={PAGE_SIZES}
          onPageChange={(next) => navigate({ page: next > 1 ? next : null })}
          onPageSizeChange={(size) =>
            navigate({ limit: size === DEFAULT_PAGE_SIZE ? null : size, page: null })
          }
        />
      </div>
    </div>
  );
}
