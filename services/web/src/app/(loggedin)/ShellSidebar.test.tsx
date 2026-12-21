import { render, screen, within } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useModule } from '@/features/docs';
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
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    expect(groupLinks('Trabajo')).toEqual(['Actores', 'Proyectos', 'Requisitos', 'Tareas']);
    expect(groupLinks('Tiempo')).toEqual(['Carga de horas', 'Asignación', 'Reporte de horas']);
    expect(groupLinks('Conectores')).toEqual(['Documentación']);
  });

  it('[ACC-14] each item goes to its screen', () => {
    setModule('available');
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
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
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    for (const name of ['Reporte', 'Por proyecto', 'Por responsable', 'Carga', 'Visualización']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.getAllByRole('link')).toHaveLength(7);
  });

  it('[ACC-14] external users do not see Asignación nor the hours', () => {
    setModule('not_installed');
    render(<ShellSidebar isExternalUser userName="Ana" />);
    for (const name of ['Carga de horas', 'Asignación', 'Reporte de horas']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.queryByText('Tiempo')).toBeNull();
  });

  it('[ACC-14] marks the item of the current route, and only that one', () => {
    setModule('not_installed');
    vi.mocked(usePathname).mockReturnValue('/worked-times/report');
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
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
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    expect(screen.queryByRole('link', { name: 'Documentación' })).toBeNull();
    expect(screen.queryByText('Conectores')).toBeNull();
  });

  it('TS-15: with the module available the item is active on /docs/*', () => {
    setModule('available');
    vi.mocked(usePathname).mockReturnValue('/docs/01J9Z3K8M2Q4R6T8V0W2Y4A6C8');
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    const link = screen.getByRole('link', { name: 'Documentación' });
    expect(link).toHaveAttribute('href', '/docs');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('TS-16: with the module down the item is still visible', () => {
    setModule('unavailable');
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    expect(screen.getByRole('link', { name: 'Documentación' })).toBeInTheDocument();
  });

  it('TS-17: while GET /modules loads there is no item', () => {
    setModule('not_installed', false);
    render(<ShellSidebar isExternalUser={false} userName="Ana" />);
    expect(screen.queryByRole('link', { name: 'Documentación' })).toBeNull();
  });

  it('an external user with the module installed also sees the item (the real cut is the page)', () => {
    setModule('available');
    render(<ShellSidebar isExternalUser userName="Ana" />);
    expect(screen.getByRole('link', { name: 'Documentación' })).toBeInTheDocument();
  });
});
