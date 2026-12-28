'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useModule } from '@/features/docs';
import { Badge } from '@/shared/components/ui/Badge';
import { Icon } from '@/shared/components/ui/Icon';
import { Pop } from '@/shared/components/ui/Pop';
import { cn } from '@/shared/utils/cn';
import { useGlobalSearch } from '../../hooks/useGlobalSearch';
import { MAX_SEARCH_LENGTH, MIN_SEARCH_LENGTH } from '../../types/search.types';
import { documentGroup, recordGroups, type SearchRow, type SearchRowGroup } from '../../utils/searchRows';
import styles from './GlobalSearch.module.scss';

/** How long the text rests before it is searched: typing does not send a request per key. */
export const SEARCH_DEBOUNCE_MS = 250;

export const PLACEHOLDER_WITH_DOCUMENTS = 'Buscar proyectos, requisitos, tareas, actores o documentos';
export const PLACEHOLDER_WITHOUT_DOCUMENTS = 'Buscar proyectos, requisitos, tareas o actores';
export const TOO_SHORT = 'Escribí al menos 2 caracteres para buscar';
export const MORE_RESULTS = 'Hay más resultados: escribí más para afinar la búsqueda';
export const SEARCH_FAILED = 'No pudimos buscar. Probá de nuevo.';
export const DOCUMENTS_UNAVAILABLE = 'La documentación no está disponible en este momento.';
export const SEARCHING = 'Buscando…';
export const nothingFound = (text: string) => `No encontramos nada para «${text}».`;

const noSubscription = () => () => {};

/** Whether the browser runs on macOS: its shortcut is ⌘K, Ctrl K elsewhere (BSQ-01). */
export function isMacPlatform(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  return /mac|iphone|ipad/i.test(platform);
}

/** `false` on the server and while hydrating; the platform of the browser after. */
const useIsMac = () => useSyncExternalStore(noSubscription, isMacPlatform, () => false);

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * The global search of the manager's topbar (requirement 787, block BSQ): the field with its
 * shortcut, and under it the panel of results grouped in Proyectos, Requisitos, Tareas, Actores and
 * Documentos, navigable with the keyboard and the mouse.
 */
export function GlobalSearch() {
  const router = useRouter();
  const isMac = useIsMac();
  const docs = useModule('docs');
  const withDocuments = docs.status !== 'not_installed';

  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const optionId = (key: string) => `${panelId}-${key}`;

  const term = text.trim();
  const searched = useDebounced(term, SEARCH_DEBOUNCE_MS);
  const settled = term === searched && term.length >= MIN_SEARCH_LENGTH;
  const { records, documents } = useGlobalSearch(settled ? searched : '', withDocuments);

  // BSQ-01: the shortcut focuses the field from any screen, also from another text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const modifier = isMac ? event.metaKey : event.ctrlKey;
      if (!modifier || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
      setOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isMac]);

  const groups = useMemo<SearchRowGroup[]>(() => {
    if (!settled) return [];
    const list = records.data ? recordGroups(records.data) : [];
    const docsGroup = withDocuments && documents.data ? documentGroup(documents.data) : null;
    return docsGroup ? [...list, docsGroup] : list;
  }, [settled, records.data, documents.data, withDocuments]);
  const rows = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const active: SearchRow | undefined = rows.find((row) => row.key === activeKey) ?? rows[0];

  const close = useCallback(() => setOpen(false), []);

  const choose = (row: SearchRow) => {
    setOpen(false);
    setText('');
    setActiveKey(null);
    inputRef.current?.blur();
    router.push(row.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      // BSQ-09: Esc closes the panel and keeps the text.
      setOpen(false);
      return;
    }
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (rows.length === 0) return;
    const index = active ? rows.indexOf(active) : -1;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveKey(rows[(index + 1) % rows.length].key);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveKey(rows[(index - 1 + rows.length) % rows.length].key);
    } else if (event.key === 'Enter' && open && active) {
      event.preventDefault();
      choose(active);
    }
  };

  const recordsFailed = settled && records.isError;
  const documentsFailed = settled && withDocuments && documents.isError;
  const documentsDone = !withDocuments || documents.isSuccess;
  const nothing = settled && records.isSuccess && documentsDone && rows.length === 0;
  const pending =
    !settled || records.isPending || (withDocuments && documents.isPending);
  const waiting = term.length >= MIN_SEARCH_LENGTH && pending && rows.length === 0 && !recordsFailed;

  const placeholder = withDocuments ? PLACEHOLDER_WITH_DOCUMENTS : PLACEHOLDER_WITHOUT_DOCUMENTS;

  return (
    <div ref={fieldRef} className={styles.wrapper}>
      <div className={cn(styles.field, { [styles.focused]: open })} onClick={() => inputRef.current?.focus()}>
        <Icon name="search" size={16} className={styles.icon} />
        <input
          ref={inputRef}
          className={styles.input}
          type="text"
          role="combobox"
          aria-label={placeholder}
          aria-expanded={open}
          aria-controls={`${panelId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && active ? optionId(active.key) : undefined}
          placeholder={placeholder}
          maxLength={MAX_SEARCH_LENGTH}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActiveKey(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <span className={styles.kbd} aria-hidden="true">
          {isMac ? '⌘K' : 'Ctrl K'}
        </span>
      </div>

      <Pop open={open} onClose={close} anchorRef={fieldRef} align="end" className={styles.panel} role="dialog" ariaLabel="Búsqueda global">
        {term.length < MIN_SEARCH_LENGTH && <p className={styles.message}>{TOO_SHORT}</p>}
        {recordsFailed && (
          <p className={styles.message} role="alert">
            {SEARCH_FAILED}
          </p>
        )}
        <div id={`${panelId}-list`} role="listbox" aria-label="Resultados de la búsqueda" className={styles.list}>
          {groups.map((group) => (
            <div key={group.key} role="group" aria-labelledby={`${panelId}-${group.key}-h`} className={styles.group}>
              <span id={`${panelId}-${group.key}-h`} className={styles.groupHead}>
                {group.label}
              </span>
              {group.rows.map((row) => (
                <Link
                  key={row.key}
                  id={optionId(row.key)}
                  href={row.href}
                  role="option"
                  aria-selected={row.key === active?.key}
                  className={cn(styles.row, { [styles.active]: row.key === active?.key })}
                  onMouseMove={() => setActiveKey(row.key)}
                  onClick={(event) => {
                    // A click with a modifier opens the result the browser's way (a new tab).
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                    event.preventDefault();
                    choose(row);
                  }}
                >
                  {row.tag && <span className={styles.tag}>{row.tag}</span>}
                  <span className={styles.title}>{row.title}</span>
                  {row.context && <span className={styles.context}>{row.context}</span>}
                  {row.pill && <Badge variant="state" size="sm" family={row.pill.family} label={row.pill.label} />}
                </Link>
              ))}
              {group.hasMore && <p className={styles.more}>{MORE_RESULTS}</p>}
            </div>
          ))}
        </div>
        {documentsFailed && (
          <div role="group" aria-labelledby={`${panelId}-documents-error-h`} className={styles.group}>
            <span id={`${panelId}-documents-error-h`} className={styles.groupHead}>
              Documentos
            </span>
            <p className={styles.message}>{DOCUMENTS_UNAVAILABLE}</p>
          </div>
        )}
        {nothing && <p className={styles.message}>{nothingFound(term)}</p>}
        {waiting && (
          <p className={styles.message} role="status">
            {SEARCHING}
          </p>
        )}
      </Pop>
    </div>
  );
}
