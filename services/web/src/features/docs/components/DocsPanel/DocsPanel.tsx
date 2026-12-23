'use client';

import React, { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Icon, IconButton, Loader } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { useDocsCard } from '../../hooks/useDocsCard';
import { useLinkDocument, type LinkTarget } from '../../hooks/useLinkDocument';
import { useModule } from '../../hooks/useModules';
import { cardFilters, cardInitial, countLabel, seeAllHref } from '../../utils/docsCard';
import { DOCS_UNAVAILABLE_MESSAGE } from '../../utils/docsErrors';
import { DocsNotice } from '../DocsNotice';
import { DocumentRowCompact } from '../DocumentRowCompact';
import { LinkDocumentDialog } from '../LinkDocumentDialog';
import { NewDocumentDialog } from '../NewDocumentDialog';
import styles from './DocsPanel.module.scss';
import type { DocsCardContext, DocsScope } from '../../utils/docsCard';

export type { DocsCardContext, DocsScope };

interface DocsPanelProps {
  readonly scope: DocsScope;
  /** Relaciones de la ficha que el "+" precarga y la card no deduce del `scope`. */
  readonly context?: DocsCardContext;
}

// The project's card is «Documentación» with its count (`proyectos-detalle.html`); the requirement's
// and the task's is «Documentos», with no count (`requisitos-detalle.html`, `tareas-detalle.html`).
const PROJECT_TITLE = 'Documentación';
const ENTITY_TITLE = 'Documentos';
const LIST_LABEL = 'Documentos vinculados';

function targetOf(scope: DocsScope): string {
  if ('projectId' in scope) return 'proyecto';
  if ('requirementId' in scope) return 'requisito';
  return 'tarea';
}

function emptyMessage(scope: DocsScope): string {
  const target = 'taskId' in scope ? 'esta tarea' : `este ${targetOf(scope)}`;
  return `No hay documentos vinculados a ${target}.`;
}

function linkTargetOf(scope: DocsScope): LinkTarget {
  if ('projectId' in scope) return { kind: 'projects', id: scope.projectId };
  if ('requirementId' in scope) return { kind: 'requirements', id: scope.requirementId };
  return { kind: 'tasks', id: scope.taskId };
}

function thisTarget(scope: DocsScope): string {
  return 'taskId' in scope ? 'esta tarea' : `este ${targetOf(scope)}`;
}

function newDocumentLabel(scope: DocsScope): string {
  const target = 'taskId' in scope ? 'esta tarea' : `este ${targetOf(scope)}`;
  return `Nuevo documento en ${target}`;
}

export function DocsPanel({ scope, context }: DocsPanelProps) {
  const { status } = useModule('docs');
  const installed = status !== 'not_installed';
  const available = status === 'available';
  const [open, setOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const headingId = useId();
  const linkDocument = useLinkDocument(linkTargetOf(scope));

  const { data, isLoading, isError } = useDocsCard({
    filters: cardFilters(scope),
    enabled: available,
  });

  // Los montajes pasan objetos literales: se memoiza por primitivos para que el `initial` del
  // diálogo no cambie de referencia en cada render.
  const scopeId =
    'projectId' in scope
      ? scope.projectId
      : 'requirementId' in scope
        ? scope.requirementId
        : scope.taskId;
  const scopeKind = targetOf(scope);
  const { clientId, projectId, title } = context ?? {};
  const initial = useMemo(
    () => cardInitial(scope, { clientId, projectId, title }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `scope` se resume en scopeKind + scopeId
    [scopeKind, scopeId, clientId, projectId, title]
  );

  if (!installed) return null;

  const isProject = 'projectId' in scope;
  const failed = !available || isError;
  const items = data?.items ?? [];
  const count = isProject && !failed && data ? countLabel(data.page) : null;

  const renderBody = () => {
    if (failed)
      return (
        <div className={styles.pad}>
          <DocsNotice intent="warning">{DOCS_UNAVAILABLE_MESSAGE}</DocsNotice>
        </div>
      );
    if (isLoading)
      return (
        <div className={styles.pad}>
          <Loader variant="inline" />
        </div>
      );
    // The design's empty section: one plain muted line (`.caption`), no box.
    if (items.length === 0)
      return (
        <div className={styles.pad}>
          <p className={styles.empty}>{emptyMessage(scope)}</p>
        </div>
      );
    return (
      <ul className={styles.list} aria-label={LIST_LABEL}>
        {items.map((doc) => (
          <DocumentRowCompact key={doc.id} doc={doc} showIndirect={isProject} titleOnly={!isProject} />
        ))}
      </ul>
    );
  };

  return (
    <>
      {/* The project's card is a flush `.card`, its `.sect-h` and the `.doc-row` list; the
          requirement's and the task's is a `.card` of 20px with a `.sect`, no divider. */}
      <section
        className={cn(styles.card, { [styles.entity]: !isProject })}
        aria-labelledby={headingId}
      >
        <div className={styles.head}>
          <h2 id={headingId} className={styles.cardTitle}>
            {isProject ? PROJECT_TITLE : ENTITY_TITLE}
            {count !== null && <span className={styles.count}>{count}</span>}
          </h2>
          <div className={styles.actions}>
            <Button
              variant="ghost"
              size="sm"
              disabled={failed}
              loading={linkDocument.pending}
              onClick={() => {
                linkDocument.clearNotice();
                setLinking(true);
              }}
            >
              Vincular
            </Button>
            <IconButton
              icon="plus"
              tone="bare"
              label={newDocumentLabel(scope)}
              disabled={failed}
              onClick={() => setOpen(true)}
            />
            {!failed && items.length > 0 && (
              <Link href={seeAllHref(scope)} className={styles.seeAll}>
                Ver todos
                <Icon name="chevronRight" size={14} />
              </Link>
            )}
          </div>
        </div>
        {linkDocument.notice && (
          <div className={styles.pad}>
            <DocsNotice intent="error">{linkDocument.notice}</DocsNotice>
          </div>
        )}
        <div className={styles.body}>{renderBody()}</div>
      </section>
      {available && (
        <NewDocumentDialog open={open} initial={initial} onClose={() => setOpen(false)} />
      )}
      {available && (
        <LinkDocumentDialog
          open={linking}
          targetLabel={thisTarget(scope)}
          onClose={() => setLinking(false)}
          onChoose={(choice) => {
            setLinking(false);
            linkDocument.link(choice);
          }}
        />
      )}
    </>
  );
}
