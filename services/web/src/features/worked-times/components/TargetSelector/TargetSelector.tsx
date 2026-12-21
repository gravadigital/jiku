'use client';

import React, { useMemo } from 'react';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { Select, type SelectOption } from '@/shared/components/ui/Select';
import { usePersonObjectives } from '../../hooks/usePersonObjectives';
import { usePersonRequirements } from '../../hooks/usePersonRequirements';
import type { TargetSelection } from '../../types/worked-time.types';

interface TargetSelectorProps {
  readonly personId: number;
  readonly value: TargetSelection | null;
  readonly onSelect: (selection: TargetSelection | null) => void;
  /**
   * The destination of the load being edited (HOR-22), offered even when it is no longer among the
   * person's projects, requirements or tasks (a closed project, a task no longer assigned), so the
   * form opens with it chosen.
   */
  readonly current?: { readonly selection: TargetSelection; readonly label: string } | null;
}

type TargetOptionType = 'project' | 'requirement' | 'objective';

interface TargetOption extends SelectOption {
  readonly type: TargetOptionType;
  readonly projectId: number | null;
  readonly projectName?: string;
}

export function TargetSelector({ personId, value, onSelect, current = null }: TargetSelectorProps) {
  const { data: projects = [] } = useProjects({ filters: { state: 'activo,analisis' } });
  const { data: requirements = [] } = usePersonRequirements(personId);
  const { data: objectives = [] } = usePersonObjectives(personId);

  // El Select del DS no soporta grupos (GroupBase de react-select): la agrupación
  // Proyectos/Requisitos/Tareas se conserva como prefijo visible en el label de cada
  // opción, para no perder la señal de a qué tipo de destino pertenece cada una.
  const allOptions = useMemo<TargetOption[]>(() => {
    const projectOptions: TargetOption[] = projects.map((p) => ({
      value: `project-${p.id}`,
      label: `Proyectos — ${p.name} (${p.code})`,
      type: 'project',
      projectId: p.id ?? null,
      projectName: p.name,
    }));

    const requirementOptions: TargetOption[] = requirements.map((r) => ({
      value: `requirement-${r.id}`,
      label: r.projectName
        ? `Requisitos — ${r.title} — ${r.projectName}`
        : `Requisitos — ${r.title}`,
      type: 'requirement',
      projectId: r.projectId,
    }));

    const objectiveOptions: TargetOption[] = objectives.map((o) => ({
      value: `objective-${o.id}`,
      label: `Tareas — ${o.title} → ${o.projectName}`,
      type: 'objective',
      projectId: o.projectId,
    }));

    const options = [...projectOptions, ...requirementOptions, ...objectiveOptions];
    const currentKey = current ? selectionKey(current.selection) : '';
    if (current && currentKey && !options.some((o) => o.value === currentKey)) {
      const type = currentKey.slice(0, currentKey.indexOf('-')) as TargetOptionType;
      options.unshift({
        value: currentKey,
        label: current.label,
        type,
        projectId: current.selection.projectId,
        projectName: current.selection.projectName,
      });
    }
    return options;
  }, [projects, requirements, objectives, current]);

  const selectedValue = useMemo(() => (value ? selectionKey(value) : ''), [value]);

  const handleChange = (nextValue: string) => {
    const option = allOptions.find((o) => o.value === nextValue);
    if (!option) {
      onSelect(null);
      return;
    }

    if (option.type === 'project') {
      onSelect({
        projectId: option.projectId,
        projectName: option.projectName,
        requirementId: null,
        objectiveId: null,
      });
      return;
    }

    if (option.type === 'requirement') {
      const requirementId = Number(option.value.replace('requirement-', ''));
      onSelect({
        projectId: option.projectId,
        requirementId,
        objectiveId: null,
      });
      return;
    }

    const objectiveId = Number(option.value.replace('objective-', ''));
    onSelect({
      projectId: option.projectId,
      requirementId: null,
      objectiveId,
    });
  };

  return (
    <Select
      label="Proyecto / Requisito / Tarea"
      required
      options={allOptions}
      value={selectedValue}
      onChange={handleChange}
      placeholder="Buscar por nombre o código"
      // `/` opens it from anywhere on the screen, as the `.kbd` of carga-de-horas.html says (requirement 789).
      shortcut="/"
      // La lista junta proyectos, requisitos y tareas: es la mas larga del producto, en la
      // pantalla de uso mas frecuente. El prefijo de grupo del label ademas es buscable
      // ("Tareas" filtra las tareas), que es lo mas cerca de los grupos perdidos en S-057.
      searchable
      icon="search"
    />
  );
}

/** The option value of a selection: its most specific level. */
function selectionKey(value: TargetSelection): string {
  if (value.objectiveId != null) return `objective-${value.objectiveId}`;
  if (value.requirementId != null) return `requirement-${value.requirementId}`;
  if (value.projectId != null) return `project-${value.projectId}`;
  return '';
}
