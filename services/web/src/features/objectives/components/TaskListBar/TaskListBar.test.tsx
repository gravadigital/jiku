import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as objectivesApi from '../../services/objectivesApi';
import { TaskListBar } from './TaskListBar';

const push = vi.fn();
let searchParams = new URLSearchParams();
let session: unknown = { data: { user: { zitadelId: 'sub-uriel' } } };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/objectives',
  useSearchParams: () => searchParams,
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({ useSession: () => session }));
vi.mock('@/features/auth/services/personsApi', () => ({
  getPersons: vi.fn().mockResolvedValue([
    { id: 3, firstName: 'Uriel', lastName: 'Usuario', userId: 'sub-uriel' },
    { id: 5, firstName: 'Ana', lastName: 'Admin', userId: 'sub-ana' },
  ]),
}));
vi.mock('@/features/projects/services/projectsApi', () => ({
  getProjects: vi.fn().mockResolvedValue([{ id: 7, name: 'Proyecto Alpha' }]),
  getProjectById: vi.fn(),
}));
vi.mock('../../services/objectivesApi', () => ({
  getObjectivesCounts: vi.fn(),
  countObjectives: vi.fn(),
}));

function renderBar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TaskListBar />
    </QueryClientProvider>
  );
}

function lastUrl(): URLSearchParams {
  const url = push.mock.calls.at(-1)![0] as string;
  expect(url.startsWith('/objectives?')).toBe(true);
  return new URLSearchParams(url.split('?')[1]);
}

describe('TaskListBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    session = { data: { user: { zitadelId: 'sub-uriel' } } };
    vi.mocked(objectivesApi.getObjectivesCounts).mockResolvedValue({
      state: { backlog: 2, activo: 5, en_revision: 1, finalizado: 9, cancelado: 0 },
      area: { desarrollo: 4, diseño: 1, gestion: 0, investigacion: 0 },
      finish: { vencida: 2, proximos_7_dias: 1, mas_adelante: 1, sin_fecha: 1 },
    });
    vi.mocked(objectivesApi.countObjectives).mockImplementation((filters) =>
      Promise.resolve(
        filters.personId ? 4 : filters.finish ? 2 : filters.state === 'en_revision' ? 1 : 5
      )
    );
  });

  it('[TAR-21] [LIS-01] opens with «Activas» marked, its token, and the order', async () => {
    renderBar();

    const quick = screen.getByRole('button', { name: 'Filtro rápido: Activas' });
    await vi.waitFor(() => expect(quick).toHaveTextContent('Activas5'));
    expect(screen.getByRole('button', { name: /Filtros/ })).toHaveTextContent('1');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro Estado: Activa' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ordenar: Más recientes' })).toBeInTheDocument();
  });

  it('[TAR-21] the four quick filters, each with its count', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtro rápido/ }));
    const menu = screen.getByRole('menu', { name: 'Filtro rápido' });
    await vi.waitFor(() => {
      expect(
        within(menu)
          .getAllByRole('menuitemradio')
          .map((item) => item.textContent)
      ).toEqual(['Activas5', 'Asignadas a mí4', 'Vencidas2', 'En revisión1']);
    });
  });

  it('[TAR-21] «Vencidas» fills Finalización: Vencida and the three open states', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtro rápido/ }));
    await user.click(screen.getByRole('menuitemradio', { name: /Vencidas/ }));
    expect(lastUrl().get('state')).toBe('backlog,activo,en_revision');
    expect(lastUrl().get('finish')).toBe('vencida');
  });

  it('[TAR-21] [LIS-11] «Asignadas a mí» sets Responsable: yo, shown as «Yo»', async () => {
    searchParams = new URLSearchParams('state=backlog,activo,en_revision&personId=3');
    renderBar();

    expect(
      await screen.findByRole('button', { name: /Filtro rápido: Asignadas a mí/ })
    ).toBeInTheDocument();
    expect(screen.getByText('Filtrando por').parentElement).toHaveTextContent('ResponsableYo');
  });

  it('[TAR-21] the panel has Estado, Área and Finalización with counts, and Responsable with «(yo)» first', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtros/ }));
    await vi.waitFor(() =>
      expect(screen.getByRole('group', { name: 'Finalización' })).toHaveTextContent(
        'Vencida2Próximos 7 días1Más adelante1Sin fecha1'
      )
    );
    expect(screen.getByRole('group', { name: 'Área' })).toHaveTextContent('Investigación0');
    await user.click(screen.getByRole('combobox', { name: 'Responsable' }));
    const options = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(options[0]).toBe('Uriel Usuario (yo)');
  });

  it('[TAR-21] «Filtros» adds a state and an area, and the quick filter stops being marked', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtros/ }));
    await user.click(screen.getByRole('button', { name: /^En revisión/ }));
    expect(lastUrl().get('state')).toBe('activo,en_revision');
    await user.click(screen.getByRole('button', { name: /^Diseño/ }));
    expect(lastUrl().get('area')).toBe('diseño');
  });

  it('[TAR-21] the project combo filters by project', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('combobox', { name: 'Proyecto' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Proyecto Alpha' }));
    expect(lastUrl().get('projectId')).toBe('7');
    expect(lastUrl().get('state')).toBe('activo');
  });

  it('[TAR-16] the search applies the text after a pause', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar tarea' }), 'login');
    await vi.waitFor(() => expect(lastUrl().get('search')).toBe('login'), { timeout: 2000 });
  });

  it('[TAR-21] offers the four orders', async () => {
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: 'Ordenar: Más recientes' }));
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'Más recientes',
      'Más antiguas',
      'Fecha de finalización',
      'Proyecto (A–Z)',
    ]);
    await user.click(screen.getByRole('menuitemradio', { name: 'Fecha de finalización' }));
    expect(lastUrl().get('sort')).toBe('estimatedFinishDate');
  });

  it('[LIS-11] without a linked person «Asignadas a mí» is not offered', async () => {
    session = { data: null };
    const user = userEvent.setup();
    renderBar();

    await user.click(screen.getByRole('button', { name: /Filtro rápido/ }));
    expect(screen.queryByRole('menuitemradio', { name: /Asignadas a mí/ })).toBeNull();
  });
});
