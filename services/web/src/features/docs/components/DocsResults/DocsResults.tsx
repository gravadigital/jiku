'use client';

import React from 'react';
import { ListFooter } from '@/features/requirements/components/WorkKit';
import { useCurrentUser } from '@/hooks/use-current-user';
import { Card, EmptyState, Loader, Table } from '@/shared/components/ui';
import { DOCS_PAGE_SIZES, type DocsOrder } from '../../utils/docsSearchParams';
import { DocsNotice } from '../DocsNotice';
import { toDocumentRow, type DocsRowModel, type RowLayout } from '../DocumentRow';
import styles from './DocsResults.module.scss';
import { pageOfTextResults } from './textResults';
import type { TableColumn } from '@/shared/components/ui/Table';

const LOADING_MESSAGE = 'Cargando documentación…';
const LIST_ERROR = 'No se pudo cargar la documentación. Actualizá la página.';
const SEARCH_ERROR = 'No se pudo buscar. Intentá de nuevo.';
const EMPTY_ALL = 'Todavía no hay documentos. Creá el primero con «Nuevo documento».';
const EMPTY_FILTERED = 'Ningún documento coincide';

interface DocsResultsProps {
  readonly mode: 'listado' | 'texto';
  readonly layout: RowLayout;
  /** With no filter at all the empty list invites to create the first document (DOC-04). */
  readonly unfiltered?: boolean;
  /**
   * Listado: ya es la página visible. Texto: todos los resultados (hasta 50); el orden y la
   * página de 20 se aplican acá, en memoria.
   */
  readonly items?: readonly DocsRowModel[];
  /** Total de un listado (`page.total`). */
  readonly total?: number;
  readonly orden: DocsOrder;
  readonly pagina: number;
  /** Rows per page: 10, 25 or 50 (LIS-09). */
  readonly porPagina: number;
  readonly onPageChange: (page: number) => void;
  readonly onPageSizeChange: (size: number) => void;
  /** «Limpiar filtros y búsqueda» of an empty listing with filters (LIS-08). */
  readonly onClearAll?: () => void;
  readonly onProject?: (id: number, label: string) => void;
  readonly onTopic?: (topic: string) => void;
  readonly isLoading: boolean;
  readonly error?: unknown;
  readonly q: string;
  readonly renderTitleExtra?: (row: DocsRowModel) => React.ReactNode;
  readonly renderAction?: (row: DocsRowModel) => React.ReactNode;
}

const columnsFor = (layout: RowLayout, firstLabel: string): TableColumn[] => {
  switch (layout) {
    case 'sinProyecto':
      return [
        { key: 'title', label: firstLabel, primary: true },
        { key: 'client', label: 'Cliente' },
        { key: 'updatedAt', label: 'Actualizado', width: '110px' },
        { key: 'action', label: 'Acción' },
      ];
    case 'temas':
      return [
        { key: 'title', label: firstLabel, primary: true },
        { key: 'topics', label: 'Temas' },
        { key: 'updatedAt', label: 'Actualizado', width: '110px' },
        { key: 'by', label: 'Editado por', width: '140px' },
      ];
    default:
      // The columns of the design's «Documentación» table.
      return [
        { key: 'title', label: firstLabel, primary: true },
        { key: 'clientProject', label: 'Cliente · proyecto', width: '280px' },
        { key: 'visibility', label: 'Visibilidad', width: '150px' },
        { key: 'updatedAt', label: 'Actualizado', width: '110px' },
        { key: 'by', label: 'Editado por', width: '140px' },
      ];
  }
};

export function DocsResults({
  mode,
  layout,
  unfiltered = false,
  items = [],
  total,
  orden,
  pagina,
  porPagina,
  onPageChange,
  onPageSizeChange,
  onClearAll,
  onProject,
  onTopic,
  isLoading,
  error,
  q,
  renderTitleExtra,
  renderAction,
}: DocsResultsProps) {
  const currentUser = useCurrentUser();
  const ctx = {
    layout,
    currentUserSub: currentUser?.zitadelId ?? null,
    // Una sola vez por render: todas las filas se comparan con el mismo instante.
    now: new Date(),
    q: mode === 'texto' ? q : undefined,
    renderTitleExtra,
    renderAction,
    onProject,
    onTopic,
  };
  const toRows = (rows: readonly DocsRowModel[]) => rows.map((row) => toDocumentRow(row, ctx));

  const renderBody = (): { body: React.ReactNode; live: string; footer?: React.ReactNode } => {
    if (error) {
      return {
        body: (
          <DocsNotice intent="error">{mode === 'texto' ? SEARCH_ERROR : LIST_ERROR}</DocsNotice>
        ),
        live: '',
      };
    }
    if (isLoading) {
      return { body: <Loader variant="block" label={LOADING_MESSAGE} />, live: '' };
    }

    const isText = mode === 'texto';
    const visible = isText ? pageOfTextResults(items, orden, pagina, porPagina) : items;
    const count = isText ? items.length : (total ?? items.length);

    if (visible.length === 0) {
      return {
        body: (
          <EmptyState
            variant={unfiltered ? 'list' : 'filtered'}
            message={unfiltered ? EMPTY_ALL : EMPTY_FILTERED}
            exit={
              !unfiltered && onClearAll
                ? { label: 'Limpiar filtros y búsqueda', onClick: onClearAll }
                : undefined
            }
          />
        ),
        live: 'Sin resultados',
      };
    }

    const totalLabel = isText && items.length >= 50 ? '50+' : String(count);
    return {
      body: (
        <Table
          variant="light"
          columns={columnsFor(layout, `Documento · ${visible.length} de ${totalLabel}`)}
          rows={toRows(visible)}
          ariaLabel="Documentos"
        />
      ),
      live: `${count} documentos`,
      footer: (
        <ListFooter
          total={count}
          page={pagina}
          limit={porPagina}
          noun="documentos"
          pageSizeOptions={DOCS_PAGE_SIZES}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      ),
    };
  };

  const { body, live, footer } = renderBody();

  // `.card.flush` of the design: the table runs to the card's edges.
  return (
    <Card variant="panel" padding="flush">
      <div className={styles.content}>
        <p className={styles.srOnly} aria-live="polite">
          {live}
        </p>
        {body}
        {footer}
      </div>
    </Card>
  );
}
