'use client';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'react-toastify';
import {
  AttachmentsDropArea,
  AttachmentsPanel,
  entityFileIds,
  useAttachToEntity,
} from '@/features/attachments';
import { MarkdownViewer } from '@/features/attachments/components/MarkdownViewer';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { listAttachments } from '@/features/attachments/services/attachmentsApi';
import { usePersons } from '@/features/auth';
import { DocsPanel } from '@/features/docs';
import { useCanUploadToProject } from '@/features/projects/hooks/useCanUploadToProject';
import { PageCrumbs } from '@/shared/components/layout';
import {
  Button,
  ButtonLink,
  EmptyState,
  Input,
  Pagination,
  PopOption,
  Priority,
  Table,
  Tabs,
} from '@/shared/components/ui';
import { AutomatedIdentityBadge } from '@/shared/components/ui/AutomatedIdentityBadge';
import { MarkdownEditorWithPreview } from '@/shared/components/ui/MarkdownEditorWithPreview';
import { useHydrated } from '@/shared/hooks';
import { calculateDaysLeft } from '@/shared/utils/calculate-days-left';
import { parseFinishDate } from '@/shared/utils/parse-finish-date';
import { useUpdateRequirement } from '../../hooks/useUpdateRequirement';
import {
  nextRequirementState,
  REQUIREMENT_PRIORITY_LABELS,
  REQUIREMENT_PRIORITY_ORDER,
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  REQUIREMENT_STATE_ORDER,
  REQUIREMENT_TYPE_ORDER,
  requirementSteps,
  responsibleSummary,
  VISIBILITY_LABELS,
} from '../../utils/requirementDisplay';
import { getTypeLabel } from '../../utils/requirementHelpers';
import { openTasksOf } from '../../utils/requirementUpdateError';
import { useCloseOpenTasksConfirmation } from '../CloseOpenTasksDialog';
import { RequirementActivityFeed } from '../RequirementActivityFeed';
import { RequirementActivityForm } from '../RequirementActivityForm';
import { RequirementResolutionCard } from '../RequirementResolutionCard';
import { RequirementRichTextEditor } from '../RequirementRichTextEditor';
import { RequirementWorkedHoursCard } from '../RequirementWorkedHoursCard';
import {
  DetailGrid,
  DetailHeader,
  MainCard,
  MetaItem,
  MetaList,
  MoreActionsMenu,
  PropChip,
  RowPicker,
  SideCard,
  StateDisplay,
  TextTabsCard,
  Who,
  type MoreAction,
  type TextTab,
} from '../WorkKit';
import { TagChip } from '../WorkKit/FormPieces';
import styles from './RequirementDetail.module.scss';
import type {
  Requirement,
  RequirementDetail as RequirementDetailData,
  RequirementPriority,
  RequirementState,
  RequirementTag,
  RequirementType,
  UpdateRequirementPayload,
  VisibilityLevel,
} from '../../types/requirement.types';
import type { Objective, ObjectiveState } from '@/features/objectives/types/objective.types';
import type { TableColumn, TableRow } from '@/shared/components/ui/Table';

const OBJ_TABS: { key: ObjectiveState; label: string }[] = [
  { key: 'backlog', label: 'Backlog' },
  { key: 'activo', label: 'Activo' },
  { key: 'en_revision', label: 'En revisión' },
  { key: 'finalizado', label: 'Finalizado' },
  { key: 'cancelado', label: 'Cancelado' },
];

const OBJ_PAGE_SIZE_OPTIONS = [5, 10];

const ATTACHMENTS_NOT_LOADED =
  'No se pudieron cargar los archivos adjuntos: recargá la página y volvé a intentar';

const OBJ_COLUMNS: readonly TableColumn[] = [
  { key: 'id', label: 'ID', id: true, width: '64px' },
  { key: 'title', label: 'Título', primary: true },
  { key: 'responsible', label: 'Responsable', width: '30%' },
  { key: 'createdAt', label: 'Creación', numeric: true, width: '112px' },
];

