'use client';

import React, { useMemo } from 'react';
import { useClients } from '@/features/clients';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Select } from '@/shared/components/ui';
import {
  chooseClient,
  chooseProject,
  projectClientId,
  type RelationValue,
} from '../../utils/relationFields';
import { ProjectPicker } from '../ProjectPicker';
import styles from './ClientProjectFields.module.scss';

interface ClientProjectFieldsProps {
  readonly value: RelationValue;
  readonly onChange: (next: RelationValue) => void;
  readonly disabled?: boolean;
  /** `row`: dos columnas 6/12 (alta). `stack`: uno debajo del otro (edición). */
  readonly layout?: 'row' | 'stack';
}

// Edita el principal (el primero de cada lista) y conserva el resto (REQ-021).
export function ClientProjectFields({
  value,
  onChange,
  disabled,
  layout = 'row',
}: ClientProjectFieldsProps) {
  const { data: clients } = useClients();
  const { data: projects } = useProjects();

  const projectClientOf = useMemo(() => {
    const map = new Map<number, number | null>();
    for (const p of projects ?? []) if (p.id !== undefined) map.set(p.id, projectClientId(p));
    return (id: number) => map.get(id) ?? null;
  }, [projects]);

  const clientOptions = useMemo(
    () => [
      { value: '', label: 'Sin cliente' },
      ...(clients ?? [])
        .filter((c) => c.id !== undefined)
        .sort((a, b) => a.name.localeCompare(b.name, 'es'))
        .map((c) => ({ value: String(c.id), label: c.name })),
    ],
    [clients]
  );

  const clientId = value.clients[0] ?? null;
  const projectId = value.projects[0] ?? null;
  const clientName =
    clientId === null ? null : (clients ?? []).find((c) => c.id === clientId)?.name;

  // One help line under both fields, as `documento-nuevo.html` draws it (requirement 792).
  const hint = clientName
    ? `Escribí para buscar. Solo los proyectos de ${clientName}.`
    : 'Escribí para buscar.';

  return (
    <div className={styles.fields}>
      <div className={layout === 'row' ? styles.row : styles.stack}>
        <div className={styles.cell}>
          <Select
            variant="single"
            searchable
            icon="search"
            label="Cliente"
            placeholder="Sin cliente"
            disabled={disabled}
            options={clientOptions}
            value={clientId === null ? '' : String(clientId)}
            onChange={(next) =>
              onChange(chooseClient(value, next === '' ? null : Number(next), projectClientOf))
            }
            onClear={() => onChange(chooseClient(value, null, projectClientOf))}
          />
        </div>
        <div className={styles.cell}>
          <ProjectPicker
            label="Proyecto"
            placeholder="Sin proyecto"
            emptyLabel="Sin proyecto"
            disabled={disabled}
            value={projectId}
            clientId={clientId ?? undefined}
            clearable
            onClear={() => onChange({ ...value, projects: value.projects.slice(1) })}
            onChange={(id, _name, projectClient) =>
              onChange(chooseProject(value, { id, clientId: projectClient }))
            }
          />
        </div>
      </div>
      <p className={styles.hint}>{hint}</p>
    </div>
  );
}
