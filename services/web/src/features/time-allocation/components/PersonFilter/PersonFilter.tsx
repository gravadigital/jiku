'use client';

import React, { useState } from 'react';
import workKitStyles from '@/features/requirements/components/WorkKit/WorkKit.module.scss';
import { Icon } from '@/shared/components/ui/Icon';
import { PopOption } from '@/shared/components/ui/Pop';
import { cn } from '@/shared/utils/cn';
import styles from './PersonFilter.module.scss';

export interface PersonOption {
  readonly id: number;
  readonly name: string;
}

/**
 * «Persona» of the panel «Filtros» of «Asignación» (ASG-12): a combo with search where several
 * people are chosen; the grid shows only their columns.
 */
export function PersonFilter({
  persons,
  selected,
  onChange,
}: {
  readonly persons: readonly PersonOption[];
  readonly selected: readonly number[];
  readonly onChange: (selected: number[]) => void;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = persons.filter((person) => person.name.toLowerCase().includes(needle));

  const toggle = (id: number) =>
    onChange(
      selected.includes(id) ? selected.filter((current) => current !== id) : [...selected, id]
    );

  return (
    <div className={workKitStyles.filterGroup} role="group" aria-label="Persona">
      <span className={workKitStyles.filterGroupLabel}>Persona</span>
      <label className={cn(workKitStyles.sbox, styles.search)}>
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label="Buscar persona"
          placeholder="Buscar persona"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className={workKitStyles.sboxInput}
        />
      </label>
      <div className={styles.list} role="menu" aria-label="Personas">
        {shown.length === 0 ? (
          <span className={workKitStyles.popEmpty}>Sin resultados</span>
        ) : (
          shown.map((person) => (
            <PopOption
              key={person.id}
              kind="checkbox"
              label={person.name}
              selected={selected.includes(person.id)}
              onSelect={() => toggle(person.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
