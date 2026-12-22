import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { uploadFile } from '@/features/attachments/services/attachmentsClientApi';
import * as usePersonsModule from '@/features/auth/hooks/usePersons';
import * as useCreateObjectiveModule from '@/features/objectives/hooks/useCreateObjective';
import * as useObjectivesModule from '@/features/objectives/hooks/useObjectives';
import { getObjectiveById } from '@/features/objectives/services/objectivesApi';
import * as useProjectsModule from '@/features/projects/hooks/useProjects';
import * as useRequirementsModule from '@/features/requirements/hooks/useRequirements';
import { getRequirementById } from '@/features/requirements/services/requirementsApi';
import { dayIn } from '@/shared/utils/team-time-zone';
import { NewTaskForm } from './NewTaskForm';

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
const Form = () => <NewTaskForm timeZone={TIME_ZONE} />;

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/features/auth/hooks/usePersons');
vi.mock('@/features/projects/hooks/useProjects');
vi.mock('@/features/requirements/hooks/useRequirements');
vi.mock('@/features/objectives/hooks/useCreateObjective');
vi.mock('@/features/attachments/services/attachmentsClientApi', () => ({ uploadFile: vi.fn() }));
vi.mock('@/features/objectives/hooks/useObjectives', () => ({ useObjectives: vi.fn() }));
vi.mock('@/features/objectives/services/objectivesApi', () => ({ getObjectiveById: vi.fn() }));
vi.mock('@/features/requirements/services/requirementsApi', () => ({
  getRequirementById: vi.fn(),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

function createWrapperWithClient() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return { Wrapper, queryClient };
}

const mockMutateAsync = vi.fn();

/** Elige un proyecto en el Select del DS (combobox propio, sin <select> nativo). */
async function chooseProject(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: 'Proyecto' }));
  await user.click(screen.getByRole('option', { name: label }));
}

async function chooseRequirement(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: 'Requisito' }));
  await user.click(screen.getByRole('option', { name: label }));
}

/** The multiple Select of «Responsables» is a <div role="combobox">. */
async function choosePerson(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: 'Responsables' }));
  await user.click(screen.getByRole('option', { name: label }));
}

