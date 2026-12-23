import { TASK_STATE_FAMILY, TASK_STATE_LABELS } from '@/features/objectives/utils/taskDisplay';
import { PROJECT_STATUS_LABELS, PROJECT_STATUS_TO_FAMILY } from '@/features/projects/utils/projectHelpers';
import { REQUIREMENT_STATE_FAMILY, REQUIREMENT_STATE_LABELS } from '@/features/requirements/utils/requirementDisplay';
import type { DocumentsSearchResponse, GlobalSearchResponse } from '../types/search.types';
import type { BadgeFamily } from '@/shared/components/ui/Badge';

export type SearchGroupKey = 'projects' | 'requirements' | 'tasks' | 'clients' | 'documents';

/** The groups of the panel, in this order (BSQ-02). */
export const GROUP_LABELS: Record<SearchGroupKey, string> = {
  projects: 'Proyectos',
  requirements: 'Requisitos',
  tasks: 'Tareas',
  clients: 'Actores',
  documents: 'Documentos',
};

export interface SearchRow {
  /** Unique in the panel: the group and the id. */
  key: string;
  href: string;
  /** «#{número}» of a requirement or a task, the code of a project. */
  tag?: string;
  title: string;
  /** Muted, on the right: the actor, the project, the projects of an actor, the related ones. */
  context?: string;
  pill?: { label: string; family: BadgeFamily };
}

export interface SearchRowGroup {
  key: SearchGroupKey;
  label: string;
  rows: SearchRow[];
  hasMore: boolean;
}

const pillOf = (labels: Record<string, string>, families: Record<string, BadgeFamily>, state: string | null) =>
  state ? { label: labels[state] ?? state, family: families[state] ?? 'neutral' } : undefined;

const projectCount = (n: number) => (n === 1 ? '1 proyecto' : `${n} proyectos`);

/** The rows of the api's four groups (BSQ-03, BSQ-04, BSQ-05, BSQ-11); groups without rows are left out. */
export function recordGroups(data: GlobalSearchResponse): SearchRowGroup[] {
  const groups: SearchRowGroup[] = [
    {
      key: 'projects',
      label: GROUP_LABELS.projects,
      hasMore: data.projects.hasMore,
      rows: data.projects.items.map((p) => ({
        key: `projects-${p.id}`,
        href: `/projects/${p.id}`,
        title: p.name ?? '—',
        tag: p.code ?? undefined,
        context: p.client?.name ?? 'Sin actor',
        pill: pillOf(PROJECT_STATUS_LABELS, PROJECT_STATUS_TO_FAMILY, p.status),
      })),
    },
    {
      key: 'requirements',
      label: GROUP_LABELS.requirements,
      hasMore: data.requirements.hasMore,
      rows: data.requirements.items.map((r) => ({
        key: `requirements-${r.id}`,
        href: `/requirements/${r.id}`,
        tag: `#${r.id}`,
        title: r.title,
        context: r.project?.name ?? undefined,
        pill: pillOf(REQUIREMENT_STATE_LABELS, REQUIREMENT_STATE_FAMILY, r.state),
      })),
    },
    {
      key: 'tasks',
      label: GROUP_LABELS.tasks,
      hasMore: data.tasks.hasMore,
      rows: data.tasks.items.map((t) => ({
        key: `tasks-${t.id}`,
        href: `/objectives/${t.id}`,
        tag: `#${t.id}`,
        title: t.title,
        context: t.project?.name ?? undefined,
        pill: pillOf(TASK_STATE_LABELS, TASK_STATE_FAMILY, t.state),
      })),
    },
    {
      key: 'clients',
      label: GROUP_LABELS.clients,
      hasMore: data.clients.hasMore,
      rows: data.clients.items.map((c) => ({
        key: `clients-${c.id}`,
        href: `/clients/${c.id}`,
        title: c.name,
        context: projectCount(c.projectCount),
      })),
    },
  ];
  return groups.filter((group) => group.rows.length > 0);
}

/** The «Documentos» group (BSQ-07), in the module's order; `null` without rows. */
export function documentGroup(data: DocumentsSearchResponse): SearchRowGroup | null {
  if (data.items.length === 0) return null;
  return {
    key: 'documents',
    label: GROUP_LABELS.documents,
    hasMore: data.hasMore,
    rows: data.items.map((d) => ({
      key: `documents-${d.id}`,
      href: `/docs/${encodeURIComponent(d.id)}`,
      title: d.title,
      context: d.related.length > 0 ? d.related.join(', ') : undefined,
    })),
  };
}
