import type {
  RequirementPriority,
  RequirementState,
  RequirementType,
  VisibilityLevel,
} from '../types/requirement.types';
import type { BadgeFamily } from '@/shared/components/ui';
import type { PriorityLevel } from '@/shared/components/ui/Priority';

/** The requirement states in the order of `requirement_state` (product values, DEC-33). */
export const REQUIREMENT_STATE_ORDER: readonly RequirementState[] = [
  'analisis',
  'planificacion',
  'en_cola',
  'desarrollo',
  'revision',
  'resuelto',
  'cancelado',
];

export const REQUIREMENT_STATE_LABELS: Record<RequirementState, string> = {
  analisis: 'Análisis',
  planificacion: 'Planificación',
  en_cola: 'En cola',
  desarrollo: 'Desarrollo',
  revision: 'Revisión',
  resuelto: 'Resuelto',
  cancelado: 'Cancelado',
};

/** The pill family of each state (requirement 134). */
export const REQUIREMENT_STATE_FAMILY: Record<RequirementState, BadgeFamily> = {
  analisis: 'analysis',
  planificacion: 'analysis',
  en_cola: 'neutral',
  desarrollo: 'in-progress',
  revision: 'review',
  resuelto: 'resolved',
  cancelado: 'neutral',
};

export const REQUIREMENT_PRIORITY_ORDER: readonly RequirementPriority[] = [
  'sin_prioridad',
  'baja',
  'media',
  'alta',
  'urgente',
];

export const REQUIREMENT_PRIORITY_LABELS: Record<RequirementPriority, string> = {
  sin_prioridad: 'Sin prioridad',
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  urgente: 'Urgente',
};

export const REQUIREMENT_TYPE_ORDER: readonly Exclude<RequirementType, null>[] = [
  'funcionalidad',
  'mejora',
  'incidencia',
  'otro',
];

export const VISIBILITY_LABELS: Record<VisibilityLevel, string> = {
  internal: 'Interno',
  public: 'Público',
};

export function priorityLevel(priority: RequirementPriority): PriorityLevel {
  return priority;
}

/**
 * The step «Pasar a» offers from each state (REQ-15): an incidencia skips «En cola»; from
 * «Revisión» there is none (it is resolved from «…» or the resolution card); from «Resuelto» or
 * «Cancelado» it goes back to «Desarrollo».
 */
const NEXT_STEP: Partial<Record<RequirementState, RequirementState>> = {
  analisis: 'planificacion',
  planificacion: 'en_cola',
  en_cola: 'desarrollo',
  desarrollo: 'revision',
  resuelto: 'desarrollo',
  cancelado: 'desarrollo',
};

const NEXT_STEP_INCIDENCIA: Partial<Record<RequirementState, RequirementState>> = {
  analisis: 'planificacion',
  planificacion: 'desarrollo',
  en_cola: 'desarrollo',
  desarrollo: 'revision',
  resuelto: 'desarrollo',
  cancelado: 'desarrollo',
};

export function nextRequirementState(
  state: RequirementState,
  type: RequirementType
): RequirementState | null {
  const map = type === 'incidencia' ? NEXT_STEP_INCIDENCIA : NEXT_STEP;
  return map[state] ?? null;
}

/** The diamonds of the «Estado» chip: the work path; an incidencia does not go through «En cola». */
export function requirementSteps(type: RequirementType) {
  const keys: RequirementState[] =
    type === 'incidencia'
      ? ['analisis', 'planificacion', 'desarrollo', 'revision', 'resuelto']
      : ['analisis', 'planificacion', 'en_cola', 'desarrollo', 'revision', 'resuelto'];
  return keys.map((key) => ({ key, label: REQUIREMENT_STATE_LABELS[key] }));
}

/** «Nombre +N»: the first responsable and how many more (one «Responsable», requirement 134). */
export function responsibleSummary(
  people: readonly { firstName: string; lastName: string; isLeader?: boolean | null }[]
): { name: string; extra: number; all: string } | null {
  if (!people || people.length === 0) return null;
  const leader = people.find((p) => p.isLeader);
  const sorted = leader ? [leader, ...people.filter((p) => p !== leader)] : [...people];
  const names = sorted.map((p) => `${p.firstName} ${p.lastName}`.trim());
  return { name: names[0], extra: names.length - 1, all: names.join(', ') };
}
