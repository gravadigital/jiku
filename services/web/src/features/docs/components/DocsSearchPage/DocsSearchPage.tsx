'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ClearFilters, QuickFilterButton, useSlashShortcut } from '@/features/requirements/components/WorkKit';
import { PageCrumbs } from '@/shared/components/layout';
import { Button, ViewHeader } from '@/shared/components/ui';
import { useDocsList } from '../../hooks/useDocsList';
import { useDocsQuickFilters } from '../../hooks/useDocsQuickFilters';
import { useDocsTextSearch } from '../../hooks/useDocsTextSearch';
import { useModule } from '../../hooks/useModules';
import { DOCS_UNAVAILABLE_MESSAGE } from '../../utils/docsErrors';
import {
  addToken,
  applyDocsQuick,
  clearTokens,
  parseDocsSearch,
  removeTokenAt,
  serializeDocsSearch,
  setOrden,
  setPagina,
  setPorPagina,
  setPublico,
  toListFilters,
  toSearchQuery,
  tokenKey,
  viewOf,
  type DocsOrder,
  type DocsQuickId,
  type DocsSearchState,
  type DocsToken,
} from '../../utils/docsSearchParams';
import { AssignProjectAction, SuggestedProjectLine } from '../AssignProjectAction';
import { DocsNotice } from '../DocsNotice';
import { DocsResults } from '../DocsResults';
import { DocsSearchBar, useTokenLabel } from '../DocsSearchBar';
import { CheckToggle, SortMenu } from '../DocsSearchBar/BarControls';
import { toRowModel, type RowLayout } from '../DocumentRow';
import { NewDocumentDialog, type NewDocumentInitial } from '../NewDocumentDialog';
import styles from './DocsSearchPage.module.scss';

const SIN_PROYECTO_SUBTITLE =
  'Documentos que todavía no están vinculados a un proyecto. Asignarlos hace que aparezcan en los filtros y en el detalle de cada proyecto.';
// Opened from a project, requirement or task, the crumbs lead back to it (requirement 134: the
// design has no «Volver» button): «Proyectos / {proyecto} / Documentación».
const ORIGIN_CRUMBS = {
  proyecto: { label: 'Proyectos', href: '/projects' },
  requisito: { label: 'Requisitos', href: '/requirements' },
  tarea: { label: 'Tareas', href: '/objectives' },
} as const;

const ORDER_LABELS: Record<DocsOrder, string> = {
  recientes: 'Más recientes',
  az: 'A–Z',
  relevancia: 'Relevancia',
};

// Un token cualquiera sin consultas: `useTokenLabel` necesita un token aun sin origen.
const NO_ORIGIN_TOKEN: DocsToken = { kind: 'sinProyecto' };

// Relaciones del filtro vigente para el alta (REQ-021): el primer proyecto y cliente, y el
// requisito o la tarea de origen.
function newDocumentInitial(
  tokens: readonly DocsToken[],
  origin: { kind: string; id: number } | null,
  originName: string
): NewDocumentInitial | undefined {
  const initial: NewDocumentInitial = {};
  const project = tokens.find((t) => t.kind === 'proyecto');
  const client = tokens.find((t) => t.kind === 'cliente');
  if (project && 'id' in project) initial.projectId = project.id;
  if (client && 'id' in client) initial.clientId = client.id;
  if (origin?.kind === 'requisito')
    initial.requirement = { id: origin.id, title: originName || null };
  if (origin?.kind === 'tarea') initial.task = { id: origin.id, title: originName || null };
  return Object.keys(initial).length > 0 ? initial : undefined;
}

