import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import * as useProjectsModule from '@/features/projects/hooks/useProjects';
import { RequirementFilters } from './RequirementFilters';
import type { RequirementFilters as Filters } from '../../types/requirement.types';

const mockProjects = [
  { id: 3, name: 'Zeta' },
  { id: 1, name: 'Alfa' },
  { id: 2, name: 'Beta' },
];

vi.mock('@/features/projects/hooks/useProjects', () => ({
  useProjects: vi.fn(() => ({ data: mockProjects })),
}));

const mockClient = vi.fn((_options: { id: number; enabled?: boolean }) => ({
  data: undefined as { id: number; name: string } | undefined,
}));
vi.mock('@/features/clients/hooks/useClient', () => ({
  useClient: (options: { id: number; enabled?: boolean }) => mockClient(options),
}));

vi.mock('@/features/auth/hooks/usePersons', () => ({
  usePersons: vi.fn(() => ({ data: [] })),
}));

vi.mock('@/lib/auth', () => ({
  auth: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: null })),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

describe('RequirementFilters (requirement 134 bar)', () => {
  const filters: Filters = { page: 1, limit: 10 };
  const onChange = vi.fn();

  beforeEach(() => {
    onChange.mockClear();
    mockClient.mockClear();
  });

  it('shows the project combo, the search, «Filtros» and the order of the design', () => {
    render(<RequirementFilters filters={filters} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    expect(screen.getByRole('combobox', { name: 'Proyecto' })).toHaveAttribute(
      'placeholder',
      'Proyecto: escribí para buscar'
    );
    expect(screen.getByRole('searchbox', { name: 'Buscar requisito' })).toHaveAttribute(
      'placeholder',
      'Buscar por nombre o ID'
    );
    expect(screen.getByRole('button', { name: /Filtros/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ordenar: Más recientes' })).toBeInTheDocument();
  });

  it('typing in the search does not notify at once, only after the debounce, as «search» (S-066)', async () => {
    render(<RequirementFilters filters={filters} onChange={onChange} />, {
      wrapper: createWrapper(),
    });
    const input = screen.getByRole('searchbox', { name: 'Buscar requisito' });

    fireEvent.change(input, { target: { value: 'login' } });
    expect(onChange).not.toHaveBeenCalled();

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('search', 'login'), {
      timeout: 1500,
    });
    expect(onChange).not.toHaveBeenCalledWith('tag', expect.anything());
  });

  it('the search starts from filters.search and remounting with it does not notify (paging regression)', async () => {
    render(
      <RequirementFilters filters={{ ...filters, search: 'abc', tag: 'x' }} onChange={onChange} />,
      {
        wrapper: createWrapper(),
      }
    );

    expect(screen.getByRole('searchbox', { name: 'Buscar requisito' })).toHaveValue('abc');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('the project combo lists the projects in analysis or active, sorted by name', () => {
    render(<RequirementFilters filters={filters} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    expect(vi.mocked(useProjectsModule.useProjects)).toHaveBeenCalledWith({
      filters: { state: 'analisis,activo' },
    });
    fireEvent.focus(screen.getByRole('combobox', { name: 'Proyecto' }));
    const names = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(names).toEqual(['Alfa', 'Beta', 'Zeta']);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Beta' }));
    expect(onChange).toHaveBeenCalledWith('projectId', '2');
  });

  it('a chosen project shows as a set filter whose × removes it', () => {
    render(<RequirementFilters filters={{ ...filters, projectId: 3 }} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro Proyecto: Zeta' }));
    expect(onChange).toHaveBeenCalledWith('projectId', '');
  });

  it('«Filtros» offers the seven states in the order of requirement_state, with the chosen ones on (S-041)', () => {
    render(
      <RequirementFilters
        filters={{ ...filters, state: 'planificacion,en_cola,desarrollo,revision' }}
        onChange={onChange}
      />,
      { wrapper: createWrapper() }
    );

    expect(
      within(screen.getByRole('button', { name: /Filtros/ })).getByText('1')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));
    const group = screen.getByRole('group', { name: 'Estado' });
    const chips = within(group).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'Análisis',
      'Planificación',
      'En cola',
      'Desarrollo',
      'Revisión',
      'Resuelto',
      'Cancelado',
    ]);
    expect(chips.filter((chip) => chip.getAttribute('aria-pressed') === 'true')).toHaveLength(4);
  });

  it('adding a state emits the complete CSV; removing one emits it without that state (S-041)', () => {
    render(
      <RequirementFilters filters={{ ...filters, state: 'desarrollo' }} onChange={onChange} />,
      {
        wrapper: createWrapper(),
      }
    );
    fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Revisión' }));
    expect(onChange).toHaveBeenLastCalledWith('state', 'desarrollo,revision');
  });

  it('removing the last state emits the sentinel «all», and with «all» no state is on (S-041)', () => {
    const { unmount } = render(
      <RequirementFilters filters={{ ...filters, state: 'desarrollo' }} onChange={onChange} />,
      { wrapper: createWrapper() }
    );
    fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Desarrollo' }));
    expect(onChange).toHaveBeenLastCalledWith('state', 'all');
    unmount();

    render(<RequirementFilters filters={{ ...filters, state: 'all' }} onChange={onChange} />, {
      wrapper: createWrapper(),
    });
    fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));
    const chips = within(screen.getByRole('group', { name: 'Estado' })).getAllByRole('button');
    expect(chips.every((chip) => chip.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('the order menu offers the orders of before and emits the chosen one', () => {
    render(<RequirementFilters filters={filters} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ordenar: Más recientes' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Prioridad' }));
    expect(onChange).toHaveBeenCalledWith('sort', 'priority');
  });

  it('[REQ-25] a client filter of the URL shows as a removable token with the client name', () => {
    mockClient.mockReturnValue({ data: { id: 12, name: 'Grava' } });
    render(<RequirementFilters filters={{ ...filters, clientId: '12' }} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    expect(mockClient).toHaveBeenCalledWith({ id: 12, enabled: true });
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro Cliente: Grava' }));
    expect(onChange).toHaveBeenCalledWith('clientId', '');
  });

  it('[REQ-25] without a client filter there is no client token and no client is read', () => {
    render(<RequirementFilters filters={filters} onChange={onChange} />, {
      wrapper: createWrapper(),
    });

    expect(screen.queryByRole('button', { name: /Quitar filtro Cliente/ })).not.toBeInTheDocument();
    expect(mockClient).toHaveBeenCalledWith({ id: 0, enabled: false });
  });
});
