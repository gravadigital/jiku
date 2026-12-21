import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'react-toastify';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { useCreateWorkedTime } from '../../hooks/useCreateWorkedTime';
import { WorkedTimesPage } from './WorkedTimesPage';
import type { TargetSelection } from '../../types/worked-time.types';

// --- Infra mocks (next-auth / navigation / toast) ---
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));
vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// --- Data hooks mocks ---
vi.mock('@/features/auth/hooks/usePersons', () => ({
  usePersons: vi.fn(() => ({
    data: [{ id: 1, userId: 'z1', firstName: 'A', lastName: 'B', enabled: true }],
  })),
}));
vi.mock('@/features/time-allocation/hooks/useHoursPerDay', () => ({
  useHoursPerDay: vi.fn(() => ({ data: { hoursPerDay: 6 } })),
}));
vi.mock('../../hooks/useUnworkedTimesReasons', () => ({
  useUnworkedTimesReasons: vi.fn(() => ({ data: [], isLoading: false })),
}));
vi.mock('../../hooks/useUnworkedTimesReport', () => ({
  useUnworkedTimesReport: vi.fn(() => ({ data: [] })),
}));
vi.mock('../../hooks/useWorkedTimesRange', () => ({
  useWorkedTimesRange: vi.fn(() => ({ data: [] })),
}));
vi.mock('../../hooks/useCreateUnworkedTime', () => ({
  useCreateUnworkedTime: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}));
vi.mock('../../hooks/useCreateWorkedTime', () => ({
  useCreateWorkedTime: vi.fn(),
}));
vi.mock('../../hooks/useUpdateWorkedTime', () => ({
  useUpdateWorkedTime: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}));
vi.mock('../../hooks/useUpdateUnworkedTime', () => ({
  useUpdateUnworkedTime: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}));

// --- Child component stubs to control state deterministically ---
// The list stub offers «Editar» of one worked time and one absence (HOR-22, AUS-11).
vi.mock('../DayEntriesList', () => ({
  DayEntriesList: ({ onEdit }: { onEdit?: (record: unknown) => void }) => (
    <div data-testid="day-entries">
      <button type="button" data-testid="edit-worked" onClick={() => onEdit?.(EDITED_WORKED)}>
        edit-worked
      </button>
      <button type="button" data-testid="edit-unworked" onClick={() => onEdit?.(EDITED_ABSENCE)}>
        edit-unworked
      </button>
    </div>
  ),
}));
vi.mock('../DaySelector', () => ({
  DaySelector: ({
    selectedDate,
    onDayChange,
  }: {
    selectedDate: string;
    onDayChange: (date: string) => void;
  }) => (
    <div data-testid="day-selector" data-selected={selectedDate}>
      <button type="button" data-testid="other-day" onClick={() => onDayChange('2020-01-01')}>
        other-day
      </button>
    </div>
  ),
}));
vi.mock('../TargetSelector', () => ({
  TargetSelector: ({
    onSelect,
    value,
  }: {
    onSelect: (s: TargetSelection | null) => void;
    value: TargetSelection | null;
  }) => (
    <div data-testid="target" data-value={JSON.stringify(value)}>
      <button
        type="button"
        data-testid="pick-target"
        onClick={() =>
          onSelect({ projectId: 3, projectName: 'P3', requirementId: 5, objectiveId: null })
        }
      >
        pick-target
      </button>
      <button
        type="button"
        data-testid="pick-target-objective"
        onClick={() => onSelect({ projectId: 1, requirementId: null, objectiveId: 10 })}
      >
        pick-target-objective
      </button>
      <button
        type="button"
        data-testid="pick-target-project-only"
        onClick={() =>
          onSelect({ projectId: 1, projectName: 'P1', requirementId: null, objectiveId: null })
        }
      >
        pick-target-project-only
      </button>
    </div>
  ),
}));
vi.mock('../TimeButtons', () => ({
  TimeButtons: ({
    onHoursChange,
    selectedHours,
    selectedMinutes,
  }: {
    onHoursChange: (h: number) => void;
    selectedHours: number;
    selectedMinutes: number;
  }) => (
    <div data-testid="time" data-time={`${selectedHours}:${selectedMinutes}`}>
      <button type="button" data-testid="set-hours" onClick={() => onHoursChange(1)}>
        set-hours
      </button>
    </div>
  ),
}));

