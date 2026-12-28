import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { toast } from 'react-toastify';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useHoursPerDay } from '../../hooks/useHoursPerDay';
import { useSaveAllocations } from '../../hooks/useSaveAllocations';
import { useWeekAllocations } from '../../hooks/useWeekAllocations';
import { WeeklyAllocationTable } from './WeeklyAllocationTable';

vi.mock('next-auth/react', () => ({ useSession: vi.fn() }));
// ListBar loads the shared UI index, which reaches the server's auth.
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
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

// Each week answers with its own data, like the TanStack Query cache does: `undefined` is a week
// still loading. A disabled query with cached data still returns it, so `enabled` does not hide
// what is there; the mock records it so the tests can see what was fetched.
let weeks: Record<string, unknown>;

const weekData = (weekStart: string, allocations: unknown[], projects: unknown[] = PROJECTS) => ({
  weekStart,
  weekEnd: '',
  allocations,
  persons: PERSONS,
  projects,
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

const asAdmin = () =>
  mockedUseSession.mockReturnValue({ data: { user: { roles: ['admin'] } } } as any);

const renderTable = (timeZone = TEAM_TZ) =>
  render(<WeeklyAllocationTable timeZone={timeZone} />, { wrapper: createWrapper() });

const table = () => screen.getByRole('table');

const rowOf = (name: string) =>
  within(table())
    .getAllByRole('row')
    .find((row) => within(row).queryByRole('rowheader', { name }))!;

/** The administrator's cell: a button that opens the hours menu. */
const cell = (person: string, project: string) =>
  screen.getByRole('button', { name: `Horas de ${person} en ${project}` });

/** The cell's hours and percentage as the grid shows them, e.g. «15h50%» («» when empty). */
const cellText = (person: string, project: string) => cell(person, project).textContent;

const pick = (person: string, project: string, hours: string) => {
  fireEvent.click(cell(person, project));
  const menu = screen.getByRole('menu', { name: `Horas de ${person} en ${project}` });
  fireEvent.click(
    within(menu).getByRole('menuitemradio', {
      name: new RegExp(`^${hours.replace('.', '\\.')}(?![\\d.])`),
    })
  );
};

const personHead = (name: string) => within(table()).getByRole('columnheader', { name });

const BANNER = 'Valores precargados de la semana anterior';

beforeEach(() => {
  weeks = {};
  mockedUseWeekAllocations.mockImplementation((weekStart: string) => {
    const data = weeks[weekStart];
    return data === undefined
      ? ({ data: undefined, isLoading: true, isError: false } as any)
      : asQuery(data);
  });
});

describe('WeeklyAllocationTable — the grid (ASG-02, ASG-03, ASG-09)', () => {
  it('TS-91: the matrix is a table: each person a column header and each project a row header', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', ALLOCATIONS);
    renderTable();

    const personHeaders = within(table()).getAllByRole('columnheader');
    expect(personHeaders.map((h) => h.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Ana'), expect.stringContaining('Beto')])
    );
    const rowHeaders = within(table()).getAllByRole('rowheader');
    expect(rowHeaders.some((h) => h.textContent?.includes('Proyecto X'))).toBe(true);
    expect(rowHeaders.some((h) => h.textContent?.includes('Proyecto Y'))).toBe(true);
  });

  it('[ASG-02] «Asignación»: a column «{nombre} {inicial del apellido}.» with the hours over the capacity, the total of each project, «Total de la semana», the summary and the week navigation', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 600)]);
    renderTable();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Asignación de tiempo' })
    ).toBeInTheDocument();
    // horas por día = 6: the weekly capacity is 30 h; Ana has 10 h, Beto none.
    expect(personHead('Ana G.')).toHaveTextContent('10 / 30h');
    expect(personHead('Beto D.')).toHaveTextContent('0 / 30h');
    expect(within(table()).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();

    const projectCells = within(rowOf('Proyecto X')).getAllByRole('cell');
    expect(projectCells[projectCells.length - 1]).toHaveTextContent(/^10h$/);
    expect(within(rowOf('Proyecto Y')).getAllByRole('cell').at(-1)).toHaveTextContent('–');

    // The footer: hours, capacity (2 people × 30 h) and percentage.
    expect(within(rowOf('Total de la semana')).getByRole('cell')).toHaveTextContent(
      '10h de 60h de capacidad · 16.7%'
    );
    // The summary above.
    expect(screen.getByText('asignadas de', { exact: false })).toHaveTextContent(
      '10h asignadas de 60h'
    );
    // The totals row per person is gone (requirement 790).
    expect(within(table()).queryByRole('rowheader', { name: 'Total' })).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Navegación de semana' });
    for (const name of ['Semana anterior', 'Esta semana', 'Semana siguiente']) {
      expect(within(nav).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('[ASG-03] each cell shows its hours and their percentage of the weekly capacity (horas por día × 5), tinted more the larger the share', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 10, 180),
    ]);
    asAdmin();
    renderTable();

    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('15h50%');
    expect(cellText('Beto Diaz', 'Proyecto X')).toBe('3h10%');
    expect(cellText('Ana Gomez', 'Proyecto Y')).toBe('');
    const tint = (person: string) =>
      Number(/(\d+)%/.exec(cell(person, 'Proyecto X').style.background)?.[1]);
    expect(tint('Ana Gomez')).toBeGreaterThan(tint('Beto Diaz'));
    expect(cell('Ana Gomez', 'Proyecto Y').style.background).toBe('');
  });

  it('[ASG-03] the capacity follows «horas por día»: with 8, 20 h are 50% of 40 h', () => {
    mockedUseHoursPerDay.mockReturnValue(asQuery({ hoursPerDay: 8 }));
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 1200)]);
    renderTable();

    expect(personHead('Ana G.')).toHaveTextContent('20 / 40h');
    expect(within(rowOf('Proyecto X')).getAllByRole('cell')[0]).toHaveTextContent('20h50%');
  });

  it('[790-AC-02] an allocation saved before, outside the menu, shows in hours with one decimal and is saved unchanged', () => {
    const mutate = vi.fn();
    mockedUseSaveAllocations.mockReturnValue({ mutate, isPending: false } as any);
    // 599 minutes (33.3% of the old percentages) and 100 minutes: neither is a value of the menu.
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 599),
      allocation(2, 2, 10, 100),
    ]);
    asAdmin();
    renderTable();

    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('10h33.3%');
    expect(cellText('Beto Diaz', 'Proyecto X')).toBe('1.7h5.6%');
    // No value of the menu is marked as the current one.
    fireEvent.click(cell('Ana Gomez', 'Proyecto X'));
    const menu = screen.getByRole('menu', { name: 'Horas de Ana Gomez en Proyecto X' });
    expect(within(menu).queryByRole('menuitemradio', { checked: true })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });

    // Another cell is assigned: the old ones keep their minutes when the week is saved.
    pick('Ana Gomez', 'Proyecto Y', '3h');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(mutate.mock.calls[0][0].allocations).toEqual(
      expect.arrayContaining([
        { personId: 1, projectId: 10, minutes: 599 },
        { personId: 2, projectId: 10, minutes: 100 },
        { personId: 1, projectId: 11, minutes: 180 },
      ])
    );
  });

  it('[ASG-09] a person whose hours exceed the weekly capacity has their hours in red in the head, and can still be assigned', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 1500),
      allocation(2, 1, 11, 600),
    ]);
    asAdmin();
    renderTable();

    expect(personHead('Ana G.')).toHaveTextContent('35 / 30h');
    expect(personHead('Ana G.').className).toMatch(/colhOver/);
    expect(personHead('Beto D.').className).not.toMatch(/colhOver/);

    pick('Ana Gomez', 'Proyecto Y', '30h');
    expect(personHead('Ana G.')).toHaveTextContent('55 / 30h');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  });

  it('TS-93: without projects it shows the list empty state, with no alert', () => {
    weeks['2026-08-31'] = { ...weekData('2026-08-31', []), persons: [], projects: [] };
    renderTable();

    expect(
      screen.getByText('No hay proyectos con asignaciones para esta semana.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('[ASG-E8] the system error is not the empty state', () => {
    mockedUseWeekAllocations.mockReturnValue(
      asQuery(undefined, { isError: true, data: undefined })
    );
    renderTable();

    expect(
      screen.getByText('No se pudieron cargar las asignaciones. Intentá de nuevo más tarde.')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No hay proyectos con asignaciones para esta semana.')
    ).not.toBeInTheDocument();
  });

  it('TS-94: the week switcher crosses months (28 sep – 4 oct) and «Esta semana» is never hidden', () => {
    vi.setSystemTime(new Date('2026-09-28T12:00:00Z'));
    weeks['2026-09-28'] = weekData('2026-09-28', []);
    weeks['2026-09-21'] = weekData('2026-09-21', []);
    renderTable();

    expect(screen.getAllByText(/septiembre.*octubre|octubre.*septiembre/i).length).toBeGreaterThan(
      0
    );
    expect(screen.getByRole('button', { name: 'Esta semana' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByRole('button', { name: 'Esta semana' })).not.toBeDisabled();
  });

  it('TS-98: no axios, apiClient nor fetch in the component', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './WeeklyAllocationTable.tsx'), 'utf8');
    expect(content).not.toMatch(/from ['"]axios['"]/);
    expect(content).not.toMatch(/apiClient/);
    expect(content).not.toMatch(/\bfetch\(/);
    expect(content).not.toMatch(/<table/);
  });
});

describe('WeeklyAllocationTable — assigning hours (ASG-05, ASG-11)', () => {
  it('[ASG-05] a click on a cell opens a menu from 0 to the capacity in steps of half a day, with the current value marked', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    asAdmin();
    renderTable();

    fireEvent.click(cell('Ana Gomez', 'Proyecto X'));
    const menu = screen.getByRole('menu', { name: 'Horas de Ana Gomez en Proyecto X' });
    const options = within(menu).getAllByRole('menuitemradio');
    // horas por día = 6: steps of 3 h, from 0 to 30 h.
    expect(options.map((option) => /^[\d.]+h/.exec(option.textContent ?? '')?.[0])).toEqual([
      '0h',
      '3h',
      '6h',
      '9h',
      '12h',
      '15h',
      '18h',
      '21h',
      '24h',
      '27h',
      '30h',
    ]);
    expect(within(menu).getByRole('menuitemradio', { checked: true })).toHaveTextContent(
      /^15h50%$/
    );
  });

  it('[ASG-05] choosing a value changes the cell without saving it; «Guardar» saves the week as minutes (hours × 60) and says so', () => {
    const mutate = vi.fn();
    mockedUseSaveAllocations.mockReturnValue({ mutate, isPending: false } as any);
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    asAdmin();
    renderTable();

    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    pick('Ana Gomez', 'Proyecto X', '9h');
    pick('Beto Diaz', 'Proyecto Y', '27h');
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('9h30%');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(mutate).toHaveBeenCalledWith(
      {
        weekStart: '2026-08-31',
        allocations: [
          { personId: 1, projectId: 10, minutes: 540 },
          { personId: 2, projectId: 11, minutes: 1620 },
        ],
      },
      expect.anything()
    );
    act(() => mutate.mock.calls[0][1].onSuccess());
    expect(toast.success).toHaveBeenCalledWith('Cambios guardados correctamente');
  });

  it('[ASG-05] with «horas por día» = 5 the steps are of 2.5 h, saved as whole minutes', () => {
    const mutate = vi.fn();
    mockedUseSaveAllocations.mockReturnValue({ mutate, isPending: false } as any);
    mockedUseHoursPerDay.mockReturnValue(asQuery({ hoursPerDay: 5 }));
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 600)]);
    asAdmin();
    renderTable();

    pick('Ana Gomez', 'Proyecto X', '7.5h');
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('7.5h30%');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(mutate.mock.calls[0][0].allocations).toEqual([
      { personId: 1, projectId: 10, minutes: 450 },
    ]);
  });

  it('[ASG-05] the save button shows its loading state while saving', () => {
    mockedUseSaveAllocations.mockReturnValue({ mutate: vi.fn(), isPending: true } as any);
    weeks['2026-08-31'] = weekData('2026-08-31', ALLOCATIONS);
    asAdmin();
    renderTable();

    const saveButton = screen.getByRole('status', { name: 'Cargando' }).closest('button');
    expect(saveButton).toHaveAttribute('aria-busy', 'true');
  });

  it('[ASG-05] emptying a cell the week did not have is no change', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    asAdmin();
    renderTable();

    pick('Beto Diaz', 'Proyecto Y', '0h');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('[ASG-05] the legend invites the administrator to click a cell', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', ALLOCATIONS);
    asAdmin();
    renderTable();
    expect(screen.getByText(/Hacé clic en una celda para asignar horas/)).toBeInTheDocument();
  });

  it('[ASG-11] whoever is not an administrator sees the grid without menus, «Guardar» nor the legend', () => {
    mockedUseSession.mockReturnValue({ data: { user: { roles: ['user'] } } } as any);
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    renderTable();

    expect(within(rowOf('Proyecto X')).getAllByRole('cell')[0]).toHaveTextContent('15h50%');
    expect(screen.queryByRole('button', { name: /^Horas de / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Hacé clic en una celda/)).not.toBeInTheDocument();
  });
});