const STATE_OPTIONS = REQUIREMENT_STATE_ORDER.map((state) => ({
  value: state,
  label: REQUIREMENT_STATE_LABELS[state],
}));
const PRIORITY_OPTIONS = REQUIREMENT_PRIORITY_ORDER.map((priority) => ({
  value: priority,
  label: REQUIREMENT_PRIORITY_LABELS[priority],
}));
const TYPE_OPTIONS = [
  { value: '', label: 'Sin tipo' },
  ...REQUIREMENT_TYPE_ORDER.map((type) => ({ value: type, label: getTypeLabel(type) })),
];
const VISIBILITY_OPTIONS = (['internal', 'public'] as const).map((level) => ({
  value: level,
  label: VISIBILITY_LABELS[level],
}));

/** The texts of the requirement in its tabs (REQ-15): «Contexto» is the description. */
type TextKey = 'description' | 'scope' | 'technicalSolution' | 'acceptanceCriteria';

const TEXT_PLACEHOLDERS: Partial<Record<TextKey, string>> = {
  scope: 'Qué se acordó con el cliente / qué entendió el equipo, y cómo impacta...',
  technicalSolution: 'Describí el enfoque técnico...',
  acceptanceCriteria: '¿Qué se espera que pase? ¿Cómo se determina el éxito?',
};

interface RequirementDetailProps {
  readonly requirement: Requirement & Partial<Pick<RequirementDetailData, 'linkedObjectives'>>;
  /** «Zona horaria del equipo»: the day an estimated close is overdue from. */
  readonly timeZone?: string;
}