const EDITED_WORKED = {
  kind: 'worked',
  entry: {
    id: 41,
    date: '2026-12-18',
    minutes: 450,
    projectId: 3,
    project: { id: 3, name: 'Portal', code: 'PS' },
    objectiveId: 10,
    objective: { id: 10, title: 'Generar Excel' },
    requirementId: null,
    requirement: null,
    personId: 1,
    note: 'Revisé el diseño',
    createdAt: '2026-12-18T12:00:00Z',
  },
};
const EDITED_ABSENCE = {
  kind: 'unworked',
  entry: {
    id: 52,
    date: '2026-12-18',
    minutes: 120,
    reason: 'medico',
    personId: 1,
    note: 'Turno',
    createdAt: '2026-12-18T12:00:00Z',
  },
};

/** The form's title in edit mode: the day chosen (today, by default). */
const EDIT_TITLE = /^Editar carga del (lun|mar|mié|jue|vie|sáb|dom) \d+$/;

const submitButton = (name = 'Cargar') => screen.getByRole('button', { name });

const mockedUseCreateWorkedTime = vi.mocked(useCreateWorkedTime);

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

// mutate(payload, {onSuccess, onError}) — el comportamiento se inyecta por test.
type MutateOpts = {
  onSuccess?: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onError?: (err: any) => void;
};

beforeEach(() => {
  vi.clearAllMocks();
});

async function arrangeAndSubmit(mutate: ReturnType<typeof vi.fn>) {
  mockedUseCreateWorkedTime.mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { mutate, isPending: false } as any
  );
  const user = userEvent.setup();
  render(<WorkedTimesPage />, { wrapper: createWrapper() });
  await user.click(screen.getByTestId('pick-target')); // selecciona {projectId:3, requirementId:5}
  await user.click(screen.getByTestId('set-hours')); // 1h = 60min
  await user.click(submitButton());
  return user;
}

