'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Input, Pop, PopOption } from '@/shared/components/ui';
import { useObjectives } from '../../hooks/useObjectives';
import styles from './NewTaskForm.module.scss';
import type { Objective } from '../../types/objective.types';

/** TAR-38: the most tasks the search shows. */
export const CLONE_SEARCH_LIMIT = 10;
const SEARCH_DELAY_MS = 250;

/** The text typed, once the person stops typing for a moment. */
function useSettled(value: string, delay = SEARCH_DELAY_MS): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * «Clonar otra tarea» of «Nueva tarea» (requirement 793, TAR-38, DEC-55): a search of tasks by text in their
 * title, of any state and project, with up to 10 results showing ID, title and project. Choosing
 * one hands its id to `onPick`; the form is filled from its detail.
 */
export function CloneTaskPicker({
  onPick,
  disabled = false,
}: {
  readonly onPick: (taskId: number) => void;
  readonly disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const anchorRef = useRef<HTMLSpanElement>(null);
  const search = useSettled(text.trim());
  const close = useCallback(() => setOpen(false), []);
  const { data: tasks = [], isFetching } = useObjectives({
    enabled: open && search.length > 0,
    filters: { search, limit: CLONE_SEARCH_LIMIT },
  });
  const results: Objective[] = search.length > 0 ? tasks.slice(0, CLONE_SEARCH_LIMIT) : [];

  return (
    <span className={styles.cloneAnchor}>
      <span ref={anchorRef} className={styles.cloneTrigger}>
        <Button
          variant="tertiary"
          iconName="copy"
          onClick={() => setOpen((was) => !was)}
          disabled={disabled}
        >
          Clonar otra tarea
        </Button>
      </span>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        align="end"
        width={420}
        role="dialog"
        ariaLabel="Clonar otra tarea"
      >
        <div className={styles.cloneSearch}>
          <Input
            variant="search"
            label="Buscar tarea"
            hideLabel
            value={text}
            onChange={setText}
            placeholder="Buscar tarea por título…"
          />
        </div>
        {search.length === 0 ? (
          <p className={styles.cloneHint}>Escribí parte del título de la tarea a copiar.</p>
        ) : results.length === 0 ? (
          <p className={styles.cloneHint}>
            {isFetching ? 'Buscando…' : 'No hay tareas con ese título.'}
          </p>
        ) : (
          <div className={styles.cloneList} role="menu" aria-label="Tareas encontradas">
            {results.map((task) => (
              <PopOption
                key={task.id}
                kind="action"
                onSelect={() => {
                  close();
                  setText('');
                  onPick(Number(task.id));
                }}
                label={
                  <span className={styles.cloneOption}>
                    <span className={styles.cloneId}>{`#${task.id}`}</span>
                    <span className={styles.cloneTitle}>{task.title}</span>
                    <span className={styles.cloneProject}>{task.project?.name ?? ''}</span>
                  </span>
                }
              />
            ))}
          </div>
        )}
      </Pop>
    </span>
  );
}
