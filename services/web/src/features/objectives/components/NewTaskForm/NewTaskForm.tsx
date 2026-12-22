'use client';
import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'react-toastify';
import { extractFileIds, stripFileReferences } from '@/features/attachments/utils/extractFileIds';
import { usePersons } from '@/features/auth';
import { useProjects } from '@/features/projects';
import { useRequirements } from '@/features/requirements';
import { getRequirementById } from '@/features/requirements/services/requirementsApi';
import { Button, Loader, ViewHeader } from '@/shared/components/ui';
import { dayIn } from '@/shared/utils/team-time-zone';
import { useCreateObjective } from '../../hooks/useCreateObjective';
import { getObjectiveById } from '../../services/objectivesApi';
import { leaderFirst, personName } from '../../utils/taskDisplay';
import {
  TaskFields,
  TaskFormCard,
  TaskFormColumn,
  TaskFormFooter,
  taskFormSchema,
  type TaskFormValues,
} from '../TaskForm/TaskForm';
import { CloneTaskPicker } from './CloneTaskPicker';
import type { CreateObjectivePayload } from '../../types/objective.types';

/** The states of a requirement that take no new tasks (TAR-31). */
const CLOSED_REQUIREMENT_STATES = ['resuelto', 'cancelado'];

/** An empty form: «Inicio» is the team's current day (TAR-06, TAR-37). */
const emptyTask = (today: string): TaskFormValues => ({
  id: 0,
  area: 'desarrollo',
  description: '',
  startDate: today,
  estimatedFinishDate: '',
  invalid: null,
  personIds: [],
  priority: '0',
  projectId: '',
  requirementId: '',
  // TAR-06, DEC-56: a new task is created in Backlog; the form has no «Estado».
  state: 'backlog',
  title: '',
  visibilityLevel: 'internal',
});

