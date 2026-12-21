import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as objectivesApi from '../../services/objectivesApi';
import { ObjectivesTable } from './ObjectivesTable';
import type { ObjectiveFilters } from '@/features/objectives';

const pushSpy = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushSpy }),
  useSearchParams: () => currentSearchParams,
}));
vi.mock('../../services/objectivesApi');
vi.mock('@/features/auth', () => ({ usePersons: () => ({ data: [] }) }));
vi.mock('@/features/projects', () => ({ useProjects: () => ({ data: [] }) }));

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

const baseFilters: ObjectiveFilters = {
  area: null,
  limit: 20,
  page: 1,
  personId: null,
  projectId: null,
  projectName: null,
  search: null,
  sort: '-createdAt',
  state: 'activo',
};

beforeEach(() => {
  vi.clearAllMocks();
  currentSearchParams = new URLSearchParams();
});

const task = (over: Record<string, unknown> = {}, id = 1) => ({
  id,
  area: 'desarrollo',
  createdAt: '2026-01-01T00:00:00.000Z',
  estimatedFinishDate: null,
  finishedAt: null,
  persons: [],
  priority: 0,
  project: { id: 1, name: 'Proyecto Alpha' },
  state: 'activo',
  title: `Tarea ${id}`,
  workedMinutes: 0,
  visibilityLevel: 'internal',
  ...over,
});

const renderTasks = async (tasks: unknown[], total = tasks.length, filters = baseFilters) => {
  vi.mocked(objectivesApi.getObjectivesCount).mockResolvedValue(total);
  vi.mocked(objectivesApi.getObjectives).mockResolvedValue(tasks as any);
  return render(await ObjectivesTable({ filters }), { wrapper: createWrapper() });
};

describe('ObjectivesTable', () => {
  it('[TAR-21] (requirement 134) shows the columns of the design, keeping Prioridad', async () => {
    await renderTasks([task()]);

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual([
      'ID',
      'Tarea',
      'Proyecto',
      'Área',
      'Estado',
      'Prioridad',
      'Responsable',
      'Horas',
      'Finalización',
    ]);
    screen
      .getAllByRole('columnheader')
      .forEach((header) => expect(header).toHaveAttribute('scope', 'col'));
  });

  it('[TAR-21] each row has its id, the link to the task, area, priority and hours', async () => {
    await renderTasks([task({ title: 'Migrar formulario', priority: 4, workedMinutes: 95 }, 3)]);

    expect(screen.getByRole('link', { name: 'Migrar formulario' })).toHaveAttribute(
      'href',
      '/objectives/3'
    );
    const row = screen.getByRole('link', { name: 'Migrar formulario' }).closest('tr')!;
    // tareas.html: the id is the bare number, mono and muted, no «#».
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent(/^3$/);
    expect(row).toHaveTextContent('Proyecto Alpha');
    expect(row).toHaveTextContent('Desarrollo');
    expect(row).toHaveTextContent('Urgente');
    expect(row).toHaveTextContent('1h 35m');
  });

  it('[TAR-21] shows one responsable, the leader, and «+N» for the rest', async () => {
    await renderTasks([
      task({
        persons: [
          { id: 2, firstName: 'Uriel', lastName: 'Usuario', PersonObjective: { isLeader: false } },
          { id: 1, firstName: 'Ana', lastName: 'Admin', PersonObjective: { isLeader: true } },
          { id: 3, firstName: 'Elena', lastName: 'Externa', PersonObjective: { isLeader: false } },
        ],
      }),
    ]);

    const row = screen.getByRole('link', { name: 'Tarea 1' }).closest('tr')!;
    expect(row).toHaveTextContent('Ana Admin');
    expect(row).toHaveTextContent('+2');
    expect(row).not.toHaveTextContent('Uriel Usuario');
  });

  it('[TAR-21] the state is changed in place, with the whole task', async () => {
    vi.mocked(objectivesApi.updateObjective).mockResolvedValue({} as any);
    await renderTasks([
      task({
        description: 'Texto',
        estimatedFinishDate: '2026-12-20',
        persons: [
          { id: 1, firstName: 'Ana', lastName: 'Admin', PersonObjective: { isLeader: true } },
        ],
      }),
    ]);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Activa/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'En revisión' }));

    expect(objectivesApi.updateObjective).toHaveBeenCalledWith(1, {
      title: 'Tarea 1',
      state: 'en_revision',
      area: 'desarrollo',
      priority: 0,
      personIds: [1],
      requirementId: null,
      visibilityLevel: 'internal',
      description: 'Texto',
      estimatedFinishDate: '2026-12-20',
    });
  });

  it('S-056 TS-4: the empty listing says «No hay tareas que coincidan con estos filtros.» politely', async () => {
    await renderTasks([]);

    const empty = screen.getByText('No hay tareas que coincidan con estos filtros.');
    expect(empty.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TS-24 (S-037): the footer counts the tasks and pages to /objectives, with at most 10 numbers', async () => {
    currentSearchParams = new URLSearchParams('page=15');
    await renderTasks([task()], 600, { ...baseFilters, page: 15 });

    expect(screen.getByText('tareas', { exact: false })).toHaveTextContent('281–300 de 600 tareas');
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Página \d+$/ }).length).toBeLessThanOrEqual(10);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Página 17' }));

    const calledWith = pushSpy.mock.calls[0][0] as string;
    expect(calledWith.startsWith('/objectives?')).toBe(true);
    expect(new URLSearchParams(calledWith.split('?')[1]).get('page')).toBe('17');
  });

  it('[TAR-21] (requirement 134) the footer is one row under the table, not inside its scroll region', async () => {
    await renderTasks([task()], 40);

    const region = screen.getByRole('region', { name: 'Tabla de tareas' });
    const pager = screen.getByRole('navigation', { name: 'Paginación' });
    expect(region.contains(pager)).toBe(false);
    expect(region.parentElement?.contains(pager)).toBe(true);
  });
});

