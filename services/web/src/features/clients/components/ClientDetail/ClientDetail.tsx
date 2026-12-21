'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MarkdownViewer } from '@/features/attachments/components/MarkdownViewer';
import { LinkRowsTable, type LinkRowsColumn } from '@/features/projects/components/LinkRowsTable';
import { formatProjectDay } from '@/features/projects/utils/projectDates';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TO_FAMILY,
} from '@/features/projects/utils/projectHelpers';
import {
  REQUIREMENT_STATE_FAMILY,
  REQUIREMENT_STATE_LABELS,
  responsibleName,
} from '@/features/projects/utils/requirementDisplay';
import { PageCrumbs } from '@/shared/components/layout';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Loader,
  ViewHeader,
} from '@/shared/components/ui';
import { useClientOpenRequirements } from '../../hooks/useClientOpenRequirements';
import { getClientById } from '../../services/clientsApi';
import {
  CLIENT_STATUS_LABEL,
  getClientStatus,
  isActiveProject,
  plural,
} from '../../utils/clientList';
import { ClientDialog, type ClientDialogTarget } from '../ClientDialog';
import { ViewTabs } from '../ViewTabs';
import styles from './ClientDetail.module.scss';
import { ClientDocsCard } from './ClientDocsCard';
import type { Client } from '../../types/client.types';
import type { Project } from '@/features/projects/types/project.types';

interface ClientDetailProps {
  /** The actor as the server read it: the page already answered 404 when it does not exist. */
  readonly client: Client;
  /** «zona horaria del equipo», for the dates of its projects (requirement 708). */
  readonly timeZone: string;
}

type ProjectsTab = 'active' | 'all';

// actores-detalle.html fixes the pill and date columns: here those widths are a ceiling over the
// content's own width, so a pill never clips, and the text columns (title, project, responsible)
// share the rest and shrink with ellipsis.
const PROJECT_COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'name', label: 'Proyecto', track: 'minmax(96px, 1fr)' },
  { key: 'status', label: 'Estado', track: 'minmax(max-content, 120px)' },
  { key: 'initDate', label: 'Inicio', track: 'minmax(max-content, 112px)', align: 'end' },
  { key: 'endDate', label: 'Cierre est.', track: 'minmax(max-content, 112px)', align: 'end' },
];

const REQUIREMENT_COLUMNS: readonly LinkRowsColumn[] = [
  { key: 'id', label: 'ID', track: 'minmax(max-content, 56px)' },
  { key: 'title', label: 'Título', track: 'minmax(96px, 1.4fr)' },
  { key: 'project', label: 'Proyecto', track: 'minmax(64px, 1fr)' },
  { key: 'state', label: 'Estado', track: 'minmax(max-content, 132px)' },
  { key: 'responsible', label: 'Responsable', track: 'minmax(24px, 0.8fr)' },
];

const byInitDateDesc = (a: Project, b: Project) =>
  new Date(b.initDate).getTime() - new Date(a.initDate).getTime();

/**
 * The detail of an actor (CLI-14): its state and counts, «Editar» (the actor dialog, CLI-07) and
 * «Nuevo proyecto» with the client chosen, its projects («Activos» / «Todos»), the open
 * requirements of its projects with «Ver en Requisitos», its description and its documents.
 */
