import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { redirect, usePathname } from 'next/navigation';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemeProvider } from '@/features/theme';
import { auth } from '@/lib/auth';
import { submitLogout } from '@/lib/submit-logout';
import Layout from './layout';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
// El ítem de Documentación (S-081) tiene sus propios tests en ShellSidebar.test.tsx; acá el
// módulo se comporta como no instalado para no depender de un QueryClient.
vi.mock('@/features/docs', () => ({
  useModule: () => ({ status: 'not_installed', sharing: false, isKnown: true }),
}));
// The sidebar's own hours (requirement 788) have their tests in ShellSidebar.test.tsx and the hook's.
vi.mock('@/features/worked-times/hooks/useSidebarHours', () => ({ useSidebarHours: () => null }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  usePathname: vi.fn(() => '/worked-times'),
  useRouter: () => ({ push: vi.fn() }),
}));
// The global search (requirement 787) has its own tests in GlobalSearch.test.tsx: here it searches nothing.
vi.mock('@/features/search/hooks/useGlobalSearch', () => ({
  useGlobalSearch: () => ({
    records: { isPending: true, isError: false, isSuccess: false },
    documents: { isPending: true, isError: false, isSuccess: false },
  }),
}));
vi.mock('@/lib/submit-logout', () => ({ submitLogout: vi.fn() }));
vi.mock('@/components/SessionMonitor', () => ({
  SessionMonitor: () => null,
}));
vi.mock('react-toastify', () => ({
  ToastContainer: () => null,
}));

const mockedUsePathname = vi.mocked(usePathname);

describe('(loggedin)/layout — guard de acceso', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUsePathname.mockReturnValue('/worked-times');
  });

  it('TS-5 (S-034): rol external-user redirige a /unauthorized sin consultar users', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { roles: ['external-user'] },
    } as any);

    await Layout({ children: React.createElement('div') });

    expect(redirect).toHaveBeenCalledWith('/unauthorized');
  });
});

