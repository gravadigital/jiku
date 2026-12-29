'use client';

import { usePathname } from 'next/navigation';
import { useModule } from '@/features/docs';
import { ThemeToggle } from '@/features/theme';
import { SidebarHoursPanel } from '@/features/worked-times/components/SidebarHoursPanel';
import { useSidebarHours } from '@/features/worked-times/hooks/useSidebarHours';
import { submitLogout } from '@/lib/submit-logout';
import { SidebarNav, type SidebarNavGroup, type SidebarNavItem } from '@/shared/components/ui/SidebarNav';

// ACC-14: the menu in three groups, without sub-items. The reports of requirements and the task
// views by project and by responsible are reached from their screens, not from the menu.
const TRABAJO: readonly SidebarNavItem[] = [
  { key: 'clients', label: 'Actores', icon: 'actors', href: '/clients' },
  { key: 'projects', label: 'Proyectos', icon: 'projects', href: '/projects' },
  { key: 'requirements', label: 'Requisitos', icon: 'requirements', href: '/requirements' },
  { key: 'objectives', label: 'Tareas', icon: 'tasks', href: '/objectives' },
];

const TIEMPO: readonly SidebarNavItem[] = [
  { key: 'worked-times', label: 'Carga de horas', icon: 'clock', href: '/worked-times' },
  { key: 'time-allocation', label: 'Asignación', icon: 'allocation', href: '/time-allocation' },
  { key: 'worked-times-report', label: 'Reporte de horas', icon: 'report', href: '/worked-times/report' },
];

// Only with the documentation module installed (`available` or `unavailable`: with the module
// down the screen shows the notice).
const DOCS: SidebarNavItem = { key: 'docs', label: 'Documentación', icon: 'folder', href: '/docs' };

/** HOR-24: the red counter of «Carga de horas», only with missing days. */
function withMissingDays(items: readonly SidebarNavItem[], missingDays: number): readonly SidebarNavItem[] {
  if (missingDays <= 0) return items;
  return items.map((item) =>
    item.key === 'worked-times'
      ? { ...item, badge: { count: missingDays, title: 'Días con horas faltantes' } }
      : item
  );
}

export function buildNavGroups(
  isExternalUser: boolean,
  docsInstalled: boolean,
  missingDays = 0
): SidebarNavGroup[] {
  return [
    { key: 'trabajo', label: 'Trabajo', items: TRABAJO },
    // External users do not allocate nor load hours. The branch is nearly unreachable (the
    // layout sends them to /unauthorized), but it is kept.
    { key: 'tiempo', label: 'Tiempo', items: isExternalUser ? [] : withMissingDays(TIEMPO, missingDays) },
    { key: 'conectores', label: 'Conectores', items: docsInstalled ? [DOCS] : [] },
  ];
}

/** The item a route belongs to; the detail, creation and edition screens mark their section. */
export function resolveActiveKey(pathname: string): string {
  if (pathname.startsWith('/worked-times/report')) return 'worked-times-report';
  if (pathname.startsWith('/worked-times')) return 'worked-times';
  if (pathname.startsWith('/time-allocation')) return 'time-allocation';
  if (pathname.startsWith('/objectives')) return 'objectives';
  if (pathname.startsWith('/requirements')) return 'requirements';
  if (pathname.startsWith('/clients')) return 'clients';
  if (pathname.startsWith('/projects')) return 'projects';
  if (pathname.startsWith('/docs')) return 'docs';
  return '';
}

interface ShellSidebarProps {
  readonly isExternalUser: boolean;
  readonly userName: string;
  /** «zona horaria del equipo», given by the server layout: the days of the missing hours (DEC-31). */
  readonly timeZone: string;
}

export function ShellSidebar({ isExternalUser, userName, timeZone }: ShellSidebarProps) {
  const pathname = usePathname() ?? '';
  // Mounted here, in the shell of every signed-in screen, it is what asks `GET /modules` on start
  // and every 60 s. Hiding the item is not authorization: the real cut is in the page.
  const docsModule = useModule('docs');
  // HOR-24..HOR-27: the own missing days and today's hours; null shows nothing (HOR-E23, HOR-E24).
  const hours = useSidebarHours(timeZone);
  const groups = buildNavGroups(
    isExternalUser,
    docsModule.status !== 'not_installed',
    hours?.missingDays.length ?? 0
  );

  // Also ends the session in the identity provider (ACC-13): a POST to `/api/logout`.
  const handleLogout = () => {
    submitLogout();
  };

  return (
    <SidebarNav
      groups={groups}
      activeKey={resolveActiveKey(pathname)}
      user={{ name: userName }}
      onLogout={handleLogout}
      footerSlot={<ThemeToggle />}
      footerTop={hours && !isExternalUser ? <SidebarHoursPanel hours={hours} /> : undefined}
    />
  );
}
