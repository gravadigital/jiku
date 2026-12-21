import type { Crumb } from '@/shared/components/ui/Breadcrumbs';

const TRABAJO_ROOTS: Record<string, Crumb> = {
  clients: { label: 'Actores', href: '/clients' },
  projects: { label: 'Proyectos', href: '/projects' },
  requirements: { label: 'Requisitos', href: '/requirements' },
  objectives: { label: 'Tareas', href: '/objectives' },
};

const NEW_LABEL: Record<string, string> = {
  clients: 'Nuevo actor',
  projects: 'Nuevo proyecto',
  requirements: 'Nuevo requisito',
  objectives: 'Nueva tarea',
};

const FIXED_CHILDREN: Record<string, Record<string, string>> = {
  requirements: { report: 'Reporte' },
  objectives: { 'by-project': 'Por proyecto', 'by-responsible': 'Por responsable' },
};

const TIEMPO = 'Tiempo';
const CONECTORES = 'Conectores';

function current(crumb: Crumb): Crumb {
  return { label: crumb.label, mono: crumb.mono };
}

function entity(root: string, id: string, link: boolean): Crumb {
  return { label: `#${id}`, mono: true, href: link ? `/${root}/${id}` : undefined };
}

/**
 * The crumbs of a route when the page does not set its own (ACC-20): the section, the entity
 * by its id, and the action. A page that knows the entity's name replaces them with `PageCrumbs`.
 * Returns an empty list for a route outside the shell's menu.
 */
export function defaultCrumbs(pathname: string): Crumb[] {
  const parts = pathname.split('?')[0].split('/').filter(Boolean);
  const [root, second, third] = parts;

  if (root === 'worked-times') {
    return [{ label: TIEMPO }, { label: second === 'report' ? 'Reporte de horas' : 'Carga de horas' }];
  }
  if (root === 'time-allocation') return [{ label: TIEMPO }, { label: 'Asignación' }];
  if (root === 'docs') {
    if (!second) return [{ label: CONECTORES }, { label: 'Documentación' }];
    return [{ label: CONECTORES }, { label: 'Documentación', href: '/docs' }, { label: 'Documento' }];
  }

  const rootCrumb = TRABAJO_ROOTS[root];
  if (!rootCrumb) return [];
  if (!second) return [current(rootCrumb)];
  if (second === 'new') return [rootCrumb, { label: NEW_LABEL[root] }];
  const fixed = FIXED_CHILDREN[root]?.[second];
  if (fixed) return [rootCrumb, { label: fixed }];
  // `/{root}/edit/{id}` (clients, projects, objectives) and `/requirements/{id}/edit`.
  if (second === 'edit' && third) {
    // Actors have no detail screen: their edition hangs from the list.
    if (root === 'clients') return [rootCrumb, { label: 'Editar actor' }];
    return [rootCrumb, entity(root, third, true), { label: 'Editar' }];
  }
  if (third === 'edit') return [rootCrumb, entity(root, second, true), { label: 'Editar' }];
  return [rootCrumb, entity(root, second, false)];
}