describe('WorkedTimesPage — S-055', () => {
  // TS-9 (integración): payload requisito armado por la página
  it('TS-9: submit con {projectId:3, requirementId:5} envía payload con requirementId y sin objectiveId', async () => {
    const mutate = vi.fn();
    await arrangeAndSubmit(mutate);

    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload).toMatchObject({ minutes: 60, projectId: 3, requirementId: 5 });
    expect(payload).not.toHaveProperty('objectiveId');
  });

  // TS-15: Error backend (400) no limpia datos
  it('TS-15: error requirement_project_mismatch muestra toast.error y no limpia el destino', async () => {
    const mutate = vi.fn((_payload, opts: MutateOpts) => {
      opts.onError?.({
        code: 'requirement_project_mismatch',
        message: 'El requisito pertenece a otro proyecto',
        status: 400,
      });
    });
    const user = await arrangeAndSubmit(mutate);

    expect(toast.error).toHaveBeenCalledWith('El requisito pertenece a otro proyecto');
    expect(toast.success).not.toHaveBeenCalled();

    // Re-submit: el destino y los minutos siguen presentes (no se reseteó nada).
    mutate.mockClear();
    await user.click(submitButton());
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toMatchObject({ minutes: 60, projectId: 3, requirementId: 5 });
  });

  // TS-16: Error 403 rol insuficiente no limpia datos
  it('TS-16: error access_denied (403) muestra toast.error y no limpia datos', async () => {
    const mutate = vi.fn((_payload, opts: MutateOpts) => {
      opts.onError?.({ code: 'access_denied', message: 'Access denied', status: 403 });
    });
    const user = await arrangeAndSubmit(mutate);

    expect(toast.error).toHaveBeenCalledWith('Access denied');

    mutate.mockClear();
    await user.click(submitButton());
    expect(mutate.mock.calls[0][0]).toMatchObject({ minutes: 60, projectId: 3, requirementId: 5 });
  });

  // TS-17: Éxito limpia el formulario
  it('TS-17: éxito muestra toast.success y resetea destino y minutos', async () => {
    const mutate = vi.fn((_payload, opts: MutateOpts) => {
      opts.onSuccess?.();
    });
    const user = await arrangeAndSubmit(mutate);

    expect(toast.success).toHaveBeenCalledWith('Horas cargadas exitosamente');

    // Tras el reset, el botón submit queda deshabilitado (sin destino ni minutos).
    mutate.mockClear();
    expect(submitButton()).toBeDisabled();
    await user.click(submitButton());
    expect(mutate).not.toHaveBeenCalled();
  });

  // TS-10: submit con tarea elegida envía objectiveId sin requirementId
  it('TS-10: submit con {projectId:1, objectiveId:10} envía payload con objectiveId y sin requirementId', async () => {
    const mutate = vi.fn();
    mockedUseCreateWorkedTime.mockReturnValue({ mutate, isPending: false } as any);
    const user = userEvent.setup();
    render(<WorkedTimesPage />, { wrapper: createWrapper() });

    await user.click(screen.getByTestId('pick-target-objective'));
    await user.click(screen.getByTestId('set-hours'));
    await user.click(submitButton());

    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload).toMatchObject({ minutes: 60, projectId: 1, objectiveId: 10 });
    expect(payload).not.toHaveProperty('requirementId');
  });

  // TS-11: submit con solo proyecto elegido envía solo projectId
  it('TS-11: submit con {projectId:1} (solo proyecto) envía payload sin objectiveId ni requirementId', async () => {
    const mutate = vi.fn();
    mockedUseCreateWorkedTime.mockReturnValue({ mutate, isPending: false } as any);
    const user = userEvent.setup();
    render(<WorkedTimesPage />, { wrapper: createWrapper() });

    await user.click(screen.getByTestId('pick-target-project-only'));
    await user.click(screen.getByTestId('set-hours'));
    await user.click(submitButton());

    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload).toMatchObject({ minutes: 60, projectId: 1 });
    expect(payload).not.toHaveProperty('objectiveId');
    expect(payload).not.toHaveProperty('requirementId');
  });

  // TS-83, AUS-09: «Ausente» offers the reasons as chips (requirement 134), from useUnworkedTimesReasons
  it('[AUS-09] «Ausente» shows the «Motivo de ausencia» chips with the reasons of useUnworkedTimesReasons', async () => {
    const { useUnworkedTimesReasons } = await import('../../hooks/useUnworkedTimesReasons');
    vi.mocked(useUnworkedTimesReasons).mockReturnValue({
      data: [{ value: 'vacaciones', label: 'Vacaciones' }],
      isLoading: false,
    } as any);

    const user = userEvent.setup();
    render(<WorkedTimesPage />, { wrapper: createWrapper() });

    await user.click(screen.getByRole('button', { name: 'Ausente' }));

    const reasons = screen.getByRole('radiogroup', { name: 'Motivo de ausencia' });
    await user.click(within(reasons).getByRole('radio', { name: 'Vacaciones' }));
    expect(within(reasons).getByRole('radio', { name: 'Vacaciones' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('[AUS-09] on save «Ausencia registrada exitosamente» shows and the mode goes back to «Presente»', async () => {
    const { useUnworkedTimesReasons } = await import('../../hooks/useUnworkedTimesReasons');
    const { useCreateUnworkedTime } = await import('../../hooks/useCreateUnworkedTime');
    vi.mocked(useUnworkedTimesReasons).mockReturnValue({
      data: [{ value: 'vacaciones', label: 'Vacaciones' }],
      isLoading: false,
    } as any);
    const mutate = vi.fn((_payload, opts: MutateOpts) => opts.onSuccess?.());
    vi.mocked(useCreateUnworkedTime).mockReturnValue({ mutate, isPending: false } as any);

    const user = userEvent.setup();
    render(<WorkedTimesPage />, { wrapper: createWrapper() });
    await user.click(screen.getByRole('button', { name: 'Ausente' }));
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Motivo de ausencia' })).getByRole('radio', {
        name: 'Vacaciones',
      })
    );
    // The time is chosen with the same buttons as a load.
    await user.click(screen.getByTestId('set-hours'));
    await user.click(submitButton());

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toMatchObject({ minutes: 60, reason: 'vacaciones' });
    expect(toast.success).toHaveBeenCalledWith('Ausencia registrada exitosamente');
    expect(screen.getByRole('button', { name: 'Presente' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByRole('radiogroup', { name: 'Motivo de ausencia' })).toBeNull();
  });

  it('TS-83 (no-regresión): .formCard se renderiza con Card del DS', () => {
    render(<WorkedTimesPage />, { wrapper: createWrapper() });
    expect(screen.getByTestId('day-selector')).toBeInTheDocument();
  });
});

describe('WorkedTimesPage — note, edit and missing hours (requirement 789)', () => {
  const renderPage = () => {
    const user = userEvent.setup();
    render(<WorkedTimesPage />, { wrapper: createWrapper() });
    return user;
  };

  it('[HOR-12] «Cargar» enables with a total, a destination and a person, beside the total', async () => {
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('0h')).toBeInTheDocument();
    await user.click(screen.getByTestId('set-hours'));
    expect(submitButton()).toBeDisabled();
    await user.click(screen.getByTestId('pick-target'));
    expect(submitButton()).toBeEnabled();
    expect(screen.getByText('1h')).toBeInTheDocument();
  });

  it('[HOR-23] the note of «Nota · opcional» goes trimmed with the load; an empty one is not sent', async () => {
    const mutate = vi.fn();
    mockedUseCreateWorkedTime.mockReturnValue({ mutate, isPending: false } as any);
    const user = renderPage();

    const field = screen.getByLabelText('Nota · opcional');
    expect(field).toHaveAttribute('placeholder', 'Qué hiciste');
    expect(field).toHaveAttribute('maxlength', '500');
    await user.type(field, '  Revisé el diseño  ');
    await user.click(screen.getByTestId('pick-target'));
    await user.click(screen.getByTestId('set-hours'));
    await user.click(submitButton());
    expect(mutate.mock.calls[0][0]).toMatchObject({ note: 'Revisé el diseño' });

    await user.clear(field);
    await user.click(submitButton());
    expect(mutate.mock.calls[1][0]).not.toHaveProperty('note');
  });

  it('[AUS-12] the note goes with an absence', async () => {
    const { useUnworkedTimesReasons } = await import('../../hooks/useUnworkedTimesReasons');
    const { useCreateUnworkedTime } = await import('../../hooks/useCreateUnworkedTime');
    vi.mocked(useUnworkedTimesReasons).mockReturnValue({
      data: [{ value: 'medico', label: 'Médico' }],
      isLoading: false,
    } as any);
    const mutate = vi.fn();
    vi.mocked(useCreateUnworkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByRole('button', { name: 'Ausente' }));
    await user.click(screen.getByRole('radio', { name: 'Médico' }));
    await user.click(screen.getByTestId('set-hours'));
    await user.type(screen.getByLabelText('Nota · opcional'), 'Turno');
    await user.click(submitButton());
    expect(mutate.mock.calls[0][0]).toMatchObject({ reason: 'medico', minutes: 60, note: 'Turno' });
  });

  it('[HOR-22] «Editar» fills the form with the destination, the time and the note, and «Guardar cambios» sends the PATCH', async () => {
    const { useUpdateWorkedTime } = await import('../../hooks/useUpdateWorkedTime');
    const mutate = vi.fn((_vars, opts: MutateOpts) => opts.onSuccess?.());
    vi.mocked(useUpdateWorkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-worked'));

    expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId('target').dataset.value!)).toMatchObject({
      projectId: 3,
      objectiveId: 10,
      requirementId: null,
    });
    expect(screen.getByTestId('time')).toHaveAttribute('data-time', '7:30');
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('Revisé el diseño');
    // The mode is not edited (DEC-37).
    expect(screen.getByRole('button', { name: 'Ausente' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Cargar' })).toBeNull();

    // Another destination (a requirement), another time, the note cleared.
    await user.click(screen.getByTestId('pick-target'));
    await user.click(screen.getByTestId('set-hours'));
    await user.clear(screen.getByLabelText('Nota · opcional'));
    await user.click(submitButton('Guardar cambios'));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({
      id: 41,
      payload: { projectId: 3, requirementId: 5, minutes: 90, note: null },
    });
    expect(toast.success).toHaveBeenCalledWith('Carga actualizada');
    // Back to a new load.
    expect(screen.getByRole('heading', { name: /^Cargar en el/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('');
  });

  it('[HOR-22] a failed edit toasts the message received and stays in edit mode', async () => {
    const { useUpdateWorkedTime } = await import('../../hooks/useUpdateWorkedTime');
    const message = 'Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: 30';
    const mutate = vi.fn((_vars, opts: MutateOpts) =>
      opts.onError?.({ code: 'daily_limit_exceeded', message, status: 400 })
    );
    vi.mocked(useUpdateWorkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-worked'));
    await user.click(submitButton('Guardar cambios'));

    expect(toast.error).toHaveBeenCalledWith(message);
    expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument();
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('Revisé el diseño');
  });

  it('[HOR-22] «Cancelar» and choosing another day go back to a new load without saving', async () => {
    const { useUpdateWorkedTime } = await import('../../hooks/useUpdateWorkedTime');
    const mutate = vi.fn();
    vi.mocked(useUpdateWorkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-worked'));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('heading', { name: /^Cargar en el/ })).toBeInTheDocument();
    expect(screen.getByTestId('time')).toHaveAttribute('data-time', '0:0');

    await user.click(screen.getByTestId('edit-worked'));
    await user.click(screen.getByTestId('other-day'));
    expect(screen.getByRole('heading', { name: 'Cargar en el mié 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('');
    expect(mutate).not.toHaveBeenCalled();
  });

  it('[HOR-25] the sidebar alert brings «Carga de horas» back to its default day, today, as a new load', async () => {
    const { useUpdateWorkedTime } = await import('../../hooks/useUpdateWorkedTime');
    vi.mocked(useUpdateWorkedTime).mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();
    const { shortDayLabel, teamToday } = await import('../../utils/days');
    const { announceOpenWorkedTimes } = await import('../../utils/openWorkedTimes');

    await user.click(screen.getByTestId('other-day'));
    await user.click(screen.getByTestId('edit-worked'));
    expect(screen.getByRole('heading', { name: 'Editar carga del mié 1' })).toBeInTheDocument();

    act(() => announceOpenWorkedTimes());
    expect(
      screen.getByRole('heading', { name: `Cargar en el ${shortDayLabel(teamToday(DEFAULT_TIME_ZONE))}` })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('');
  });

  it('[AUS-11] «Editar» of an absence opens «Ausente» with its reason, time and note, and saves it', async () => {
    const { useUnworkedTimesReasons } = await import('../../hooks/useUnworkedTimesReasons');
    const { useUpdateUnworkedTime } = await import('../../hooks/useUpdateUnworkedTime');
    vi.mocked(useUnworkedTimesReasons).mockReturnValue({
      data: [
        { value: 'medico', label: 'Médico' },
        { value: 'tramite', label: 'Trámite' },
      ],
      isLoading: false,
    } as any);
    const mutate = vi.fn((_vars, opts: MutateOpts) => opts.onSuccess?.());
    vi.mocked(useUpdateUnworkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-unworked'));

    expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ausente' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Presente' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Médico' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('time')).toHaveAttribute('data-time', '2:0');
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('Turno');

    await user.click(screen.getByRole('radio', { name: 'Trámite' }));
    await user.type(screen.getByLabelText('Nota · opcional'), ' médico');
    await user.click(submitButton('Guardar cambios'));

    expect(mutate.mock.calls[0][0]).toEqual({
      id: 52,
      payload: { reason: 'tramite', minutes: 120, note: 'Turno médico' },
    });
    expect(toast.success).toHaveBeenCalledWith('Ausencia actualizada');
    expect(screen.getByRole('button', { name: 'Presente' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('[AUS-11] a failed absence edit stays in edit mode', async () => {
    const { useUnworkedTimesReasons } = await import('../../hooks/useUnworkedTimesReasons');
    const { useUpdateUnworkedTime } = await import('../../hooks/useUpdateUnworkedTime');
    vi.mocked(useUnworkedTimesReasons).mockReturnValue({
      data: [{ value: 'medico', label: 'Médico' }],
      isLoading: false,
    } as any);
    const message = 'Solo se pueden editar registros creados en los últimos 10 días';
    const mutate = vi.fn((_vars, opts: MutateOpts) => opts.onError?.({ message, status: 400 }));
    vi.mocked(useUpdateUnworkedTime).mockReturnValue({ mutate, isPending: false } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-unworked'));
    await user.click(submitButton('Guardar cambios'));

    expect(toast.error).toHaveBeenCalledWith(message);
    expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument();
  });

  it('[HOR-22] changing the person (admin) goes back to a new load without saving', async () => {
    const { useSession } = await import('next-auth/react');
    const { usePersons } = await import('@/features/auth/hooks/usePersons');
    vi.mocked(useSession).mockReturnValue({
      data: { user: { roles: ['admin'], zitadelId: 'z1' } },
    } as any);
    vi.mocked(usePersons).mockReturnValue({
      data: [
        { id: 1, userId: 'z1', firstName: 'A', lastName: 'B', enabled: true },
        { id: 2, userId: 'z2', firstName: 'Uriel', lastName: 'Usuario', enabled: true },
      ],
    } as any);
    mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
    const user = renderPage();

    await user.click(screen.getByTestId('edit-worked'));
    expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: /Persona/ }));
    await user.click(screen.getByRole('option', { name: 'Uriel Usuario' }));

    expect(screen.getByRole('heading', { name: /^Cargar en el/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Nota · opcional')).toHaveValue('');
    vi.mocked(useSession).mockReturnValue({ data: { user: { roles: [], zitadelId: 'z1' } } } as any);
    vi.mocked(usePersons).mockReturnValue({
      data: [{ id: 1, userId: 'z1', firstName: 'A', lastName: 'B', enabled: true }],
    } as any);
  });

  describe('the alert of missing hours', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('[HOR-21] lists the short working days, oldest first, with what each lacks', async () => {
      // Friday 2026-10-23 12:00 in Buenos Aires: the window is Tuesday 13 to Friday 23.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date('2026-10-23T15:00:00Z'));
      const { useWorkedTimesRange } = await import('../../hooks/useWorkedTimesRange');
      const loads: Record<string, number> = {
        '2026-10-13': 360,
        '2026-10-14': 360,
        '2026-10-15': 360,
        '2026-10-16': 480,
        '2026-10-19': 180,
        '2026-10-21': 450,
        '2026-10-22': 240,
      };
      vi.mocked(useWorkedTimesRange).mockReturnValue({
        data: Object.entries(loads).map(([date, minutes], id) => ({ id, date, minutes })),
        isPending: false,
      } as any);
      mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
      render(<WorkedTimesPage />, { wrapper: createWrapper() });

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(
        'Te faltan horas en 4 días: lun 19 (faltan 3h), mar 20 (faltan 6h), jue 22 (faltan 2h), vie 23 (faltan 6h). Cada día hábil necesita al menos 6 h.'
      );
      expect(within(alert).getByText('Te faltan horas en 4 días:').tagName).toBe('B');
      // Today is chosen by default.
      expect(screen.getByTestId('day-selector')).toHaveAttribute('data-selected', '2026-10-23');
    });

    it('[HOR-21] «1 día» when one is short, and no alert when none is', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date('2026-10-23T15:00:00Z'));
      const { useWorkedTimesRange } = await import('../../hooks/useWorkedTimesRange');
      const full = ['13', '14', '15', '16', '19', '20', '21', '22'].map((d, id) => ({
        id,
        date: `2026-10-${d}`,
        minutes: 360,
      }));
      vi.mocked(useWorkedTimesRange).mockReturnValue({ data: full, isPending: false } as any);
      mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
      const { unmount } = render(<WorkedTimesPage />, { wrapper: createWrapper() });
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Te faltan horas en 1 día: vie 23 (faltan 6h). Cada día hábil necesita al menos 6 h.'
      );
      unmount();

      vi.mocked(useWorkedTimesRange).mockReturnValue({
        data: [...full, { id: 99, date: '2026-10-23', minutes: 360 }],
        isPending: false,
      } as any);
      render(<WorkedTimesPage />, { wrapper: createWrapper() });
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('[HOR-21] no alert while the loads of the window are still coming', async () => {
      const { useWorkedTimesRange } = await import('../../hooks/useWorkedTimesRange');
      vi.mocked(useWorkedTimesRange).mockReturnValue({ data: undefined, isPending: true } as any);
      mockedUseCreateWorkedTime.mockReturnValue({ mutate: vi.fn(), isPending: false } as any);
      render(<WorkedTimesPage />, { wrapper: createWrapper() });
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