export function ClientDetail({ client: initialClient, timeZone }: ClientDetailProps) {
  const clientId = initialClient.id as number;
  const { data: client = initialClient } = useQuery({
    queryKey: ['client', clientId],
    queryFn: () => getClientById(clientId),
    initialData: initialClient,
  });
  const [tab, setTab] = useState<ProjectsTab>('active');
  const [dialog, setDialog] = useState<ClientDialogTarget>(null);
  const requirements = useClientOpenRequirements(clientId);

  const projects = [...(client.projects ?? [])].sort(byInitDateDesc);
  const activeProjects = projects.filter(isActiveProject);
  const shownProjects = tab === 'active' ? activeProjects : projects;
  const status = getClientStatus(client);
  const statusFamily = status === 'activo' ? 'resolved' : 'neutral';
  const openTotal = requirements.data?.total;
  const requirementsHref = `/requirements?clientId=${clientId}`;

  return (
    <>
      <PageCrumbs crumbs={[{ label: 'Actores', href: '/clients' }, { label: client.name }]} />
      <ViewHeader
        variant="detail"
        title={client.name}
        badges={[
          { family: statusFamily, label: CLIENT_STATUS_LABEL[status] },
        ]}
        subtitle={
          <>
            <span>{plural(activeProjects.length, 'proyecto activo', 'proyectos activos')}</span>
            {openTotal !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span>{plural(openTotal, 'requisito abierto', 'requisitos abiertos')}</span>
              </>
            )}
          </>
        }
        actions={
          <>
            <Button variant="tertiary" iconName="edit" onClick={() => setDialog(clientId)}>
              Editar
            </Button>
            <ButtonLink href={`/projects/new?clientId=${clientId}`} iconName="plus">
              Nuevo proyecto
            </ButtonLink>
          </>
        }
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.panel} aria-labelledby="client-projects-title">
            <div className={styles.panelHead}>
              <h2 id="client-projects-title" className={styles.cardTitle}>
                Proyectos <span className={styles.count}>{shownProjects.length}</span>
              </h2>
              <ViewTabs<ProjectsTab>
                label="Estado de los proyectos"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'active', label: 'Activos', count: activeProjects.length },
                  { value: 'all', label: 'Todos' },
                ]}
              />
            </div>
            {shownProjects.length === 0 ? (
              <p className={styles.panelEmpty}>
                {tab === 'active'
                  ? 'Este actor no tiene proyectos activos.'
                  : 'Este actor todavía no tiene proyectos.'}
              </p>
            ) : (
              <LinkRowsTable
                ariaLabel="Proyectos del actor"
                columns={PROJECT_COLUMNS}
                rows={shownProjects.map((project) => ({
                  key: project.id ?? project.code,
                  href: `/projects/${project.id}`,
                  cells: {
                    name: <span className={styles.primary}>{project.name}</span>,
                    status: (
                      <Badge
                        variant="state"
                        size="sm"
                        family={PROJECT_STATUS_TO_FAMILY[project.status]}
                        label={PROJECT_STATUS_LABELS[project.status] ?? project.status}
                      />
                    ),
                    initDate: <span className={styles.mono}>{formatProjectDay(project.initDate, timeZone)}</span>,
                    endDate: (
                      <span className={styles.monoMuted}>{formatProjectDay(project.endDate, timeZone)}</span>
                    ),
                  },
                }))}
              />
            )}
          </section>

          <section className={styles.panel} aria-labelledby="client-requirements-title">
            <div className={styles.panelHead}>
              <h2 id="client-requirements-title" className={styles.cardTitle}>
                Requisitos abiertos
                {openTotal !== undefined && <span className={styles.count}>{openTotal}</span>}
              </h2>
              <ButtonLink
                href={requirementsHref}
                variant="ghost"
                size="sm"
                iconName="chevronRight"
                iconTrailing
              >
                Ver en Requisitos
              </ButtonLink>
            </div>
            {requirements.isLoading ? (
              <div className={styles.panelEmpty}>
                <Loader variant="inline" />
              </div>
            ) : (requirements.data?.items.length ?? 0) === 0 ? (
              <p className={styles.panelEmpty}>No hay requisitos abiertos en sus proyectos.</p>
            ) : (
              <LinkRowsTable
                ariaLabel="Requisitos abiertos del actor"
                columns={REQUIREMENT_COLUMNS}
                rows={(requirements.data?.items ?? []).map((requirement) => {
                  const responsible = responsibleName(requirement.responsiblePeople);
                  return {
                    key: requirement.id,
                    href: `/requirements/${requirement.id}`,
                    cells: {
                      id: <span className={styles.monoMuted}>{requirement.id}</span>,
                      title: <span className={styles.primary}>{requirement.title}</span>,
                      project: <span className={styles.muted}>{requirement.project?.name ?? '—'}</span>,
                      state: (
                        <Badge
                          variant="state"
                          size="sm"
                          family={REQUIREMENT_STATE_FAMILY[requirement.state]}
                          label={REQUIREMENT_STATE_LABELS[requirement.state] ?? requirement.state}
                        />
                      ),
                      responsible: responsible ? (
                        <span className={styles.who}>
                          <Avatar name={responsible} nameVisible />
                          <span className={styles.whoName}>{responsible}</span>
                        </span>
                      ) : (
                        <span className={styles.muted}>Sin asignar</span>
                      ),
                    },
                  };
                })}
              />
            )}
          </section>
        </div>

        <aside className={styles.aside}>
          <section className={styles.card} aria-labelledby="client-description-title">
            <div className={styles.sectHead}>
              <h2 id="client-description-title" className={styles.cardTitle}>
                Descripción
              </h2>
              <Button variant="ghost" size="sm" onClick={() => setDialog(clientId)}>
                Editar
              </Button>
            </div>
            {client.description ? (
              <div className={styles.prose}>
                <MarkdownViewer content={client.description} />
              </div>
            ) : (
              <p className={styles.caption}>Este actor todavía no tiene descripción.</p>
            )}
            <hr className={styles.divider} />
            <dl className={styles.props}>
              <dt>Estado</dt>
              <dd>
                <Badge variant="state" size="sm" family={statusFamily} label={CLIENT_STATUS_LABEL[status]} />
              </dd>
              <dt>Proyectos</dt>
              <dd>
                <span className={styles.mono}>{activeProjects.length}</span>{' '}
                {activeProjects.length === 1 ? 'activo' : 'activos'}
              </dd>
            </dl>
          </section>
          {client.id !== undefined && <ClientDocsCard clientId={client.id} clientName={client.name} />}
        </aside>
      </div>

      <ClientDialog target={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
