import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getRequirements,
  getRequirementsCount,
} from '@/features/requirements/services/requirementsApi';
import { ProjectRequirementsSection } from './ProjectRequirementsSection';
import type { RequirementState } from '@/features/requirements/types/requirement.types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('@/features/requirements/services/requirementsApi', () => ({
  getRequirements: vi.fn(),
  getRequirementsCount: vi.fn(),
}));

function createWrapperWithClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
}

const renderSection = () => {
  const { Wrapper, queryClient } = createWrapperWithClient();
  render(<ProjectRequirementsSection projectId={1} />, { wrapper: Wrapper });
  return queryClient;
};

const OPEN = 'analisis,planificacion,en_cola,desarrollo,revision';

const makeReq = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  title: 'Requisito de prueba',
  type: 'funcionalidad',
  priority: 'media',
  state: 'desarrollo',
  createdAt: '2026-01-15T00:00:00.000Z',
  responsiblePeople: [],
  ...overrides,
});

const DEFAULT_COUNTS: Record<RequirementState, number> = {
  analisis: 8,
  planificacion: 5,
  en_cola: 3,
  desarrollo: 12,
  revision: 4,
  resuelto: 9,
  cancelado: 4,
};

function mockCounts(counts: Partial<Record<RequirementState, number | 'error'>> = {}) {
  const merged: Record<RequirementState, number | 'error'> = { ...DEFAULT_COUNTS, ...counts };
  vi.mocked(getRequirementsCount).mockImplementation(({ state } = {}) => {
    const value = merged[state as RequirementState];
    if (value === 'error') return Promise.reject(new Error('boom'));
    return Promise.resolve(value ?? 0);
  });
}

const tab = (name: RegExp) => within(screen.getByRole('tablist')).getByRole('tab', { name });