export function DocsSearchPage() {
  // LIS-01: `/` goes to the search.
  useSlashShortcut();
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = useMemo(
    () => parseDocsSearch(new URLSearchParams(searchParams.toString())),
    [searchParams]
  );
  const view = viewOf(state);

  const { status } = useModule('docs');
  const available = status === 'available';
  const unavailable = status === 'unavailable';

  const [knownLabels, setKnownLabels] = useState<Record<string, string>>({});
  const [dialogOpen, setDialogOpen] = useState(false);

  const write = (next: DocsSearchState) => {
    const qs = serializeDocsSearch(next);
    router.replace(`/docs${qs ? `?${qs}` : ''}`, { scroll: false });
  };

  const list = useDocsList({
    filters: toListFilters(state),
    pagina: state.pagina,
    enabled: available && view.mode === 'listado',
  });
  const text = useDocsTextSearch({
    query: toSearchQuery(state),
    enabled: available && view.mode === 'texto',
  });

  // La URL pide una página que no existe (recarga o link viejo): se corrige a la última.
  const lastListPage = view.mode === 'listado' ? list.lastAvailablePage : null;
  const textCount = view.mode === 'texto' ? text.data?.items.length : undefined;
  const lastTextPage =
    textCount === undefined ? null : Math.max(1, Math.ceil(textCount / state.porPagina));
  const lastPage = lastListPage ?? lastTextPage;
  useEffect(() => {
    if (lastPage !== null && lastPage < state.pagina) {
      const qs = serializeDocsSearch(setPagina(state, lastPage));
      router.replace(`/docs${qs ? `?${qs}` : ''}`, { scroll: false });
    }
  }, [lastPage, state, router]);

  const quick = useDocsQuickFilters(state, available);
  const chooseQuick = (id: DocsQuickId) => write(applyDocsQuick(state, id, quick.myProjectIds));
  // LIS-08: the text goes and «Todos» applies; if it was already applied without text, every
  // filter goes («Todos» has none: the same).
  const clearAll = () => write(applyDocsQuick(clearTokens(state), 'todos', quick.myProjectIds));

  const originToken = view.origin
    ? (state.tokens.find((t) => t.kind === view.origin?.kind) ?? NO_ORIGIN_TOKEN)
    : NO_ORIGIN_TOKEN;
  const originName = useTokenLabel(originToken, knownLabels);

  // Requirement 134: filtered from a project (or a requirement or task) the screen is still
  // «Documentación»; the filter token says the scope.
  const title = view.sinProyecto && !view.origin ? 'Sin proyecto' : 'Documentación';

  const firstClient = state.tokens.find((t) => t.kind === 'cliente');
  const clientIdForSuggestions = firstClient && 'id' in firstClient ? firstClient.id : undefined;

  const initial = newDocumentInitial(state.tokens, view.origin, originName);

  const orderOptions: DocsOrder[] =
    view.mode === 'texto' ? ['relevancia', 'recientes'] : ['recientes', 'az'];

  let layout: RowLayout = 'default';
  if (view.sinProyecto) layout = 'sinProyecto';
  else if (view.origin?.kind === 'proyecto' && view.mode !== 'texto') layout = 'temas';

  if (status === 'not_installed') return null;

  const results = (() => {
    if (view.mode === 'listado') {
      return {
        items: list.pageItems?.map(toRowModel),
        total: list.total,
        isLoading: list.isLoading,
        error: list.isError ? list.error : null,
      };
    }
    return {
      items: text.data?.items.map(toRowModel),
      isLoading: text.isLoading,
      error: text.isError ? text.error : null,
    };
  })();

  return (
    <div className={styles.page}>
      {view.origin && (
        <PageCrumbs
          crumbs={[
            ORIGIN_CRUMBS[view.origin.kind],
            { label: originName, href: view.origin.href },
            { label: 'Documentación' },
          ]}
        />
      )}
      <ViewHeader
        variant="list"
        title={title}
        subtitle={view.sinProyecto ? SIN_PROYECTO_SUBTITLE : undefined}
        actions={
          <Button
            variant="primary"
            iconName="plus"
            disabled={unavailable}
            onClick={() => setDialogOpen(true)}
          >
            Nuevo documento
          </Button>
        }
      />

      {/* `.bar` of the design: the search, «Solo visibles para el cliente» and the order. */}
      <div className={styles.barWrap}>
        <div className={styles.bar}>
          {!unavailable && (
            <QuickFilterButton
              options={quick.options}
              activeId={quick.active}
              onSelect={(id) => chooseQuick(id as DocsQuickId)}
            />
          )}
          <div className={styles.search}>
            <DocsSearchBar
              tokens={state.tokens}
              knownLabels={knownLabels}
              clientIdForSuggestions={clientIdForSuggestions}
              disabled={unavailable}
              onAdd={(token, label) => {
                setKnownLabels((prev) => ({ ...prev, [tokenKey(token)]: label }));
                write(addToken(state, token));
              }}
              onRemove={(index) => write(removeTokenAt(state, index))}
            />
          </div>
          <CheckToggle
            label="Solo visibles para el cliente"
            pressed={state.publico}
            disabled={unavailable}
            onToggle={() => write(setPublico(state, !state.publico))}
          />
          {!unavailable && (
            <SortMenu
              label="Ordenar por"
              options={orderOptions.map((value) => ({ value, label: ORDER_LABELS[value] }))}
              value={state.orden}
              onChange={(value) => write(setOrden(state, value as DocsOrder))}
            />
          )}
        </div>
        {!unavailable && state.tokens.length > 0 && (
          <div className={styles.clearLine}>
            <ClearFilters label="Limpiar filtros" onClick={() => write(clearTokens(state))} />
          </div>
        )}
        {/* The design's bar has no help line; «Sin proyecto» keeps how to reach its filters. */}
        {!unavailable && view.sinProyecto && (
          <p className={styles.help}>
            Escribí «sin» para encontrar Sin proyecto, Sin cliente o Sin tema · <kbd>⌫</kbd> quita
            el último filtro
          </p>
        )}
      </div>

      {unavailable ? (
        <DocsNotice intent="warning">{DOCS_UNAVAILABLE_MESSAGE}</DocsNotice>
      ) : (
        <DocsResults
          mode={view.mode}
          layout={layout}
          unfiltered={state.tokens.length === 0 && !state.publico}
          orden={state.orden}
          pagina={state.pagina}
          porPagina={state.porPagina}
          onPageChange={(page) => write(setPagina(state, page))}
          onPageSizeChange={(size) => write(setPorPagina(state, size))}
          onClearAll={clearAll}
          onProject={(id, label) => {
            setKnownLabels((prev) => ({ ...prev, [tokenKey({ kind: 'proyecto', id })]: label }));
            write(addToken(state, { kind: 'proyecto', id }));
          }}
          onTopic={(topic) => write(addToken(state, { kind: 'tema', value: topic }))}
          q={toSearchQuery(state).q}
          renderTitleExtra={
            layout === 'sinProyecto' ? (row) => <SuggestedProjectLine id={row.id} /> : undefined
          }
          renderAction={
            layout === 'sinProyecto'
              ? (row) => (
                  <AssignProjectAction
                    item={{ id: row.id, version: row.version, title: row.title }}
                  />
                )
              : undefined
          }
          {...results}
        />
      )}

      <NewDocumentDialog open={dialogOpen} initial={initial} onClose={() => setDialogOpen(false)} />
    </div>
  );
}