function formatDate(isoString: string | Date | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** The estimated close is a calendar day: shown as written, never moved by a time zone. */
function formatDay(value: string | null | undefined): string {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : formatDate(value);
}

function formatPersons(persons: Objective['persons']) {
  if (!persons || persons.length === 0) return <span className={styles.muted}>Sin asignar</span>;
  const names = persons.map((p) => `${p.firstName} ${p.lastName}`.trim());
  return <Who name={names[0]} extra={names.length - 1} title={names.join(', ')} />;
}

function formatRelative(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.max(0, Math.floor(diff / 60000));
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} día${days !== 1 ? 's' : ''}`;
}

function getResolutionDate(requirement: Requirement): string | null {
  const changes = (requirement.activity ?? []).filter(
    (entry) => entry.typeOfActivity === 'state' && entry.newValue === 'resuelto'
  );
  return changes.length === 0 ? null : changes[changes.length - 1].createdAt;
}

export function RequirementDetail({ requirement, timeZone = 'UTC' }: RequirementDetailProps) {
  const { mutate: updateRequirement, mutateAsync, isPending } = useUpdateRequirement();
  const queryClient = useQueryClient();
  const attachmentsQuery = useAttachments('requirement', requirement.id);
  // REQ-32: a set of files is sent only from the loaded list; before it loads (or if it failed)
  // it would leave out the panel's files and unlink them.
  const linkedLoaded = attachmentsQuery.data !== undefined;
  const linked = useMemo(() => attachmentsQuery.data ?? [], [attachmentsQuery.data]);
  const { data: allPersons = [] } = usePersons();
  const canUnlink = useCanUploadToProject();
  const [localTags, setLocalTags] = useState<RequirementTag[]>(requirement.tags ?? []);
  const [activeObjTab, setActiveObjTab] = useState<ObjectiveState>('activo');
  const [objPage, setObjPage] = useState(1);
  const [objPageSize, setObjPageSize] = useState(OBJ_PAGE_SIZE_OPTIONS[0]);
  const [descriptionUploading, setDescriptionUploading] = useState(false);
  const resolutionRef = useRef<HTMLDivElement>(null);
  const objectives = requirement.linkedObjectives ?? [];
  // «hace N min» reads the clock: computed only once hydrated (hydration error 418).
  const hydrated = useHydrated();

  const sendUpdate = useCallback(
    (payload: UpdateRequirementPayload, onOpenTasks: (count: number) => void) => {
      updateRequirement(
        { reqid: requirement.id, payload },
        {
          onError: (error: Error) => {
            // REQ-40: resolving or cancelling with open tasks asks before closing them, from any
            // place the state changes (the «Estado» chip, «Pasar a», «…», the resolution card).
            const openTasks = openTasksOf(error);
            if (openTasks !== null) {
              onOpenTasks(openTasks);
              return;
            }
            toast.error(error?.message ?? 'Error al actualizar el requisito');
          },
        }
      );
    },
    [updateRequirement, requirement.id]
  );

  const { ask: askCloseOpenTasks, dialog: closeOpenTasksDialog } = useCloseOpenTasksConfirmation();
  // The resend after «Cerrar tareas y continuar» carries `closeOpenTasks`: a second refusal is a
  // plain error, never a second dialog.
  const resendClosingTasks = useCallback(
    (payload: UpdateRequirementPayload) =>
      sendUpdate(payload, () => toast.error('Error al actualizar el requisito')),
    [sendUpdate]
  );

  /** A partial edit: the api changes only the fields it receives. */
  const handleUpdate = useCallback(
    (payload: UpdateRequirementPayload) => {
      sendUpdate(payload, (count) => askCloseOpenTasks(payload, count, resendClosingTasks));
    },
    [sendUpdate, askCloseOpenTasks, resendClosingTasks]
  );

  // ARC-34 with REQ-32: the uploaded files are linked with the edit, with the complete set, built
  // from the list of attachments once it is loaded (a file chosen while it loads waits for it).
  const link = useCallback(
    async (fileIds: number[]) => {
      const list = await queryClient.ensureQueryData({
        queryKey: ['attachments', 'requirement', requirement.id],
        queryFn: () => listAttachments('requirement', requirement.id),
      });
      return mutateAsync({
        reqid: requirement.id,
        payload: { fileIds: entityFileIds(list, requirement.description, fileIds) },
      });
    },
    [mutateAsync, queryClient, requirement.id, requirement.description]
  );
  const attacher = useAttachToEntity({ entityType: 'requirement', entityId: requirement.id, link });

  const isClosed = requirement.state === 'resuelto' || requirement.state === 'cancelado';
  const isIncidencia = requirement.type === 'incidencia';
  const next = nextRequirementState(requirement.state, requirement.type);

  const changeState = (state: RequirementState) => {
    if (state !== requirement.state) handleUpdate({ state });
  };

  const saveText = (key: string, value: string) => {
    const field = key as TextKey;
    if (field === 'description') {
      if (!linkedLoaded) {
        toast.error(ATTACHMENTS_NOT_LOADED);
        return;
      }
      // REQ-32: the description edit sends every file already linked plus the ones it references.
      handleUpdate({ description: value, fileIds: entityFileIds(linked, value) });
      return;
    }
    handleUpdate({ [field]: value.trim() === '' ? null : value } as UpdateRequirementPayload);
  };

  const removeTag = (index: number) => {
    const tags = localTags.filter((_, i) => i !== index);
    setLocalTags(tags);
    handleUpdate({ tags });
  };

  const addTag = (tag: RequirementTag) => {
    const tags = [...localTags, tag];
    setLocalTags(tags);
    handleUpdate({ tags });
  };

  const responsibleIds = useMemo(
    () => (requirement.responsiblePeople ?? []).map((person) => person.id),
    [requirement.responsiblePeople]
  );
  const toggleResponsible = (id: number) => {
    const ids = responsibleIds.includes(id)
      ? responsibleIds.filter((current) => current !== id)
      : [...responsibleIds, id];
    handleUpdate({ responsiblePersonIds: ids });
  };
  const responsibles = responsibleSummary(requirement.responsiblePeople ?? []);

  const finishDate = parseFinishDate(requirement.estimatedFinishDate);
  const daysLeft = finishDate && hydrated ? calculateDaysLeft(finishDate, timeZone) : null;
  const overdue = !isClosed && daysLeft !== null && daysLeft < 0;
  const overdueTitle = overdue
    ? `Vencido hace ${-daysLeft} día${-daysLeft === 1 ? '' : 's'}`
    : undefined;

  const moreActions: MoreAction[] = isClosed
    ? [{ key: 'reopen', label: 'Reabrir', onSelect: () => changeState('desarrollo') }]
    : [
        {
          key: 'resolve',
          label: 'Resolver',
          onSelect: () => {
            if (isIncidencia) {
              // An incidencia is resolved with its type and conclusion: the card asks for them.
              resolutionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              resolutionRef.current?.querySelector<HTMLElement>('button, input, textarea')?.focus();
              return;
            }
            changeState('resuelto');
          },
        },
        { key: 'cancel', label: 'Cancelar requisito', onSelect: () => changeState('cancelado') },
      ];

  const objTabs = OBJ_TABS.map((tab) => ({
    ...tab,
    count: objectives.filter((o) => o.state === tab.key).length,
  }));
  const filteredObjectives = objectives.filter((o) => o.state === activeObjTab);
  const objTotalPages = Math.max(1, Math.ceil(filteredObjectives.length / objPageSize));
  const objCurrentPage = Math.min(objPage, objTotalPages);
  const objPageItems = filteredObjectives.slice(
    (objCurrentPage - 1) * objPageSize,
    objCurrentPage * objPageSize
  );
  const objRows: TableRow[] = objPageItems.map((obj) => ({
    id: obj.id,
    title: (
      <Link href={`/objectives/${obj.id}`} target="_blank" className={styles.objTitleCell}>
        {obj.title}
      </Link>
    ),
    responsible: formatPersons(obj.persons),
    createdAt: formatDate(obj.createdAt),
  }));

  const textTabs: TextTab[] = [
    { key: 'description', label: 'Contexto', value: requirement.description },
    { key: 'scope', label: 'Alcance', value: requirement.scope },
    { key: 'technicalSolution', label: 'Propuesta', value: requirement.technicalSolution },
    {
      key: 'acceptanceCriteria',
      label: 'Criterios de aceptación',
      value: requirement.acceptanceCriteria,
    },
  ];

  const header = (
    <DetailHeader
      id={requirement.id}
      title={requirement.title}
      chips={
        <>
          <PropChip
            label="Estado"
            display={
              <StateDisplay
                steps={requirementSteps(requirement.type)}
                state={requirement.state}
                label={REQUIREMENT_STATE_LABELS[requirement.state]}
                family={REQUIREMENT_STATE_FAMILY[requirement.state] ?? 'neutral'}
              />
            }
            options={STATE_OPTIONS}
            value={requirement.state}
            onChange={(value) => changeState(value as RequirementState)}
            disabled={isPending}
          />
          <PropChip
            label="Prioridad"
            display={
              <Priority
                level={requirement.priority}
                label={REQUIREMENT_PRIORITY_LABELS[requirement.priority]}
              />
            }
            options={PRIORITY_OPTIONS}
            value={requirement.priority}
            onChange={(value) => handleUpdate({ priority: value as RequirementPriority })}
            disabled={isPending}
          />
          <PropChip
            label="Tipo"
            display={getTypeLabel(requirement.type)}
            options={TYPE_OPTIONS}
            value={requirement.type ?? ''}
            onChange={(value) =>
              handleUpdate({ type: (value === '' ? null : value) as RequirementType })
            }
            disabled={isPending}
          />
          <PropChip
            label="Visibilidad"
            display={VISIBILITY_LABELS[requirement.visibilityLevel] ?? 'Interno'}
            options={VISIBILITY_OPTIONS}
            value={requirement.visibilityLevel}
            onChange={(value) => handleUpdate({ visibilityLevel: value as VisibilityLevel })}
            disabled={isPending}
          />
        </>
      }
      actions={
        <>
          <ButtonLink
            variant="tertiary"
            iconName="edit"
            href={`/requirements/${requirement.id}/edit`}
          >
            Editar
          </ButtonLink>
          <MoreActionsMenu
            label="Más acciones: resolver, cancelar requisito"
            actions={moreActions}
          />
          {next && (
            <Button
              iconName="arrowRight"
              iconTrailing
              onClick={() => changeState(next)}
              disabled={isPending}
            >
              {`Pasar a ${REQUIREMENT_STATE_LABELS[next]}`}
            </Button>
          )}
        </>
      }
    />
  );

  const main = (
    <>
      <TextTabsCard
        ariaLabel="Textos del requisito"
        tabs={textTabs}
        renderView={(tab) => <MarkdownViewer content={tab.value ?? ''} />}
        renderEditor={(tab, draft, setDraft) =>
          tab.key === 'description' ? (
            <RequirementRichTextEditor
              initialValue={draft}
              onChange={setDraft}
              ariaLabel="Contexto"
              disabled={isPending}
              onUploadingChange={setDescriptionUploading}
            />
          ) : (
            <MarkdownEditorWithPreview
              ariaLabel={tab.label}
              value={draft}
              onChange={setDraft}
              placeholder={TEXT_PLACEHOLDERS[tab.key as TextKey]}
              disabled={isPending}
              initialMode="edit"
            />
          )
        }
        onSave={saveText}
        disabled={isPending}
        saveBlocked={descriptionUploading || !linkedLoaded}
        required={['description']}
      />

      <MainCard
        compactHead
        title="Tareas"
        action={
          // REQ-27: a resolved or cancelled requirement does not take new tasks.
          !isClosed && (
            <ButtonLink
              variant="tertiary"
              size="sm"
              iconName="plus"
              href={`/objectives/new?requirementId=${requirement.id}&projectId=${requirement.projectId}`}
            >
              Nueva tarea
            </ButtonLink>
          )
        }
        flushBody
      >
        <div className={styles.objTabs}>
          <Tabs
            variant="card"
            tabs={objTabs}
            activeKey={activeObjTab}
            onChange={(key) => {
              setActiveObjTab(key as ObjectiveState);
              setObjPage(1);
            }}
          >
            <Table
              variant="dense"
              columns={OBJ_COLUMNS}
              rows={objRows}
              ariaLabel="Tabla de tareas"
              emptyState={<EmptyState variant="filtered" message="Sin tareas en esta etapa" />}
            />
            <div className={styles.paginationRow}>
              <Pagination
                totalItems={filteredObjectives.length}
                limit={objPageSize}
                currentPage={objCurrentPage}
                onPageChange={setObjPage}
                pageSizeOptions={OBJ_PAGE_SIZE_OPTIONS}
                onPageSizeChange={(size) => {
                  setObjPageSize(size);
                  setObjPage(1);
                }}
              />
            </div>
          </Tabs>
        </div>
      </MainCard>

      <MainCard title="Actividad" caption="Comentarios y cambios de estado">
        <RequirementActivityForm reqid={requirement.id} />
        <div className={styles.activityScroll}>
          <RequirementActivityFeed activity={requirement.activity ?? []} reqid={requirement.id} />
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
                responsibles ? (
                  <Who
                    name={responsibles.name}
                    extra={responsibles.extra}
                    title={responsibles.all}
                  />
                ) : (
                  <span className={styles.muted}>Sin asignar</span>
                )
              }
              disabled={isPending}
            >
              {() => (
                <div className={styles.pickerList}>
                  {allPersons.map((person) => {
                    const id = Number(person.id);
                    return (
                      <PopOption
                        key={id}
                        kind="checkbox"
                        label={`${person.firstName} ${person.lastName}`.trim()}
                        selected={responsibleIds.includes(id)}
                        disabled={isPending}
                        onSelect={() => toggleResponsible(id)}
                      />
                    );
                  })}
                </div>
              )}
            </RowPicker>
          </MetaItem>
          <MetaItem term="Proyecto">
            {requirement.project ? (
              <Link href={`/projects/${requirement.projectId}`} className={styles.link}>
                {requirement.project.name}
              </Link>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </MetaItem>
          <MetaItem term="Creado por">
            <span className={styles.inline}>
              {requirement.creator?.name ?? '—'}
              <AutomatedIdentityBadge identityType={requirement.creator?.identityType} />
            </span>
          </MetaItem>
          <MetaItem term="Creación">
            <span className={styles.mono}>{formatDate(requirement.createdAt)}</span>
          </MetaItem>
          <MetaItem term="Cierre est.">
            <RowPicker
              label="Cierre estimado"
              display={
                requirement.estimatedFinishDate ? (
                  <span className={overdue ? styles.overdue : styles.mono} title={overdueTitle}>
                    {formatDay(requirement.estimatedFinishDate)}
                  </span>
                ) : (
                  <span className={styles.muted}>Sin definir</span>
                )
              }
              disabled={isPending}
            >
              {(close) => (
                <CloseDatePicker
                  value={requirement.estimatedFinishDate?.slice(0, 10) ?? ''}
                  onSave={(value) => {
                    close();
                    handleUpdate({ estimatedFinishDate: value });
                  }}
                />
              )}
            </RowPicker>
          </MetaItem>
          {requirement.state === 'resuelto' && (
            <MetaItem term="Resuelto">
              <span className={styles.mono}>{formatDate(getResolutionDate(requirement))}</span>
            </MetaItem>
          )}
          <MetaItem term="Actualizado">
            {hydrated ? formatRelative(requirement.updatedAt) : null}
          </MetaItem>
        </MetaList>
      </SideCard>

      {/* Its own query, not the requirement's payload (S-045). */}
      <RequirementWorkedHoursCard reqid={requirement.id} />

      {isIncidencia && (
        // Kept from before (decided): an incidencia is resolved with its type, its internal
        // conclusion and the note for the client.
        <div ref={resolutionRef} className={styles.resolution}>
          <RequirementResolutionCard
            requirement={requirement}
            onUpdate={handleUpdate}
            isPending={isPending}
          />
        </div>
      )}

      <DocsPanel
        scope={{ requirementId: requirement.id }}
        context={{ projectId: requirement.projectId, title: requirement.title }}
      />

      <TagsCard tags={localTags} onAdd={addTag} onRemove={removeTag} disabled={isPending} />

      <AttachmentsPanel
        entityType="requirement"
        entityId={requirement.id}
        canUnlink={canUnlink}
        attacher={attacher}
      />
    </>
  );

  return (
    <AttachmentsDropArea attacher={attacher}>
      <PageCrumbs
        crumbs={[
          { label: 'Requisitos', href: '/requirements' },
          ...(requirement.project
            ? [{ label: requirement.project.name, href: `/projects/${requirement.projectId}` }]
            : []),
          { label: `#${requirement.id}`, mono: true },
        ]}
      />
      <div className={styles.page}>
        {header}
        <DetailGrid main={main} aside={aside} />
      </div>
      {closeOpenTasksDialog}
    </AttachmentsDropArea>
  );
}

