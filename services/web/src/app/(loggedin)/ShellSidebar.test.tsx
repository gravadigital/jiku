import { render, screen, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useModule } from '@/features/docs';
import { useSidebarHours } from '@/features/worked-times/hooks/useSidebarHours';
import { ShellSidebar, resolveActiveKey } from './ShellSidebar';

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/projects'),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/submit-logout', () => ({ submitLogout: vi.fn() }));
vi.mock('@/features/theme', () => ({
  ThemeToggle: () => <div />,
  useTheme: () => ({ theme: 'light' }),
}));
vi.mock('@/features/docs', () => ({ useModule: vi.fn() }));
vi.mock('@/features/worked-times/hooks/useSidebarHours', () => ({ useSidebarHours: vi.fn(() => null) }));

const setModule = (status: 'not_installed' | 'unavailable' | 'available', isKnown = true) =>
  vi.mocked(useModule).mockReturnValue({ status, sharing: false, isKnown });

function groupLinks(groupLabel: string): string[] {
  const list = screen.getByRole('list', { name: groupLabel });
  return within(list)
    .getAllByRole('link')
    .map((link) => link.textContent?.trim() ?? '');
}

describe('ShellSidebar — groups of the menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePathname).mockReturnValue('/projects');
  });

  it('[ACC-14] groups the menu in Trabajo, Tiempo and Conectores', () => {
    setModule('available');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(groupLinks('Trabajo')).toEqual(['Actores', 'Proyectos', 'Requisitos', 'Tareas']);
    expect(groupLinks('Tiempo')).toEqual(['Carga de horas', 'Asignación', 'Reporte de horas']);
    expect(groupLinks('Conectores')).toEqual(['Documentación']);
  });

  it('[ACC-14] each item goes to its screen', () => {
    setModule('available');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    const expected: Record<string, string> = {
      Actores: '/clients',
      Proyectos: '/projects',
      Requisitos: '/requirements',
      Tareas: '/objectives',
      'Carga de horas': '/worked-times',
      Asignación: '/time-allocation',
      'Reporte de horas': '/worked-times/report',
      Documentación: '/docs',
    };
    for (const [name, href] of Object.entries(expected)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('[ACC-14] the menu has no sub-items', () => {
    setModule('not_installed');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    for (const name of ['Reporte', 'Por proyecto', 'Por responsable', 'Carga', 'Visualización']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.getAllByRole('link')).toHaveLength(7);
  });

  it('[ACC-14] external users do not see Asignación nor the hours', () => {
    setModule('not_installed');
    render(<ShellSidebar isExternalUser userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    for (const name of ['Carga de horas', 'Asignación', 'Reporte de horas']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.queryByText('Tiempo')).toBeNull();
  });

  it('[ACC-14] marks the item of the current route, and only that one', () => {
    setModule('not_installed');
    vi.mocked(usePathname).mockReturnValue('/worked-times/report');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    const current = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Reporte de horas');
  });

  it.each([
    ['/worked-times', 'worked-times'],
    ['/worked-times/report', 'worked-times-report'],
    ['/requirements/report', 'requirements'],
    ['/requirements/24/edit', 'requirements'],
    ['/objectives/by-project', 'objectives'],
    ['/projects/new', 'projects'],
    ['/docs/01J9Z3K8M2Q4R6T8V0W2Y4A6C8', 'docs'],
    ['/whatever', ''],
  ])('[ACC-14] %s marks %s', (pathname, key) => {
    expect(resolveActiveKey(pathname)).toBe(key);
  });
});

describe('ShellSidebar — Documentación item', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePathname).mockReturnValue('/projects');
  });

  it('TS-14: without the module there is no item nor «Conectores» group', () => {
    setModule('not_installed');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.queryByRole('link', { name: 'Documentación' })).toBeNull();
    expect(screen.queryByText('Conectores')).toBeNull();
  });

  it('TS-15: with the module available the item is active on /docs/*', () => {
    setModule('available');
    vi.mocked(usePathname).mockReturnValue('/docs/01J9Z3K8M2Q4R6T8V0W2Y4A6C8');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    const link = screen.getByRole('link', { name: 'Documentación' });
    expect(link).toHaveAttribute('href', '/docs');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('TS-16: with the module down the item is still visible', () => {
    setModule('unavailable');
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.getByRole('link', { name: 'Documentación' })).toBeInTheDocument();
  });

  it('TS-17: while GET /modules loads there is no item', () => {
    setModule('not_installed', false);
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.queryByRole('link', { name: 'Documentación' })).toBeNull();
  });

  it('an external user with the module installed also sees the item (the real cut is the page)', () => {
    setModule('available');
    render(<ShellSidebar isExternalUser userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.getByRole('link', { name: 'Documentación' })).toBeInTheDocument();
  });
});

describe('ShellSidebar — own missing hours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePathname).mockReturnValue('/projects');
    setModule('available');
  });

  it('[HOR-24] «Carga de horas» carries the red counter of the missing days, with its legend', () => {
    vi.mocked(useSidebarHours).mockReturnValue({
      missingDays: ['2026-10-19', '2026-10-20', '2026-10-22'],
      today: { minutes: 0, minimumMinutes: 360, state: 'short', ratio: 0 },
    });
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    const item = within(screen.getByRole('list', { name: 'Tiempo' })).getByRole('link', { name: /Carga de horas/ });
    expect(within(item).getByTitle('Días con horas faltantes')).toHaveTextContent('3');
    expect(useSidebarHours).toHaveBeenCalledWith('America/Argentina/Buenos_Aires');
    // HOR-25, HOR-26 above the identity.
    expect(screen.getByRole('link', { name: /Te faltan horas en 3 días/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Horas de hoy' })).toHaveTextContent('0h / 6h');
  });

  it('[HOR-24] without missing days: no counter and no alert, today\'s hours still shown', () => {
    vi.mocked(useSidebarHours).mockReturnValue({
      missingDays: [],
      today: { minutes: 360, minimumMinutes: 360, state: 'complete', ratio: 1 },
    });
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.queryByTitle('Días con horas faltantes')).toBeNull();
    expect(screen.queryByRole('link', { name: /Te faltan horas/ })).toBeNull();
    expect(screen.getByRole('group', { name: 'Horas de hoy' })).toHaveTextContent('6h / 6h');
  });

  it('[HOR-E23] [HOR-E24] nothing to show: no counter, no alert, no hours of today, no error', () => {
    vi.mocked(useSidebarHours).mockReturnValue(null);
    render(<ShellSidebar isExternalUser={false} userName="Ana" timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.queryByTitle('Días con horas faltantes')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Horas de hoy' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: 'Carga de horas' })).toBeInTheDocument();
  });
});
