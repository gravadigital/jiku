'use client';
import React from 'react';
import * as yup from 'yup';
import { Input, Segmented, Select } from '@/shared/components/ui';
import {
  TASK_AREA_OPTIONS,
  TASK_PRIORITY_OPTIONS,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
} from '../../utils/taskDisplay';
import styles from './TaskForm.module.scss';

/** The fields of «Nueva tarea» and «Editar tarea» (requirement 134). */
export interface TaskFormValues {
  id: number;
  title: string;
  projectId: string;
  requirementId: string;
  personIds: string[];
  area: string;
  priority: string;
  visibilityLevel: string;
  state: string;
  /** `YYYY-MM-DD` or empty. */
  estimatedFinishDate: string;
  description: string;
  invalid?: boolean | null;
}

export const taskFormSchema = yup.object().shape({
  area: yup.string().required(),
  description: yup.string().nullable(),
  estimatedFinishDate: yup.string().nullable(),
  personIds: yup.array().of(yup.string()).min(1).required(),
  priority: yup.number().min(0).max(5).required(),
  projectId: yup.number().required(),
  state: yup.string().required(),
  title: yup.string().required(),
  visibilityLevel: yup.string().required(),
});

/** Whether one field is invalid, for its message under the field (TAR-29). */
export function taskFieldHasError(field: string, value: unknown): boolean {
  const schema = yup.reach(taskFormSchema, field);
  return schema instanceof yup.Schema ? !schema.isValidSync(value) : true;
}

export interface TaskFormOption {
  readonly label: string;
  readonly value: string;
}

interface TaskFieldsProps {
  readonly values: TaskFormValues;
  readonly onChange: <K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) => void;
  /** The projects to choose from; without them the project is shown locked (the edit). */
  readonly projectOptions?: readonly TaskFormOption[];
  readonly lockedProjectName?: string;
  readonly requirementOptions: readonly TaskFormOption[];
  readonly personOptions: readonly TaskFormOption[];
  /** «Estado» is kept in the edit (requirement 134); a new task starts «Activa». */
  readonly showState?: boolean;
}

const STATE_OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));
const VISIBILITY_OPTIONS = [
  { value: 'internal', label: 'Interno' },
  { value: 'public', label: 'Público' },
];

/**
 * The grid of fields of a task form: Título, Proyecto, Requisito, Responsables, Área, Prioridad,
 * Visibilidad, (Estado), Finalización estimada and Descripción.
 */
export function TaskFields({
  values,
  onChange,
  projectOptions,
  lockedProjectName,
  requirementOptions,
  personOptions,
  showState = false,
}: TaskFieldsProps) {
  return (
    <div className={styles.grid}>
      <div className={styles.full}>
        <Input
          label="Título"
          value={values.title}
          onChange={(value) => onChange('title', value)}
          error={taskFieldHasError('title', values.title) ? 'Este campo es requerido' : undefined}
          placeholder="Título de la tarea"
          required
        />
      </div>
      {projectOptions ? (
        <Select
          label="Proyecto"
          value={values.projectId}
          options={[...projectOptions]}
          onChange={(value) => onChange('projectId', value)}
          error={taskFieldHasError('projectId', values.projectId) ? 'Elegí un proyecto' : undefined}
          placeholder="Nombre del proyecto"
          required
          searchable
        />
      ) : (
        <Input
          variant="locked"
          label="Proyecto"
          value={lockedProjectName ?? ''}
          onChange={() => {}}
        />
      )}
      <Select
        label="Requisito"
        value={values.requirementId}
        options={[...requirementOptions]}
        onChange={(value) => onChange('requirementId', value)}
        placeholder={
          values.projectId ? 'Seleccionar requisito (opcional)' : 'Elegí antes un proyecto'
        }
        disabled={!values.projectId}
        searchable
      />
      <div className={styles.full}>
        <Select
          variant="multiple"
          label="Responsables"
          value={values.personIds}
          options={[...personOptions]}
          onChange={(value) => onChange('personIds', value)}
          error={
            taskFieldHasError('personIds', values.personIds)
              ? 'Elegí al menos un responsable'
              : undefined
          }
          placeholder="Nombre(s)"
          required
          searchable
        />
      </div>
      <div className={styles.field}>
        <span className={styles.label}>Área</span>
        <Segmented
          label="Área"
          options={TASK_AREA_OPTIONS}
          value={values.area}
          onChange={(value) => onChange('area', value)}
        />
        {taskFieldHasError('area', values.area) && (
          <span className={styles.error}>Elegí un área</span>
        )}
      </div>
      <Select
        label="Prioridad"
        value={values.priority}
        options={TASK_PRIORITY_OPTIONS}
        onChange={(value) => onChange('priority', value)}
        error={taskFieldHasError('priority', values.priority) ? 'Elegí una prioridad' : undefined}
        required
      />
      <div className={styles.field}>
        <span className={styles.label}>Visibilidad</span>
        <Segmented
          label="Visibilidad"
          options={VISIBILITY_OPTIONS}
          value={values.visibilityLevel}
          onChange={(value) => onChange('visibilityLevel', value)}
        />
      </div>
      {showState && (
        <Select
          label="Estado"
          value={values.state}
          options={STATE_OPTIONS}
          onChange={(value) => onChange('state', value)}
          error={taskFieldHasError('state', values.state) ? 'Elegí un estado' : undefined}
          placeholder="Estado de la tarea"
          required
        />
      )}
      <Input
        variant="date"
        label="Finalización estimada"
        value={values.estimatedFinishDate}
        onChange={(value) => onChange('estimatedFinishDate', value)}
      />
      <div className={styles.full}>
        <Input
          variant="textarea"
          label="Descripción"
          value={values.description}
          onChange={(value) => onChange('description', value)}
          placeholder="Descripción de la tarea"
        />
      </div>
    </div>
  );
}

/** The centered column of a task form (max 880px). */
export function TaskFormColumn({ children }: { readonly children: React.ReactNode }) {
  return <div className={styles.column}>{children}</div>;
}

/** One form block: the card flush with the grid and, optionally, its own actions. */
export function TaskFormCard({
  children,
  actions,
  ariaLabel,
}: {
  readonly children: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly ariaLabel?: string;
}) {
  return (
    <section className={styles.card} aria-label={ariaLabel}>
      {children}
      {actions && <div className={styles.cardActions}>{actions}</div>}
    </section>
  );
}

/** «* Campos incompletos» and the footer buttons. */
export function TaskFormFooter({
  invalid,
  children,
}: {
  readonly invalid: boolean;
  readonly children: React.ReactNode;
}) {
  return (
    <div className={styles.footer}>
      {invalid && (
        <p className={styles.invalid} role="alert">
          * Campos incompletos
        </p>
      )}
      <span className={styles.grow} />
      {children}
    </div>
  );
}
