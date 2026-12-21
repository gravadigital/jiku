'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-toastify';
import * as Yup from 'yup';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { entityFileIds } from '@/features/attachments/utils/entityFileIds';
import { fileErrorMessage } from '@/features/attachments/utils/fileErrorMessages';
import { usePersons } from '@/features/auth';
import { Input, Segmented, Select } from '@/shared/components/ui';
import { transformYupErrors } from '@/shared/utils/transform-yup-errors';
import { useRequirementTagSuggestions } from '../../hooks/useRequirementTagSuggestions';
import { useUpdateRequirement } from '../../hooks/useUpdateRequirement';
import { REQUIREMENT_STATE_LABELS } from '../../utils/requirementDisplay';
import { openTasksOf } from '../../utils/requirementUpdateError';
import { useCloseOpenTasksConfirmation } from '../CloseOpenTasksDialog';
import {
  FieldError,
  FieldHelp,
  FieldLabel,
  FormPair,
  MarkdownFieldBox,
  FormField,
  RequirementFormFooter,
  RequirementFormPage,
  TagsField,
} from '../RequirementFormLayout';
import {
  RequirementRichTextEditor,
  type RequirementRichTextEditorHandle,
} from '../RequirementRichTextEditor';
import styles from './EditRequirementForm.module.scss';
import type {
  Requirement,
  RequirementPriority,
  RequirementState,
  RequirementTag,
  RequirementType,
  UpdateRequirementPayload,
  VisibilityLevel,
} from '../../types/requirement.types';
import type { SegmentedOption } from '@/shared/components/ui/Segmented';

const TYPE_OPTIONS = [
  { label: 'Sin tipo', value: '' },
  { label: 'Funcionalidad', value: 'funcionalidad' },
  { label: 'Mejora', value: 'mejora' },
  { label: 'Incidencia', value: 'incidencia' },
  { label: 'Otro', value: 'otro' },
];

const PRIORITY_OPTIONS = [
  { label: 'Sin prioridad', value: 'sin_prioridad' },
  { label: 'Baja', value: 'baja' },
  { label: 'Media', value: 'media' },
  { label: 'Alta', value: 'alta' },
  { label: 'Urgente', value: 'urgente' },
];

const STATE_OPTIONS = [
  { label: 'Análisis', value: 'analisis' },
  { label: 'Planificación', value: 'planificacion' },
  { label: 'En cola', value: 'en_cola' },
  { label: 'Desarrollo', value: 'desarrollo' },
  { label: 'Revisión', value: 'revision' },
  { label: 'Resuelto', value: 'resuelto' },
  { label: 'Cancelado', value: 'cancelado' },
];

// With the lock and globe of the design's `.seg` (requisitos-nuevo.html).
const VISIBILITY_OPTIONS: readonly SegmentedOption[] = [
  { label: 'Interno', value: 'internal', icon: 'lock' },
  { label: 'Público', value: 'public', icon: 'globe' },
];

const schema = Yup.object({
  title: Yup.string()
    .required('El título es requerido')
    .test('not-blank', 'El título es requerido', (v) => !!v && v.trim().length > 0),
});

interface FormState {
  title: string;
  description: string;
  type: string;
  priority: string;
  state: string;
  visibilityLevel: string;
  estimatedFinishDate: string;
  responsiblePersonIds: string[];
}

interface EditRequirementFormProps {
  readonly requirement: Requirement;
}

function formatDate(isoString: string | null | undefined): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function sortByLeaderFirst(
  people: Requirement['responsiblePeople']
): Requirement['responsiblePeople'] {
  const leader = people.find((person) => person.isLeader);
  if (!leader) return people;
  return [leader, ...people.filter((person) => person !== leader)];
}

