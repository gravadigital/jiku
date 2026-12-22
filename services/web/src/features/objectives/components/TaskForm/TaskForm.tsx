'use client';
import React, { useId } from 'react';
import * as yup from 'yup';
import { useReferenceUpload } from '@/features/attachments/hooks/useReferenceUpload';
import { MarkdownFieldBox } from '@/features/requirements/components/RequirementFormLayout';
import { Input, Segmented, Select } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import {
  TASK_AREA_OPTIONS,
  TASK_PRIORITY_OPTIONS,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
} from '../../utils/taskDisplay';
import styles from './TaskForm.module.scss';
import type { SegmentedOption } from '@/shared/components/ui/Segmented';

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
  /** «Inicio» (requirement 793, TAR-37): `YYYY-MM-DD` or empty. */
  startDate: string;
  /** `YYYY-MM-DD` or empty. */
  estimatedFinishDate: string;
  description: string;
  invalid?: boolean | null;
}

/** TAR-E19: the message under «Finalización estimada», the same text the api answers. */
export const START_AFTER_FINISH_MESSAGE =
  'La fecha estimada de finalización no puede ser anterior al inicio';

/** TAR-E19: whether the estimated finish date is before the start (both `YYYY-MM-DD`). */
export function finishBeforeStart(
  startDate: string | null | undefined,
  estimatedFinishDate: string | null | undefined
): boolean {
  return Boolean(startDate && estimatedFinishDate && estimatedFinishDate < startDate);
}

export const taskFormSchema = yup.object().shape({
  area: yup.string().required(),
  description: yup.string().nullable(),
  startDate: yup.string().nullable(),
  // TAR-E19: the form never sends an estimated finish date before the start.
  estimatedFinishDate: yup
    .string()
    .nullable()
    .test('not-before-start', START_AFTER_FINISH_MESSAGE, function (value) {
      return !finishBeforeStart(this.parent?.startDate, value);
    }),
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
  /** Muted mono prefix (`#54` of a requirement). */
  readonly meta?: string;
}

interface TaskFieldsProps {
  readonly values: TaskFormValues;
  readonly onChange: <K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) => void;
  /** The projects to choose from; without them the project is shown locked (the edit). */
  readonly projectOptions?: readonly TaskFormOption[];
  readonly lockedProjectName?: string;
  readonly requirementOptions: readonly TaskFormOption[];
  readonly personOptions: readonly TaskFormOption[];
  /** «Estado» is kept in the edit (requirement 134); a new task starts in Backlog (TAR-06). */
  readonly showState?: boolean;
  /** The messages under the fields show once a save was tried (TAR-29), not on a fresh form. */
  readonly showErrors?: boolean;
  /** Whether a file of the description is uploading: the form waits for it to save (TAR-E18). */
  readonly onUploadingChange?: (uploading: boolean) => void;
}

const STATE_OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));
// With the lock and globe of the design's `.seg` (tareas-nueva.html).
const VISIBILITY_OPTIONS: readonly SegmentedOption[] = [
  { value: 'internal', label: 'Interno', icon: 'lock' },
  { value: 'public', label: 'Público', icon: 'globe' },
];

/**
 * The grid of fields of a task form: Título, Proyecto, Requisito, Responsables, Área, Prioridad,
 * Visibilidad, Inicio and Finalización estimada (side by side, requirement 793), (Estado) and Descripción.
 */
