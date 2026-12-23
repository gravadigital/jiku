'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IconButton, Input, Loader } from '@/shared/components/ui';
import { searchDocuments } from '../../services/docsApi';
import { unwrap } from '../../utils/docsResult';
import dialogStyles from '../NewDocumentDialog/NewDocumentDialog.module.scss';
import styles from './LinkDocumentDialog.module.scss';
import type { LinkChoice } from '../../hooks/useLinkDocument';
import type { DocsSearchHit } from '../../types/docs.types';

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 250;
const LIMIT = 20;

interface LinkDocumentDialogProps {
  readonly open: boolean;
  /** «este requisito», «esta tarea»: what the document is linked to. */
  readonly targetLabel: string;
  readonly onChoose: (choice: LinkChoice) => void;
  readonly onClose: () => void;
}

/** One row per document: the search answers one hit per section that matches. */
const documentsOf = (hits: readonly DocsSearchHit[]): DocsSearchHit[] => {
  const seen = new Set<string>();
  return hits.filter((hit) => (seen.has(hit.documentId) ? false : (seen.add(hit.documentId), true)));
};

/**
 * «Vincular» (DOC-28): finds a document by its text with the module's search and hands the chosen
 * one, with the version the search saw, to the card, which links it without opening the editor.
 */
export function LinkDocumentDialog({ open, targetLabel, onChoose, onClose }: LinkDocumentDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousActiveElementRef = useRef<Element | null>(null);
  const titleId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      previousActiveElementRef.current = document.activeElement;
      setText('');
      setQuery('');
      dialog.showModal();
      dialog.querySelector<HTMLInputElement>('input')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      const previous = previousActiveElementRef.current;
      if (previous instanceof HTMLElement) previous.focus();
    }
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const enabled = open && query.length >= MIN_LENGTH;
  const search = useQuery({
    queryKey: ['docs', 'search', 'link', query],
    queryFn: async () => unwrap(await searchDocuments({ q: query, limit: LIMIT })),
    enabled,
    retry: false,
  });
  const documents = documentsOf(search.data?.items ?? []);

  const renderResults = () => {
    if (!enabled) return <p className={styles.hint}>Escribí al menos 2 letras para buscar.</p>;
    if (search.isLoading) return <Loader variant="inline" label="Buscando…" />;
    if (search.isError) return <p className={styles.hint}>No se pudo buscar. Intentá de nuevo.</p>;
    if (documents.length === 0)
      return <p className={styles.hint}>{`No encontramos documentos para «${query}».`}</p>;
    return (
      <ul className={styles.results} aria-label="Documentos encontrados">
        {documents.map((hit) => (
          <li key={hit.documentId}>
            <button
              type="button"
              className={styles.result}
              onClick={() => onChoose({ documentId: hit.documentId, version: hit.version })}
            >
              <span className={styles.resultTitle}>{hit.title}</span>
              {hit.snippet && <span className={styles.snippet}>{hit.snippet}</span>}
            </button>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className={`${dialogStyles.dialog} ${styles.dialog}`}
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={dialogStyles.frame}>
        <div className={dialogStyles.head}>
          <div className={dialogStyles.headText}>
            <h2 id={titleId} className={dialogStyles.title}>
              Vincular documento
            </h2>
            <span className={dialogStyles.caption}>
              {`Elegí un documento para vincularlo a ${targetLabel}.`}
            </span>
          </div>
          <IconButton icon="close" label="Cerrar" tone="bare" onClick={onClose} />
        </div>
        <div className={dialogStyles.content}>
          <Input
            label="Buscar documento"
            placeholder="Título o texto del documento"
            value={text}
            onChange={setText}
          />
          <div className={styles.body} aria-live="polite">
            {open && renderResults()}
          </div>
        </div>
      </div>
    </dialog>
  );
}