describe('Objectives new/page — campo Requisito (AC-7, AC-9, AC-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    vi.mocked(usePersonsModule.usePersons).mockReturnValue({
      data: [{ id: 1, firstName: 'Ana', lastName: 'Pérez' }],
      isLoading: false,
    } as any);
    vi.mocked(useProjectsModule.useProjects).mockReturnValue({
      data: [
        { id: 5, name: 'Proyecto Alpha' },
        { id: 6, name: 'Proyecto Beta' },
      ],
      isLoading: false,
    } as any);
    vi.mocked(useRequirementsModule.useRequirements).mockReturnValue({
      data: [{ id: 12, title: 'REQ-12 Bug login', projectId: 5 }],
    } as any);
    vi.mocked(useCreateObjectiveModule.useCreateObjective).mockReturnValue({
      mutateAsync: mockMutateAsync,
      isPending: false,
    } as any);
    mockMutateAsync.mockResolvedValue({});
    vi.mocked(useObjectivesModule.useObjectives).mockReturnValue({
      data: [],
      isFetching: false,
    } as any);
  });

  it('AC-7: muestra el selector "Requisito" cuando hay un proyecto seleccionado', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await chooseProject(user, 'Proyecto Alpha');

    expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
  });

  it('TS-15 (AC-7): selector Requisito consulta useRequirements filtrado por projectId', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await chooseProject(user, 'Proyecto Alpha');

    expect(useRequirementsModule.useRequirements).toHaveBeenCalledWith(
      expect.objectContaining({ filters: expect.objectContaining({ projectId: 5 }) })
    );
  });

  it('[TAR-06] the Requisito selector asks only for requirements that are not resolved or cancelled', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await chooseProject(user, 'Proyecto Alpha');

    expect(useRequirementsModule.useRequirements).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: expect.objectContaining({
          projectId: 5,
          limit: 100,
          state: 'analisis,planificacion,en_cola,desarrollo,revision',
        }),
      })
    );
  });

  it('TS-10 (AC-7): guardar con requisito seleccionado incluye requirementId en el payload', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');
    await chooseRequirement(user, 'REQ-12 Bug login');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalled();
    });
    const payload = mockMutateAsync.mock.calls[0][0];
    expect(payload.requirementId).toBe(12);
  });

  it('TS-13 (AC-10): guardar sin requisito no incluye requirementId en el payload', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Nueva tarea');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalled();
    });
    const payload = mockMutateAsync.mock.calls[0][0];
    expect(payload.requirementId).toBeUndefined();
  });

  it('cambiar de proyecto limpia la selección de Requisito', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await chooseProject(user, 'Proyecto Alpha');
    await chooseRequirement(user, 'REQ-12 Bug login');
    expect(screen.getByRole('combobox', { name: 'Requisito' })).toHaveTextContent(
      'REQ-12 Bug login'
    );

    await chooseProject(user, 'Proyecto Beta');

    expect(screen.getByRole('combobox', { name: 'Requisito' })).not.toHaveTextContent(
      'REQ-12 Bug login'
    );
  });

  // TS-11 (AC-8): autocompletado al crear objetivo desde un requisito
  it('TS-11 (AC-8): precarga projectId y requirementId desde los query params', () => {
    mockSearchParams = new URLSearchParams({ projectId: '5', requirementId: '12' });
    render(<Form />, { wrapper: createWrapper() });

    expect(screen.getByRole('combobox', { name: 'Proyecto' })).toHaveTextContent('Proyecto Alpha');
    expect(screen.getByRole('combobox', { name: 'Requisito' })).toHaveTextContent(
      'REQ-12 Bug login'
    );
  });

  // TS-14: error requirement_project_mismatch muestra el mensaje del backend
  it('TS-14: requirement_project_mismatch muestra el mensaje de error del backend', async () => {
    const { toast } = await import('react-toastify');
    mockMutateAsync.mockRejectedValue({
      code: 'requirement_project_mismatch',
      message: 'El requisito no pertenece al mismo proyecto',
    });
    const user = userEvent.setup();

    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');
    await chooseRequirement(user, 'REQ-12 Bug login');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('El requisito no pertenece al mismo proyecto');
    });
  });

  it('[TAR-06] (requirement 134) shows «Nueva tarea» as <h1> and the placeholder «Qué hay que hacer, en una línea»', () => {
    render(<Form />, { wrapper: createWrapper() });

    expect(screen.getByRole('heading', { level: 1, name: 'Nueva tarea' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Qué hay que hacer, en una línea')).toBeInTheDocument();
  });

  it('[TAR-06] TS-6 (S-067): creating says «Tarea creada con éxito»', async () => {
    const { toast } = await import('react-toastify');
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Tarea creada con éxito');
    });
  });

  it('[TAR-06] TS-7 (S-067): an error without a message says «Error al crear la tarea»', async () => {
    const { toast } = await import('react-toastify');
    mockMutateAsync.mockRejectedValue({});
    const user = userEvent.setup();

    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Error al crear la tarea');
    });
  });

  // S-091 (CA-2, TS-1): redirect al requisito de origen tras crear con éxito, viniendo con ?requirementId
  it('S-091 TS-1: crear con éxito viniendo con requirementId en la URL redirige a /requirements/{id}', async () => {
    mockSearchParams = new URLSearchParams({ requirementId: '42', projectId: '5' });
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/requirements/42');
    });
    expect(mockPush).not.toHaveBeenCalledWith('/objectives');
  });

  // S-091 (bug reportado tras QA manual): al volver al requisito de origen, la Card Tareas no
  // reflejaba la tarea recién creada porque RequirementDetailContainer usa useRequirement con
  // initialData (del Server Component), que React Query nunca refetchea sin invalidación
  // explícita — la creación ocurre en otra pantalla, así que ninguna invalidación llegaba.
  it('S-091: crear con éxito viniendo con requirementId invalida la query ["requirement", id]', async () => {
    mockSearchParams = new URLSearchParams({ requirementId: '42', projectId: '5' });
    const { Wrapper, queryClient } = createWrapperWithClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const user = userEvent.setup();
    render(<Form />, { wrapper: Wrapper });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['requirement', 42] });
    });
  });

  // S-091 (CA-3, TS-2): sin requirementId en la URL, comportamiento sin cambios
  it('S-091 TS-2: crear con éxito sin requirementId en la URL sigue redirigiendo a /objectives', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Nueva tarea');
    await chooseProject(user, 'Proyecto Alpha');
    await choosePerson(user, 'Ana Pérez');

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/objectives');
    });
  });

  it('[TAR-06] a new task is created in Backlog and the form has no «Estado» (DEC-56)', async () => {
    mockSearchParams = new URLSearchParams({ projectId: '5' });
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    expect(screen.queryByRole('combobox', { name: 'Estado' })).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Fix login');
    await choosePerson(user, 'Ana Pérez');
    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockMutateAsync.mock.calls[0][0]).toMatchObject({
      state: 'backlog',
      area: 'desarrollo',
      priority: 0,
      visibilityLevel: 'internal',
      projectId: 5,
    });
  });

  it('[TAR-29] an incomplete form is not created and says «* Campos incompletos»', async () => {
    const user = userEvent.setup();
    render(<Form />, { wrapper: createWrapper() });

    await user.click(screen.getByRole('button', { name: 'Crear tarea' }));
    expect(screen.getByText('* Campos incompletos')).toBeInTheDocument();
    expect(screen.getByText('Elegí un proyecto')).toBeInTheDocument();
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  describe('«Adjuntar» in the description (requirement 795)', () => {
    const pdf = (name = 'plan.pdf') => new File(['pdf'], name, { type: 'application/pdf' });

    async function fillBlock(user: ReturnType<typeof userEvent.setup>, title: string) {
      await user.type(
        screen.getAllByPlaceholderText('Qué hay que hacer, en una línea').at(-1)!,
        title
      );
    }

    it('[TAR-35] uploads the chosen file, adds its reference and links it to the task on save', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      vi.mocked(uploadFile).mockResolvedValueOnce(21).mockResolvedValueOnce(22);
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await fillBlock(user, 'Con archivos');
      await choosePerson(user, 'Ana Pérez');
      await user.upload(screen.getByLabelText('Adjuntar archivo'), pdf());
      await user.upload(
        screen.getByLabelText('Adjuntar archivo'),
        new File(['png'], 'captura.png', { type: 'image/png' })
      );
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveValue(
          '[file:21]![file:22]'
        )
      );
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).toMatchObject({
        description: '[file:21]![file:22]',
        fileIds: [21, 22],
      });
    });

    it('[TAR-35] a file whose reference was removed before saving is not linked', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      vi.mocked(uploadFile).mockResolvedValueOnce(21);
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await fillBlock(user, 'Sin archivos');
      await choosePerson(user, 'Ana Pérez');
      await user.upload(screen.getByLabelText('Adjuntar archivo'), pdf());
      const description = screen.getByRole('textbox', { name: 'Descripción' });
      await waitFor(() => expect(description).toHaveValue('[file:21]'));
      await user.clear(description);
      await user.type(description, 'Sin el archivo');
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).not.toHaveProperty('fileIds');
    });

    it('[TAR-E18] while a file uploads «Adjuntar» says «Subiendo...» and «Crear tarea» sends nothing', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      let finish: (fileId: number) => void = () => {};
      vi.mocked(uploadFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await fillBlock(user, 'Esperando');
      await choosePerson(user, 'Ana Pérez');
      await user.upload(screen.getByLabelText('Adjuntar archivo'), pdf());
      expect(await screen.findByRole('button', { name: 'Subiendo...' })).toBeDisabled();
      const create = screen.getByRole('button', { name: 'Crear tarea' });
      expect(create).toBeDisabled();
      await user.click(create);
      expect(mockMutateAsync).not.toHaveBeenCalled();

      finish(21);
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Crear tarea' })).toBeEnabled()
      );
      expect(screen.getByRole('button', { name: 'Adjuntar' })).toBeEnabled();
    });

    it('[TAR-35] an upload error shows under the description and the form can save (ARC-27)', async () => {
      vi.mocked(uploadFile).mockRejectedValue({ code: 'file_too_large', message: 'raw' });
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await user.upload(screen.getByLabelText('Adjuntar archivo'), pdf());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El archivo supera el tamaño máximo permitido'
      );
      expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Crear tarea' })).toBeEnabled();
    });

    it('[TAR-35] an empty file is refused in the browser, without asking a permit (ARC-27)', async () => {
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await user.upload(
        screen.getByLabelText('Adjuntar archivo'),
        new File([], 'vacio.txt', { type: 'text/plain' })
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El archivo "vacio.txt" está vacío'
      );
      expect(uploadFile).not.toHaveBeenCalled();
    });

    it('[TAR-35] «Cancelar» after an upload creates and links nothing', async () => {
      vi.mocked(uploadFile).mockResolvedValueOnce(21);
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await user.upload(screen.getByLabelText('Adjuntar archivo'), pdf());
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveValue('[file:21]')
      );
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(mockPush).toHaveBeenCalledWith('/objectives');
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });
  });

  describe('«Inicio» and «Clonar otra tarea» (requirement 793)', () => {
    const today = () => dayIn(new Date(), TIME_ZONE);

    async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
      await user.type(screen.getByPlaceholderText('Qué hay que hacer, en una línea'), 'Con fechas');
      await choosePerson(user, 'Ana Pérez');
    }

    it('[TAR-06] [TAR-37] «Inicio» comes with the team current day and is sent as the start date', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      expect(screen.getByLabelText('Inicio')).toHaveValue(today());
      expect(screen.getByText('Se crea en estado Backlog.')).toBeInTheDocument();
      await fillRequired(user);
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).toMatchObject({
        startDate: today(),
        state: 'backlog',
      });
    });

    it('[TAR-37] an emptied «Inicio» creates the task without a start date', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await fillRequired(user);
      await user.clear(screen.getByLabelText('Inicio'));
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).toMatchObject({ startDate: null });
    });

    it('[TAR-E19] an estimated finish date before «Inicio» is said under it and nothing is sent', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '5' });
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await fillRequired(user);
      const start = screen.getByLabelText('Inicio');
      await user.clear(start);
      await user.type(start, '2026-12-20');
      await user.type(screen.getByLabelText('Finalización estimada'), '2026-12-10');

      expect(
        screen.getByText('La fecha estimada de finalización no puede ser anterior al inicio')
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it('[TAR-06] the form creates one task: there are no blocks nor «Quitar»', () => {
      render(<Form />, { wrapper: createWrapper() });

      expect(screen.getAllByPlaceholderText('Qué hay que hacer, en una línea')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Crear tareas' })).not.toBeInTheDocument();
    });

    const source = {
      id: 77,
      title: 'Tarea origen',
      projectId: 5,
      requirementId: 12,
      area: 'diseño',
      priority: 2,
      visibilityLevel: 'public',
      state: 'finalizado',
      description: 'Ver [file:9] y ![file:10]',
      startDate: '2026-01-02',
      estimatedFinishDate: '2026-02-01',
      project: { id: 5, name: 'Proyecto Alpha' },
      persons: [
        { id: 99, firstName: 'Otra', lastName: 'Persona', PersonObjective: { isLeader: false } },
        { id: 1, firstName: 'Ana', lastName: 'Pérez', PersonObjective: { isLeader: true } },
      ],
    };

    async function cloneSource(user: ReturnType<typeof userEvent.setup>) {
      vi.mocked(useObjectivesModule.useObjectives).mockReturnValue({
        data: [source],
        isFetching: false,
      } as any);
      vi.mocked(getObjectiveById).mockResolvedValue(source as any);
      await user.click(screen.getByRole('button', { name: 'Clonar otra tarea' }));
      await user.type(screen.getByRole('textbox', { name: 'Buscar tarea' }), 'origen');
      await user.click(await screen.findByRole('menuitem', { name: /Tarea origen/ }));
    }

    it('[TAR-38] the search asks tasks of any state by text, up to 10, and shows ID, title and project', async () => {
      const user = userEvent.setup();
      vi.mocked(useObjectivesModule.useObjectives).mockReturnValue({
        data: [source],
        isFetching: false,
      } as any);
      render(<Form />, { wrapper: createWrapper() });

      await user.click(screen.getByRole('button', { name: 'Clonar otra tarea' }));
      await user.type(screen.getByRole('textbox', { name: 'Buscar tarea' }), 'origen');

      const option = await screen.findByRole('menuitem', { name: /Tarea origen/ });
      expect(option).toHaveTextContent('#77');
      expect(option).toHaveTextContent('Proyecto Alpha');
      const lastCall = vi.mocked(useObjectivesModule.useObjectives).mock.calls.at(-1)![0]!;
      expect(lastCall.filters).toEqual({ search: 'origen', limit: 10 });
      expect(lastCall.filters).not.toHaveProperty('state');
    });

    it('[TAR-38] [TAR-35] cloning fills the form from the task: no file references, «Inicio» today, no estimate', async () => {
      vi.mocked(getRequirementById).mockResolvedValue({ id: 12, state: 'desarrollo' } as any);
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await cloneSource(user);

      await waitFor(() =>
        expect(screen.getByPlaceholderText('Qué hay que hacer, en una línea')).toHaveValue(
          'Tarea origen'
        )
      );
      expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveValue('Ver  y ');
      expect(screen.getByLabelText('Inicio')).toHaveValue(today());
      expect(screen.getByLabelText('Finalización estimada')).toHaveValue('');
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
      const payload = mockMutateAsync.mock.calls[0][0];
      expect(payload).toMatchObject({
        title: 'Tarea origen',
        projectId: 5,
        requirementId: 12,
        personIds: ['1'],
        area: 'diseño',
        priority: 2,
        visibilityLevel: 'public',
        state: 'backlog',
        startDate: today(),
      });
      expect(payload).not.toHaveProperty('estimatedFinishDate');
      expect(payload).not.toHaveProperty('fileIds');
    });

    it('[TAR-38] a closed requirement or a project that is not offered stays empty', async () => {
      vi.mocked(getRequirementById).mockResolvedValue({ id: 12, state: 'resuelto' } as any);
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await cloneSource(user);
      await waitFor(() =>
        expect(screen.getByPlaceholderText('Qué hay que hacer, en una línea')).toHaveValue(
          'Tarea origen'
        )
      );
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));
      // The requirement is resolved: the task is created in the project, without it.
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).not.toHaveProperty('requirementId');
    });

    it('[TAR-38] opened from a requirement, cloning keeps its project and requirement', async () => {
      mockSearchParams = new URLSearchParams({ projectId: '6', requirementId: '42' });
      const user = userEvent.setup();
      render(<Form />, { wrapper: createWrapper() });

      await cloneSource(user);
      await waitFor(() =>
        expect(screen.getByPlaceholderText('Qué hay que hacer, en una línea')).toHaveValue(
          'Tarea origen'
        )
      );
      await user.click(screen.getByRole('button', { name: 'Crear tarea' }));

      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      expect(mockMutateAsync.mock.calls[0][0]).toMatchObject({ projectId: 6, requirementId: 42 });
      expect(getRequirementById).not.toHaveBeenCalled();
    });
  });
});
