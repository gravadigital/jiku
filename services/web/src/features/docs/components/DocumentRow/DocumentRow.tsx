import React from 'react';
import Link from 'next/link';
import { Badge, Icon } from '@/shared/components/ui';
import { formatDay } from '../../utils/dates';
import { visibilityLabel } from '../../utils/documentLabels';
import { editorLabel } from '../../utils/editorLabel';
import { isLockActive, lockRowLabel } from '../../utils/lockState';
import { ClientProjectLabel } from '../ClientProjectLabel';
import { SearchSnippet } from '../SearchSnippet';
import { TopicPills } from '../TopicPills';
import { VisibilityPill } from '../VisibilityPill';
import styles from './DocumentRow.module.scss';
import type {
  DocsClientRef,
  DocsDocument,
  DocsLock,
  DocsProjectRef,
  DocsSearchHit,
  DocsVisibility,
} from '../../types/docs.types';
import type { TableRow } from '@/shared/components/ui/Table';

/** Lo que la fila necesita de un `DocsDocument` (listado) o de un `DocsSearchHit` (texto). */
export interface DocsRowModel {
  id: string;
  version: number;
  title: string;
  clients?: number[];
  projects?: number[];
  clientRefs?: DocsClientRef[];
  projectRefs?: DocsProjectRef[];
  topics?: string[];
  visibility?: DocsVisibility;
  lock?: DocsLock | null;
  updatedAt: string;
  updatedBy: string;
  updatedByName?: string | null;
  snippet?: string;
}

export const toRowModel = (item: DocsDocument | DocsSearchHit): DocsRowModel => {
  const isHit = 'documentId' in item;
  return {
    id: isHit ? item.documentId : item.id,
    version: item.version,
    title: item.title,
    clients: item.clients,
    projects: item.projects,
    clientRefs: item.clientRefs,
    projectRefs: item.projectRefs,
    topics: isHit ? undefined : item.topics,
    visibility: item.visibility,
    lock: isHit ? undefined : item.lock,
    updatedAt: item.updatedAt,
    updatedBy: item.updatedBy,
    updatedByName: item.updatedByName,
    snippet: isHit ? item.snippet : undefined,
  };
};

/** Qué columnas lleva la tabla: la general, la de un proyecto (con temas) o "Sin proyecto". */
export type RowLayout = 'default' | 'temas' | 'sinProyecto';

export interface RowContext {
  layout: RowLayout;
  currentUserSub: string | null;
  now: Date;
  /** Texto buscado: con él, el fragmento se muestra debajo del título. */
  q?: string;
  /** Debajo del título (la sugerencia de proyecto, en "Sin proyecto"). */
  renderTitleExtra?: (row: DocsRowModel) => React.ReactNode;
  /** Última columna en "Sin proyecto". */
  renderAction?: (row: DocsRowModel) => React.ReactNode;
  /** Touching the project of a row adds its label (DOC-04). */
  onProject?: (id: number, label: string) => void;
  /** Touching a topic of a row adds its label (DOC-04). */
  onTopic?: (topic: string) => void;
}

const FileIcon = () => (
  <span className={styles.icon} aria-hidden="true">
    <Icon name="document" size={16} />
  </span>
);

/** «Visibilidad» of the design: «Visible para el cliente» in green, the rest muted. */
function VisibilityCell({ visibility }: { readonly visibility?: DocsRowModel['visibility'] }) {
  const value = visibility ?? 'internal';
  return (
    <span className={value === 'public' ? styles.visPublic : styles.visOther}>
      {visibilityLabel(value)}
    </span>
  );
}

interface DocumentTitleCellProps {
  readonly row: DocsRowModel;
  readonly ctx: RowContext;
}

export function DocumentTitleCell({ row, ctx }: DocumentTitleCellProps) {
  const locked = isLockActive(row.lock, ctx.now, null);
  return (
    <span className={styles.cell}>
      <span className={styles.titleLine}>
        <FileIcon />
        <span className={styles.stack}>
          <span className={styles.titleRow}>
            <Link href={`/docs/${row.id}`} className={styles.link}>
              {row.title}
            </Link>
            {ctx.layout !== 'default' && <VisibilityPill visibility={row.visibility} />}
            {locked && row.lock && (
              <>
                <span aria-hidden="true">
                  <Badge variant="outline" family="neutral" label="En edición" />
                </span>
                <span className={styles.srOnly}>{lockRowLabel(row.lock, ctx.currentUserSub)}</span>
              </>
            )}
          </span>
          {ctx.layout === 'default' && (
            // The listing's topics, or «Sin tema»; touching one adds its label (DOC-04).
            <TopicPills topics={row.topics} emptyLabel="Sin tema" onSelect={ctx.onTopic} />
          )}
          {ctx.layout === 'sinProyecto' && <TopicPills topics={row.topics} />}
          {row.snippet && ctx.q && <SearchSnippet snippet={row.snippet} q={ctx.q} />}
          {ctx.renderTitleExtra?.(row)}
        </span>
      </span>
    </span>
  );
}

export function toDocumentRow(row: DocsRowModel, ctx: RowContext): TableRow {
  const base: TableRow = {
    title: <DocumentTitleCell row={row} ctx={ctx} />,
    updatedAt: <span className={styles.mono}>{formatDay(row.updatedAt)}</span>,
  };
  const labelProps = {
    clientRefs: row.clientRefs,
    projectRefs: row.projectRefs,
    clients: row.clients,
    projects: row.projects,
  };
  const by = editorLabel({
    name: row.updatedByName,
    sub: row.updatedBy,
    currentUserSub: ctx.currentUserSub,
  });

  switch (ctx.layout) {
    case 'sinProyecto':
      return {
        ...base,
        client: <ClientProjectLabel {...labelProps} show="client" />,
        action: <span className={styles.action}>{ctx.renderAction?.(row)}</span>,
      };
    case 'temas':
      return {
        ...base,
        topics: <TopicPills topics={row.topics} emptyLabel="Sin tema" onSelect={ctx.onTopic} />,
        by,
      };
    default:
      return {
        ...base,
        clientProject: (
          <ClientProjectLabel
            {...labelProps}
            onProject={ctx.onProject}
            projectClassName={styles.projectFilter}
          />
        ),
        visibility: <VisibilityCell visibility={row.visibility} />,
        by,
      };
  }
}