/** «Etiquetas»: each tag with its ×, and «Agregar» with a key and a value (REQ-18). */
function TagsCard({
  tags,
  onAdd,
  onRemove,
  disabled,
}: {
  readonly tags: readonly RequirementTag[];
  readonly onAdd: (tag: RequirementTag) => void;
  readonly onRemove: (index: number) => void;
  readonly disabled: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const complete = key.trim() !== '' && value.trim() !== '';

  const submit = () => {
    if (!complete) return;
    onAdd({ key: key.trim(), value: value.trim() });
    setKey('');
    setValue('');
    setAdding(false);
  };

  return (
    <SideCard
      title="Etiquetas"
      action={
        !adding && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)} disabled={disabled}>
            Agregar
          </Button>
        )
      }
    >
      {tags.length === 0 && !adding && <p className={styles.caption}>Sin etiquetas registradas.</p>}
      {tags.length > 0 && (
        <ul className={styles.tagList} aria-label="Etiquetas">
          {tags.map((tag, i) => (
            <TagChip
              as="li"
              key={`${tag.key}-${tag.value}-${i}`}
              label={`${tag.key}: ${tag.value}`}
              removeLabel={`Eliminar etiqueta ${tag.key}:${tag.value}`}
              onRemove={() => onRemove(i)}
              disabled={disabled}
            />
          ))}
        </ul>
      )}
      {adding && (
        <div className={styles.tagForm}>
          <Input label="Clave" value={key} onChange={setKey} placeholder="cliente" />
          <Input label="Valor" value={value} onChange={setValue} placeholder="Grava" />
          <div className={styles.tagFormActions}>
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button size="sm" onClick={submit} disabled={disabled || !complete}>
              Agregar
            </Button>
          </div>
        </div>
      )}
    </SideCard>
  );
}

/** The panel of «Cierre est.»: a date and «Guardar» (REQ-15: the estimated close is edited here). */
function CloseDatePicker({
  value,
  onSave,
}: {
  readonly value: string;
  readonly onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <div className={styles.datePanel}>
      <Input variant="date" label="Cierre estimado" hideLabel value={draft} onChange={setDraft} />
      <div className={styles.datePanelActions}>
        <Button size="sm" onClick={() => onSave(draft)} disabled={!draft || draft === value}>
          Guardar
        </Button>
      </div>
    </div>
  );
}
