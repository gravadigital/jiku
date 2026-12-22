'use client';
import React, { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-toastify';
import { entityFileIds, hasNewFiles } from '@/features/attachments';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { usePersons } from '@/features/auth';
import {
  leaderFirst,
  personName,
  TaskFields,
  TaskFormCard,
  TaskFormColumn,
  TaskFormFooter,
  taskFormSchema,
  taskStateLabel,
  useObjective,
  useUpdateObjective,
  type TaskFormValues,
  type UpdateObjectivePayload,
} from '@/features/objectives';
import { useRequirements } from '@/features/requirements';
import { Button, Loader, ViewHeader } from '@/shared/components/ui';
import styles from './page.module.scss';

/** `YYYY-MM-DD` of the stored estimated date. */
function dateInputValue(value: string | null | undefined): string {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

/**
 * «Editar tarea» (requirement 134, TAR-07, TAR-29): the same fields as «Nueva tarea» plus
 * «Estado», with the project locked.
 */
/** The day of a timestamp as the header shows it (`dd/mm/aaaa`). */
function formatDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function ObjectiveEdition({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params);
  const id = Number(rawId);
  const [form, setForm] = useState<TaskFormValues | null>(null);
  const [initialRequirementId, setInitialRequirementId] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  // TAR-E18: «Guardar cambios» waits for a file of the description that is uploading.
  const [uploading, setUploading] = useState(false);
  const { push } = useRouter();

  const { data: objective, isLoading: isLoadingObjective } = useObjective({ id });
  const { data: persons = [], isLoading: isLoadingPersons } = usePersons();
  const attachmentsQuery = useAttachments('objective', id);
  // TAR-27: the set of files is built only from the loaded list; before it loads (or if it
  // fails) a set with the description's files would unlink the panel's.
  const linkedLoaded = attachmentsQuery.data !== undefined;
  const linked = attachmentsQuery.data ?? [];
  const { data: requirements = [] } = useRequirements({
    enabled: Boolean(objective?.projectId),
    // The selector needs the whole project, not a page: 100 is the most the contract allows.
    filters: { projectId: objective?.projectId ?? 0, limit: 100 },
  });
  const updateObjective = useUpdateObjective();

  useEffect(() => {
    if (objective && !form) {
      setForm({
        id,
        area: objective.area,
        description: objective.description || '',
        startDate: dateInputValue(objective.startDate),
        estimatedFinishDate: dateInputValue(objective.estimatedFinishDate),
        personIds: leaderFirst(objective.persons).map((person) =>
          person.id ? person.id.toString() : ''
        ),
        priority: objective.priority.toString(),
        projectId: String(objective.projectId),
        requirementId: objective.requirementId ? objective.requirementId.toString() : '',
        state: objective.state,
        title: objective.title,
        visibilityLevel: objective.visibilityLevel,
      });
      setInitialRequirementId(objective.requirementId ?? null);
    }
  }, [objective, form, id]);

  // The task's responsables first, then everybody else.
  const taskPersons = (objective?.persons ?? []).map((person) => ({
    label: personName(person),
    value: person.id ? String(person.id) : '0',
  }));
  const personOptions = [
    ...taskPersons,
    ...persons
      .map((person) => ({ label: personName(person), value: person.id ? String(person.id) : '0' }))
      .filter((person) => !taskPersons.some((option) => option.value === person.value)),
  ];

  // Requirement 357 · TAR-31: a task is not moved to a resolved or cancelled requirement; the one
  // it already has stays offered, so the task can still be edited.
  const requirementOptions = [
    ...requirements
      .filter(
        (requirement) =>
          (requirement.state !== 'resuelto' && requirement.state !== 'cancelado') ||
          requirement.id === initialRequirementId
      )
      .map((requirement) => ({
        label: requirement.title,
        value: requirement.id.toString(),
        meta: `#${requirement.id}`,
      })),
    { label: 'Sin requisito', value: '' },
  ];

  const onChange = <K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) =>
    setForm((current) => (current ? { ...current, [field]: value } : current));

  const save = () => {
    if (!form || !linkedLoaded || uploading) return;
    setInvalid(false);
    if (!taskFormSchema.isValidSync(form)) {
      setInvalid(true);
      return;
    }
    const payload: UpdateObjectivePayload = {
      area: form.area,
      personIds: form.personIds,
      priority: Number(form.priority),
      state: form.state,
      title: form.title,
      visibilityLevel: form.visibilityLevel,
    };
    // TAR-08: a description or date that does not travel is emptied.
    if (form.description) payload.description = form.description;
    if (form.estimatedFinishDate) payload.estimatedFinishDate = form.estimatedFinishDate;
    // TAR-07, TAR-37 (requirement 793): «Inicio» always travels; emptied, `null` clears it.
    payload.startDate = form.startDate || null;
    if (form.requirementId) {
      payload.requirementId = Number(form.requirementId);
    } else if (initialRequirementId !== null) {
      payload.requirementId = null;
    }
    // TAR-27: files the description references that the task does not have yet are linked.
    const fileIds = entityFileIds(linked, form.description);
    if (hasNewFiles(linked, fileIds)) payload.fileIds = fileIds;

    updateObjective.mutate(
      { id, payload },
      {
        onError: (error: unknown) => {
          setInvalid(true);
          toast.error(
            (error as { message?: string })?.message ?? 'Hubo un error al editar la tarea'
          );
        },
        onSuccess: () => {
          push(`/objectives/${id}`);
          toast.success('Tarea editada con éxito');
        },
      }
    );
  };

  if (isLoadingObjective || isLoadingPersons || !form || !objective) {
    return <Loader label="Cargando..." />;
  }

  return (
    <>
      <ViewHeader
        variant="list"
        title="Editar tarea"
        subtitle={
          <>
            <span className={styles.mono}>{`#${id}`}</span>
            <span aria-hidden="true">·</span>
            <span>
              Creada el <span className={styles.mono}>{formatDay(objective.createdAt)}</span> por{' '}
              {objective.creator?.name ?? '—'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Estado: {taskStateLabel(objective.state)}</span>
          </>
        }
      />
      <TaskFormColumn>
        <TaskFormCard
          ariaLabel="Datos de la tarea"
          footer={
            <TaskFormFooter invalid={invalid}>
              <Button
                variant="ghost"
                onClick={() => push(`/objectives/${id}`)}
                disabled={updateObjective.isPending}
              >
                Cancelar
              </Button>
              {attachmentsQuery.isError && !linkedLoaded && (
                <span className={styles.attachmentsError} role="alert">
                  No se pudieron cargar los archivos adjuntos: recargá la página para guardar
                </span>
              )}
              <Button
                onClick={save}
                loading={updateObjective.isPending}
                disabled={!linkedLoaded || uploading}
                title={linkedLoaded ? undefined : 'Cargando los archivos adjuntos…'}
              >
                Guardar cambios
              </Button>
            </TaskFormFooter>
          }
        >
          <TaskFields
            values={form}
            onChange={onChange}
            lockedProjectName={objective.project?.name}
            requirementOptions={requirementOptions}
            personOptions={personOptions}
            showState
            showErrors={invalid}
            onUploadingChange={setUploading}
          />
        </TaskFormCard>
      </TaskFormColumn>
    </>
  );
}
