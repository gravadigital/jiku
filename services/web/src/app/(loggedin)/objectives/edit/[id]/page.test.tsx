import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { uploadFile } from '@/features/attachments/services/attachmentsClientApi';
import * as usePersonsModule from '@/features/auth/hooks/usePersons';
import * as useObjectiveModule from '@/features/objectives/hooks/useObjective';
import * as useUpdateObjectiveModule from '@/features/objectives/hooks/useUpdateObjective';
import * as useRequirementsModule from '@/features/requirements/hooks/useRequirements';
import ObjectiveEdition from './page';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/features/auth/hooks/usePersons');
vi.mock('@/features/objectives/hooks/useObjective');
vi.mock('@/features/objectives/hooks/useUpdateObjective');
vi.mock('@/features/requirements/hooks/useRequirements');
vi.mock('@/features/attachments/services/attachmentsClientApi', () => ({ uploadFile: vi.fn() }));

let linkedAttachments: Array<{ fileId: number }> | undefined = [];
let linkedError = false;
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({
    data: linkedAttachments,
    isLoading: linkedAttachments === undefined && !linkedError,
    isError: linkedError,
  }),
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

const mockUpdateMutate = vi.fn();

const baseObjective = {
  id: 30,
  area: 'desarrollo',
  description: '',
  estimatedFinishDate: null,
  persons: [{ id: 1, firstName: 'Ana', lastName: 'Pérez', PersonObjective: { isLeader: true } }],
  priority: 1,
  project: { name: 'Proyecto Alpha' },
  projectId: 5,
  requirementId: null,
  stageId: null,
  state: 'activo',
  title: 'Objetivo de prueba',
  visibilityLevel: 'internal',
};

async function chooseRequirement(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: 'Requisito' }));
  await user.click(screen.getByRole('option', { name: label }));
}

