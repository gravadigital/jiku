import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as projectsApi from '../../services/projectsApi';
import { ProjectListFilters } from './ProjectListFilters';

const push = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/projects',
  useSearchParams: () => searchParams,
}));
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('@/features/auth/services/personsApi', () => ({
  getPersons: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../services/clientsApi', () => ({
  getClients: vi.fn().mockResolvedValue([
    { id: 4, name: 'Zeta' },
    { id: 2, name: 'Grava' },
  ]),
}));
vi.mock('../../services/projectsApi', () => ({
  getProjectsCounts: vi.fn(),
  countProjects: vi.fn(),
}));

function renderBar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ProjectListFilters />
    </QueryClientProvider>
  );
}

const lastUrl = () => new URL(push.mock.calls.at(-1)![0] as string, 'http://x').searchParams;

describe('ProjectListFilters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    vi.mocked(projectsApi.getProjectsCounts).mockResolvedValue({
      state: { analisis: 3, activo: 8, inactivo: 0, finalizado: 2, cancelado: 1 },
      type: { interno: 4, comercial: 6, investigacion: 0, propuesta: 1 },
    });
    vi.mocked(projectsApi.countProjects).mockImplementation((filters) =>
      Promise.resolve(filters.type ? 2 : filters.state === 'analisis' ? 3 : 8)
    );
  });

  it('[PRY-01] [LIS-01] the bar: quick filter «Activos», Actor, search, «Filtros» and the order', async () => {
    renderBar();

    const quick = screen.getByRole('button', { name: 'Filtro rápido: Activos' });
    await vi.waitFor(() => expect(quick).toHaveTextContent('Activos8'));
    expect(screen.getByRole('combobox', { name: 'Actor' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Buscar proyecto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Filtros/ })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Ordenar: Más recientes' })).toBeInTheDocument();
  });

  it('[PRY-01] the three quick filters with their counts; «Internos» is En análisis and Activo, Interno', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtro rápido/ }));
    const menu = screen.getByRole('menu', { name: 'Filtro rápido' });
    await vi.waitFor(() =>
      expect(
        within(menu)
          .getAllByRole('menuitemradio')
          .map((item) => item.textContent)
      ).toEqual(['Activos8', 'En análisis3', 'Internos2'])
    );
    await user.click(within(menu).getByRole('menuitemradio', { name: /Internos/ }));
    expect(lastUrl().get('state')).toBe('analisis,activo');
    expect(lastUrl().get('type')).toBe('interno');
  });

  it('[PRY-01] [LIS-06] the panel offers the five states and the four types with their counts', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtros/ }));
    await vi.waitFor(() =>
      expect(screen.getByRole('group', { name: 'Estado' })).toHaveTextContent(
        'En análisis3Activo8Inactivo0Finalizado2Cancelado1'
      )
    );
    expect(screen.getByRole('group', { name: 'Tipo' })).toHaveTextContent(
      'Interno4Comercial6Investigación0Propuesta1'
    );
    expect(projectsApi.getProjectsCounts).toHaveBeenCalledWith({ state: 'activo' });
  });

  it('[PRY-01] the actor combo lists the actors A–Z and filters by one', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('combobox', { name: 'Actor' }));
    await vi.waitFor(() =>
      expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
        'Grava',
        'Zeta',
      ])
    );
    await user.click(screen.getByRole('menuitem', { name: 'Grava' }));
    expect(lastUrl().get('clientId')).toBe('2');
    expect(lastUrl().get('state')).toBe('activo');
  });

  it('[PRY-01] offers the four orders', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: 'Ordenar: Más recientes' }));
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'Más recientes',
      'Más antiguos',
      'Nombre (A–Z)',
      'Cierre estimado',
    ]);
    await user.click(screen.getByRole('menuitemradio', { name: 'Cierre estimado' }));
    expect(lastUrl().get('sort')).toBe('endDate');
  });

  it('[PRY-01] the search goes in the address after a pause', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar proyecto' }), 'lavado');
    await vi.waitFor(() => expect(lastUrl().get('search')).toBe('lavado'), { timeout: 2000 });
  });
});
