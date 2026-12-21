'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, EmptyState } from '@/shared/components/ui';
import { applyClientFilters } from '../../utils/clientList';
import { ClientRow } from '../ClientRow';
import styles from './ClientsBoard.module.scss';
import type { Client, ClientFilters } from '../../types/client.types';

const ROW_HEIGHT = 64;
const ROW_GAP = 8;
const BATCH_SIZE = 10;

interface ClientsBoardProps {
  readonly clients: Client[];
  readonly filters: ClientFilters;
  readonly onEdit: (client: Client) => void;
  readonly onCreate: () => void;
}

/**
 * The list of «Actores» (CLI-01, CLI-03, CLI-04): one card per actor, filtered and sorted in the
 * browser. It shows as many as fit on the screen (at least 10) and «Ver más» adds 10 more; the
 * foot says how many of how many are shown.
 */
export function ClientsBoard({ clients, filters, onEdit, onCreate }: ClientsBoardProps) {
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const containerRef = useRef<HTMLDivElement>(null);
  const filterKey = `${filters.search ?? ''}|${filters.status ?? ''}|${filters.sort ?? ''}`;

  const fitToScreen = useCallback(() => {
    if (!containerRef.current) return;
    const top = containerRef.current.getBoundingClientRect().top;
    const available = window.innerHeight - top - 60;
    setVisibleCount(Math.max(BATCH_SIZE, Math.floor(available / (ROW_HEIGHT + ROW_GAP))));
  }, []);

  useEffect(() => {
    fitToScreen();
    window.addEventListener('resize', fitToScreen);
    return () => window.removeEventListener('resize', fitToScreen);
  }, [fitToScreen, filterKey]);

  const filtered = applyClientFilters(clients, filters);
  const hasActiveFilters = Boolean(filters.search || filters.status);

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

  const visible = filtered.slice(0, visibleCount);

  return (
    <div className={styles.list} ref={containerRef}>
      {visible.map((client) => (
        <ClientRow key={client.id} client={client} onEdit={onEdit} />
      ))}
      <div className={styles.foot}>
        <span className={styles.total}>
          <b className={styles.figure}>1–{visible.length}</b> de{' '}
          <b className={styles.figure}>{filtered.length}</b> actores
        </span>
        {filtered.length > visibleCount && (
          <Button
            variant="tertiary"
            size="sm"
            onClick={() => setVisibleCount((count) => Math.min(count + BATCH_SIZE, filtered.length))}
          >
            Ver más
          </Button>
        )}
      </div>
    </div>
  );
}
