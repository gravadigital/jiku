'use client';

import React, { useState } from 'react';
import { MarkdownViewer } from '@/features/attachments/components/MarkdownViewer';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { DocsPanel, useDocsCard, useModule } from '@/features/docs';
import { cardFilters } from '@/features/docs/utils/docsCard';
import { useObjectives } from '@/features/objectives/hooks/useObjectives';
import { PageCrumbs } from '@/shared/components/layout';
import { Badge, Button, ButtonLink, Loader, Priority, ViewHeader } from '@/shared/components/ui';
import { AutomatedIdentityBadge } from '@/shared/components/ui/AutomatedIdentityBadge';
import { useProject } from '../../hooks/useProject';
import { useProjectRequirementCounts } from '../../hooks/useProjectRequirementCounts';
import { countTasks } from '../../utils/objectiveDisplay';
import { formatProjectDay } from '../../utils/projectDates';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TO_FAMILY,
  PROJECT_TYPE_LABELS,
  plainDescription,
  projectPriorityLevel,
} from '../../utils/projectHelpers';
import {
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  REQUIREMENT_STATES,
} from '../../utils/requirementDisplay';
import { ProjectAttachmentsSection } from '../ProjectAttachmentsSection';
import { ProjectObjectivesSection } from '../ProjectObjectivesSection';
import { ProjectRequirementsSection } from '../ProjectRequirementsSection';
import styles from './ProjectDetail.module.scss';
import type { Project } from '../../types/project.types';
import type { BadgeFamily } from '@/shared/components/ui';

interface ProjectDetailProps {
  readonly projectId: number;
  /** «zona horaria del equipo» (requirement 708): the days of its dates. */
  readonly timeZone: string;
}

const UNDEFINED = 'Sin definir';
/** Beyond this the header shows the description cut, with «Ver descripción» to open it. */
const LONG_DESCRIPTION = 140;

const DOT_OF: Record<BadgeFamily, string> = {
  analysis: 'var(--st-plan-dot)',
  'in-progress': 'var(--st-dev-dot)',
  review: 'var(--st-rev-dot)',
  resolved: 'var(--st-ok-dot)',
  urgent: 'var(--st-alta-dot)',
  neutral: 'var(--st-neu-dot)',
};

/** The link properties of a project, in the order of «Enlaces». */
const LINKS: readonly { key: string; label: string; mono?: boolean }[] = [
  { key: 'documentacion', label: 'Documentación' },
  { key: 'mattermost_group_name', label: 'Mattermost', mono: true },
  { key: 'board_de_tareas', label: 'Board de tareas' },
  { key: 'diseño', label: 'Diseño' },
];

const isUrl = (value: string) => /^https?:\/\//i.test(value);

function hostOf(value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
}

