import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as requirementsApi from '../../services/requirementsApi';
import { RequirementList } from './RequirementList';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();
let mockSession: unknown = { data: { user: { zitadelId: 'sub-ana' } } };

vi.mock('../../services/requirementsApi', () => ({
  getRequirements: vi.fn(),
  getRequirementsCount: vi.fn(),
  getRequirementsCounts: vi.fn(),
}));

vi.mock('@/features/projects/services/projectsApi', () => ({
  getProjects: vi.fn().mockResolvedValue([
    { id: 3, name: 'Tres' },
    { id: 7, name: 'Siete' },
  ]),
  getProjectById: vi.fn().mockResolvedValue({ id: 9, name: 'Nueve terminado' }),
}));

vi.mock('@/features/clients/services/clientsApi', () => ({
  getClientById: vi.fn().mockResolvedValue({ id: 12, name: 'Grava' }),
}));

vi.mock('@/features/auth/services/personsApi', () => ({
  getPersons: vi.fn().mockResolvedValue([
    { id: 2, firstName: 'Ana', lastName: 'Pérez', userId: 'sub-ana' },
    { id: 4, firstName: 'Juan', lastName: 'Gómez', userId: 'sub-juan' },
  ]),
}));

vi.mock('@/lib/auth', () => ({
  auth: () => Promise.resolve(null),
}));

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => mockSession),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/requirements',
  useSearchParams: () => mockSearchParams,
}));

const mockRequirement = {
  id: 5,
  title: 'Req test',
  description: '## Descripción',
  type: 'funcionalidad' as const,
  priority: 'alta' as const,
  state: 'analisis' as const,
  visibilityLevel: 'public' as const,
  estimatedFinishDate: '2026-06-30',
  projectId: 1,
  project: { id: 1, name: 'PRJ-1' },
  responsiblePeople: [{ id: 2, firstName: 'Ana', lastName: 'Pérez', isLeader: true }],
  createdBy: 'ivan@grava.io',
  creator: { id: 'u1', name: 'Iván López', email: 'ivan@grava.io' },
  tags: [{ key: 'cliente', value: 'Grava' }],
  createdAt: '2026-06-21T00:00:00Z',
  updatedAt: '2026-06-21T00:00:00Z',
  scope: null,
  technicalSolution: null,
  acceptanceCriteria: null,
};

const COUNTS = {
  state: {
    analisis: 4,
    planificacion: 1,
    en_cola: 0,
    desarrollo: 6,
    revision: 2,
    resuelto: 9,
    cancelado: 0,
  },
  type: { funcionalidad: 3, mejora: 2, incidencia: 1, otro: 0, sin_tipo: 4 },
  priority: { urgente: 1, alta: 2, media: 3, baja: 0, sin_prioridad: 4 },
};

function renderList() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <RequirementList />
    </QueryClientProvider>
  );
}

const lastPushed = () => {
  const url = mockPush.mock.calls[mockPush.mock.calls.length - 1][0] as string;
  return new URL(url, 'http://x');
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSearchParams = new URLSearchParams();
  mockSession = { data: { user: { zitadelId: 'sub-ana' } } };
  vi.mocked(requirementsApi.getRequirements).mockResolvedValue([mockRequirement]);
  vi.mocked(requirementsApi.getRequirementsCount).mockResolvedValue(32);
  vi.mocked(requirementsApi.getRequirementsCounts).mockResolvedValue(COUNTS);
});