describe('(loggedin)/layout — the shell (requirement 134)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUsePathname.mockReturnValue('/worked-times');
  });

  async function renderShell(
    overrides: { roles?: string[]; name?: string; theme?: 'light' | 'dark' } = {}
  ) {
    vi.mocked(auth).mockResolvedValue({
      user: { roles: overrides.roles ?? ['admin'], name: overrides.name ?? 'Ana Torres' },
    } as any);

    const element = await Layout({ children: React.createElement('div', null, 'contenido') });
    return render(<ThemeProvider initialTheme={overrides.theme ?? 'light'}>{element}</ThemeProvider>);
  }

  it('[ACC-14] the shell renders the menu in its three groups, without sub-items', async () => {
    await renderShell();

    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    for (const name of [
      'Actores',
      'Proyectos',
      'Requisitos',
      'Tareas',
      'Carga de horas',
      'Asignación',
      'Reporte de horas',
    ]) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    for (const name of ['Reporte', 'Por proyecto', 'Por responsable', 'Carga', 'Visualización']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.getByRole('list', { name: 'Trabajo' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tiempo' })).toBeInTheDocument();
  });

  it('[ACC-14] on /worked-times marks «Carga de horas» in the menu, and no other item', async () => {
    mockedUsePathname.mockReturnValue('/worked-times');
    await renderShell();

    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    const current = Array.from(nav.querySelectorAll('a[aria-current="page"]'));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Carga de horas');
  });

  it('[ACC-14] on /worked-times/report the active item is «Reporte de horas»', async () => {
    mockedUsePathname.mockReturnValue('/worked-times/report');
    await renderShell();

    expect(screen.getByRole('link', { name: 'Reporte de horas' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'Carga de horas' })).not.toHaveAttribute('aria-current');
  });

  it('[134-AC-01] there is exactly one Jiku logo, 26px high, the light-text one of the dark sidebar', async () => {
    await renderShell();

    const logos = screen.getAllByRole('img', { name: 'Jiku' });
    expect(logos).toHaveLength(1);
    expect(logos[0]).toHaveAttribute('height', '26');
  });

  it('TS-82: el layout no importa Navbar', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './layout.tsx'), 'utf8');
    expect(content).not.toMatch(/Navbar/);
  });

  it('[ACC-13] click on "Cerrar sesión" in the sidebar posts to the logout route, which also ends the provider session', async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(submitLogout).toHaveBeenCalledTimes(1);
  });

  it('[ACC-12] the sidebar footer shows the initials and the name of the session', async () => {
    await renderShell({ name: 'Ana Torres' });

    expect(screen.getByText('Ana Torres')).toBeInTheDocument();
    expect(screen.getByText('AT')).toBeInTheDocument();
  });

  it('[ACC-12] without a name in the session the footer shows no identity', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['admin'] } } as never);
    const element = await Layout({ children: React.createElement('div', null, 'contenido') });
    render(<ThemeProvider initialTheme="light">{element}</ThemeProvider>);

    expect(screen.queryByText('AT')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('[134-AC-03] the shell renders no external links, even with EXTERNAL_LINKS set', async () => {
    const original = process.env.EXTERNAL_LINKS;
    process.env.EXTERNAL_LINKS = JSON.stringify([
      { tool: 'github', href: 'https://git.example', label: 'GitLab' },
    ]);
    try {
      await renderShell();

      expect(screen.queryByRole('link', { name: 'GitLab' })).toBeNull();
      expect(screen.getAllByRole('link').filter((l) => l.getAttribute('target') === '_blank')).toHaveLength(0);
    } finally {
      if (original !== undefined) process.env.EXTERNAL_LINKS = original;
      else delete process.env.EXTERNAL_LINKS;
    }
    const source = fs.readFileSync(path.resolve(__dirname, './layout.tsx'), 'utf8');
    expect(source).not.toMatch(/EXTERNAL_LINKS|ExternalLinks/);
  });

  it('[ACC-20] the topbar shows the crumbs of the route and the «Cargar horas» shortcut', async () => {
    mockedUsePathname.mockReturnValue('/requirements/24/edit');
    await renderShell();

    const crumbs = within(screen.getByRole('navigation', { name: 'Ruta' }));
    expect(crumbs.getByRole('link', { name: 'Requisitos' })).toHaveAttribute('href', '/requirements');
    expect(crumbs.getByRole('link', { name: '#24' })).toHaveAttribute('href', '/requirements/24');
    expect(crumbs.getByText('Editar')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Cargar horas' })).toHaveAttribute('href', '/worked-times');
  });

  it('[ACC-20] the topbar has the global search between the crumbs and «Cargar horas»', async () => {
    await renderShell();

    const topbar = screen.getByRole('banner');
    const crumbs = within(topbar).getByRole('navigation', { name: 'Ruta' });
    const search = within(topbar).getByRole('combobox', { name: 'Buscar proyectos, requisitos, tareas o actores' });
    const loadHours = within(topbar).getByRole('link', { name: 'Cargar horas' });
    expect(crumbs.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.compareDocumentPosition(loadHours) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('(loggedin)/layout — selector de tema en el pie (S-059)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUsePathname.mockReturnValue('/worked-times');
  });

  async function renderShell(theme: 'light' | 'dark' = 'light') {
    vi.mocked(auth).mockResolvedValue({
      user: { roles: ['admin'], name: 'Ana Torres' },
    } as any);

    const element = await Layout({ children: React.createElement('div', null, 'contenido') });
    return render(<ThemeProvider initialTheme={theme}>{element}</ThemeProvider>);
  }

  it('[134-AC-01] the theme switch is in the footer and offers dark mode while in light', async () => {
    await renderShell();

    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
  });

  it('[134-AC-01] in dark mode the switch offers light mode', async () => {
    await renderShell('dark');

    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeInTheDocument();
  });

  it('[134-AC-01] the sidebar is dark in both modes: the logo does not follow the theme', async () => {
    await renderShell('light');
    const lightSrc = screen.getByRole('img', { name: 'Jiku' }).getAttribute('src');
    cleanup();
    await renderShell('dark');
    expect(screen.getByRole('img', { name: 'Jiku' }).getAttribute('src')).toBe(lightSrc);
  });

  // Regresión: el resto del shell (nav, logout, enlaces externos) sigue funcionando con el
  // ThemeProvider montado.
  it('el shell sigue funcionando con el ThemeProvider montado (regresión)', async () => {
    await renderShell();

    expect(screen.getByRole('link', { name: 'Proyectos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cerrar sesión|salir/i })).toBeInTheDocument();
  });

  // TS-35
  it('TS-35: sin localStorage disponible, el shell completo renderiza y cae a claro', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('SecurityError');
      },
    });

    try {
      await renderShell();

      expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
    } finally {
      if (original) {
        Object.defineProperty(window, 'localStorage', original);
      }
    }
  });
});
