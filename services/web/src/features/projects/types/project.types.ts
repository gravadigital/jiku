import type { AuthorUser } from '@/features/auth/types';

export interface Client {
  id?: number;
  name: string;
}

export type ProjectStatus = 'analisis' | 'activo' | 'inactivo' | 'finalizado' | 'cancelado';

export type ProjectType = 'interno' | 'comercial' | 'investigacion' | 'propuesta';

/**
 * Las fechas que vienen de la api son `string` ISO, no `Date`: el contrato las declara
 * `{type: string, format: date-time}` y viajan serializadas en JSON. Tiparlas `Date` era una
 * mentira que el compilador no podía detectar —los tipos de este servicio no derivan de
 * `@jiku/models`— y que se manifestaba en runtime como "getTime is not a function".
 * Los helpers de `@/shared/utils` aceptan las dos formas; para operar con la fecha, envolver
 * en `new Date()` explícitamente.
 *
 * `initDate` y `endDate` son días de calendario (PRY-20, #798): la api los responde como la
 * medianoche UTC del día y se leen solo con `../utils/projectDates`. `CreateProjectPayload` los
 * manda como el día elegido, `AAAA-MM-DD`.
 */
export interface Project {
  id?: number;
  code: string;
  name: string;
  description: string;
  status: ProjectStatus;
  type: ProjectType;
  priority: number;
  initDate: string;
  endDate: string;
  creator: AuthorUser;
  // El listado (`GET /api/projects`) trae `clientId` y `client` con solo `id`/`name`;
  // el detalle trae el cliente completo. Ambos pueden venir nulos (proyecto sin cliente).
  clientId?: number | null;
  client?: Client | null;
  keyValuePairs?: Record<string, string>;
}

export interface ProjectFilters {
  search?: string;
  state?: string;
  type?: string;
  sort?: string;
  /** The actor's projects (PRY-03, requirement 786). */
  clientId?: string;
  page?: string | number;
  limit?: string | number;
  /** Only the projects of the person of whoever signed in (PRY-19). */
  mine?: string;
}

export interface CreateProjectPayload {
  code: string;
  name: string;
  description: string;
  status?: ProjectStatus | string;
  type: ProjectType | string;
  priority?: number;
  initDate: string;
  endDate?: string | null;
  clientId?: number | null;
  keyValuePairs?: Record<string, string | null> | null;
}

export type UpdateProjectPayload = Partial<CreateProjectPayload>;