/** The open requirements of the chosen project (TAR-06, up to 100). */
function useOpenRequirements(projectId: string) {
  const { data = [] } = useRequirements({
    enabled: Boolean(projectId),
    // The selector needs the whole project, not a page: 100 is the most the contract allows. A
    // resolved or cancelled requirement does not take new tasks (TAR-31), so it is not offered.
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
    // TAR-37: an emptied «Inicio» creates the task without a start date.
    startDate: form.startDate || null,
  };
  if (form.estimatedFinishDate) payload.estimatedFinishDate = form.estimatedFinishDate;
  if (form.description) payload.description = form.description;
  if (form.requirementId) payload.requirementId = Number(form.requirementId);
  // TAR-35: the task is linked to the files its description still references.
  const fileIds = [...new Set(extractFileIds(form.description))];
  if (fileIds.length > 0) payload.fileIds = fileIds;
  return payload;
}

/**
 * «Nueva tarea» (TAR-06): one task at a time, created in Backlog, with «Inicio» proposed with the
 * team's current day. Opened from a requirement it comes with the project and the requirement
 * chosen and goes back to it. «Clonar otra tarea» fills the form from an existing task (TAR-38).
 */
export function NewTaskForm({ timeZone }: { readonly timeZone: string }) {
  const [form, setForm] = useState<TaskFormValues>(() => emptyTask(dayIn(new Date(), timeZone)));
  const [creating, setCreating] = useState(false);
  const [cloning, setCloning] = useState(false);
  // TAR-E18: nothing is created while a file of the description is uploading.
  const [uploading, setUploading] = useState(false);
  const { push } = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const originProjectId = searchParams?.get('projectId') || null;
  const originRequirementId = searchParams?.get('requirementId') || null;

  const { data: persons = [], isLoading: isLoadingPersons } = usePersons();
  const { data: projects = [], isLoading: isLoadingProjects } = useProjects({
    filters: { sort: 'name', state: 'activo,analisis' },
  });
  const createObjective = useCreateObjective();
  const requirementOptions = useOpenRequirements(form.projectId);

  useEffect(() => {
    if (originProjectId) {
      setForm((current) => ({
        ...current,
        projectId: originProjectId,
        ...(originRequirementId && { requirementId: originRequirementId }),
      }));
    }
  }, [originProjectId, originRequirementId]);

  const personOptions = persons.map((person) => ({
    label: personName(person),
    value: person.id ? String(person.id) : '0',
  }));
  const projectOptions = projects.map((project) => ({
    label: project.name,
    value: project.id?.toString() ?? '',
  }));

  function onChange<K extends keyof TaskFormValues>(field: K, value: TaskFormValues[K]) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === 'projectId') next.requirementId = '';
      return next;
    });
  }

  /**
   * TAR-38, DEC-55: the chosen task replaces what the form had, with its title, project,
   * requirement, responsables (in their order), area, priority, visibility and description without
   * its file references (TAR-35); «Inicio» is today and the estimated date empty. What can no
   * longer be chosen stays empty; the project and requirement the form came with are kept.
   */
  const cloneFrom = async (taskId: number) => {
    setCloning(true);
    try {
      const task = await queryClient.fetchQuery({
        queryKey: ['objective', taskId],
        queryFn: () => getObjectiveById(taskId),
      });
      const offeredProjects = new Set(projectOptions.map((option) => option.value));
      const offeredPersons = new Set(personOptions.map((option) => option.value));
      let projectId = '';
      let requirementId = '';
      if (originProjectId) {
        projectId = form.projectId;
        requirementId = form.requirementId;
      } else if (offeredProjects.has(String(task.projectId))) {
        projectId = String(task.projectId);
        if (task.requirementId) {
          const requirement = await queryClient
            .fetchQuery({
              queryKey: ['requirement', task.requirementId],
              queryFn: () => getRequirementById(Number(task.requirementId)),
            })
            .catch(() => null);
          if (requirement && !CLOSED_REQUIREMENT_STATES.includes(requirement.state)) {
            requirementId = String(task.requirementId);
          }
        }
      }
      setForm({
        ...emptyTask(dayIn(new Date(), timeZone)),
        title: task.title,
        projectId,
        requirementId,
        personIds: leaderFirst(task.persons ?? [])
          .map((person) => String(person.id))
          .filter((id) => offeredPersons.has(id)),
        area: task.area,
        priority: String(task.priority),
        visibilityLevel: task.visibilityLevel === 'public' ? 'public' : 'internal',
        description: stripFileReferences(task.description ?? ''),
      });
    } catch {
      toast.error('No se pudo leer la tarea a clonar');
    } finally {
      setCloning(false);
    }
  };

  const create = () => {
    if (uploading) return;
    const invalid = !taskFormSchema.isValidSync(form);
    setForm((current) => ({ ...current, invalid }));
    if (invalid) return;
    setCreating(true);
    createObjective
      .mutateAsync(toPayload(form))
      .then(() => {
        toast.success('Tarea creada con éxito');
        if (originRequirementId) {
          queryClient.invalidateQueries({ queryKey: ['requirement', Number(originRequirementId)] });
          push(`/requirements/${originRequirementId}`);
        } else {
          push('/objectives');
        }
      })
      .catch((error) => {
        toast.error(error?.message ?? 'Error al crear la tarea');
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
        subtitle="Se crea en estado Backlog."
        actions={<CloneTaskPicker onPick={cloneFrom} disabled={cloning || creating || uploading} />}
      />
      <TaskFormColumn>
        <TaskFormCard
          ariaLabel="Datos de la tarea"
          footer={
            <TaskFormFooter invalid={form.invalid === true}>
              <Button variant="ghost" onClick={cancel} disabled={creating}>
                Cancelar
              </Button>
              <Button
                onClick={create}
                loading={creating}
                disabled={creating || uploading || cloning}
              >
                Crear tarea
              </Button>
            </TaskFormFooter>
          }
        >
          <TaskFields
            values={form}
            onChange={onChange}
            projectOptions={projectOptions}
            requirementOptions={requirementOptions}
            personOptions={personOptions}
            showErrors={form.invalid === true}
            onUploadingChange={setUploading}
          />
        </TaskFormCard>
      </TaskFormColumn>
    </>
  );
}