function formatKey(key: string): string {
  return key
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function PropertyValue({ value, mono }: { readonly value?: string | null; readonly mono?: boolean }) {
  if (!value) return <span className={styles.muted}>{UNDEFINED}</span>;
  if (isUrl(value)) {
    return (
      <a href={value} target="_blank" rel="noreferrer" className={styles.link}>
        {hostOf(value)} <span aria-hidden="true">↗</span>
      </a>
    );
  }
  return <span className={mono ? styles.mono : undefined}>{value}</span>;
}

/**
 * The detail of a project (PRY-13). While the project has not been read, or if reading it failed,
 * it stays in «Cargando...» (PRY-E12).
 */
export function ProjectDetail({ projectId, timeZone }: ProjectDetailProps) {
  const { data: project, isSuccess } = useProject({ id: projectId });
  if (!isSuccess || !project) return <Loader label="Cargando..." />;
  return <ProjectDetailContent project={project} timeZone={timeZone} />;
}

function ProjectDetailContent({ project, timeZone }: { readonly project: Project; readonly timeZone: string }) {
  const projectId = project.id as number;
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const requirements = useProjectRequirementCounts(projectId);
  const { data: tasks = [] } = useObjectives({ filters: { projectId } });
  const { data: attachments } = useAttachments('project', projectId);
  const docs = useModule('docs');
  const docsAvailable = docs.status === 'available';
  const { data: docsPage } = useDocsCard({ filters: cardFilters({ projectId }), enabled: docsAvailable });

  const description = project.description ?? '';
  const plain = plainDescription(description);
  const longDescription = plain.length > LONG_DESCRIPTION || description.includes('\n');
  const pairs = project.keyValuePairs ?? {};
  const otherPairs = Object.entries(pairs).filter(
    ([key, value]) => Boolean(value) && !LINKS.some((link) => link.key === key)
  );
  const attachmentCount = attachments?.length ?? 0;
  const statusFamily = PROJECT_STATUS_TO_FAMILY[project.status];
  const statusLabel = PROJECT_STATUS_LABELS[project.status] ?? project.status;
  const typeLabel = PROJECT_TYPE_LABELS[project.type] ?? project.type;
  const barStates = REQUIREMENT_STATES.filter((state) => requirements.byState[state] > 0);
  const resolved = requirements.byState.resuelto;
  const activeTasks = countTasks(tasks, 'activo');
  const doneTasks = countTasks(tasks, 'finalizado');

  return (
    <>
      <PageCrumbs crumbs={[{ label: 'Proyectos', href: '/projects' }, { label: project.name }]} />
      <ViewHeader
        variant="detail"
        title={project.name}
        subtitle={
          <>
            <Badge variant="state" size="sm" family={statusFamily} label={statusLabel} />
            <Badge variant="tag" label={typeLabel} />
            {project.client?.name && (
              <span>
                Actor <b className={styles.strong}>{project.client.name}</b>
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className={styles.mono}>{project.code}</span>
            <span aria-hidden="true">·</span>
            <span>
              Desde <span className={styles.mono}>{formatProjectDay(project.initDate, timeZone)}</span>
            </span>
            {plain && (
              <>
                <span aria-hidden="true">·</span>
                <span className={styles.description}>{plain}</span>
              </>
            )}
            {longDescription && (
              <Button
                variant="ghost"
                size="sm"
                iconName={descriptionOpen ? undefined : 'chevronDown'}
                iconTrailing
                onClick={() => setDescriptionOpen((open) => !open)}
              >
                {descriptionOpen ? 'Ocultar descripción' : 'Ver descripción'}
              </Button>
            )}
          </>
        }
        actions={
          <>
            <ButtonLink href={`/projects/edit/${projectId}`} variant="tertiary" iconName="edit">
              Editar
            </ButtonLink>
            <ButtonLink href={`/requirements/new?projectId=${projectId}`} iconName="plus">
              Nuevo requisito
            </ButtonLink>
          </>
        }
      />

      {descriptionOpen && (
        <section className={styles.descriptionCard} aria-label="Descripción">
          <MarkdownViewer content={description} />
        </section>
      )}

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Requisitos abiertos</span>
          <div className={styles.metricLine}>
            <span className={styles.figure}>{requirements.open}</span>
            <span className={styles.delta}>
              de {requirements.total} · {resolved} {resolved === 1 ? 'resuelto' : 'resueltos'}
            </span>
          </div>
          {barStates.length > 0 && (
            <div
              className={styles.stateBar}
              role="img"
              aria-label={barStates
                .map((state) => `${REQUIREMENT_STATE_LABELS[state]} ${requirements.byState[state]}`)
                .join(' · ')}
              title={barStates
                .map((state) => `${REQUIREMENT_STATE_LABELS[state]} ${requirements.byState[state]}`)
                .join(' · ')}
            >
              {barStates.map((state) => (
                <i
                  key={state}
                  style={{
                    flex: `${requirements.byState[state]} 1 0%`,
                    background: DOT_OF[REQUIREMENT_STATE_FAMILY[state]],
                  }}
                />
              ))}
            </div>
          )}
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Tareas activas</span>
          <div className={styles.metricLine}>
            <span className={styles.figure}>{activeTasks}</span>
            <span className={styles.delta}>
              {countTasks(tasks, 'backlog')} en backlog · {countTasks(tasks, 'en_revision')} en revisión
            </span>
          </div>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Tareas finalizadas</span>
          <div className={styles.metricLine}>
            <span className={styles.figure}>{doneTasks}</span>
            <span className={styles.delta}>
              {countTasks(tasks, 'cancelado')} canceladas · {tasks.length} en total
            </span>
          </div>
        </div>
        <div className={styles.metric}>
          {docsAvailable ? (
            <>
              <span className={styles.metricLabel}>Documentos</span>
              <div className={styles.metricLine}>
                <span className={styles.figure}>{docsPage?.page.total ?? docsPage?.page.returned ?? 0}</span>
                <span className={styles.delta}>
                  {attachmentCount} {attachmentCount === 1 ? 'archivo adjunto' : 'archivos adjuntos'}
                </span>
              </div>
            </>
          ) : (
            <>
              <span className={styles.metricLabel}>Archivos adjuntos</span>
              <div className={styles.metricLine}>
                <span className={styles.figure}>{attachmentCount}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className={styles.layout}>
        <div className={styles.column}>
          <ProjectRequirementsSection projectId={projectId} />
          <ProjectObjectivesSection projectId={projectId} timeZone={timeZone} />
        </div>

        <aside className={styles.column}>
          <section className={styles.card} aria-labelledby="project-info-title">
            <h2 id="project-info-title" className={styles.cardTitle}>
              Información general
            </h2>
            <dl className={styles.props}>
              <dt>Código</dt>
              <dd className={styles.mono}>{project.code}</dd>
              <dt>Actor</dt>
              <dd>{project.client?.name ?? <span className={styles.muted}>{UNDEFINED}</span>}</dd>
              <dt>Tipo</dt>
              <dd>
                <Badge variant="tag" label={typeLabel} />
              </dd>
              <dt>Estado</dt>
              <dd>
                <Badge variant="state" size="sm" family={statusFamily} label={statusLabel} />
              </dd>
              <dt>Prioridad</dt>
              <dd>
                <Priority level={projectPriorityLevel(project.priority)} label={String(project.priority ?? 0)} />
              </dd>
              <dt>Inicio</dt>
              <dd className={styles.mono}>{formatProjectDay(project.initDate, timeZone)}</dd>
              <dt>Cierre estimado</dt>
              <dd>
                {project.endDate ? (
                  <span className={styles.mono}>{formatProjectDay(project.endDate, timeZone)}</span>
                ) : (
                  <span className={styles.muted}>{UNDEFINED}</span>
                )}
              </dd>
              <dt>Creado por</dt>
              <dd>
                {project.creator?.name ?? <span className={styles.muted}>{UNDEFINED}</span>}{' '}
                {project.creator && <AutomatedIdentityBadge identityType={project.creator.identityType} />}
              </dd>
            </dl>
          </section>

          <section className={styles.card} aria-labelledby="project-links-title">
            <h2 id="project-links-title" className={styles.cardTitle}>
              Enlaces
            </h2>
            <dl className={styles.props}>
              {LINKS.map((link) => (
                <React.Fragment key={link.key}>
                  <dt>{link.label}</dt>
                  <dd>
                    <PropertyValue value={pairs[link.key]} mono={link.mono} />
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          </section>

          {otherPairs.length > 0 && (
            <section className={styles.card} aria-labelledby="project-props-title">
              <h2 id="project-props-title" className={styles.cardTitle}>
                Propiedades
              </h2>
              <dl className={styles.props}>
                {otherPairs.map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt>{formatKey(key)}</dt>
                    <dd>
                      <PropertyValue value={value} />
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
            </section>
          )}

          <DocsPanel scope={{ projectId }} context={{ clientId: project.client?.id }} />

          <ProjectAttachmentsSection projectId={projectId} />
        </aside>
      </div>
    </>
  );
}
