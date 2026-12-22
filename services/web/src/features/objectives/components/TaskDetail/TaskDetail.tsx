'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'react-toastify';
import {
  AttachmentsDropArea,
  AttachmentsPanel,
  entityFileIds,
  hasNewFiles,
  useAttachToEntity,
} from '@/features/attachments';
import { MarkdownViewer } from '@/features/attachments/components/MarkdownViewer';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { listAttachments } from '@/features/attachments/services/attachmentsApi';
import { usePersons } from '@/features/auth';
import { DocsPanel } from '@/features/docs';
import {
  DetailGrid,
  DetailHeader,
  HoursFigure,
  HoursRow,
  MainCard,
  MetaItem,
  MetaList,
  PropChip,
  RowPicker,
  SideCard,
  StateDisplay,
  TextTabsCard,
  Who,
  workKitStyles,
} from '@/features/requirements/components/WorkKit';
import { useRequirement } from '@/features/requirements/hooks/useRequirement';
import { PageCrumbs } from '@/shared/components/layout';
import { Button, ButtonLink, Input, PopOption, Priority } from '@/shared/components/ui';
import { AutomatedIdentityBadge } from '@/shared/components/ui/AutomatedIdentityBadge';
import { useCanEditObjective } from '../../hooks/useCanEditObjective';
import { useObjective } from '../../hooks/useObjective';
import { useUpdateObjective } from '../../hooks/useUpdateObjective';
import { getAreaLabel } from '../../utils/objectiveHelpers';
import {
  formatTaskMinutes,
  leaderFirst,
  nextTaskState,
  personName,
  TASK_AREA_OPTIONS,
  TASK_LIFECYCLE,
  TASK_PRIORITY_OPTIONS,
  TASK_STATE_FAMILY,
  TASK_STATE_LABELS,
  TASK_STATE_ORDER,
  TASK_VISIBILITY_OPTIONS,
  taskEditPayload,
  taskFinishInfo,
  taskPriorityLevel,
  taskPriorityName,
  taskStateLabel,
  taskVisibilityLabel,
  type TaskChanges,
} from '../../utils/taskDisplay';
import { ObjectiveHistoryList } from '../ObjectiveHistoryList';
import { finishBeforeStart, START_AFTER_FINISH_MESSAGE } from '../TaskForm/TaskForm';
import { TaskCommentForm } from './TaskCommentForm';
import { TaskDescriptionEditor } from './TaskDescriptionEditor';
import styles from './TaskDetail.module.scss';
import type { Objective } from '../../types/objective.types';
import type { Attachment } from '@/features/attachments/types/attachment.types';

const STATE_OPTIONS = TASK_STATE_ORDER.map((state) => ({
  value: state,
  label: TASK_STATE_LABELS[state],
}));

interface TaskDetailProps {
  readonly objectiveId: number;
  /** The task as the server page read it. */
  readonly initialObjective: Objective;
  /** «Zona horaria del equipo» (TAR-32), read on the server. */
  readonly timeZone: string;
}

function formatDay(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  });
}

