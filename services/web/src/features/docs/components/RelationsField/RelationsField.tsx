'use client';

import React, { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MIN_SEARCH_LENGTH } from '@/features/search/types/search.types';
import topicStyles from '../TopicsInput/TopicsInput.module.scss';
import styles from './RelationsField.module.scss';
import type { GlobalSearchResponse } from '@/features/search/types/search.types';

const DEBOUNCE_MS = 200;

export type RelationKind = 'clients' | 'projects' | 'requirements' | 'tasks';

export type Relations = Record<RelationKind, number[]>;

/** The names of the related records, by kind and id (from the document's refs and the search). */
export type RelationNames = Partial<Record<RelationKind, Record<number, string | null>>>;

interface Option {
  readonly kind: RelationKind;
  readonly id: number;
  readonly name: string;
  /** Of a project: its actor, which is related with it (as «Proyecto» did before). */
  readonly clientId?: number | null;
  readonly clientName?: string | null;
}

const KIND_LABEL: Record<RelationKind, string> = {
  clients: 'Cliente',
  projects: 'Proyecto',
  requirements: 'Requisito',
  tasks: 'Tarea',
};

const ORDER: RelationKind[] = ['clients', 'projects', 'requirements', 'tasks'];

/** «Proyecto EXO - Videoconferencia», «Requisito #54», «Cliente EXO» (`documento-editar.html`). */
export function chipLabel(kind: RelationKind, id: number, name: string | null | undefined): string {
  if (kind === 'requirements' || kind === 'tasks') return `${KIND_LABEL[kind]} #${id}`;
  return `${KIND_LABEL[kind]} ${name?.trim() ? name : `#${id}`}`;
}

/** What the person reads in each option: «Requisito #54 · Salida a producción». */
function optionLabel(option: Option): string {
  if (option.kind === 'requirements' || option.kind === 'tasks') {
    return `${KIND_LABEL[option.kind]} #${option.id} · ${option.name}`;
  }
  return `${KIND_LABEL[option.kind]} ${option.name}`;
}

function optionsOf(data: GlobalSearchResponse | undefined): Option[] {
  if (!data) return [];
  return [
    ...data.clients.items.map((c) => ({ kind: 'clients' as const, id: c.id, name: c.name })),
    ...data.projects.items.map((p) => ({
      kind: 'projects' as const,
      id: p.id,
      name: p.name ?? p.code ?? `#${p.id}`,
      clientId: p.client?.id ?? null,
      clientName: p.client?.name ?? null,
    })),
    ...data.requirements.items.map((r) => ({ kind: 'requirements' as const, id: r.id, name: r.title })),
    ...data.tasks.items.map((t) => ({ kind: 'tasks' as const, id: t.id, name: t.title })),
  ];
}

async function search(text: string, signal: AbortSignal): Promise<GlobalSearchResponse> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`/api/search answered ${response.status}`);
  return (await response.json()) as GlobalSearchResponse;
}

interface RelationsFieldProps {
  readonly value: Relations;
  readonly names: RelationNames;
  readonly onChange: (next: Relations, names: RelationNames) => void;
  readonly disabled?: boolean;
}

/**
 * «Vinculado a» of the editor (DOC-27): the actors, projects, requirements and tasks of the document
 * as chips that are removed with their «×», and a field that finds more with the global search
 * (requirements and tasks by number or title, BSQ-04, BSQ-05). Choosing a project also relates its
 * actor, as «Proyecto» did. The module adds the actor of a project anyway (DOC-12).
 */
export function RelationsField({ value, names, onChange, disabled = false }: RelationsFieldProps) {
  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listboxId = `${baseId}-listbox`;
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const enabled = !disabled && debounced.length >= MIN_SEARCH_LENGTH;
  const query = useQuery({
    queryKey: ['docs-relations-search', debounced],
    queryFn: ({ signal }) => search(debounced, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  const options = optionsOf(query.data).filter((o) => !value[o.kind].includes(o.id));
  const isOpen = open && enabled;
  const optionId = (index: number) => `${listboxId}-opt-${index}`;
  const active = activeIndex >= 0 ? options[activeIndex] : undefined;

  const withName = (current: RelationNames, kind: RelationKind, id: number, name: string | null) => ({
    ...current,
    [kind]: { ...(current[kind] ?? {}), [id]: name },
  });

  const add = (option: Option) => {
    let next: Relations = { ...value, [option.kind]: [...value[option.kind], option.id] };
    let nextNames = withName(names, option.kind, option.id, option.name);
    if (option.kind === 'projects' && option.clientId && !next.clients.includes(option.clientId)) {
      next = { ...next, clients: [...next.clients, option.clientId] };
      nextNames = withName(nextNames, 'clients', option.clientId, option.clientName ?? null);
    }
    onChange(next, nextNames);
    setText('');
    setDebounced('');
    setActiveIndex(-1);
  };

  const remove = (kind: RelationKind, id: number) =>
    onChange({ ...value, [kind]: value[kind].filter((x) => x !== id) }, names);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!isOpen || options.length === 0) return;
        event.preventDefault();
        const last = options.length - 1;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((current) => {
          const next = current + step;
          if (next > last) return 0;
          return next < 0 ? last : next;
        });
        return;
      }
      case 'Enter':
        event.preventDefault();
        event.stopPropagation();
        if (isOpen && active) add(active);
        return;
      case 'Escape':
        if (isOpen) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        return;
      default:
    }
  };

  const chips = ORDER.flatMap((kind) =>
    value[kind].map((id) => ({ kind, id, label: chipLabel(kind, id, names[kind]?.[id]) }))
  );

  return (
    <div
      className={topicStyles.root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={inputId} className={topicStyles.label}>
        Vinculado a
      </label>
      <div className={`${topicStyles.field} ${styles.field}`}>
        <ul className={styles.chips} aria-label="Vínculos del documento">
          {chips.map((chip) => (
            <li key={`${chip.kind}-${chip.id}`} className={styles.chip}>
              <span>
                <span className={styles.kind}>{KIND_LABEL[chip.kind]}</span>{' '}
                {chip.label.slice(KIND_LABEL[chip.kind].length + 1)}
              </span>
              <button
                type="button"
                className={topicStyles.remove}
                aria-label={`Quitar ${chip.label}`}
                disabled={disabled}
                onClick={() => remove(chip.kind, chip.id)}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={isOpen && active ? optionId(activeIndex) : undefined}
          className={`${topicStyles.input} ${styles.input}`}
          placeholder="Cliente, proyecto, requisito o tarea"
          value={text}
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
        />
      </div>
      <ul
        id={listboxId}
        role="listbox"
        aria-label="Clientes, proyectos, requisitos y tareas"
        className={topicStyles.listbox}
        hidden={!isOpen || options.length === 0}
      >
        {isOpen &&
          options.map((option, index) => (
            <li
              key={`${option.kind}-${option.id}`}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? topicStyles.optionActive : topicStyles.option}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => add(option)}
            >
              <span>{optionLabel(option)}</span>
            </li>
          ))}
      </ul>
      {isOpen && query.isSuccess && options.length === 0 && (
        <p className={topicStyles.hint}>{`No encontramos nada para «${debounced}».`}</p>
      )}
      {isOpen && query.isError && (
        <p className={topicStyles.hint}>No se pudo buscar. Probá de nuevo.</p>
      )}
    </div>
  );
}