describe('Objectives edit/[id]/page — campo Requisito (AC-7, AC-9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkedAttachments = [];
    linkedError = false;
    vi.mocked(usePersonsModule.usePersons).mockReturnValue({
      data: [{ id: 1, firstName: 'Ana', lastName: 'Pérez' }],
      isLoading: false,
    } as any);
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: baseObjective,
      isLoading: false,
    } as any);
    vi.mocked(useRequirementsModule.useRequirements).mockReturnValue({
      data: [
        { id: 12, title: 'REQ-12 Bug login', projectId: 5 },
        { id: 15, title: 'REQ-15 Otro', projectId: 5 },
      ],
    } as any);
    vi.mocked(useUpdateObjectiveModule.useUpdateObjective).mockReturnValue({
      mutate: mockUpdateMutate,
      isPending: false,
    } as any);
  });

  it('AC-7: muestra el selector "Requisito" filtrado por el projectId del objetivo', async () => {
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });
    expect(useRequirementsModule.useRequirements).toHaveBeenCalledWith(
      expect.objectContaining({ filters: expect.objectContaining({ projectId: 5 }) })
    );
  });

  it('AC-9: si el objetivo ya tiene requirementId, el selector lo inicializa', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, requirementId: 12 },
      isLoading: false,
    } as any);
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toHaveTextContent(
        'REQ-12 Bug login'
      );
    });
  });

  it('AC-9: cambiar el requisito y guardar reemplaza el vínculo sin confirmación adicional', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, requirementId: 12 },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });

    await chooseRequirement(user, 'REQ-15 Otro');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 30,
          payload: expect.objectContaining({
            requirementId: 15,
            title: baseObjective.title,
            area: baseObjective.area,
            priority: baseObjective.priority,
            state: baseObjective.state,
            visibilityLevel: baseObjective.visibilityLevel,
          }),
        }),
        expect.anything()
      );
    });
  });

  // TS-6: desvincular el requisito envía null explícito
  it('[TAR-31] the selector does not offer resolved or cancelled requirements, except the one the task has', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, requirementId: 20 },
      isLoading: false,
    } as any);
    vi.mocked(useRequirementsModule.useRequirements).mockReturnValue({
      data: [
        { id: 12, title: 'REQ-12 Abierto', projectId: 5, state: 'desarrollo' },
        { id: 18, title: 'REQ-18 Resuelto', projectId: 5, state: 'resuelto' },
        { id: 19, title: 'REQ-19 Cancelado', projectId: 5, state: 'cancelado' },
        { id: 20, title: 'REQ-20 El suyo, resuelto', projectId: 5, state: 'resuelto' },
      ],
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('combobox', { name: 'Requisito' }));

    expect(screen.getByRole('option', { name: 'REQ-12 Abierto' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'REQ-20 El suyo, resuelto' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'REQ-18 Resuelto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'REQ-19 Cancelado' })).not.toBeInTheDocument();
  });

  it('TS-6: selector "Requisito" incluye la opción "Sin requisito"', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('combobox', { name: 'Requisito' }));
    expect(screen.getByRole('option', { name: 'Sin requisito' })).toBeInTheDocument();
  });

  it('TS-6: desvincular un requisito previamente asignado envía requirementId: null', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, requirementId: 12 },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toHaveTextContent(
        'REQ-12 Bug login'
      );
    });

    await chooseRequirement(user, 'Sin requisito');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 30,
          payload: expect.objectContaining({ requirementId: null }),
        }),
        expect.anything()
      );
    });
  });

  it('TS-3 (caso base): objetivo sin requirementId inicial, guardar sin tocar el selector no incluye requirementId', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalled();
    });

    const [callArgs] = mockUpdateMutate.mock.calls[0];
    expect(callArgs.payload).not.toHaveProperty('requirementId');
  });

  // TS-14: error requirement_project_mismatch muestra mensaje y no actualiza
  it('TS-14: requirement_project_mismatch muestra el mensaje de error del backend', async () => {
    const { toast } = await import('react-toastify');
    mockUpdateMutate.mockImplementation((_vars: any, options: any) => {
      options?.onError?.({
        code: 'requirement_project_mismatch',
        message: 'El requisito no pertenece al mismo proyecto',
      });
    });
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, requirementId: 12 },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Requisito' })).toBeInTheDocument();
    });

    await chooseRequirement(user, 'REQ-15 Otro');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('El requisito no pertenece al mismo proyecto');
    });
  });

  it('[TAR-29] (requirement 134) shows «Editar tarea» as <h1> and the placeholders «de la tarea»', async () => {
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Editar tarea' })).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('Qué hay que hacer, en una línea')).toBeInTheDocument();
  });

  it('TS-8 (S-067): guardar con éxito dispara toast "Tarea editada con éxito"', async () => {
    const { toast } = await import('react-toastify');
    mockUpdateMutate.mockImplementation((_vars: any, options: any) => {
      options?.onSuccess?.();
    });
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Tarea editada con éxito');
    });
  });

  it('TS-9 (S-067): error genérico dispara toast "Hubo un error al editar la tarea"', async () => {
    const { toast } = await import('react-toastify');
    mockUpdateMutate.mockImplementation((_vars: any, options: any) => {
      options?.onError?.({});
    });
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Hubo un error al editar la tarea');
    });
  });

  it('S-056 TS-16 / AC-4: the «Proyecto» field is locked, not editable', async () => {
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await waitFor(() => {
      const projectField = screen.getByLabelText('Proyecto') as HTMLInputElement;
      expect(projectField).toHaveValue('Proyecto Alpha');
      expect(projectField).toHaveAttribute('readonly');
    });
  });

  it('[TAR-29] keeps «Estado» in the edit and validates it with «Elegí un estado»', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, state: '' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    // The messages show once a save is tried, not on the fresh form (tareas-editar.html).
    await screen.findByRole('button', { name: 'Guardar cambios' });
    expect(screen.queryByText('Elegí un estado')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.getByText('Elegí un estado')).toBeInTheDocument();
    expect(screen.getByText('* Campos incompletos')).toBeInTheDocument();
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('[TAR-08] an emptied description and date do not travel, so they are emptied', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, description: 'Texto', estimatedFinishDate: '2026-05-10' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.clear(await screen.findByLabelText('Descripción'));
    await user.clear(screen.getByLabelText('Finalización estimada'));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const { payload } = mockUpdateMutate.mock.calls[0][0];
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('estimatedFinishDate');
  });

  it('[TAR-07] [TAR-37] loads «Inicio» and sends it, or null when emptied', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, startDate: '2026-05-01', estimatedFinishDate: '2026-05-10' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    const start = await screen.findByLabelText('Inicio');
    expect(start).toHaveValue('2026-05-01');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(mockUpdateMutate.mock.calls[0][0].payload).toMatchObject({ startDate: '2026-05-01' });

    await user.clear(start);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(mockUpdateMutate.mock.calls[1][0].payload).toMatchObject({ startDate: null });
  });

  it('[TAR-E19] an estimated date before «Inicio» is said under it and nothing is saved', async () => {
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, startDate: '2026-05-10', estimatedFinishDate: null },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.type(await screen.findByLabelText('Finalización estimada'), '2026-05-01');
    expect(
      screen.getByText('La fecha estimada de finalización no puede ser anterior al inicio')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('[TAR-27] sends the complete file set only when the description references a new file', async () => {
    linkedAttachments = [{ fileId: 4 }];
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, description: 'Ver [file:4]' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.click(await screen.findByRole('button', { name: 'Guardar cambios' }));
    expect(mockUpdateMutate.mock.calls[0][0].payload).not.toHaveProperty('fileIds');

    const description = screen.getByLabelText('Descripción');
    await user.clear(description);
    await user.type(description, 'Ver [[file:4] y [[file:9]');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(mockUpdateMutate.mock.calls[1][0].payload.fileIds).toEqual([4, 9]);
  });

  it('[TAR-27] before the linked files load, «Guardar cambios» is blocked and sends no file set', async () => {
    linkedAttachments = undefined;
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, description: 'Ver [file:9]' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    const save = await screen.findByRole('button', { name: 'Guardar cambios' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('[TAR-27] if the linked files cannot be read, it says so and does not save', async () => {
    linkedAttachments = undefined;
    linkedError = true;
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los archivos adjuntos'
    );
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('[TAR-35] «Adjuntar» adds the reference and «Guardar cambios» sends it with the linked files (TAR-27)', async () => {
    linkedAttachments = [{ fileId: 4 }];
    vi.mocked(uploadFile).mockResolvedValue(12);
    vi.mocked(useObjectiveModule.useObjective).mockReturnValue({
      data: { ...baseObjective, description: 'Ver ' },
      isLoading: false,
    } as any);
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.upload(
      await screen.findByLabelText('Adjuntar archivo'),
      new File(['png'], 'captura.png', { type: 'image/png' })
    );
    await waitFor(() => expect(screen.getByLabelText('Descripción')).toHaveValue('Ver ![file:12]'));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const { payload } = mockUpdateMutate.mock.calls[0][0];
    expect(payload.description).toBe('Ver ![file:12]');
    expect(payload.fileIds).toEqual([4, 12]);
  });

  it('[TAR-E18] while a file uploads «Guardar cambios» is disabled and sends nothing', async () => {
    let finish: (fileId: number) => void = () => {};
    vi.mocked(uploadFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.upload(
      await screen.findByLabelText('Adjuntar archivo'),
      new File(['pdf'], 'plan.pdf', { type: 'application/pdf' })
    );
    expect(await screen.findByRole('button', { name: 'Subiendo...' })).toBeDisabled();
    const save = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(mockUpdateMutate).not.toHaveBeenCalled();

    finish(12);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled()
    );
  });

  it('[TAR-E18] a failed upload releases «Guardar cambios» and says why under the description (ARC-28)', async () => {
    vi.mocked(uploadFile).mockRejectedValue(new Error('Error de red al subir el archivo'));
    const user = userEvent.setup();
    await act(async () => {
      render(<ObjectiveEdition params={Promise.resolve({ id: '30' })} />, {
        wrapper: createWrapper(),
      });
    });

    await user.upload(
      await screen.findByLabelText('Adjuntar archivo'),
      new File(['pdf'], 'plan.pdf', { type: 'application/pdf' })
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Error de red al subir el archivo');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
  });
});
