'use client';
import React from 'react';
import { ListingBar } from '@/features/requirements/components/WorkKit';
import { useClients } from '../../hooks/useClients';
import { countProjects, getProjectsCounts } from '../../services/projectsApi';
import {
  PROJECT_LISTING,
  PROJECT_SORT_OPTIONS,
  PROJECT_STATE_OPTIONS,
  PROJECT_TYPE_OPTIONS,
} from '../../utils/projectListing';

const GROUPS = [
  { key: 'state', label: 'Estado', options: PROJECT_STATE_OPTIONS },
  { key: 'type', label: 'Tipo', options: PROJECT_TYPE_OPTIONS },
];

/**
 * The bar of «Proyectos» (PRY-01, block LIS): quick filters Activos (default), En análisis and
 * Internos; the actor as key filter; the search in the name or the description; the panel Estado
 * and Tipo; and the four orders.
 */
export function ProjectListFilters() {
  const { data: clients = [] } = useClients();
  const actorOptions = [...clients]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((client) => ({ value: String(client.id), label: client.name }));

  return (
    <ListingBar
      config={PROJECT_LISTING}
      queryKey="projects"
      fetchCounts={getProjectsCounts}
      fetchCount={countProjects}
      keyFilter={{
        label: 'Actor',
        placeholder: 'Actor: escribí para buscar',
        options: actorOptions,
        icon: 'actors',
      }}
      search={{ label: 'Buscar proyecto', placeholder: 'Buscar por nombre o descripción' }}
      groups={GROUPS}
      sortOptions={PROJECT_SORT_OPTIONS}
    />
  );
}