export function EditRequirementForm({ requirement }: EditRequirementFormProps) {
  const router = useRouter();
  const { mutate: updateRequirement, isPending } = useUpdateRequirement();
  const { ask: askCloseOpenTasks, dialog: closeOpenTasksDialog } = useCloseOpenTasksConfirmation();

  // Requirement 357 · REQ-40: saving with state Resuelto or Cancelado when the requirement has open tasks
  // asks first; «Cerrar tareas y continuar» saves again with `closeOpenTasks`.
  const saveRequirement = (payload: UpdateRequirementPayload) => {
    updateRequirement(
      { reqid: requirement.id, payload },
      {
        onSuccess: () => {
          toast.success('Requisito actualizado correctamente');
          router.push(`/requirements/${requirement.id}`);
        },
        onError: (error: unknown) => {
          const openTasks = openTasksOf(error);
          if (openTasks !== null && !payload.closeOpenTasks) {
            askCloseOpenTasks(payload, openTasks, saveRequirement);
            return;
          }
          toast.error(fileErrorMessage(error, 'Hubo un error al actualizar el requisito'));
        },
      }
    );
  };
  const { data: persons = [] } = usePersons();
  const attachmentsQuery = useAttachments('requirement', requirement.id);
  // REQ-32: the set of files is built only from the loaded list; before it loads (or if it
  // fails) saving would send a set without the panel's files and unlink them.
  const linkedLoaded = attachmentsQuery.data !== undefined;
  const linkedAttachments = attachmentsQuery.data ?? [];
  const editorRef = useRef<RequirementRichTextEditorHandle>(null);
  const [isUploading, setIsUploading] = useState(false);

  const [form, setForm] = useState<FormState>({
    title: requirement.title,
    description: requirement.description,
    type: requirement.type ?? '',
    priority: requirement.priority,
    state: requirement.state,
    visibilityLevel: requirement.visibilityLevel,
    estimatedFinishDate: requirement.estimatedFinishDate?.slice(0, 10) ?? '',
    responsiblePersonIds: sortByLeaderFirst(requirement.responsiblePeople ?? []).map((person) =>
      String(person.id)
    ),
  });
  const [, setErrors] = useState<Record<string, string>>({});
  const [tagKey, setTagKey] = useState('');
  const [tagValue, setTagValue] = useState('');
  const [tags, setTags] = useState<RequirementTag[]>(requirement.tags ?? []);
  const [uploadError, setUploadError] = useState('');

  const { data: tagSuggestions = [] } = useRequirementTagSuggestions(requirement.projectId);

  const responsibleOptions = persons
    .filter((p) => p.id != null)
    .map((p) => ({
      label: `${p.firstName} ${p.lastName}`,
      value: String(p.id),
    }));

  function handleAddTag() {
    if (!tagKey.trim() || !tagValue.trim()) return;
    setTags((prev) => [...prev, { key: tagKey.trim(), value: tagValue.trim() }]);
    setTagKey('');
    setTagValue('');
  }

  function handleRemoveTag(index: number) {
    setTags((prev) => prev.filter((_, i) => i !== index));
  }

  // `Button` renderiza `type="button"` fijo y no acepta prop `type`: no puede ser el submit
  // nativo de un `<form>`. La mecánica de submit se preserva disparando el mismo handler por
  // `onClick` que hoy corre en `onSubmit` — no se cambia el componente compartido.
  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!linkedLoaded) return;
    setErrors({});

    try {
      await schema.validate({ title: form.title }, { abortEarly: false });
    } catch (err) {
      if (err instanceof Yup.ValidationError) {
        setErrors(transformYupErrors(err));
        return;
      }
    }

    // REQ-32: `fileIds` is the COMPLETE set of files that stay linked: every file already linked
    // to the requirement — also the ones only the «Adjuntos» panel shows, which the text does not
    // reference — plus the ones the text references. A file is unlinked only from the panel.
    const payload: UpdateRequirementPayload = {
      title: form.title,
      description: form.description,
      type: (form.type === '' ? null : form.type) as RequirementType,
      priority: form.priority as RequirementPriority,
      state: form.state as RequirementState,
      visibilityLevel: form.visibilityLevel as VisibilityLevel,
      tags,
      responsiblePersonIds: form.responsiblePersonIds.map(Number),
      ...(form.estimatedFinishDate && { estimatedFinishDate: form.estimatedFinishDate }),
      fileIds: entityFileIds(linkedAttachments, form.description),
    };

    saveRequirement(payload);
  }

  return (
    <>
      <RequirementFormPage
        title="Editar requisito"
        subtitle={
          <>
            <span className={styles.mono}>{`#${requirement.id}`}</span>
            <span aria-hidden="true">·</span>
            <span>
              Creado el <span className={styles.mono}>{formatDate(requirement.createdAt)}</span> por{' '}
              {requirement.creator?.name ?? '—'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Etapa actual: {REQUIREMENT_STATE_LABELS[requirement.state]}</span>
          </>
        }
        onSubmit={handleSubmit}
        footer={
          <RequirementFormFooter
            cancelHref={`/requirements/${requirement.id}`}
            submitLabel="Guardar cambios"
            pendingLabel="Guardando..."
            pending={isPending}
            blocked={isUploading || !linkedLoaded}
            blockedNote={
              isUploading
                ? {
                    id: 'edit-upload-in-progress',
                    text: 'Hay una subida en curso: esperá a que el archivo termine de subir para guardar',
                  }
                : attachmentsQuery.isError
                  ? {
                      id: 'edit-attachments-failed',
                      text: 'No se pudieron cargar los archivos adjuntos: recargá la página para guardar',
                      visible: true,
                    }
                  : {
                      id: 'edit-attachments-loading',
                      text: 'Cargando los archivos adjuntos…',
                    }
            }
            onSubmit={() => void handleSubmit()}
          />
        }
      >
        <FormField full>
          <Input
            variant="text"
            label="Título"
            value={form.title}
            onChange={(value) => setForm((f) => ({ ...f, title: value }))}
            required
          />
        </FormField>

        <FormField>
          <Input
            variant="locked"
            label="Proyecto"
            value={requirement.project?.name ?? String(requirement.projectId)}
            onChange={() => {}}
          />
        </FormField>

        <FormField>
          <Select
            variant="multiple"
            label="Responsables"
            chipAvatar
            placeholder="Seleccionar responsables…"
            options={responsibleOptions}
            value={form.responsiblePersonIds}
            onChange={(values) => setForm((f) => ({ ...f, responsiblePersonIds: values }))}
            searchable
          />
        </FormField>

        <FormField>
          <Select
            variant="single"
            label="Tipo"
            placeholder="Sin tipo"
            options={TYPE_OPTIONS}
            value={form.type}
            onChange={(value) => setForm((f) => ({ ...f, type: value }))}
          />
        </FormField>

        <FormField segBlock>
          <FieldLabel>Prioridad</FieldLabel>
          <Segmented
            label="Prioridad"
            options={PRIORITY_OPTIONS}
            value={form.priority}
            onChange={(value) => setForm((f) => ({ ...f, priority: value }))}
          />
        </FormField>

        <FormField segBlock>
          <FieldLabel>Visibilidad</FieldLabel>
          <Segmented
            label="Visibilidad"
            options={VISIBILITY_OPTIONS}
            value={form.visibilityLevel}
            onChange={(value) => setForm((f) => ({ ...f, visibilityLevel: value }))}
          />
          <FieldHelp>Público: visible también para usuarios externos.</FieldHelp>
        </FormField>

        <FormPair>
          <FormField>
            <Input
              variant="locked"
              label="Creación"
              value={formatDate(requirement.createdAt)}
              onChange={() => {}}
            />
          </FormField>
          <FormField>
            <Input
              variant="date"
              label="Cierre estimado"
              value={form.estimatedFinishDate}
              onChange={(value) => setForm((f) => ({ ...f, estimatedFinishDate: value }))}
            />
          </FormField>
        </FormPair>

        <FormField>
          <Select
            variant="single"
            label="Estado"
            options={STATE_OPTIONS}
            value={form.state}
            onChange={(value) => setForm((f) => ({ ...f, state: value }))}
          />
        </FormField>

        <FormField full>
          <FieldLabel id="edit-description-label" required>
            Contexto
          </FieldLabel>
          {uploadError && <FieldError>{uploadError}</FieldError>}
          <MarkdownFieldBox
            value={form.description}
            onAttach={() => editorRef.current?.openFilePicker()}
            attachDisabled={isUploading}
          >
            <RequirementRichTextEditor
              ref={editorRef}
              initialValue={form.description}
              ariaLabel="Contexto"
              showToolbar={false}
              placeholder="Describí el requisito: qué pidió el cliente o qué detectó el equipo."
              onChange={(value) => setForm((f) => ({ ...f, description: value }))}
              onUploadError={setUploadError}
              onUploadingChange={setIsUploading}
            />
          </MarkdownFieldBox>
        </FormField>

        <TagsField
          tags={tags}
          suggestions={tagSuggestions}
          tagKey={tagKey}
          tagValue={tagValue}
          onKeyChange={setTagKey}
          onValueChange={setTagValue}
          onAdd={handleAddTag}
          onRemove={handleRemoveTag}
        />
      </RequirementFormPage>
      {/* The dialog's buttons are type="button": they never submit the form. */}
      {closeOpenTasksDialog}
    </>
  );
}