describe('RequirementList — table', () => {
  it('TS-1: the table shows the columns of the design plus «Hs. Trab.» before «Creación» (S-045)', async () => {
    renderList();
    await waitFor(() => {
      const headerTexts = Array.from(document.querySelectorAll('thead th')).map((th) =>
        th.textContent?.trim()
      );
      expect(headerTexts).toEqual([
        'ID',
        'Título',
        'Proyecto',
        'Tipo',
        'Estado',
        'Prioridad',
        'Responsable',
        'Hs. Trab.',
        'Creación',
      ]);
    });
  });

  it('TS-2: the state shows as a pill; «Análisis» has the analysis family (requirement 134)', async () => {
    renderList();
    const cell = await screen.findByRole('cell', { name: 'Análisis' });
    expect(within(cell).getByText('Análisis').closest('span')?.parentElement?.className).toMatch(
      /familyAnalysis/
    );
  });

  it('with more than one responsible shows «Nombre +N» with the whole list as title', async () => {
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([
      {
        ...mockRequirement,
        responsiblePeople: [
          { id: 2, firstName: 'Ana', lastName: 'Pérez', isLeader: true },
          { id: 3, firstName: 'Juan', lastName: 'Gómez', isLeader: false },
        ],
      },
    ]);
    renderList();
    const row = (await screen.findByText('Req test')).closest('tr') as HTMLElement;
    const who = within(row).getByText('Ana Pérez').parentElement as HTMLElement;
    expect(who).toHaveTextContent('Ana Pérez+1');
    expect(who).toHaveAttribute('title', 'Ana Pérez, Juan Gómez');
  });

  it('without responsible people shows «Sin asignar»; without a project, «—»', async () => {
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([
      { ...mockRequirement, responsiblePeople: [], project: null },
    ]);
    renderList();
    expect(await screen.findByText('Sin asignar')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('the title of the row links to /requirements/{id}', async () => {
    renderList();
    const link = await screen.findByRole('link', { name: 'Req test' });
    expect(link).toHaveAttribute('href', '/requirements/5');
  });

  it('S-045: «Hs. Trab.» formats 150 minutes as «2h 30m» and 0 as «—»', async () => {
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([
      { ...mockRequirement, id: 5, totalMinutes: 150 },
      { ...mockRequirement, id: 6, title: 'Otro', totalMinutes: 0 },
    ]);
    renderList();
    expect(await screen.findByText('2h 30m')).toBeInTheDocument();
    const row = screen.getByText('Otro').closest('tr') as HTMLElement;
    expect(row.querySelectorAll('td')[7].textContent).toBe('—');
  });

  it('S-045: the list always asks the api for «totalMinutes», never from the address', async () => {
    renderList();
    await waitFor(() => {
      expect(requirementsApi.getRequirements).toHaveBeenCalledWith(
        expect.objectContaining({ include: 'totalMinutes' })
      );
    });
  });
});

describe('RequirementList — listing (block LIS)', () => {
  it('[REQ-25] [LIS-04] opened without filters applies «En curso» and marks it with its count', async () => {
    renderList();
    await waitFor(() => {
      expect(requirementsApi.getRequirements).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'planificacion,en_cola,desarrollo,revision',
          sort: 'recent',
          page: 1,
          limit: 25,
        })
      );
    });
    const quick = await screen.findByRole('button', { name: 'Filtro rápido: En curso' });
    await waitFor(() => expect(quick).toHaveTextContent('32'));
  });

  it('[LIS-04] reads filters, search, order, page and size from the address', async () => {
    mockSearchParams = new URLSearchParams(
      'priority=urgente,alta&projectId=3&search=login&sort=priority&page=2&limit=10'
    );
    renderList();
    await waitFor(() => {
      expect(requirementsApi.getRequirements).toHaveBeenCalledWith(
        expect.objectContaining({
          priority: 'urgente,alta',
          projectId: '3',
          search: 'login',
          sort: 'priority',
          page: 2,
          limit: 10,
        })
      );
    });
    const call = vi.mocked(requirementsApi.getRequirements).mock.calls[0][0];
    expect(call).not.toHaveProperty('state');
  });

  it('[LIS-05] the quick filter menu shows each option with its count and the footer text', async () => {
    vi.mocked(requirementsApi.getRequirementsCount).mockImplementation((filters) =>
      Promise.resolve(
        filters?.personId ? 3 : filters?.priority ? 7 : filters?.state === 'analisis' ? 4 : 12
      )
    );
    mockSearchParams = new URLSearchParams('search=api');
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
    const menu = await screen.findByRole('menu', { name: 'Filtro rápido' });
    await waitFor(() => {
      expect(within(menu).getByRole('menuitemradio', { name: /En curso.*12/ })).toBeInTheDocument();
      expect(
        within(menu).getByRole('menuitemradio', { name: /En análisis.*4/ })
      ).toBeInTheDocument();
      expect(
        within(menu).getByRole('menuitemradio', { name: /Asignados a mí.*3/ })
      ).toBeInTheDocument();
      expect(
        within(menu).getByRole('menuitemradio', { name: /Prioridad alta.*7/ })
      ).toBeInTheDocument();
    });
    expect(menu).toHaveTextContent(
      'Cada filtro rápido completa varios filtros a la vez. Si después cambiás alguno, deja de estar marcado.'
    );
    // Each count is asked with the search of the moment.
    expect(requirementsApi.getRequirementsCount).toHaveBeenCalledWith(
      expect.objectContaining({ priority: 'urgente,alta', search: 'api' })
    );
  });

  it('[LIS-02] [DEC-48] choosing «Prioridad alta» replaces the filters with Urgente and Alta and keeps the search', async () => {
    mockSearchParams = new URLSearchParams(
      'state=analisis&type=mejora&projectId=3&search=api&page=3'
    );
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Prioridad alta/ }));
    const url = lastPushed();
    expect(url.searchParams.get('priority')).toBe('urgente,alta');
    expect(url.searchParams.get('search')).toBe('api');
    expect(url.searchParams.has('state')).toBe(false);
    expect(url.searchParams.has('type')).toBe(false);
    expect(url.searchParams.has('projectId')).toBe(false);
    expect(url.searchParams.has('page')).toBe(false);
  });

  it('[LIS-03] with filters of no quick filter the button says «Filtro rápido», neutral, without a number', async () => {
    mockSearchParams = new URLSearchParams('state=analisis&type=mejora');
    renderList();
    const quick = await screen.findByRole('button', { name: 'Filtro rápido' });
    expect(quick).toHaveTextContent(/^Filtro rápido$/);
    expect(quick.className).toMatch(/qfOff/);
  });

  it('[LIS-03] the key filter unmarks the quick filter; the search does not', async () => {
    mockSearchParams = new URLSearchParams('state=analisis&search=x');
    const { unmount } = renderList();
    expect(
      await screen.findByRole('button', { name: 'Filtro rápido: En análisis' })
    ).toBeInTheDocument();
    unmount();
    mockSearchParams = new URLSearchParams('state=analisis&projectId=3');
    renderList();
    expect(await screen.findByRole('button', { name: 'Filtro rápido' })).toBeInTheDocument();
  });

  it('[LIS-01] «Filtros» shows how many groups of the panel are in use', async () => {
    mockSearchParams = new URLSearchParams('state=analisis,desarrollo&priority=alta&personId=4');
    renderList();
    const button = await screen.findByRole('button', { name: /Filtros/ });
    expect(button).toHaveTextContent('3');
  });

  it('[LIS-06] the panel chips show the counts of the api, asked with the same filters', async () => {
    mockSearchParams = new URLSearchParams('state=analisis&search=api');
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Filtros/ }));
    const panel = await screen.findByRole('group', { name: 'Tipo' });
    await waitFor(() => {
      expect(within(panel).getByRole('button', { name: /Sin tipo/ })).toHaveTextContent(
        'Sin tipo4'
      );
    });
    expect(screen.getByRole('group', { name: 'Prioridad' })).toHaveTextContent('Urgente1');
    expect(requirementsApi.getRequirementsCounts).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'analisis', search: 'api' })
    );
  });

  it('[LIS-06] picking a chip adds it to its group and goes back to the first page', async () => {
    mockSearchParams = new URLSearchParams('state=analisis&page=2');
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Filtros/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Desarrollo/ }));
    const url = lastPushed();
    expect(url.searchParams.get('state')).toBe('analisis,desarrollo');
    expect(url.searchParams.has('page')).toBe(false);
  });

  it('[LIS-E1] when the counts fail the listing and its filters work, without numbers', async () => {
    vi.mocked(requirementsApi.getRequirementsCounts).mockRejectedValue(new Error('boom'));
    vi.mocked(requirementsApi.getRequirementsCount).mockRejectedValue(new Error('boom'));
    renderList();
    expect(await screen.findByText('Req test')).toBeInTheDocument();
    const quick = await screen.findByRole('button', { name: 'Filtro rápido: En curso' });
    await waitFor(() => expect(requirementsApi.getRequirementsCounts).toHaveBeenCalled());
    expect(quick.textContent).not.toMatch(/\d/);
    fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));
    const state = await screen.findByRole('group', { name: 'Estado' });
    expect(within(state).getByRole('button', { name: 'Análisis' })).toBeInTheDocument();
  });

  it('[LIS-07] «Filtrando por» shows each filter; «Limpiar» removes them all and keeps the search', async () => {
    mockSearchParams = new URLSearchParams('state=analisis&priority=urgente,alta&search=api');
    renderList();
    const line = await screen.findByText('Filtrando por');
    const bar = line.parentElement as HTMLElement;
    expect(bar).toHaveTextContent('Estado');
    expect(bar).toHaveTextContent('Urgente, Alta');
    fireEvent.click(within(bar).getByRole('button', { name: 'Limpiar' }));
    const url = lastPushed();
    expect(url.searchParams.get('search')).toBe('api');
    expect(url.searchParams.get('state')).toBe('all');
    expect(url.searchParams.has('priority')).toBe(false);
  });

  it('[LIS-04] after «Limpiar» the address keeps the panel empty instead of the default quick filter', async () => {
    mockSearchParams = new URLSearchParams('state=all');
    renderList();
    await waitFor(() => expect(requirementsApi.getRequirements).toHaveBeenCalled());
    const call = vi.mocked(requirementsApi.getRequirements).mock.calls[0][0];
    expect(call).not.toHaveProperty('state');
    expect(await screen.findByRole('button', { name: 'Filtro rápido' })).toBeInTheDocument();
  });

  it('[LIS-08] an empty listing with filters says «Ningún requisito coincide» and its exit applies «En curso» without the search', async () => {
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([]);
    mockSearchParams = new URLSearchParams('state=analisis&search=zzz');
    renderList();
    expect(await screen.findByText('Ningún requisito coincide')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros y búsqueda' }));
    const url = lastPushed();
    expect(url.searchParams.has('search')).toBe(false);
    expect(url.searchParams.get('state')).toBe('planificacion,en_cola,desarrollo,revision');
  });

  it('[LIS-08] with the default quick filter and no search, the exit removes every filter', async () => {
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([]);
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Limpiar filtros y búsqueda' }));
    expect(lastPushed().searchParams.get('state')).toBe('all');
  });

  it('[LIS-09] the foot reads «{desde}–{hasta} de {total} requisitos» with 10, 25 and 50 rows', async () => {
    mockSearchParams = new URLSearchParams('page=2');
    renderList();
    await waitFor(() => {
      expect(document.body).toHaveTextContent('26–32 de 32 requisitos');
    });
    const size = screen.getByRole('combobox', { name: /por página/i });
    expect(size).toHaveTextContent('25');
    fireEvent.click(size);
    const options = (await screen.findAllByRole('option')).map((option) =>
      option.textContent?.trim()
    );
    expect(options).toEqual(['10 por página', '25 por página', '50 por página']);
  });

  it('[LIS-04] a second change made before the address moves keeps the first one', async () => {
    // The mocked router never moves the address: the order is still pending when the size changes.
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /^Ordenar:/ }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Prioridad' }));
    expect(lastPushed().searchParams.get('sort')).toBe('priority');
    fireEvent.click(screen.getByRole('combobox', { name: /por página/i }));
    fireEvent.click(await screen.findByRole('option', { name: '10 por página' }));
    const url = lastPushed();
    expect(url.searchParams.get('sort')).toBe('priority');
    expect(url.searchParams.get('limit')).toBe('10');
  });

  it('[LIS-09] a page that no longer exists shows the last one', async () => {
    mockSearchParams = new URLSearchParams('page=9');
    renderList();
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    const url = new URL(mockReplace.mock.calls[0][0] as string, 'http://x');
    expect(url.searchParams.get('page')).toBe('2');
  });

  it('[LIS-09] changing the page keeps the filters in the address', async () => {
    mockSearchParams = new URLSearchParams('priority=alta');
    renderList();
    const nav = await screen.findByRole('navigation', { name: 'Paginación' });
    fireEvent.click(await within(nav).findByRole('button', { name: 'Página 2' }));
    const url = lastPushed();
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('priority')).toBe('alta');
  });

  it('[LIS-10] touching the project of a row filters the listing by it', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'PRJ-1' }));
    const url = lastPushed();
    expect(url.searchParams.get('projectId')).toBe('1');
    expect(url.searchParams.get('state')).toBe('planificacion,en_cola,desarrollo,revision');
  });

  it('[REQ-25] the order offers the five orders of the product and sends the chosen one (requirement 134 bug)', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Orden/ }));
    const names = screen.getAllByRole('menuitemradio').map((item) => item.textContent);
    expect(names).toEqual([
      'Más recientes',
      'Más antiguos',
      'Proyecto (A–Z)',
      'Estado',
      'Prioridad',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Proyecto (A–Z)' }));
    expect(lastPushed().searchParams.get('sort')).toBe('project');
  });

  it('[REQ-25] the actor of «Ver en Requisitos» goes with the default quick filter and shows as «Actor»', async () => {
    mockSearchParams = new URLSearchParams('clientId=12');
    renderList();
    await waitFor(() => {
      expect(requirementsApi.getRequirements).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: '12',
          state: 'planificacion,en_cola,desarrollo,revision',
        })
      );
    });
    const token = await screen.findByRole('button', { name: /Quitar filtro Actor/ });
    await waitFor(() => expect(token.parentElement).toHaveTextContent('Grava'));
    fireEvent.click(token);
    const url = lastPushed();
    expect(url.searchParams.has('clientId')).toBe(false);
    expect(url.searchParams.get('state')).toBe('planificacion,en_cola,desarrollo,revision');
  });

  it('[LIS-11] the Responsable combo puts «{Nombre} (yo)» first, and the token says «Yo»', async () => {
    mockSearchParams = new URLSearchParams('personId=2');
    renderList();
    expect(
      await screen.findByRole('button', { name: /Quitar filtro Responsable/ })
    ).toBeInTheDocument();
    const line = screen.getByText('Filtrando por').parentElement as HTMLElement;
    await waitFor(() => expect(line).toHaveTextContent('ResponsableYo'));
    // «Asignados a mí» is exactly Responsable: yo.
    expect(
      screen.getByRole('button', { name: 'Filtro rápido: Asignados a mí' })
    ).toBeInTheDocument();
  });

  it('[LIS-11] without a linked person «Asignados a mí» is not offered', async () => {
    mockSession = { data: { user: { zitadelId: 'sub-sin-persona' } } };
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
    const menu = await screen.findByRole('menu', { name: 'Filtro rápido' });
    expect(within(menu).queryByRole('menuitemradio', { name: /Asignados a mí/ })).toBeNull();
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(3);
  });

  it('[LIS-01] «/» takes the focus to the search unless the person is writing in a field', async () => {
    renderList();
    const search = await screen.findByRole('searchbox', { name: 'Buscar requisito' });
    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(search);
    search.blur();
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    fireEvent.keyDown(other, { key: '/' });
    expect(document.activeElement).toBe(other);
    other.remove();
  });
});
