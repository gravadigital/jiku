import type {
  Requirement,
  RequirementPriority,
  RequirementState,
} from '@/features/requirements/types/requirement.types';
import type { BadgeFamily } from '@/shared/components/ui';
import type { PriorityLevel } from '@/shared/components/ui/Priority/Priority';

/** The states of a requirement in the order of its life cycle, with the product's labels. */
export const REQUIREMENT_STATE_LABELS: Record<RequirementState, string> = {
  analisis: 'Análisis',
  planificacion: 'Planificación',
  en_cola: 'En cola',
  desarrollo: 'Desarrollo',
  revision: 'Revisión',
  resuelto: 'Resuelto',
  cancelado: 'Cancelado',
};

export const REQUIREMENT_STATES = Object.keys(REQUIREMENT_STATE_LABELS) as RequirementState[];

/** Open requirements (CLI-14, PRY-13): `analisis` to `revision`. */
export const OPEN_STATES: readonly RequirementState[] = [
  'analisis',
  'planificacion',
  'en_cola',
  'desarrollo',
  'revision',
];

/** The pill of each state (`.pill.plan`, `.dev`, `.rev`, `.ok`; the rest neutral). */
export const REQUIREMENT_STATE_FAMILY: Record<RequirementState, BadgeFamily> = {
  analisis: 'analysis',
  planificacion: 'analysis',
  en_cola: 'neutral',
  desarrollo: 'in-progress',
  revision: 'review',
  resuelto: 'resolved',
  cancelado: 'neutral',
};

export const PRIORITY_LEVEL: Record<RequirementPriority, PriorityLevel> = {
  urgente: 'urgente',
  alta: 'alta',
  media: 'media',
  baja: 'baja',
  sin_prioridad: 'sin_prioridad',
};

/** The responsible person shown in a row: the leader, else the first; `null` without one. */
export function responsibleName(people: Requirement['responsiblePeople']): string | null {
  if (!people || people.length === 0) return null;
  const leader = people.find((person) => person.isLeader) ?? people[0];
  return `${leader.firstName} ${leader.lastName}`.trim();
}
