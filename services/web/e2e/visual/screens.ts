import type { Seed } from './seed';

/**
 * The «Referencia visual» table of requirement 134 (screen | reference | route | state), as the
 * capture needs it: who is signed in, which route (resolved with the seeded data) and what to open
 * before the screenshot. `jflow.py visual-pairs 134` pairs `reports/screenshots/134/{screen}.png`
 * with `local/jiku-redesign/{reference}`.
 */
export type Role = 'admin' | 'user' | 'external' | null;
export type Action = 'edit-client' | 'new-document' | 'edit-document' | 'sidebar';

export interface Screen {
  /** The `Pantalla` column: the name of the screenshot. */
  name: string;
  /** The `Referencia` column, inside the design package. */
  reference: string;
  role: Role;
  dark: boolean;
  route: (seed: Seed) => string;
  action?: Action;
  /** The route answers 404 on purpose (the not-found screen). */
  expectNotFound?: boolean;
}

interface Base {
  name: string;
  role: Role;
  route: (seed: Seed) => string;
  action?: Action;
  expectNotFound?: boolean;
  /** No dark row in the table (only `sidebar`). */
  lightOnly?: boolean;
}

const BASES: Base[] = [
  { name: 'login', role: null, route: () => '/login' },
  { name: 'sin-permisos', role: 'external', route: () => '/unauthorized' },
  { name: 'error-404', role: 'admin', route: () => '/una-ruta-que-no-existe', expectNotFound: true },
  { name: 'layout', role: 'admin', route: () => '/projects' },
  { name: 'sidebar', role: 'admin', route: () => '/projects', action: 'sidebar', lightOnly: true },
  { name: 'actores', role: 'admin', route: () => '/clients' },
  { name: 'actores-editar', role: 'admin', route: () => '/clients', action: 'edit-client' },
  { name: 'actores-detalle', role: 'admin', route: (s) => `/clients/${s.clientId}` },
  { name: 'proyectos', role: 'admin', route: () => '/projects' },
  { name: 'proyectos-detalle', role: 'admin', route: (s) => `/projects/${s.projectId}` },
  { name: 'proyectos-editar', role: 'admin', route: (s) => `/projects/edit/${s.projectId}` },
  { name: 'requisitos', role: 'admin', route: () => '/requirements' },
  { name: 'requisitos-detalle', role: 'admin', route: (s) => `/requirements/${s.requirementId}` },
  { name: 'requisitos-nuevo', role: 'admin', route: () => '/requirements/new' },
  { name: 'requisitos-editar', role: 'admin', route: (s) => `/requirements/${s.requirementId}/edit` },
  { name: 'tareas', role: 'admin', route: () => '/objectives' },
  { name: 'tareas-detalle', role: 'admin', route: (s) => `/objectives/${s.taskId}` },
  { name: 'tareas-nueva', role: 'admin', route: () => '/objectives/new' },
  { name: 'tareas-editar', role: 'admin', route: (s) => `/objectives/edit/${s.taskId}` },
  { name: 'carga-de-horas', role: 'user', route: () => '/worked-times' },
  { name: 'asignacion', role: 'admin', route: () => '/time-allocation' },
  { name: 'reporte-de-horas', role: 'admin', route: () => '/worked-times/report' },
  { name: 'documentacion', role: 'admin', route: () => '/docs' },
  { name: 'documentacion-por-proyecto', role: 'admin', route: (s) => s.docsOfProjectHref },
  { name: 'documento', role: 'admin', route: (s) => `/docs/${s.documentId}` },
  { name: 'documento-nuevo', role: 'admin', route: () => '/docs', action: 'new-document' },
  { name: 'documento-editar', role: 'admin', route: (s) => `/docs/${s.documentId}`, action: 'edit-document' },
];

export const SCREENS: Screen[] = BASES.flatMap(({ lightOnly, ...base }) => {
  const light: Screen = { ...base, dark: false, reference: `pantallas/${base.name}.html` };
  if (lightOnly) return [light];
  const dark: Screen = {
    ...base,
    name: `${base.name}-oscuro`,
    dark: true,
    reference: `pantallas/${base.name}-oscuro.html`,
  };
  return [light, dark];
});