export function TaskFields({
  values,
  onChange,
  projectOptions,
  lockedProjectName,
  requirementOptions,
  personOptions,
  showState = false,
  showErrors = false,
  onUploadingChange,
}: TaskFieldsProps) {
  const descriptionLabelId = useId();
  // TAR-35: «Adjuntar» uploads the file and adds its reference to the description; the task is
  // linked on save to the files its description still references (DEC-52).
  const upload = useReferenceUpload({
    onReference: (reference) => onChange('description', values.description + reference),
    onUploadingChange,
  });
  const fieldError = (field: string, value: unknown, message: string) =>
    showErrors && taskFieldHasError(field, value) ? message : undefined;
  return (
    <div className={styles.grid}>
      <div className={styles.full}>
        <Input
          label="Título"
          value={values.title}
          onChange={(value) => onChange('title', value)}
          error={fieldError('title', values.title, 'Este campo es requerido')}
          placeholder="Qué hay que hacer, en una línea"
          required
        />
      </div>
      {projectOptions ? (
        <Select
          label="Proyecto"
          value={values.projectId}
          options={[...projectOptions]}
          onChange={(value) => onChange('projectId', value)}
          error={fieldError('projectId', values.projectId, 'Elegí un proyecto')}
          placeholder="Buscar proyecto…"
          icon="search"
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
      <div className={styles.cell}>
        <Select
          variant="multiple"
          label="Responsables"
          chipAvatar
          value={values.personIds}
          options={[...personOptions]}
          onChange={(value) => onChange('personIds', value)}
          error={fieldError('personIds', values.personIds, 'Elegí al menos un responsable')}
          placeholder="Seleccionar responsables…"
          required
          searchable
        />
      </div>
      <div className={cn(styles.field, styles.segBlock)}>
        <span className={styles.label}>
          Área<span className={styles.req}>*</span>
        </span>
        <Segmented
          label="Área"
          options={TASK_AREA_OPTIONS}
          value={values.area}
          onChange={(value) => onChange('area', value)}
        />
        {fieldError('area', values.area, 'Elegí un área') && (
          <span className={styles.error}>Elegí un área</span>
        )}
      </div>
      <Select
        label="Prioridad"
        value={values.priority}
        options={TASK_PRIORITY_OPTIONS}
        onChange={(value) => onChange('priority', value)}
        error={fieldError('priority', values.priority, 'Elegí una prioridad')}
        required
      />
      <div className={cn(styles.field, styles.segBlock)}>
        <span className={styles.label}>
          Visibilidad<span className={styles.req}>*</span>
        </span>
        <Segmented
          label="Visibilidad"
          options={VISIBILITY_OPTIONS}
          value={values.visibilityLevel}
          onChange={(value) => onChange('visibilityLevel', value)}
        />
        <span className={styles.help}>Público: visible también para usuarios externos.</span>
      </div>
      <div className={styles.dates}>
        <Input
          variant="date"
          label="Inicio"
          value={values.startDate}
          onChange={(value) => onChange('startDate', value)}
        />
        <Input
          variant="date"
          label="Finalización estimada"
          value={values.estimatedFinishDate}
          onChange={(value) => onChange('estimatedFinishDate', value)}
          // TAR-E19: said as soon as the dates disagree, without calling the api.
          error={
            finishBeforeStart(values.startDate, values.estimatedFinishDate)
              ? START_AFTER_FINISH_MESSAGE
              : undefined
          }
        />
      </div>
      {showState && (
        <Select
          label="Estado"
          value={values.state}
          options={STATE_OPTIONS}
          onChange={(value) => onChange('state', value)}
          error={fieldError('state', values.state, 'Elegí un estado')}
          placeholder="Estado de la tarea"
          required
        />
      )}
      <div className={cn(styles.field, styles.full)}>
        <span className={styles.label} id={descriptionLabelId}>
          Descripción
        </span>
        <MarkdownFieldBox
          value={values.description}
          onAttach={upload.pick}
          uploading={upload.uploading}
        >
          <textarea
            className={styles.textarea}
            aria-labelledby={descriptionLabelId}
            value={values.description}
            onChange={(event) => onChange('description', event.target.value)}
            placeholder="Contexto, criterio de terminado y enlaces útiles."
          />
        </MarkdownFieldBox>
        <input {...upload.inputProps} />
        {upload.error && (
          <span className={styles.error} role="alert">
            {upload.error}
          </span>
        )}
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
  footer,
}: {
  readonly children: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly ariaLabel?: string;
  /** The form footer (`.panel-foot`), in the last card. */
  readonly footer?: React.ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={ariaLabel}>
      <div className={styles.cardBody}>
        {children}
        {actions && <div className={styles.cardActions}>{actions}</div>}
      </div>
      {footer}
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
      <span className={styles.caption}>
        <span className={styles.req}>*</span> Obligatorio
      </span>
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
