import { calculateDaysLeft } from '@/shared/utils/calculate-days-left';
import { parseFinishDate } from '@/shared/utils/parse-finish-date';
import type { Objective, UpdateObjectivePayload } from '../types/objective.types';
import type { Person } from '@/features/auth/types';
import type { BadgeFamily } from '@/shared/components/ui/Badge';
import type { PriorityLevel } from '@/shared/components/ui/Priority/Priority';

/**
 * The task states as the redesign names them (requirement 134, TAR-33): «Activa», «Finalizada»,
 * «Cancelada». `OBJECTIVE_STATE_LABELS` keeps the masculine names other screens still show.
 */
export const TASK_STATE_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  activo: 'Activa',
  en_revision: 'En revisión',
  finalizado: 'Finalizada',
  cancelado: 'Cancelada',
};

export const TASK_STATE_ORDER = [
  'backlog',
  'activo',
  'en_revision',
  'finalizado',
  'cancelado',
] as const;

/** The lifecycle the «Estado» chip draws: «Cancelada» is not a step (TAR-33). */
export const TASK_LIFECYCLE = [
  { key: 'backlog', label: 'Backlog' },
  { key: 'activo', label: 'Activa' },
  { key: 'en_revision', label: 'En revisión' },
  { key: 'finalizado', label: 'Finalizada' },
] as const;

export const TASK_STATE_FAMILY: Record<string, BadgeFamily> = {
  activo: 'in-progress',
  backlog: 'neutral',
  cancelado: 'neutral',
  en_revision: 'review',
  finalizado: 'resolved',
};

/** The state «Pasar a …» leads to; none from «Finalizada» or «Cancelada» (TAR-33). */
export function nextTaskState(state: string): string | null {
  const steps = TASK_LIFECYCLE.map((step) => step.key as string);
  const index = steps.indexOf(state);
  if (index < 0 || index === steps.length - 1) return null;
  return steps[index + 1];
}

export function taskStateLabel(state: string): string {
  return TASK_STATE_LABELS[state] ?? state;
}

/** TAR-05: 0 sin prioridad, 1 baja, 2 media, 3 alta, 4 y 5 urgente. */
const PRIORITY_NAMES = ['Sin prioridad', 'Baja', 'Media', 'Alta', 'Urgente', 'Urgente'] as const;
const PRIORITY_LEVELS: readonly PriorityLevel[] = [
  'sin_prioridad',
  'baja',
  'media',
  'alta',
  'urgente',
  'urgente',
];

export function taskPriorityName(priority: number): string {
  return PRIORITY_NAMES[priority] ?? String(priority);
}

export function taskPriorityLevel(priority: number): PriorityLevel {
  return PRIORITY_LEVELS[priority] ?? 'sin_prioridad';
}

/**
 * The six priorities with their number, so 4 and 5 — both «Urgente» — can still be told apart and
 * chosen (TAR-05 keeps the number).
 */
export const TASK_PRIORITY_OPTIONS = PRIORITY_NAMES.map((name, value) => ({
  value: String(value),
  label: `${name} (${value})`,
}));

// In the order of tareas-nueva.html (Desarrollo, the default, first), Investigación last.
export const TASK_AREA_OPTIONS = [
  { value: 'desarrollo', label: 'Desarrollo' },
  { value: 'diseño', label: 'Diseño' },
  { value: 'gestion', label: 'Gestión' },
  { value: 'investigacion', label: 'Investigación' },
] as const;

export const TASK_VISIBILITY_OPTIONS = [
  { value: 'internal', label: 'Interno' },
  { value: 'public', label: 'Público' },
] as const;

export function taskVisibilityLabel(visibility: string): string {
  return TASK_VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.label ?? 'Interno';
}

export function personName(person: Pick<Person, 'firstName' | 'lastName'>): string {
  return `${person.firstName} ${person.lastName}`.trim();
}

