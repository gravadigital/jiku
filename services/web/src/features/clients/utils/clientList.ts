import type { Client, ClientFilters, ClientStatus } from '../types/client.types';
import type { Project } from '@/features/projects/types/project.types';

/** A project that keeps its actor active (CLI-02): `activo` or `analisis`. */
export const isActiveProject = (project: Pick<Project, 'status'>): boolean =>
  project.status === 'activo' || project.status === 'analisis';

/** CLI-02: not stored; «Activo» with at least one active project, «Inactivo» otherwise. */
export const getClientStatus = (client: Client): ClientStatus =>
  client.projects?.some(isActiveProject) ? 'activo' : 'inactivo';

export const CLIENT_STATUS_LABEL: Record<ClientStatus, string> = {
  activo: 'Activo',
  inactivo: 'Inactivo',
};

const matchesSearch = (client: Client, search?: string) => {
  if (!search) return true;
  const query = search.toLowerCase();
  return (
    client.name.toLowerCase().includes(query) ||
    Boolean(client.description?.toLowerCase().includes(query))
  );
};

const sortClients = (clients: Client[], sort?: string) =>
  [...clients].sort((a, b) => {
    if (sort === 'status-name' || !sort) {
      const statusA = getClientStatus(a);
      const statusB = getClientStatus(b);
      if (statusA !== statusB) return statusA === 'activo' ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    }
    if (sort === 'name') return (a.name || '').localeCompare(b.name || '');
    if (sort === '-name') return (b.name || '').localeCompare(a.name || '');
    if (sort === 'createdAt') {
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    }
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

/** CLI-03: search, state and sort run in the browser over the whole list. */
export const applyClientFilters = (clients: Client[], filters: ClientFilters): Client[] =>
  sortClients(
    clients.filter(
      (client) =>
        matchesSearch(client, filters.search) &&
        (!filters.status || getClientStatus(client) === filters.status)
    ),
    filters.sort
  );

/** The counts of the subtitle of «Actores»: «4 activos · 1 inactivo». */
export const countClientsByStatus = (clients: Client[]) => {
  const active = clients.filter((client) => getClientStatus(client) === 'activo').length;
  return { active, inactive: clients.length - active };
};

export const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/** The open states of a requirement (CLI-14, PRY-13): `analisis` to `revision`. */
export const OPEN_REQUIREMENT_STATES = 'analisis,planificacion,en_cola,desarrollo,revision';

/** How many open requirements the actor detail lists; «Ver en Requisitos» shows them all. */
export const CLIENT_OPEN_REQUIREMENTS_LIMIT = 10;
