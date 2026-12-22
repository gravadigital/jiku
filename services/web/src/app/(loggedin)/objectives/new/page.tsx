'use client';
import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'react-toastify';
import { extractFileIds, stripFileReferences } from '@/features/attachments/utils/extractFileIds';
import { usePersons } from '@/features/auth';
import {
  personName,
  TaskFields,
  TaskFormCard,
  TaskFormColumn,
  TaskFormFooter,
  taskFormSchema,
  useCreateObjective,
  type CreateObjectivePayload,
  type TaskFormValues,
} from '@/features/objectives';
import { useProjects } from '@/features/projects';
import { useRequirements } from '@/features/requirements';
import { Button, Loader, ViewHeader } from '@/shared/components/ui';

const emptyTask = (id: number): TaskFormValues => ({
  id,
  area: 'desarrollo',
  description: '',
  estimatedFinishDate: '',
  invalid: null,
  personIds: [],
  priority: '0',
  projectId: '',
  requirementId: '',
  // Requirement 134: a new task starts «Activa»; the form has no «Estado».
  state: 'activo',
  title: '',
  visibilityLevel: 'internal',
});

/** A task block's requirements: the open ones of its project (TAR-06, up to 100). */
function useOpenRequirements(projectId: string) {
  const { data = [] } = useRequirements({
    enabled: Boolean(projectId),
    // The selector needs the whole project, not a page: without `limit` the api applies its
    // default of 20 and the oldest requirements disappear. 100 is the most the contract allows.
    // Requirement 357 · TAR-06: a resolved or cancelled requirement does not take new tasks, so
    // it is not offered (filtered by the api, so the 100 slots go to the ones that can be chosen).
    filters: {
      projectId: Number(projectId) || 0,
      limit: 100,
      state: 'analisis,planificacion,en_cola,desarrollo,revision',
    },
  });
  return data.map((requirement) => ({
    label: requirement.title,
    value: requirement.id.toString(),
    meta: `#${requirement.id}`,
  }));
}

function toPayload(form: TaskFormValues): CreateObjectivePayload {
  const payload: CreateObjectivePayload = {
    area: form.area,
    personIds: form.personIds,
    priority: Number(form.priority),
    projectId: Number(form.projectId),
    state: form.state,
    title: form.title,
    visibilityLevel: form.visibilityLevel,
  };
  if (form.estimatedFinishDate) payload.estimatedFinishDate = form.estimatedFinishDate;
  if (form.description) payload.description = form.description;
  if (form.requirementId) payload.requirementId = Number(form.requirementId);
  // TAR-35: each task is linked to the files its own description still references.
  const fileIds = [...new Set(extractFileIds(form.description))];
  if (fileIds.length > 0) payload.fileIds = fileIds;
  return payload;
}

/**
 * «Nueva tarea» (requirement 134, TAR-06): one or more task blocks («Clonar otra tarea» duplicates the last
 * one), created with one call each. Opened from a requirement it comes with the project and the
 * requirement chosen and goes back to it.
 */