describe('WeeklyAllocationTable — groups (ASG-04)', () => {
  const GROUPED = [
    { id: 12, name: 'Análisis A', code: 'AA', status: 'analisis', type: 'comercial' },
    { id: 13, name: 'Interno B', code: 'IB', status: 'activo', type: 'interno' },
    { id: 15, name: 'Beta C', code: 'BC', status: 'activo', type: 'comercial' },
    { id: 14, name: 'Alfa C', code: 'AC', status: 'activo', type: 'comercial' },
  ];

  const group = (name: RegExp) => screen.getByRole('button', { name });

  it('[ASG-04] groups the projects by status and type, ordered by name, each head with its count and hours; «En análisis» opens folded', () => {
    weeks['2026-08-31'] = weekData(
      '2026-08-31',
      [allocation(1, 1, 14, 900), allocation(2, 2, 15, 180), allocation(3, 1, 12, 360)],
      GROUPED
    );
    renderTable();

    const rows = within(table())
      .getAllByRole('row')
      .slice(1, -1)
      .map((row) => within(row).queryByRole('rowheader')?.textContent ?? row.textContent);
    expect(rows).toEqual([
      'Comerciales activos218h',
      'Alfa C',
      'Beta C',
      'Internos activos10h',
      'Interno B',
      'En análisis16h',
    ]);
    expect(group(/^Comerciales activos/)).toHaveAttribute('aria-expanded', 'true');
    expect(group(/^En análisis/)).toHaveAttribute('aria-expanded', 'false');
  });

  it('[ASG-04] a group folds and unfolds from its head, and what is folded stays when the week changes', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [], GROUPED);
    weeks['2026-08-24'] = weekData('2026-08-24', [], GROUPED);
    weeks['2026-09-07'] = weekData('2026-09-07', [], GROUPED);
    renderTable();

    fireEvent.click(group(/^Comerciales activos/));
    expect(screen.queryByRole('rowheader', { name: 'Alfa C' })).not.toBeInTheDocument();
    fireEvent.click(group(/^En análisis/));
    expect(screen.getByRole('rowheader', { name: 'Análisis A' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(group(/^Comerciales activos/)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('rowheader', { name: 'Análisis A' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Interno B' })).toBeInTheDocument();
  });
});

describe('WeeklyAllocationTable — search and filters (ASG-12, ASG-13)', () => {
  const MANY = [
    { id: 10, name: 'Videoconferencia', code: 'EXO', status: 'activo', type: 'comercial' },
    { id: 11, name: 'Gestión interna', code: 'GI', status: 'activo', type: 'interno' },
    { id: 12, name: 'Telescopio', code: 'TEL', status: 'activo', type: 'investigacion' },
    { id: 13, name: 'Propuesta Acme', code: 'PRA', status: 'analisis', type: 'propuesta' },
  ];
  const ALLOCS = [allocation(1, 1, 10, 900), allocation(2, 2, 10, 600), allocation(3, 2, 11, 1200)];

  const search = (text: string) => {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar proyecto' }), {
      target: { value: text },
    });
    act(() => vi.advanceTimersByTime(500));
  };

  const openFilters = () => fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }));

  const shownProjects = () =>
    within(table())
      .queryAllByRole('rowheader')
      .map((header) => header.textContent)
      .filter((name) => name !== 'Total de la semana');

  beforeEach(() => {
    weeks['2026-08-31'] = weekData('2026-08-31', ALLOCS, MANY);
    weeks['2026-09-07'] = weekData('2026-09-07', [allocation(4, 1, 12, 300)], MANY);
  });

  it('[ASG-12] «Buscar proyecto» finds the text in the name or the code, without case', () => {
    renderTable();
    search('VIDEO');
    expect(shownProjects()).toEqual(['Videoconferencia']);
    search('gi');
    expect(shownProjects()).toEqual(['Gestión interna']);
  });

  it('[ASG-12] the `/` shortcut focuses the search, unless something is being typed', () => {
    renderTable();
    const input = screen.getByRole('searchbox', { name: 'Buscar proyecto' });
    fireEvent.keyDown(document.body, { key: '/' });
    expect(input).toHaveFocus();
    input.blur();
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    fireEvent.keyDown(other, { key: '/' });
    expect(other).toHaveFocus();
    other.remove();
  });

  it('[ASG-12] «Tipo de proyecto» chips count the projects of the week with each type and add up; «Filtrando por» shows them and «Limpiar» removes them', () => {
    renderTable();
    openFilters();
    const types = screen.getByRole('group', { name: 'Tipo de proyecto' });
    const chips = within(types).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'Comercial1',
      'Interno1',
      'Investigación1',
      'Propuesta1',
    ]);
    fireEvent.click(within(types).getByRole('button', { name: /^Comercial/ }));
    fireEvent.click(within(types).getByRole('button', { name: /^Interno/ }));
    expect(shownProjects()).toEqual(['Videoconferencia', 'Gestión interna']);

    const line = screen.getByText('Filtrando por').parentElement!;
    fireEvent.click(within(line).getByRole('button', { name: 'Quitar filtro Tipo: Interno' }));
    expect(shownProjects()).toEqual(['Videoconferencia']);
    fireEvent.click(within(line).getByRole('button', { name: 'Limpiar' }));
    expect(screen.queryByText('Filtrando por')).not.toBeInTheDocument();
    expect(shownProjects()).toEqual(['Videoconferencia', 'Gestión interna', 'Telescopio']);
  });

  it('[ASG-12] «Persona» is a combo with search where several people are chosen: only their columns show', () => {
    renderTable();
    openFilters();
    const persons = screen.getByRole('group', { name: 'Persona' });
    fireEvent.change(within(persons).getByRole('searchbox', { name: 'Buscar persona' }), {
      target: { value: 'bet' },
    });
    expect(
      within(persons)
        .getAllByRole('menuitemcheckbox')
        .map((o) => o.textContent)
    ).toEqual(['Beto Diaz']);
    fireEvent.click(within(persons).getByRole('menuitemcheckbox', { name: 'Beto Diaz' }));

    expect(within(table()).queryByRole('columnheader', { name: 'Ana G.' })).not.toBeInTheDocument();
    expect(within(table()).getByRole('columnheader', { name: 'Beto D.' })).toBeInTheDocument();
    expect(screen.getByText('Filtrando por').parentElement).toHaveTextContent('PersonaBeto Diaz');

    fireEvent.change(within(persons).getByRole('searchbox', { name: 'Buscar persona' }), {
      target: { value: '' },
    });
    fireEvent.click(within(persons).getByRole('menuitemcheckbox', { name: 'Ana Gomez' }));
    expect(within(table()).getByRole('columnheader', { name: 'Ana G.' })).toBeInTheDocument();
  });

  it('[ASG-12] the button «Filtros» counts the groups of the panel in use, not the chosen options', () => {
    renderTable();
    openFilters();
    const button = screen.getByRole('button', { name: /^Filtros/ });
    const types = screen.getByRole('group', { name: 'Tipo de proyecto' });
    const persons = screen.getByRole('group', { name: 'Persona' });
    expect(button.textContent).toBe('Filtros');

    fireEvent.click(within(persons).getByRole('menuitemcheckbox', { name: 'Ana Gomez' }));
    expect(button.textContent).toBe('Filtros1');
    fireEvent.click(within(persons).getByRole('menuitemcheckbox', { name: 'Beto Diaz' }));
    expect(button.textContent).toBe('Filtros1');

    fireEvent.click(within(types).getByRole('button', { name: /^Comercial/ }));
    expect(button.textContent).toBe('Filtros2');
    fireEvent.click(within(types).getByRole('button', { name: /^Interno/ }));
    expect(button.textContent).toBe('Filtros2');

    // «Filtrando por» still has one label per chosen option.
    const line = screen.getByText('Filtrando por').parentElement!;
    expect(within(line).getAllByRole('button', { name: /^Quitar filtro/ })).toHaveLength(4);
    fireEvent.click(within(line).getByRole('button', { name: 'Limpiar' }));
    expect(button.textContent).toBe('Filtros');
  });

  it('[ASG-12] «Solo con asignación» leaves only the projects with hours of a person shown', () => {
    renderTable();
    const toggle = screen.getByRole('button', { name: 'Solo con asignación' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(shownProjects()).toEqual(['Videoconferencia', 'Gestión interna']);

    // Only Ana's column: Gestión interna has hours only of Beto.
    openFilters();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Ana Gomez' }));
    expect(shownProjects()).toEqual(['Videoconferencia']);
  });

  it('[ASG-12] search and filters stay when the week changes', () => {
    renderTable();
    search('tele');
    fireEvent.click(screen.getByRole('button', { name: 'Solo con asignación' }));
    expect(
      screen.getByText('Ningún proyecto coincide con la búsqueda o los filtros')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar proyecto' })).toHaveValue('tele');
    expect(screen.getByRole('button', { name: 'Solo con asignación' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(shownProjects()).toEqual(['Telescopio']);
  });

  it('[ASG-12] with no project matching, the grid says so and «Limpiar filtros y búsqueda» clears everything', () => {
    renderTable();
    search('nada que ver');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.getByText('Ningún proyecto coincide con la búsqueda o los filtros')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros y búsqueda' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar proyecto' })).toHaveValue('');
    expect(shownProjects()).toEqual(['Videoconferencia', 'Gestión interna', 'Telescopio']);
  });

  it('[ASG-13] with search or filters the summary, the group totals and «Total de la semana» count only what shows; each person head keeps all their hours', () => {
    renderTable();
    // Without filters: 15 + 10 + 20 = 45 h of 60 h.
    expect(within(rowOf('Total de la semana')).getByRole('cell')).toHaveTextContent(
      '45h de 60h de capacidad · 75%'
    );

    search('video');
    expect(screen.getByRole('button', { name: /^Comerciales activos/ })).toHaveTextContent(
      'Comerciales activos125h'
    );
    expect(within(rowOf('Total de la semana')).getByRole('cell')).toHaveTextContent(
      '25h de 60h de capacidad · 41.7%'
    );
    expect(screen.getByText('asignadas de', { exact: false })).toHaveTextContent(
      '25h asignadas de 60h'
    );
    // Beto still has his 30 h of the week in his head, Gestión interna included.
    expect(personHead('Beto D.')).toHaveTextContent('30 / 30h');

    openFilters();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Ana Gomez' }));
    expect(within(rowOf('Total de la semana')).getByRole('cell')).toHaveTextContent(
      '15h de 30h de capacidad · 50%'
    );
    expect(screen.getByText('asignadas de', { exact: false })).toHaveTextContent(
      '15h asignadas de 30h'
    );
  });
});

describe('WeeklyAllocationTable — preload of the previous week (ASG-10) and the current week (ASG-08)', () => {
  beforeEach(() => asAdmin());

  it('[ASG-10] preloads the previous week into an editable week without allocations', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);
    renderTable();

    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('15h50%');
    expect(cellText('Beto Diaz', 'Proyecto Y')).toBe('30h100%');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  });

  it('[ASG-10] does not preload while the opened week is loading, nor over the week its own allocations', () => {
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);
    const { rerender } = renderTable();

    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    const previousWeekCalls = mockedUseWeekAllocations.mock.calls.filter(
      ([weekStart]) => weekStart === '2026-08-24'
    );
    expect(previousWeekCalls.every(([, options]) => options?.enabled === false)).toBe(true);

    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(3, 1, 10, 600)]);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);

    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('10h33.3%');
    expect(cellText('Beto Diaz', 'Proyecto Y')).toBe('');
  });

  it('[ASG-10] a preloaded week that turns out to have its own allocations drops the preload notice', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);
    const { rerender } = renderTable();
    expect(screen.getByText(BANNER)).toBeInTheDocument();

    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(3, 1, 10, 600)]);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);

    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('10h33.3%');
    expect(cellText('Beto Diaz', 'Proyecto Y')).toBe('');
  });

  it('[ASG-10] an empty week whose previous week is empty shows an empty grid, not the last week viewed', () => {
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 1800),
    ]);
    weeks['2026-09-07'] = weekData('2026-09-07', []);
    weeks['2026-09-14'] = weekData('2026-09-14', []);
    renderTable();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('15h50%');

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('15h50%');

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('');
    expect(cellText('Beto Diaz', 'Proyecto Y')).toBe('');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('[ASG-08] opens the current week of the team time zone, the one «Esta semana» goes to: on Sunday night it is not editable', () => {
    vi.setSystemTime(new Date('2026-09-07T01:00:00Z'));
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    weeks['2026-08-24'] = weekData('2026-08-24', [allocation(1, 1, 10, 900)]);
    weeks['2026-09-07'] = weekData('2026-09-07', [allocation(1, 1, 10, 900)]);
    renderTable();

    expect(mockedUseWeekAllocations.mock.calls[0][0]).toBe('2026-08-31');
    expect(screen.getByRole('button', { name: 'Esta semana' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Horas de / })).not.toBeInTheDocument();
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(mockedUseWeekAllocations).toHaveBeenCalledWith('2026-09-07');
    expect(cell('Ana Gomez', 'Proyecto X')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Esta semana' }));
    expect(screen.getByRole('button', { name: 'Esta semana' })).toBeDisabled();
  });

  it('[ASG-08] the zone is the configured one: in UTC the same instant is already Monday 2026-09-07, editable', () => {
    vi.setSystemTime(new Date('2026-09-07T01:00:00Z'));
    weeks['2026-09-07'] = weekData('2026-09-07', []);
    weeks['2026-08-31'] = weekData('2026-08-31', [allocation(1, 1, 10, 900)]);
    renderTable('UTC');

    expect(mockedUseWeekAllocations.mock.calls[0][0]).toBe('2026-09-07');
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('15h50%');
  });

  it('[ASG-06] [ASG-05] a week with every cell set to 0 can be saved, as a week with no allocations', () => {
    const mutate = vi.fn();
    mockedUseSaveAllocations.mockReturnValue({ mutate, isPending: false } as any);
    weeks['2026-08-31'] = weekData('2026-08-31', [
      allocation(1, 1, 10, 900),
      allocation(2, 2, 11, 600),
    ]);
    const { rerender } = renderTable();

    pick('Ana Gomez', 'Proyecto X', '0h');
    pick('Beto Diaz', 'Proyecto Y', '0h');
    const save = screen.getByRole('button', { name: 'Guardar' });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);
    expect(mutate).toHaveBeenCalledWith(
      { weekStart: '2026-08-31', allocations: [] },
      expect.anything()
    );

    weeks['2026-08-24'] = weekData('2026-08-24', [allocation(5, 1, 10, 1800)]);
    act(() => mutate.mock.calls[0][1].onSuccess());
    weeks['2026-08-31'] = weekData('2026-08-31', []);
    rerender(<WeeklyAllocationTable timeZone={TEAM_TZ} />);
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    weeks['2026-09-07'] = weekData('2026-09-07', [allocation(6, 1, 10, 60)]);
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(cellText('Ana Gomez', 'Proyecto X')).toBe('30h100%');
  });
});