/** The responsables with the leader first: the edit keeps the first as leader (TAR-09). */
export function leaderFirst<T extends Pick<Person, 'PersonObjective'>>(persons: readonly T[]): T[] {
  return [...persons].sort((a, b) => {
    const aLeader = a.PersonObjective?.isLeader ? 1 : 0;
    const bLeader = b.PersonObjective?.isLeader ? 1 : 0;
    return bLeader - aLeader;
  });
}

/** What a task detail can change; the rest of the edit is the task as it is. */
export interface TaskChanges {
  readonly title?: string;
  readonly state?: string;
  readonly area?: string;
  readonly priority?: number;
  readonly personIds?: number[];
  readonly description?: string | null;
  readonly estimatedFinishDate?: string | null;
  /** «Inicio» (requirement 793): `YYYY-MM-DD`, or null to empty it. */
  readonly startDate?: string | null;
  readonly visibilityLevel?: string;
  readonly requirementId?: number | null;
  readonly fileIds?: number[];
}

/**
 * The complete task edit (TAR-07): the api takes title, state, area, priority and responsables
 * as required and empties a description or estimated date that does not come (TAR-08), so every
 * change from the detail sends the whole task with the change applied. A blank description or
 * date is left out — that is how they are emptied.
 */
export function taskEditPayload(
  objective: Objective,
  changes: TaskChanges = {}
): UpdateObjectivePayload {
  const personIds =
    changes.personIds ?? leaderFirst(objective.persons ?? []).map((person) => Number(person.id));
  const description =
    changes.description !== undefined ? changes.description : objective.description;
  const estimatedFinishDate =
    changes.estimatedFinishDate !== undefined
      ? changes.estimatedFinishDate
      : objective.estimatedFinishDate;
  const visibilityLevel = changes.visibilityLevel ?? objective.visibilityLevel;
  const requirementId =
    changes.requirementId !== undefined ? changes.requirementId : (objective.requirementId ?? null);

  const payload: UpdateObjectivePayload = {
    title: changes.title ?? objective.title,
    state: changes.state ?? objective.state,
    area: changes.area ?? objective.area,
    priority: changes.priority ?? objective.priority,
    personIds,
    requirementId,
  };
  if (visibilityLevel === 'public' || visibilityLevel === 'internal') {
    payload.visibilityLevel = visibilityLevel;
  }
  if (description && description.trim().length > 0) payload.description = description;
  if (estimatedFinishDate) payload.estimatedFinishDate = estimatedFinishDate;
  // TAR-37 (requirement 793): an edit without a start date leaves it as it is, so it travels
  // only when it changes; emptied, `null` clears it.
  if (changes.startDate !== undefined) payload.startDate = changes.startDate || null;
  if (changes.fileIds) payload.fileIds = changes.fileIds;
  return payload;
}

export interface FinishInfo {
  /** The date as `DD/MM/AAAA`, or null without one. */
  readonly label: string | null;
  readonly overdue: boolean;
  /** «Vencida hace N días», «Vence hoy», «Faltan N días»; empty on a closed task. */
  readonly title: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `DD/MM/AAAA` of a date that holds a calendar day (local midnight). */
export function localDay(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function days(count: number): string {
  return `${count} ${count === 1 ? 'día' : 'días'}`;
}

/**
 * The estimated close of a task counted from today in the team time zone (TAR-32): overdue only
 * when still open.
 */
export function taskFinishInfo(
  state: string,
  estimatedFinishDate: string | null | undefined,
  timeZone: string,
  now: Date = new Date()
): FinishInfo {
  const date = parseFinishDate(estimatedFinishDate);
  if (!date) return { label: null, overdue: false, title: '' };
  const label = localDay(date);
  if (state === 'finalizado' || state === 'cancelado') return { label, overdue: false, title: '' };
  const left = calculateDaysLeft(date, timeZone, now);
  if (left < 0) return { label, overdue: true, title: `Vencida hace ${days(-left)}` };
  if (left === 0) return { label, overdue: false, title: 'Vence hoy' };
  return { label, overdue: false, title: `Faltan ${days(left)}` };
}

/** «3h 0m». */
export function formatTaskMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  return `${Math.floor(safe / 60)}h ${safe % 60}m`;
}