export default function NewObjective() {
  const [forms, setForms] = useState<TaskFormValues[]>([emptyTask(0)]);
  const [creating, setCreating] = useState(false);
  // TAR-E18: the blocks with a file of their description uploading; nothing is created meanwhile.
  const [uploadingIds, setUploadingIds] = useState<ReadonlySet<number>>(new Set());
  const uploading = uploadingIds.size > 0;
  const { push } = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const originRequirementId = searchParams?.get('requirementId') || null;

  const { data: persons = [], isLoading: isLoadingPersons } = usePersons();
  const { data: projects = [], isLoading: isLoadingProjects } = useProjects({
    filters: { sort: 'name', state: 'activo,analisis' },
  });
  const createObjective = useCreateObjective();

  useEffect(() => {
    const projectId = searchParams?.get('projectId') || null;
    const requirementId = searchParams?.get('requirementId') || null;
    if (projectId) {
      setForms((current) => [
        {
          ...current[0],
          projectId,
          ...(requirementId && { requirementId }),
        },
      ]);
    }
  }, [searchParams]);

  const personOptions = persons.map((person) => ({
    label: personName(person),
    value: person.id ? String(person.id) : '0',
  }));
  const projectOptions = projects.map((project) => ({
    label: project.name,
    value: project.id?.toString() ?? '',
  }));

  const change = (id: number) =>
    function onChange<K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) {
      setForms((current) =>
        current.map((form) => {
          if (form.id !== id) return form;
          const next = { ...form, [field]: value };
          if (field === 'projectId') next.requirementId = '';
          return next;
        })
      );
    };

  // TAR-35, DEC-52: the copy brings the description without its file references.
  const clone = () => {
    setForms((current) => {
      const last = current[current.length - 1];
      return [
        ...current,
        {
          ...last,
          id: Date.now(),
          invalid: null,
          description: stripFileReferences(last.description),
        },
      ];
    });
  };

  const uploadingChange = (id: number) => (isUploading: boolean) =>
    setUploadingIds((current) => {
      if (current.has(id) === isUploading) return current;
      const next = new Set(current);
      if (isUploading) next.add(id);
      else next.delete(id);
      return next;
    });

  const remove = (id: number) => setForms((current) => current.filter((form) => form.id !== id));

  const create = () => {
    if (uploading) return;
    const checked = forms.map((form) => ({ ...form, invalid: !taskFormSchema.isValidSync(form) }));
    setForms(checked);
    if (checked.some((form) => form.invalid)) return;
    setCreating(true);
    Promise.all(checked.map((form) => createObjective.mutateAsync(toPayload(form))))
      .then(() => {
        toast.success('Tareas creadas con éxito');
        if (originRequirementId) {
          queryClient.invalidateQueries({ queryKey: ['requirement', Number(originRequirementId)] });
          push(`/requirements/${originRequirementId}`);
        } else {
          push('/objectives');
        }
      })
      .catch((error) => {
        toast.error(error?.message ?? 'Error al crear algunas tareas');
      })
      .finally(() => setCreating(false));
  };

  const cancel = () =>
    push(originRequirementId ? `/requirements/${originRequirementId}` : '/objectives');

  if (isLoadingPersons || isLoadingProjects) {
    return <Loader label="Cargando..." />;
  }

  return (
    <>
      <ViewHeader
        variant="list"
        title="Nueva tarea"
        subtitle="Se crea en estado Activa."
        action={{
          children: 'Clonar otra tarea',
          onClick: clone,
          variant: 'tertiary',
          iconName: 'copy',
        }}
      />
      <TaskFormColumn>
        {forms.map((form, index) => (
          <TaskBlock
            key={form.id}
            form={form}
            index={index}
            total={forms.length}
            onChange={change(form.id)}
            onRemove={() => remove(form.id)}
            onUploadingChange={uploadingChange(form.id)}
            personOptions={personOptions}
            projectOptions={projectOptions}
            footer={
              index === forms.length - 1 ? (
                <TaskFormFooter invalid={forms.some((current) => current.invalid)}>
                  <Button variant="ghost" onClick={cancel} disabled={creating}>
                    Cancelar
                  </Button>
                  <Button onClick={create} loading={creating} disabled={creating || uploading}>
                    {forms.length > 1 ? 'Crear tareas' : 'Crear tarea'}
                  </Button>
                </TaskFormFooter>
              ) : undefined
            }
          />
        ))}
      </TaskFormColumn>
    </>
  );
}

function TaskBlock({
  form,
  index,
  total,
  onChange,
  onRemove,
  onUploadingChange,
  personOptions,
  projectOptions,
  footer,
}: {
  readonly form: TaskFormValues;
  readonly index: number;
  readonly total: number;
  readonly onChange: <K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) => void;
  readonly onRemove: () => void;
  readonly onUploadingChange: (uploading: boolean) => void;
  readonly personOptions: { label: string; value: string }[];
  readonly projectOptions: { label: string; value: string }[];
  readonly footer?: React.ReactNode;
}) {
  const requirementOptions = useOpenRequirements(form.projectId);
  return (
    <TaskFormCard
      footer={footer}
      ariaLabel={total > 1 ? `Tarea ${index + 1}` : undefined}
      actions={
        total > 1 ? (
          <Button variant="ghost" size="sm" iconName="trash" onClick={onRemove}>
            Quitar
          </Button>
        ) : undefined
      }
    >
      <TaskFields
        values={form}
        onChange={onChange}
        projectOptions={projectOptions}
        requirementOptions={requirementOptions}
        personOptions={personOptions}
        showErrors={form.invalid === true}
        onUploadingChange={onUploadingChange}
      />
    </TaskFormCard>
  );
}
