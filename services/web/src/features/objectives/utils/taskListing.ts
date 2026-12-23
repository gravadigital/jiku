import { ME, type ListingConfig } from '@/shared/utils/listingState';

const OPEN = ['backlog', 'activo', 'en_revision'];

/** «Tareas» as a listing (TAR-21, block LIS): its quick filters, panel and orders. */
export const TASK_LISTING: ListingConfig = {
  groups: ['state', 'area', 'finish'],
  personParam: 'personId',
  keyParam: 'projectId',
  defaultSort: '-createdAt',
  quickFilters: [
    { id: 'activas', label: 'Activas', groups: { state: ['activo'] } },
    { id: 'asignadas', label: 'Asignadas a mí', groups: { state: OPEN }, person: ME },
    { id: 'vencidas', label: 'Vencidas', groups: { finish: ['vencida'], state: OPEN } },
    { id: 'en-revision', label: 'En revisión', groups: { state: ['en_revision'] } },
  ],
};

export const TASK_SORT_OPTIONS = [
  { value: '-createdAt', label: 'Más recientes' },
  { value: 'createdAt', label: 'Más antiguas' },
  { value: 'estimatedFinishDate', label: 'Fecha de finalización' },
  { value: 'projectName', label: 'Proyecto (A–Z)' },
];

export const TASK_FINISH_OPTIONS = [
  { value: 'vencida', label: 'Vencida' },
  { value: 'proximos_7_dias', label: 'Próximos 7 días' },
  { value: 'mas_adelante', label: 'Más adelante' },
  { value: 'sin_fecha', label: 'Sin fecha' },
];