describe('[TAR-32] estimated close', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 26, 10, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  const finishCell = () =>
    screen.getByRole('link', { name: 'Tarea 1' }).closest('tr')!.lastElementChild!;

  it('TS-15: overdue by 3 working days and open: red with a dot and «Vencida hace 3 días»', async () => {
    await renderTasks([task({ estimatedFinishDate: '2026-10-21' })]);
    const date = screen.getByText('21/10/2026');
    expect(date).toHaveAttribute('title', 'Vencida hace 3 días');
    expect(date.className).toMatch(/overdue/);
    expect(date.querySelector('i')).not.toBeNull();
  });

  it.each([
    ['TS-16: null date', null],
    ['TS-17: empty date', ''],
    ['TS-18: invalid text', 'abc'],
    ['TS-19: not ISO', '31/12/2026'],
  ])('%s shows «No definida» and no deadline', async (_name, value) => {
    const { container } = await renderTasks([task({ estimatedFinishDate: value })]);
    expect(finishCell()).toHaveTextContent('No definida');
    expect(container.querySelector('[title]')).toBeNull();
  });

  it('TS-20: a future date says how many days are left', async () => {
    await renderTasks([task({ estimatedFinishDate: '2026-10-29' })]);
    expect(screen.getByText('29/10/2026')).toHaveAttribute('title', 'Faltan 3 días');
  });

  it('TS-21: due today', async () => {
    await renderTasks([task({ estimatedFinishDate: '2026-10-26' })]);
    expect(screen.getByText('26/10/2026')).toHaveAttribute('title', 'Vence hoy');
  });

  it('TS-22: overdue but closed is not red', async () => {
    await renderTasks([task({ estimatedFinishDate: '2026-10-21', state: 'finalizado' })]);
    const date = screen.getByText('21/10/2026');
    expect(date.className).not.toMatch(/overdue/);
    expect(date).not.toHaveAttribute('title');
  });

  it('TS-27: real data 1901-08-09T04:16:48.000Z is a valid YYYY-MM-DD: reported, not hidden (DD-6)', async () => {
    await renderTasks([task({ estimatedFinishDate: '1901-08-09T04:16:48.000Z' })]);
    expect(screen.getByText('09/08/1901')).toHaveAttribute('title', 'Vencida hace 32666 días');
  });

  it('[708-AC-01] counts the deadline from the day of JIKU_TIME_ZONE, read on the server', async () => {
    const original = process.env.JIKU_TIME_ZONE;
    process.env.JIKU_TIME_ZONE = 'Asia/Tokyo';
    try {
      // Thursday 2026-12-03 16:00 UTC = Friday 2026-12-04 01:00 in Tokyo (13:00 in Buenos Aires).
      vi.setSystemTime(new Date('2026-12-03T16:00:00Z'));
      await renderTasks([task({ estimatedFinishDate: '2026-12-04' })]);
      expect(screen.getByText('04/12/2026')).toHaveAttribute('title', 'Vence hoy');
    } finally {
      if (original === undefined) delete process.env.JIKU_TIME_ZONE;
      else process.env.JIKU_TIME_ZONE = original;
    }
  });
});
