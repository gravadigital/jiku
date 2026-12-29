import { ME, type ListingConfig } from '@/shared/utils/listingState';

/**
 * «Requisitos» as a listing (REQ-25, block LIS): its quick filters, panel and orders. «Prioridad
 * alta» marks Urgente and Alta (DEC-48).
 */
export const REQUIREMENT_LISTING: ListingConfig = {
  groups: ['state', 'type', 'priority'],
  personParam: 'personId',
  keyParam: 'projectId',
  // The actor that «Ver en Requisitos» of an actor brings (REQ-25).
  extraParams: ['clientId'],
  defaultSort: 'recent',
  quickFilters: [
    {
      id: 'en-curso',
      label: 'En curso',
      groups: { state: ['planificacion', 'en_cola', 'desarrollo', 'revision'] },
    },
    { id: 'en-analisis', label: 'En análisis', groups: { state: ['analisis'] } },
    { id: 'asignados', label: 'Asignados a mí', groups: {}, person: ME },
    { id: 'prioridad-alta', label: 'Prioridad alta', groups: { priority: ['urgente', 'alta'] } },
  ],
};

export const REQUIREMENT_SORT_OPTIONS = [
  { value: 'recent', label: 'Más recientes' },
  { value: 'oldest', label: 'Más antiguos' },
  { value: 'project', label: 'Proyecto (A–Z)' },
  { value: 'state', label: 'Estado' },
  { value: 'priority', label: 'Prioridad' },
];

export const REQUIREMENT_TYPE_OPTIONS = [
  { value: 'funcionalidad', label: 'Funcionalidad' },
  { value: 'mejora', label: 'Mejora' },
  { value: 'incidencia', label: 'Incidencia' },
  { value: 'otro', label: 'Otro' },
  { value: 'sin_tipo', label: 'Sin tipo' },
];

/** Urgente first, as the product's priorities (DEC-33). */
export const REQUIREMENT_PRIORITY_OPTIONS = [
  { value: 'urgente', label: 'Urgente' },
  { value: 'alta', label: 'Alta' },
  { value: 'media', label: 'Media' },
  { value: 'baja', label: 'Baja' },
  { value: 'sin_prioridad', label: 'Sin prioridad' },
];
