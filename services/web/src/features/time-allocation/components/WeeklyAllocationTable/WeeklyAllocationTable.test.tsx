import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useHoursPerDay } from '../../hooks/useHoursPerDay';
import { useSaveAllocations } from '../../hooks/useSaveAllocations';
import { useWeekAllocations } from '../../hooks/useWeekAllocations';
import { WeeklyAllocationTable } from './WeeklyAllocationTable';

vi.mock('next-auth/react', () => ({ useSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));
vi.mock('../../hooks/useWeekAllocations', () => ({ useWeekAllocations: vi.fn() }));
vi.mock('../../hooks/useHoursPerDay', () => ({ useHoursPerDay: vi.fn() }));
vi.mock('../../hooks/useSaveAllocations', () => ({ useSaveAllocations: vi.fn() }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockedUseSession = vi.mocked(useSession);
const mockedUseWeekAllocations = vi.mocked(useWeekAllocations);
const mockedUseHoursPerDay = vi.mocked(useHoursPerDay);
const mockedUseSaveAllocations = vi.mocked(useSaveAllocations);

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

const asQuery = (data: unknown, overrides: Record<string, unknown> = {}) =>
  ({ data, isLoading: false, isError: false, ...overrides }) as any;

const PERSONS = [
  { id: 1, firstName: 'Ana', lastName: 'Gomez' },
  { id: 2, firstName: 'Beto', lastName: 'Diaz' },
];

// «zona horaria del equipo» by default (requirement 704): the screen gets it from the server.
const TEAM_TZ = 'America/Argentina/Buenos_Aires';

const PROJECTS = [
  { id: 10, name: 'Proyecto X', code: 'PX', status: 'activo', type: 'comercial' },
  { id: 11, name: 'Proyecto Y', code: 'PY', status: 'activo', type: 'comercial' },
];

const ALLOCATIONS = [
  { id: 1, personId: 1, projectId: 10, minutes: 600, internal: false, dateFrom: '', dateTo: '' },
];

// El reloj se fija en un MIÉRCOLES, y es necesario para que la edición sea posible.
//
// `isWeekEditable` distingue el domingo del resto: en domingo exige `week > currentMonday`
// (estrictamente mayor, porque el domingo ya cierra la semana que arranca al día siguiente) y
// el resto de los días `week >= currentMonday`. Los tests fijan `weekStart: '2026-09-07'`, que
// es un lunes: con el reloj real, cada domingo `currentMonday` valía exactamente '2026-09-07',
// la comparación estricta fallaba y la tabla renderizaba en modo lectura — sin celdas
// editables ni botón de guardar.
//
// O sea: pasaban de lunes a sábado y fallaban los domingos. El reloj fijo saca el calendario de
// la ecuación, igual que `TZ: 'UTC'` saca la zona horaria en el config de Vitest.
//
// `shouldAdvanceTime` mantiene vivos los timers que `userEvent` necesita para sus esperas.
const MIERCOLES = new Date('2026-09-02T12:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(MIERCOLES);
  vi.clearAllMocks();
  mockedUseSession.mockReturnValue({ data: { user: { roles: [] } } } as any);
  mockedUseHoursPerDay.mockReturnValue(asQuery({ hoursPerDay: 6 }));
  mockedUseSaveAllocations.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('WeeklyAllocationTable — migración a Table variant matrix (S-058)', () => {
  it('TS-91: the matrix is a table: each person a column header and each project a row header', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: ALLOCATIONS,
        persons: PERSONS,
        projects: PROJECTS,
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    const table = screen.getByRole('table');
    expect(table).toBeInTheDocument();

    const personHeaders = within(table).getAllByRole('columnheader');
    expect(personHeaders.map((h) => h.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Ana'), expect.stringContaining('Beto')])
    );

    const rowHeaders = within(table).getAllByRole('rowheader');
    expect(rowHeaders.some((h) => h.textContent?.includes('Proyecto X'))).toBe(true);
    expect(rowHeaders.some((h) => h.textContent?.includes('Proyecto Y'))).toBe(true);
  });

  it('[ASG-02] «Asignación»: a column «{nombre} {inicial del apellido}.» per person, totals per project and per person, and the week navigation', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: ALLOCATIONS,
        persons: PERSONS,
        projects: PROJECTS,
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Asignación de tiempo' })
    ).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Ana G.' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Beto D.' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();

    // The project's total: 600 minutes of Ana are 10 hours (a third of 30 h, shown from its percentage).
    const rowOf = (name: string) =>
      within(table)
        .getAllByRole('row')
        .find((row) => within(row).queryByRole('rowheader', { name }))!;
    const projectCells = within(rowOf('Proyecto X')).getAllByRole('cell');
    expect(projectCells[projectCells.length - 1]).toHaveTextContent(/^10(\.0)?h$/);
    // Each person's total, in the «Total» row.
    const totals = within(rowOf('Total')).getAllByRole('cell');
    expect(totals[0]).toHaveTextContent(/· 10(\.0)?h$/);
    expect(totals[1]).toHaveTextContent(/· 0h$/);

    const nav = screen.getByRole('navigation', { name: 'Navegación de semana' });
    for (const name of ['Semana anterior', 'Esta semana', 'Semana siguiente']) {
      expect(within(nav).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('TS-93: sin proyectos, muestra EmptyState variant list con el microcopy exacto, sin role="alert"', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: [],
        persons: [],
        projects: [],
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(
      screen.getByText('No hay proyectos con asignaciones para esta semana.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el mensaje de error de sistema no comparte marcado con el EmptyState (mensaje-error, gap aceptado)', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery(undefined, { isError: true, data: undefined })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(
      screen.getByText('No se pudieron cargar las asignaciones. Intentá de nuevo más tarde.')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No hay proyectos con asignaciones para esta semana.')
    ).not.toBeInTheDocument();
  });

  it('TS-94: the week switcher is a nav named "Navegación de semana"', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: [],
        persons: [],
        projects: [],
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(screen.getByRole('navigation', { name: 'Navegación de semana' })).toBeInTheDocument();
  });

  // TS-94 (escenario exacto del Story Plan): 2026-09-28 (lunes) resuelve el cruce a octubre
  // al avanzar una semana, y "Esta semana" queda visible y marcada cuando corresponde.
  it('TS-94: the week switcher resuelve el cruce de mes (28 sep – 4 oct) y "Esta semana" nunca se oculta', () => {
    // Este test necesita OTRA fecha que la del beforeEach: el cruce de mes. Los timers ya
    // están falsos, así que basta con mover el reloj.
    vi.setSystemTime(new Date('2026-09-28T12:00:00Z'));

    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-28',
        weekEnd: '2026-10-02',
        allocations: [],
        persons: [],
        projects: [],
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    // El rango se lee con ambos meses (aparece dos veces: texto visible + región viva).
    expect(screen.getAllByText(/septiembre.*octubre|octubre.*septiembre/i).length).toBeGreaterThan(
      0
    );

    // "Esta semana" está visible (nunca oculta) y, al ser ya la semana actual, deshabilitada.
    const todayButton = screen.getByRole('button', { name: 'Esta semana' });
    expect(todayButton).toBeInTheDocument();
    expect(todayButton).toBeDisabled();

    // Retroceder una semana: "Esta semana" pasa a habilitada — nunca se oculta, sólo cambia
    // de estado. Vuelve a ser la semana actual sin necesidad de tocar el reloj del sistema.
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByRole('button', { name: 'Esta semana' })).not.toBeDisabled();

    vi.useRealTimers();
  });

  it('TS-95: rol admin (isEditable) muestra celdas editables con nombre accesible persona+proyecto', () => {
    mockedUseSession.mockReturnValue({ data: { user: { roles: ['admin'] } } } as any);
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: ALLOCATIONS,
        persons: PERSONS,
        projects: PROJECTS,
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    const editableField = screen.getByRole('textbox', {
      name: /Ana.*Proyecto X|Proyecto X.*Ana/i,
    });
    expect(editableField).toBeInTheDocument();
  });

  it('TS-95: rol user (sólo lectura) no muestra campos editables', () => {
    mockedUseSession.mockReturnValue({ data: { user: { roles: ['user'] } } } as any);
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: ALLOCATIONS,
        persons: PERSONS,
        projects: PROJECTS,
      })
    );

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('TS-96: el botón de guardar es Button primary con loading durante la mutación', () => {
    mockedUseSession.mockReturnValue({ data: { user: { roles: ['admin'] } } } as any);
    mockedUseWeekAllocations.mockReturnValue(
      asQuery({
        weekStart: '2026-09-07',
        weekEnd: '2026-09-11',
        allocations: ALLOCATIONS,
        persons: PERSONS,
        projects: PROJECTS,
      })
    );
    mockedUseSaveAllocations.mockReturnValue({ mutate: vi.fn(), isPending: true } as any);

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    // Button en loading reemplaza su label por el Loader del DS (comportamiento normativo
    // de Button, S-053): el nombre accesible pasa a "Cargando" y aria-busy="true".
    const saveButton = screen.getByRole('status', { name: 'Cargando' }).closest('button');
    expect(saveButton).toHaveAttribute('aria-busy', 'true');
  });

  it('TS-98: no importa axios, apiClient ni llama a fetch directamente', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './WeeklyAllocationTable.tsx'), 'utf8');
    expect(content).not.toMatch(/from ['"]axios['"]/);
    expect(content).not.toMatch(/apiClient/);
    expect(content).not.toMatch(/\bfetch\(/);
  });

  it('the matrix is drawn with ARIA table roles, not an ad-hoc <table>', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './WeeklyAllocationTable.tsx'), 'utf8');
    expect(content).not.toMatch(/<table/);
  });
});

describe('WeeklyAllocationTable — preload of the previous week (ASG-10)', () => {
  // Each week answers with its own data, like the TanStack Query cache does: `undefined` is a
  // week still loading. A disabled query with cached data still returns it, so `enabled` does
  // not hide what is there; the mock records it so the tests can see what was fetched.
  let weeks: Record<string, unknown>;

  const weekData = (weekStart: string, allocations: unknown[]) => ({
    weekStart,
    weekEnd: '',
    allocations,
    persons: PERSONS,
    projects: PROJECTS,
  });

  const allocation = (id: number, personId: number, projectId: number, minutes: number) => ({
    id,
    personId,
    projectId,
    minutes,
    internal: false,
    dateFrom: '',
    dateTo: '',
  });

  const cell = (person: string, project: string) =>
    screen.getByRole('textbox', {
      name: `Porcentaje de capacidad de ${person} en ${project}`,
    }) as HTMLInputElement;

  const BANNER = 'Valores precargados de la semana anterior';

  beforeEach(() => {
    weeks = {};
    mockedUseSession.mockReturnValue({ data: { user: { roles: ['admin'] } } } as any);
    mockedUseWeekAllocations.mockImplementation((weekStart: string) => {
      const data = weeks[weekStart];
      return data === undefined
        ? ({ data: undefined, isLoading: true, isError: false } as any)
        : asQuery(data);
    });
  });

  it('[ASG-10] preloads the previous week into an editable week without allocations', () => {
    // Wednesday 2026-09-02: the week opened is 2026-08-31, the previous one 2026-08-24.
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('50');
    expect(cell('Beto Diaz', 'Proyecto Y').value).toBe('100');
  });

  it('[ASG-10] does not preload while the opened week is loading, nor over the week its own allocations', () => {
    // The previous week is already known (cached); the opened week is still loading.
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);

    const { rerender } = render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, {
      wrapper: createWrapper(),
    });

    // Nothing is known about the opened week yet: no preload, and the previous week is not
    // even fetched.
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    const previousWeekCalls = mockedUseWeekAllocations.mock.calls.filter(
      ([weekStart]) => weekStart === '2026-08-24'
    );
    expect(previousWeekCalls.every(([, options]) => options?.enabled === false)).toBe(true);

    // The opened week resolves with its own allocations, only Ana's.
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(3, 1, 10, 600)]);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);

    // It shows its own data, and never claims it was preloaded from the previous week.
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(Number(cell('Ana Gomez', 'Proyecto X').value)).toBeCloseTo(33.33, 1);
    expect(cell('Beto Diaz', 'Proyecto Y').value).toBe('0');
  });

  it('[ASG-10] a preloaded week that turns out to have its own allocations drops the preload notice', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);

    const { rerender } = render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, {
      wrapper: createWrapper(),
    });
    expect(screen.getByText(BANNER)).toBeInTheDocument();

    // The opened week is fetched again and now has its own allocations (another admin saved
    // it): the grid shows them, and no longer says they came from the previous week.
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(3, 1, 10, 600)]);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);

    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(Number(cell('Ana Gomez', 'Proyecto X').value)).toBeCloseTo(33.33, 1);
    expect(cell('Beto Diaz', 'Proyecto Y').value).toBe('0');
  });

  it('[ASG-10] an empty week whose previous week is empty shows an empty grid, not the last week viewed', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);
    weeks['2026-09-07'] = weekData('2026-09-07', []);
    weeks['2026-09-14'] = weekData('2026-09-14', []);

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('50');

    // 2026-09-07 is empty: it is preloaded from 2026-08-31.
    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('50');

    // 2026-09-14 is empty and so is 2026-09-07 in the database: nothing to preload.
    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('0');
    expect(cell('Beto Diaz', 'Proyecto Y').value).toBe('0');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('[ASG-08] opens the current week of the team time zone, the one «Esta semana» goes to: on Sunday night it is not editable', () => {
    // Sunday 22:00 in Buenos Aires is already Monday 2026-09-07 in UTC: the team's week is still
    // 2026-08-31, and on its Sunday the screen no longer edits it (and does not preload it).
    vi.setSystemTime(new Date('2026-09-07T01:00:00Z'));
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [allocation(1, 1, 10, 900)]);

    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    expect(mockedUseWeekAllocations.mock.calls[0][0]).toBe('2026-08-31');
    expect(screen.getByRole('button', { name: 'Esta semana' })).toBeDisabled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();

    // The next week is editable, and «Esta semana» goes back to 2026-08-31.
    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(mockedUseWeekAllocations).toHaveBeenCalledWith('2026-09-07');
    fireEvent.click(screen.getByRole('button', { name: 'Esta semana' }));
    expect(screen.getByRole('button', { name: 'Esta semana' })).toBeDisabled();
  });

  it('[ASG-08] the zone is the configured one: in UTC the same instant is already Monday 2026-09-07, editable', () => {
    vi.setSystemTime(new Date('2026-09-07T01:00:00Z'));
    weeks['2026-09-07'] = weekData('2026-09-07', []);
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);

    render(<WeeklyAllocationTable timeZone="UTC" />, { wrapper: createWrapper() });

    expect(mockedUseWeekAllocations.mock.calls[0][0]).toBe('2026-09-07');
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('50');
  });

  it('[ASG-06] [ASG-05] a week with every cell set to 0 can be saved, as a week with no allocations', () => {
    const mutate = vi.fn();
    mockedUseSaveAllocations.mockReturnValue({ mutate, isPending: false } as any);
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 600),
    ]);

    const { rerender } = render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, {
      wrapper: createWrapper(),
    });

    fireEvent.change(cell('Ana Gomez', 'Proyecto X'), { target: { value: '0' } });
    fireEvent.change(cell('Beto Diaz', 'Proyecto Y'), { target: { value: '0' } });
    const save = screen.getByRole('button', { name: 'Guardar' });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    expect(mutate).toHaveBeenCalledWith(
      { weekStart: '2026-08-31', allocations: [] },
      expect.anything()
    );

    // Once saved, the week has no allocations: the grid stays at 0, with nothing left to save, and
    // it is not preloaded again until the week is opened again (ASG-10).
    weeks['2026-08-24'] = weekData('2026-08-24', [allocation(5, 1, 10, 1800)]);
    act(() => mutate.mock.calls[0][1].onSuccess());
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('0');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();

    // Opened again (another week and back), it is preloaded from the previous one.
    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cell('Ana Gomez', 'Proyecto X').value).toBe('100');
  });

  it('[ASG-05] emptying a cell the week did not have is no change', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    fireEvent.change(cell('Beto Diaz', 'Proyecto Y'), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('[ASG-04] groups the projects by the status and type the week brings, without another read', () => {
    weeks['2026-08-31'] = {
      ...weekData('2026-08-31', [allocation(1, 1, 10, 900)]),
      projects: [
        { id: 12, name: 'Análisis A', code: 'AA', status: 'analisis', type: 'comercial' },
        { id: 13, name: 'Interno B', code: 'IB', status: 'activo', type: 'interno' },
        { id: 14, name: 'Comercial C', code: 'CC', status: 'activo', type: 'comercial' },
      ],
    };
    render(<WeeklyAllocationTable timeZone={TEAM_TZ} />, { wrapper: createWrapper() });

    // Each group is a row of its own (its name, its count of projects and its hours), followed
    // by its projects.
    const rows = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1, 7)
      .map((row) => within(row).queryByRole('rowheader')?.textContent ?? row.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/^Comerciales activos1/),
      'Comercial C',
      expect.stringMatching(/^Internos activos1/),
      'Interno B',
      expect.stringMatching(/^En análisis1/),
      'Análisis A',
    ]);
  });
});