/** `DD/MM/AAAA` of a calendar date (`YYYY-MM-DD`), with no time zone to apply (DEC-53). */
function formatCalendarDay(value: string | null | undefined): string {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/** `YYYY-MM-DD` of the stored estimated date, for the date input. */
function dateInputValue(value: string | null | undefined): string {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

/**
 * The detail of a task (requirement 134, TAR-33): the header with its chips and «Pasar a …»,
 * the description edited in place, «Actividad» with the comment box, and the right column with
 * «Detalles» (Responsable and Equipo, TAR-36; Inicio, requirement 793), «Horas trabajadas», «Documentación» and «Adjuntos». Every change sends the complete
 * task edit (TAR-07); files dropped on the detail are uploaded and linked to the task (ARC-34).
 */
export function TaskDetail({ objectiveId, initialObjective, timeZone }: TaskDetailProps) {
  const queryClient = useQueryClient();
  const { data } = useObjective({ id: objectiveId, initialData: initialObjective });
  const objective = data ?? initialObjective;
  const { mutate, mutateAsync, isPending } = useUpdateObjective();
  // TAR-E18: «Guardar» of the in-place description waits for a file that is uploading.
  const [descriptionUploading, setDescriptionUploading] = useState(false);
  // TAR-E19: an «Inicio» being chosen after the estimated finish is said on «Finalización».
  const [startClash, setStartClash] = useState(false);
  const canUnlink = useCanEditObjective(objectiveId);
  const attachmentsQuery = useAttachments('objective', objectiveId);
  // TAR-27: a set of files is sent only from the loaded list; before it loads (or if it failed)
  // it would leave out the panel's files and unlink them.
  const linkedLoaded = attachmentsQuery.data !== undefined;
  const linked = useMemo(() => attachmentsQuery.data ?? [], [attachmentsQuery.data]);
  const { data: allPersons = [] } = usePersons();
  const { data: requirement, isError: requirementMissing } = useRequirement(
    objective.requirementId ?? 0,
    {
      enabled: Boolean(objective.requirementId),
    }
  );

  // A comment edited in the activity refreshes the page from the server (ObjectiveComment): the
  // task it brings replaces the cached one.
  useEffect(() => {
    queryClient.setQueryData(['objective', objectiveId], initialObjective);
  }, [queryClient, objectiveId, initialObjective]);

  /**
   * The complete edit with the change; `fileIds` only when there is a file to add (TAR-27), built
   * from `list`, the loaded attachments. Without a loaded list no set is sent: an edit without
   * `fileIds` keeps the links.
   */
  const payloadFor = useCallback(
    (
      changes: TaskChanges,
      added: readonly number[] = [],
      list: readonly Attachment[] | undefined = linkedLoaded ? linked : undefined
    ) => {
      const description =
        changes.description !== undefined ? changes.description : objective.description;
      if (!list) return taskEditPayload(objective, changes);
      const fileIds = entityFileIds(list, description, added);
      return taskEditPayload(
        objective,
        hasNewFiles(list, fileIds) ? { ...changes, fileIds } : changes
      );
    },
    [objective, linked, linkedLoaded]
  );

  const save = (changes: TaskChanges, success = 'Tarea editada con éxito') => {
    mutate(
      { id: objectiveId, payload: payloadFor(changes) },
      {
        onSuccess: () => toast.success(success),
        onError: () => toast.error('Hubo un error al editar la tarea'),
      }
    );
  };

  // ARC-34 with TAR-27: the uploaded files are linked with the complete set, built from the list
  // of attachments once it is loaded (a file chosen while the screen still loads waits for it).
  const link = useCallback(
    async (fileIds: number[]) => {
      const list = await queryClient.ensureQueryData({
        queryKey: ['attachments', 'objective', objectiveId],
        queryFn: () => listAttachments('objective', objectiveId),
      });
      return mutateAsync({ id: objectiveId, payload: payloadFor({}, fileIds, list) });
    },
    [mutateAsync, objectiveId, payloadFor, queryClient]
  );
  const attacher = useAttachToEntity({ entityType: 'objective', entityId: objectiveId, link });

  const persons = useMemo(() => leaderFirst(objective.persons ?? []), [objective.persons]);
  const personIds = persons.map((person) => Number(person.id));
  const next = nextTaskState(objective.state);
  const finish = taskFinishInfo(objective.state, objective.estimatedFinishDate, timeZone);

  const startDate = dateInputValue(objective.startDate);
  const estimatedFinishDate = dateInputValue(objective.estimatedFinishDate);
  const leaderId = personIds[0];
  const teamIds = personIds.slice(1);
  const team = persons.slice(1);

  // TAR-36: the chosen «Responsable» goes first and the previous one leaves the task; if the
  // chosen one was in the team, it leaves the team.
  const chooseLeader = (id: number) => {
    if (id === leaderId) return;
    save({ personIds: [id, ...teamIds.filter((current) => current !== id)] });
  };

  // TAR-36: «Equipo» chooses the other responsables; the leader is not offered.
  const toggleTeamMember = (id: number) => {
    if (leaderId === undefined || id === leaderId) return;
    const chosen = teamIds.includes(id);
    save({
      personIds: [
        leaderId,
        ...(chosen ? teamIds.filter((current) => current !== id) : [...teamIds, id]),
      ],
    });
  };

  const workedByPerson = useMemo(() => {
    const totals = new Map<number, number>();
    (objective.workedTime ?? []).forEach((entry) => {
      totals.set(entry.personId, (totals.get(entry.personId) ?? 0) + (entry.minutes || 0));
    });
    const nameOf = (id: number) => {
      const person = [...(objective.persons ?? []), ...allPersons].find((p) => Number(p.id) === id);
      return person ? personName(person) : `Persona ${id}`;
    };
    return [...totals.entries()]
      .map(([id, minutes]) => ({ id, name: nameOf(id), minutes }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [objective.workedTime, objective.persons, allPersons]);

  const totalMinutes =
    objective.workedMinutes ?? workedByPerson.reduce((sum, entry) => sum + entry.minutes, 0);

  const header = (
    <DetailHeader
      id={objectiveId}
      title={objective.title}
      chips={
        <>
          <PropChip
            label="Estado"
            display={
              <StateDisplay
                steps={TASK_LIFECYCLE}
                state={objective.state}
                label={taskStateLabel(objective.state)}
                family={TASK_STATE_FAMILY[objective.state] ?? 'neutral'}
              />
            }
            options={STATE_OPTIONS}
            value={objective.state}
            onChange={(state) => save({ state })}
            disabled={isPending}
          />
          <PropChip
            label="Prioridad"
            display={
              <Priority
                level={taskPriorityLevel(objective.priority)}
                label={taskPriorityName(objective.priority)}
              />
            }
            options={TASK_PRIORITY_OPTIONS}
            value={String(objective.priority)}
            onChange={(priority) => save({ priority: Number(priority) })}
            disabled={isPending}
          />
          <PropChip
            label="Área"
            display={getAreaLabel(objective.area)}
            options={TASK_AREA_OPTIONS}
            value={objective.area}
            onChange={(area) => save({ area })}
            disabled={isPending}
          />
          <PropChip
            label="Visibilidad"
            display={taskVisibilityLabel(objective.visibilityLevel)}
            options={TASK_VISIBILITY_OPTIONS}
            value={objective.visibilityLevel === 'public' ? 'public' : 'internal'}
            onChange={(visibilityLevel) => save({ visibilityLevel })}
            disabled={isPending}
          />
        </>
      }
      actions={
        <>
          <ButtonLink variant="tertiary" iconName="edit" href={`/objectives/edit/${objectiveId}`}>
            Editar
          </ButtonLink>
          {next && (
            <Button
              iconName="arrowRight"
              iconTrailing
              onClick={() => save({ state: next }, `La tarea pasó a ${taskStateLabel(next)}`)}
              disabled={isPending}
            >
              {`Pasar a ${taskStateLabel(next)}`}
            </Button>
          )}
        </>
      }
    />
  );

  const main = (
    <>
      <TextTabsCard
        ariaLabel="Descripción de la tarea"
        tabs={[{ key: 'description', label: 'Descripción', value: objective.description }]}
        renderView={(tab) => <MarkdownViewer content={tab.value ?? ''} />}
        renderEditor={(_tab, draft, setDraft) => (
          <TaskDescriptionEditor
            draft={draft}
            setDraft={setDraft}
            disabled={isPending}
            onUploadingChange={setDescriptionUploading}
          />
        )}
        onSave={(_key, description) => save({ description })}
        disabled={isPending}
        saveBlocked={!linkedLoaded || descriptionUploading}
      />
      <MainCard title="Actividad" caption="Comentarios y cambios de estado">
        <div className={styles.activity}>
          <TaskCommentForm objectiveId={objectiveId} />
          <ObjectiveHistoryList
            objectiveActivity={objective.ObjectiveActivity ?? []}
            objectiveId={objectiveId}
          />
        </div>
      </MainCard>
    </>
  );

  const aside = (
    <>
      <SideCard title="Detalles">
        <MetaList>
          <MetaItem term="Responsable">
            <RowPicker
              label="Responsable"
              display={
                persons.length > 0 ? (
                  <Who name={personName(persons[0])} />
                ) : (
                  <span className={styles.muted}>Sin responsable</span>
                )
              }
              disabled={isPending}
            >
              {(close) => (
                <div className={styles.pickerList}>
                  {allPersons.map((person) => {
                    const id = Number(person.id);
                    return (
                      <PopOption
                        key={id}
                        label={personName(person)}
                        selected={id === leaderId}
                        disabled={isPending}
                        onSelect={() => {
                          close();
                          chooseLeader(id);
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </RowPicker>
          </MetaItem>
          <MetaItem term="Requisito">
            {objective.requirementId ? (
              requirementMissing ? (
                <span className={styles.muted}>Requisito no disponible</span>
              ) : (
                <Link href={`/requirements/${objective.requirementId}`} className={styles.link}>
                  {`#${objective.requirementId} ${requirement?.title ?? ''}`.trim()}
                </Link>
              )
            ) : (
              <span className={styles.muted}>Sin requisito</span>
            )}
          </MetaItem>
          <MetaItem term="Proyecto">
            {objective.project ? (
              <Link href={`/projects/${objective.projectId}`} className={styles.link}>
                {objective.project.name}
              </Link>
            ) : (
              <span className={styles.muted}>No definido</span>
            )}
          </MetaItem>
          <MetaItem term="Equipo">
            <RowPicker
              label="Equipo"
              display={
                leaderId === undefined ? (
                  <span className={styles.muted}>Sin equipo</span>
                ) : team.length === 0 ? (
                  <span>Solo el responsable</span>
                ) : (
                  <Who
                    name={personName(team[0])}
                    extra={team.length - 1}
                    title={team.map(personName).join(', ')}
                  />
                )
              }
              // Without a responsable there is no team to choose (decided in requirement 793).
              disabled={isPending || leaderId === undefined}
            >
              {() => (
                <div className={styles.pickerList}>
                  {allPersons
                    .filter((person) => Number(person.id) !== leaderId)
                    .map((person) => {
                      const id = Number(person.id);
                      return (
                        <PopOption
                          key={id}
                          kind="checkbox"
                          label={personName(person)}
                          selected={teamIds.includes(id)}
                          disabled={isPending}
                          onSelect={() => toggleTeamMember(id)}
                        />
                      );
                    })}
                </div>
              )}
            </RowPicker>
          </MetaItem>
          <MetaItem term="Creada por">
            <span className={styles.inline}>
              {objective.creator?.name ?? '—'}
              <AutomatedIdentityBadge identityType={objective.creator?.identityType} />
            </span>
          </MetaItem>
          <MetaItem term="Inicio">
            <RowPicker
              label="Inicio"
              display={
                startDate ? (
                  <span className={styles.mono}>{formatCalendarDay(startDate)}</span>
                ) : (
                  <span className={styles.muted}>Sin definir</span>
                )
              }
              disabled={isPending}
            >
              {(close) => (
                <DatePicker
                  label="Inicio"
                  value={startDate}
                  // TAR-E19: the start cannot pass the estimated finish date; the message goes
                  // on the «Finalización» row, the field the criterion names.
                  invalid={(draft) => finishBeforeStart(draft, estimatedFinishDate)}
                  onInvalidChange={setStartClash}
                  onSave={(value) => {
                    close();
                    save({ startDate: value || null });
                  }}
                />
              )}
            </RowPicker>
          </MetaItem>
          <MetaItem term="Finalización">
            <RowPicker
              label="Finalización estimada"
              display={
                finish.label ? (
                  <span
                    className={finish.overdue ? styles.overdue : styles.mono}
                    title={finish.title || undefined}
                  >
                    {finish.label}
                  </span>
                ) : (
                  <span className={styles.muted}>Sin definir</span>
                )
              }
              disabled={isPending}
            >
              {(close) => (
                <DatePicker
                  label="Finalización estimada"
                  value={estimatedFinishDate}
                  invalid={(draft) => finishBeforeStart(startDate, draft)}
                  onSave={(value) => {
                    close();
                    save({ estimatedFinishDate: value || null });
                  }}
                />
              )}
            </RowPicker>
            {startClash && (
              <p className={styles.fieldError} role="alert">
                {START_AFTER_FINISH_MESSAGE}
              </p>
            )}
          </MetaItem>
          {objective.finishedAt && (
            <MetaItem term="Cierre">
              <span className={styles.mono}>{formatDay(objective.finishedAt, timeZone)}</span>
            </MetaItem>
          )}
          <MetaItem term="Actualizada">
            <span className={styles.mono}>{formatDay(objective.updatedAt, timeZone)}</span>
          </MetaItem>
        </MetaList>
      </SideCard>
      <SideCard
        title="Horas trabajadas"
        action={<HoursFigure text={formatTaskMinutes(totalMinutes)} />}
      >
        {workedByPerson.length === 0 ? (
          <p className={styles.caption}>Sin horas cargadas.</p>
        ) : (
          <dl className={workKitStyles.hoursList} aria-label="Horas por persona">
            {workedByPerson.map((entry) => (
              <HoursRow key={entry.id} name={entry.name} hours={formatTaskMinutes(entry.minutes)} />
            ))}
          </dl>
        )}
      </SideCard>
      <DocsPanel
        scope={{ taskId: objectiveId }}
        context={{ projectId: objective.projectId, title: objective.title }}
      />
      <AttachmentsPanel
        entityType="objective"
        entityId={objectiveId}
        canUnlink={canUnlink}
        attacher={attacher}
      />
    </>
  );

  return (
    <AttachmentsDropArea attacher={attacher}>
      <PageCrumbs
        crumbs={[
          { label: 'Tareas', href: '/objectives' },
          ...(objective.project
            ? [{ label: objective.project.name, href: `/projects/${objective.projectId}` }]
            : []),
          { label: `#${objectiveId}`, mono: true },
        ]}
      />
      <div className={styles.page}>
        {header}
        <DetailGrid main={main} aside={aside} />
      </div>
    </AttachmentsDropArea>
  );
}

/**
 * The panel of «Inicio» and «Finalización»: a date and «Guardar», or «Quitar fecha». A date that
 * would leave the estimated finish before the start says so (TAR-E19) and is not saved.
 */
function DatePicker({
  label,
  value,
  invalid,
  onInvalidChange,
  onSave,
}: {
  readonly label: string;
  readonly value: string;
  readonly invalid: (draft: string) => boolean;
  /** When given, the message is said by whoever listens (another row), not under this field. */
  readonly onInvalidChange?: (invalid: boolean) => void;
  readonly onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const wrong = Boolean(draft) && invalid(draft);
  useEffect(() => {
    onInvalidChange?.(wrong);
  }, [wrong, onInvalidChange]);
  // Closing the panel, saved or not, ends the clash.
  useEffect(() => () => onInvalidChange?.(false), [onInvalidChange]);
  return (
    <div className={styles.datePanel}>
      <Input
        variant="date"
        label={label}
        hideLabel
        value={draft}
        onChange={setDraft}
        error={wrong && !onInvalidChange ? START_AFTER_FINISH_MESSAGE : undefined}
      />
      <div className={styles.datePanelActions}>
        {value && (
          <Button variant="ghost" size="sm" onClick={() => onSave('')}>
            Quitar fecha
          </Button>
        )}
        <Button
          size="sm"
          onClick={() => onSave(draft)}
          disabled={!draft || draft === value || wrong}
        >
          Guardar
        </Button>
      </div>
    </div>
  );
}
