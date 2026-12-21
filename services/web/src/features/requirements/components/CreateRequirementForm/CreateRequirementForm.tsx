'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'react-toastify';
import * as Yup from 'yup';
import { extractFileIds } from '@/features/attachments/utils/extractFileIds';
import { fileErrorMessage } from '@/features/attachments/utils/fileErrorMessages';
import { usePersons } from '@/features/auth';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Input, Segmented, Select } from '@/shared/components/ui';
import { DEFAULT_TIME_ZONE, dayIn } from '@/shared/utils/team-time-zone';
import { transformYupErrors } from '@/shared/utils/transform-yup-errors';
import { useCreateRequirement } from '../../hooks/useCreateRequirement';
import { useRequirementTagSuggestions } from '../../hooks/useRequirementTagSuggestions';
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
import type {
  CreateRequirementPayload,
  RequirementPriority,
  RequirementState,
  RequirementTag,
  RequirementType,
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
  description: Yup.string()
    .required('La descripción es requerida')
    .test('not-blank', 'La descripción es requerida', (v) => !!v && v.trim().length > 0),
  projectId: Yup.number()
    .typeError('El proyecto es requerido')
    .required('El proyecto es requerido'),
});

interface FormState {
  title: string;
  description: string;
  type: string;
  priority: string;
  state: string;
  visibilityLevel: string;
  estimatedFinishDate: string;
  projectId: string;
  responsiblePersonIds: string[];
}

/** `timeZone`: «zona horaria del equipo», given by the server page (REQ-41, requirement 708). */
export function CreateRequirementForm({
  timeZone = DEFAULT_TIME_ZONE,
}: { readonly timeZone?: string } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const presetProjectId = searchParams?.get('projectId');
  const { mutate: createRequirement, isPending } = useCreateRequirement();
  const { data: projects = [] } = useProjects({ filters: { state: 'analisis,activo' } });
  const { data: persons = [] } = usePersons();

  const [form, setForm] = useState<FormState>({
    title: '',
    description: '',
    type: '',
    priority: 'sin_prioridad',
    state: 'analisis',
    visibilityLevel: 'public',
    estimatedFinishDate: '',
    projectId: '',
    responsiblePersonIds: [],
  });
  const [, setErrors] = useState<Record<string, string>>({});
  const [tagKey, setTagKey] = useState('');
  const [tagValue, setTagValue] = useState('');
  const [tags, setTags] = useState<RequirementTag[]>([]);
  const [uploadError, setUploadError] = useState('');

  const editorRef = useRef<RequirementRichTextEditorHandle>(null);
  const [isUploading, setIsUploading] = useState(false);
  const selectedProjectId = form.projectId ? Number(form.projectId) : null;
  const { data: tagSuggestions = [] } = useRequirementTagSuggestions(selectedProjectId);

  // REQ-41 (requirement 708): «Fecha de creación» is the team's current day, not the day in UTC.
  const todayISO = dayIn(new Date(), timeZone);

  const projectOptions = [...projects]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ label: p.name, value: String(p.id) }));

  const responsibleOptions = persons
    .filter((p) => p.id != null)
    .map((p) => ({
      label: `${p.firstName} ${p.lastName}`,
      value: String(p.id),
    }));

  useEffect(() => {
    if (!presetProjectId || projects.length === 0) return;
    const projectExists = projects.find((p) => String(p.id) === presetProjectId);
    if (!projectExists) return;
    setForm((f) => (f.projectId ? f : { ...f, projectId: presetProjectId }));
  }, [presetProjectId, projects]);

  function handleProjectChange(value: string) {
    setForm((f) => (f.projectId === value ? f : { ...f, projectId: value }));
  }

  function handleDescriptionChange(value: string) {
    setForm((f) => ({ ...f, description: value }));
  }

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
    setErrors({});

    const dataToValidate = {
      title: form.title,
      description: form.description,
      projectId: form.projectId ? Number(form.projectId) : undefined,
    };

    try {
      await schema.validate(dataToValidate, { abortEarly: false });
    } catch (err) {
      if (err instanceof Yup.ValidationError) {
        setErrors(transformYupErrors(err));
        return;
      }
    }

    const payload: CreateRequirementPayload = {
      title: form.title,
      description: form.description,
      type: (form.type === '' ? null : form.type) as RequirementType,
      priority: form.priority as RequirementPriority,
      state: form.state as RequirementState,
      visibilityLevel: form.visibilityLevel as VisibilityLevel,
      projectId: Number(form.projectId),
      ...(form.estimatedFinishDate && { estimatedFinishDate: form.estimatedFinishDate }),
      ...(form.responsiblePersonIds.length > 0 && {
        responsiblePersonIds: form.responsiblePersonIds.map(Number),
      }),
      ...(tags.length > 0 && { tags }),
      fileIds: extractFileIds(form.description),
    };

    createRequirement(payload, {
      onSuccess: () => {
        toast.success('Requisito creado correctamente');
        router.push('/requirements');
      },
      onError: (error: unknown) => {
        // Los fileIds se conservan en `form.description`: el fallo no borra ni
        // desvincula nada, así que el usuario puede reintentar tal cual.
        toast.error(fileErrorMessage(error, 'Hubo un error al crear el requisito'));
      },
    });
  }

  return (
    <RequirementFormPage
      title="Nuevo requisito"
      subtitle="Se crea en la etapa Análisis. El resto de los campos de etapa se completan desde el detalle."
      onSubmit={handleSubmit}
      footer={
        <RequirementFormFooter
          cancelHref="/requirements"
          submitLabel="Crear requisito"
          pendingLabel="Creando..."
          pending={isPending}
          blocked={isUploading}
          blockedNote={{
            id: 'create-upload-in-progress',
            text: 'Hay una subida en curso: esperá a que el archivo termine de subir para guardar',
          }}
          onSubmit={() => void handleSubmit()}
        />
      }
    >
      <FormField full>
        <Input
          variant="text"
          label="Título"
          placeholder="Qué hay que resolver, en una línea"
          value={form.title}
          onChange={(value) => setForm((f) => ({ ...f, title: value }))}
          required
        />
      </FormField>

      <FormField>
        <Select
          variant="single"
          label="Proyecto"
          required
          placeholder="Buscar proyecto…"
          icon="search"
          options={projectOptions}
          value={form.projectId}
          onChange={handleProjectChange}
          searchable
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
          <Input variant="date" label="Creación" value={todayISO} onChange={() => {}} disabled />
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
          variant="locked"
          label="Estado"
          options={STATE_OPTIONS}
          value={form.state}
          onChange={() => {}}
        />
      </FormField>

      <FormField full>
        <FieldLabel id="description-label" required>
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
            ariaLabel="Contexto"
            showToolbar={false}
            placeholder="Describí el requisito: qué pidió el cliente o qué detectó el equipo."
            onChange={handleDescriptionChange}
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
  );
}
