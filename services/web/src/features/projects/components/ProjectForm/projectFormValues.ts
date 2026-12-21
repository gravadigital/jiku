import * as yup from 'yup';
import { labelFromDate } from '@/shared/utils/dateFormatter';
import type { Project } from '../../types/project.types';

export interface ProjectFormValues {
  clientId: number | null;
  code: string;
  description: string;
  initDate: Date | null;
  endDate: Date | null;
  name: string;
  status: string;
  type: string;
  keyValuePairs: Record<string, string | null>;
}

/** The properties the form shows as fields of «Enlaces»; the rest are custom properties. */
export const LINK_KEYS = ['documentacion', 'mattermost_group_name', 'board_de_tareas', 'diseño'] as const;

export const TYPE_OPTIONS = [
  { label: 'Interno', value: 'interno' },
  { label: 'Comercial', value: 'comercial' },
  { label: 'Investigación', value: 'investigacion' },
  { label: 'Propuesta', value: 'propuesta' },
];

export const STATUS_OPTIONS = [
  { label: 'Activo', value: 'activo' },
  { label: 'En análisis', value: 'analisis' },
  { label: 'Inactivo', value: 'inactivo' },
  { label: 'Finalizado', value: 'finalizado' },
  { label: 'Cancelado', value: 'cancelado' },
];

const emptyLinks = (): Record<string, string | null> =>
  Object.fromEntries(LINK_KEYS.map((key) => [key, '']));

/** A new project: «Estado» starts at «En análisis» (PRY-06); the client may come chosen (CLI-14). */
export function newProjectValues(clientId: number | null = null): ProjectFormValues {
  return {
    clientId,
    code: '',
    description: '',
    initDate: null,
    endDate: null,
    name: '',
    status: 'analisis',
    type: '',
    keyValuePairs: emptyLinks(),
  };
}

/** The form of «Editar» from the project as the api answers it (ISO strings → `Date`). */
export function projectToValues(project: Project): ProjectFormValues {
  return {
    clientId: project.client?.id ?? project.clientId ?? null,
    code: project.code,
    description: project.description,
    initDate: project.initDate ? new Date(project.initDate) : null,
    endDate: project.endDate ? new Date(project.endDate) : null,
    name: project.name,
    status: project.status,
    type: project.type,
    keyValuePairs: { ...emptyLinks(), ...(project.keyValuePairs ?? {}) },
  };
}

export const validationSchema = yup.object().shape({
  clientId: yup.number().nullable(),
  code: yup.string().required('El código es requerido'),
  description: yup.string().required('La descripción es requerida'),
  endDate: yup.date().nullable(),
  initDate: yup.date().required('La fecha de inicio es requerida'),
  keyValuePairs: yup.object().nullable(),
  name: yup.string().required('El nombre es requerido'),
  status: yup.string().required('El estado es requerido'),
  type: yup.string().required('El tipo es requerido'),
});

/** Empty values travel as `null`, as the form always sent them. */
export function pairsForBackend(pairs: Record<string, string | null>): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(pairs)) {
    result[key] = value && value.trim() !== '' ? value : null;
  }
  return result;
}

/**
 * The payload of `POST /projects` / `PATCH /projects/{id}` (PRY-06, PRY-11, PRY-12): without an
 * estimated close or a client those fields do not travel; on create, the properties travel only if
 * one has a value. `null` when a required field is missing.
 */
export function buildPayload(values: ProjectFormValues, mode: 'create' | 'edit') {
  const payload: Record<string, unknown> = {
    clientId: values.clientId,
    code: values.code,
    description: values.description,
    endDate: values.endDate,
    initDate: values.initDate && !isNaN(values.initDate.getTime()) ? values.initDate : undefined,
    keyValuePairs: pairsForBackend(values.keyValuePairs),
    name: values.name,
    status: values.status,
    type: values.type,
  };
  if (!payload.endDate) delete payload.endDate;
  if (!payload.clientId) delete payload.clientId;
  if (
    mode === 'create' &&
    Object.values(payload.keyValuePairs as Record<string, string | null>).every((v) => v === null)
  ) {
    delete payload.keyValuePairs;
  }
  try {
    return validationSchema.validateSync(payload, { abortEarly: false });
  } catch {
    return null;
  }
}

export function dateToInputValue(date: Date | null | undefined): string {
  if (!date) return '';
  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) return '';
  try {
    return labelFromDate(parsed, 'YYYY-MM-DD');
  } catch {
    return '';
  }
}

export function inputValueToDate(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}
