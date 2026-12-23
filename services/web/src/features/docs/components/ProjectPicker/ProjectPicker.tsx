'use client';

import React, { useMemo } from 'react';
import { useClients } from '@/features/clients';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Select } from '@/shared/components/ui';
import { projectClientId } from '../../utils/relationFields';

interface ProjectPickerProps {
  /** Id del proyecto elegido; `null` si todavía no hay. */
  readonly value: number | null;
  readonly onChange: (id: number, name: string, clientId: number | null) => void;
  /** Con `emptyLabel`, elegir esa primera opción llama a `onClear`. */
  readonly emptyLabel?: string;
  readonly onClear?: () => void;
  /** With a project chosen, a «×» clears it (calls `onClear`), as `documento-nuevo.html` draws it. */
  readonly clearable?: boolean;
  /**
   * The picker of «Nuevo documento» (`documento-nuevo.html`, requirement 792): each project as its
   * name with its muted number, the active projects of whoever signed in first (PRY-19) and
   * `emptyLabel` at the end of the list.
   */
  readonly mineFirst?: boolean;
  /** Limita a los proyectos de ese cliente. */
  readonly clientId?: number;
  readonly label?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
}

/** Selector de proyecto (`Select` single searchable). Lo comparten la fila "Sin proyecto" y "Nuevo documento". */
export function ProjectPicker({
  value,
  onChange,
  clientId,
  emptyLabel,
  onClear,
  clearable = false,
  mineFirst = false,
  label = 'Proyecto',
  placeholder = 'Buscar proyecto…',
  disabled,
}: ProjectPickerProps) {
  const { data: projects } = useProjects();
  const { data: clients } = useClients();
  const mine = useProjects({ filters: { mine: 'true', state: 'activo' }, enabled: mineFirst });
  const mineIds = useMemo(
    () => new Set((mine.data ?? []).flatMap((p) => (p.id === undefined ? [] : [p.id]))),
    [mine.data]
  );

  const clientNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of clients ?? []) if (c.id !== undefined) map.set(c.id, c.name);
    return map;
  }, [clients]);

  const options = useMemo(
    () =>
      (projects ?? [])
        // El listado puede traer solo `clientId` (respaldo): no se lee `client.id` directo.
        .filter(
          (p) => p.id !== undefined && (clientId === undefined || projectClientId(p) === clientId)
        )
        .map((p) => {
          const projectClient = projectClientId(p);
          const clientName =
            p.client?.name ??
            (projectClient === null ? undefined : clientNameById.get(projectClient));
          return {
            value: String(p.id),
            name: p.name,
            clientId: projectClient,
            mine: mineFirst && mineIds.has(p.id as number),
            label: mineFirst || !clientName ? p.name : `${p.name} · ${clientName}`,
            suffix: mineFirst ? `#${p.id}` : undefined,
          };
        })
        .sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name, 'es')),
    [projects, clientNameById, clientId, mineFirst, mineIds]
  );
  const empty = emptyLabel ? [{ value: '', label: emptyLabel }] : [];
  const projectOptions = options.map(({ value: v, label: l, suffix }) => ({
    value: v,
    label: l,
    suffix,
  }));

  return (
    <Select
      variant="single"
      searchable
      icon="search"
      label={label}
      placeholder={placeholder}
      disabled={disabled}
      options={mineFirst ? [...projectOptions, ...empty] : [...empty, ...projectOptions]}
      value={value === null ? '' : String(value)}
      onClear={clearable ? onClear : undefined}
      onChange={(next) => {
        if (next === '') {
          onClear?.();
          return;
        }
        const chosen = options.find((o) => o.value === next);
        if (chosen) onChange(Number(chosen.value), chosen.name, chosen.clientId);
      }}
    />
  );
}
