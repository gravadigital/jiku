import type { ListingConfig } from '@/shared/utils/listingState';

/** «Proyectos» as a listing (PRY-01, block LIS): its quick filters, panel and orders. */
export const PROJECT_LISTING: ListingConfig = {
  groups: ['state', 'type'],
  keyParam: 'clientId',
  defaultSort: '-initDate',
  quickFilters: [
    { id: 'activos', label: 'Activos', groups: { state: ['activo'] } },
    { id: 'en-analisis', label: 'En análisis', groups: { state: ['analisis'] } },
    {
      id: 'internos',
      label: 'Internos',
      groups: { state: ['analisis', 'activo'], type: ['interno'] },
    },
  ],
};

export const PROJECT_SORT_OPTIONS = [
  { value: '-initDate', label: 'Más recientes' },
  { value: 'initDate', label: 'Más antiguos' },
  { value: 'name', label: 'Nombre (A–Z)' },
  { value: 'endDate', label: 'Cierre estimado' },
];

export const PROJECT_STATE_OPTIONS = [
  { value: 'analisis', label: 'En análisis' },
  { value: 'activo', label: 'Activo' },
  { value: 'inactivo', label: 'Inactivo' },
  { value: 'finalizado', label: 'Finalizado' },
  { value: 'cancelado', label: 'Cancelado' },
];

export const PROJECT_TYPE_OPTIONS = [
  { value: 'interno', label: 'Interno' },
  { value: 'comercial', label: 'Comercial' },
  { value: 'investigacion', label: 'Investigación' },
  { value: 'propuesta', label: 'Propuesta' },
];