describe('ProjectRequirementsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCounts();
    vi.mocked(getRequirements).mockResolvedValue([]);
  });

  it('[PRY-13] shows «Abiertos», «Resueltos», «Cancelados» and «Todos» with their real counts', async () => {
    renderSection();
    await waitFor(() => expect(tab(/Abiertos/)).toHaveTextContent('32'));
    expect(tab(/Resueltos/)).toHaveTextContent('9');
    expect(tab(/Cancelados/)).toHaveTextContent('4');
    expect(tab(/Todos/)).toHaveTextContent('45');
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('[PRY-13] counts once per state, with the project', async () => {
    renderSection();
    await waitFor(() => expect(getRequirementsCount).toHaveBeenCalledTimes(7));
    for (const state of Object.keys(DEFAULT_COUNTS)) {
      expect(getRequirementsCount).toHaveBeenCalledWith({ projectId: 1, state });
    }
  });

  it('[PRY-13] opens in «Abiertos» (analisis to revision), page 1 of 5', async () => {
    renderSection();
    await waitFor(() =>
      expect(getRequirements).toHaveBeenCalledWith({ projectId: 1, state: OPEN, page: 1, limit: 5 })
    );
    expect(tab(/Abiertos/)).toHaveAttribute('aria-selected', 'true');
  });

  it('[PRY-13] each tab asks for its states; «Todos» for all of them, from page 1', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(await screen.findByRole('button', { name: 'Página 2' }));
    await waitFor(() => expect(getRequirements).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })));

    await user.click(tab(/Resueltos/));
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: 'resuelto', page: 1, limit: 5 })
    );
    await user.click(tab(/Cancelados/));
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: 'cancelado', page: 1, limit: 5 })
    );
    await user.click(tab(/Todos/));
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: undefined, page: 1, limit: 5 })
    );
  });

  it('[PRY-13] changing tab refreshes the counts', async () => {
    const user = userEvent.setup();
    renderSection();
    await waitFor(() => expect(getRequirementsCount).toHaveBeenCalledTimes(7));
    await user.click(tab(/Todos/));
    await waitFor(() => expect(getRequirementsCount).toHaveBeenCalledTimes(14));
  });

  it('[PRY-13] each row shows ID, title, state, type, priority and the responsible person or «Sin asignar»', async () => {
    vi.mocked(getRequirements).mockResolvedValue([
      makeReq({
        id: 93,
        title: 'Analizar costos',
        state: 'analisis',
        type: 'mejora',
        priority: 'alta',
        responsiblePeople: [
          { id: 1, firstName: 'Ana', lastName: 'Gómez', isLeader: false },
          { id: 2, firstName: 'Juan', lastName: 'Pérez', isLeader: true },
        ],
      }),
      makeReq({ id: 94, title: 'Sin nadie' }),
    ] as never);
    renderSection();

    const table = await screen.findByRole('table', { name: 'Requisitos del proyecto' });
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['ID', 'Título', 'Estado', 'Tipo', 'Prioridad', 'Responsable']);
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveAttribute('href', '/requirements/93');
    const cells = within(first).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells.slice(0, 5)).toEqual(['93', 'Analizar costos', 'Análisis', 'Mejora', 'Alta']);
    expect(cells[5]).toMatch(/Juan Pérez$/);
    expect(second).toHaveTextContent('Sin asignar');
  });

  it('[PRY-13] «Ver en Requisitos» opens «Requisitos» filtered by the project', () => {
    renderSection();
    expect(screen.getByRole('link', { name: /Ver en Requisitos/ })).toHaveAttribute(
      'href',
      '/requirements?projectId=1'
    );
  });

  it('[PRY-13] 5 per page: with 32 open the pager reaches page 7 and asks the api for it', async () => {
    const user = userEvent.setup();
    vi.mocked(getRequirements).mockResolvedValue(
      Array.from({ length: 5 }, (_, i) => makeReq({ id: i + 1, title: `Req ${i + 1}` })) as never
    );
    renderSection();
    const nav = await screen.findByRole('navigation', { name: 'Paginación' });
    await waitFor(() => expect(within(nav).getByRole('button', { name: 'Página 7' })).toBeInTheDocument());
    expect(within(nav).queryByRole('button', { name: 'Página 8' })).toBeNull();
    expect(screen.getByText('5 de 32 abiertos')).toBeInTheDocument();
    await user.click(within(nav).getByRole('button', { name: 'Página 7' }));
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: OPEN, page: 7, limit: 5 })
    );
  });

  it('without requirements it says so and the pager is disabled', async () => {
    mockCounts(Object.fromEntries(Object.keys(DEFAULT_COUNTS).map((s) => [s, 0])));
    renderSection();
    expect(await screen.findByText('No se encontraron requisitos')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Paginación' });
    expect(within(nav).getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
  });

  it('a failed count counts as 0 and the rest stay right', async () => {
    mockCounts({ revision: 'error' });
    renderSection();
    await waitFor(() => expect(tab(/Abiertos/)).toHaveTextContent('28'));
    expect(tab(/Todos/)).toHaveTextContent('41');
  });

  it('if the page stops existing it goes to the last one, never below 1', async () => {
    const user = userEvent.setup();
    vi.mocked(getRequirements).mockResolvedValue(
      Array.from({ length: 5 }, (_, i) => makeReq({ id: i + 1 })) as never
    );
    const queryClient = renderSection();
    await user.click(await screen.findByRole('button', { name: 'Página 3' }));
    await waitFor(() => expect(getRequirements).toHaveBeenCalledWith(expect.objectContaining({ page: 3 })));

    mockCounts({ analisis: 6, planificacion: 0, en_cola: 0, desarrollo: 0, revision: 0 });
    await queryClient.invalidateQueries({ queryKey: ['requirements-count'] });
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: OPEN, page: 2, limit: 5 })
    );

    mockCounts({ analisis: 0, planificacion: 0, en_cola: 0, desarrollo: 0, revision: 0 });
    await queryClient.invalidateQueries({ queryKey: ['requirements-count'] });
    await waitFor(() =>
      expect(getRequirements).toHaveBeenLastCalledWith({ projectId: 1, state: OPEN, page: 1, limit: 5 })
    );
  });
});
