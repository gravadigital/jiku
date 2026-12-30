import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { toast } from 'react-toastify';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as useRequirementWorkedHoursModule from '../../hooks/useRequirementWorkedHours';
import * as useUpdateRequirementModule from '../../hooks/useUpdateRequirement';
import { RequirementUpdateError } from '../../utils/requirementUpdateError';
import { RequirementDetail } from './RequirementDetail';
import type { Requirement } from '../../types/requirement.types';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { roles: ['user'] } } }),
}));

vi.mock('@/features/auth', () => ({
  usePersons: () => ({ data: [] }),
}));

vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: [], isLoading: false, isError: false }),
}));

vi.mock('@/features/attachments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/attachments')>();
  return {
    ...actual,
    useAttachToEntity: () => ({
      attach: vi.fn(),
      busy: false,
      currentFileName: '',
      progress: 0,
      messages: [],
      dismiss: vi.fn(),
    }),
    AttachmentsPanel: () => <section aria-label="Adjuntos" />,
    AttachmentsDropArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));

vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock('../../services/requirementsApi', () => ({
  updateRequirement: vi.fn(),
}));

vi.mock('../../hooks/useUpdateRequirement');

vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: ({ content }: { content: string }) => (
    <div data-testid="markdown-viewer">{content}</div>
  ),
}));

// La card de documentación tiene sus propios tests (features/docs); acá solo importa dónde se monta.
vi.mock('@/features/docs', () => ({
  DocsPanel: ({ scope, context }: { scope: object; context?: object }) => (
    <section
      aria-label="docs-panel"
      data-scope={JSON.stringify(scope)}
      data-context={JSON.stringify(context)}
    />
  ),
}));

vi.mock('../RequirementActivityFeed', () => ({
  RequirementActivityFeed: () => <div data-testid="activity-feed" />,
}));

vi.mock('../RequirementActivityForm', () => ({
  RequirementActivityForm: () => <div data-testid="activity-form" />,
}));

// La card de horas se carga sola, con su propia query (S-045): se mockea el hook para que los
// tests existentes de RequirementDetail no intenten una request real.
vi.mock('../../hooks/useRequirementWorkedHours');

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/requirements/5',
}));

const baseRequirement: Requirement = {
  id: 5,
  title: 'Req test',
  description: '## Descripción',
  type: 'funcionalidad',
  priority: 'alta',
  state: 'analisis',
  visibilityLevel: 'public',
  estimatedFinishDate: '2026-06-30',
  projectId: 1,
  project: { id: 1, name: 'PRJ-1' },
  responsiblePeople: [],
  createdBy: 'ivan@grava.io',
  creator: { id: 'u1', name: 'Iván López', email: 'ivan@grava.io' },
  tags: [],
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
  activity: [],
  resolutionConclusion: null,
  scope: null,
  technicalSolution: null,
  acceptanceCriteria: null,
};

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

const mockUpdateMutate = vi.fn();

/** #357 · The api refuses with `requirement_has_open_tasks` the first time, as it does. */
function refuseWithOpenTasks(count: number) {
  mockUpdateMutate.mockImplementationOnce((_vars, options) => {
    options?.onError?.(
      new RequirementUpdateError(
        'El requisito tiene tareas abiertas',
        'requirement_has_open_tasks',
        count
      )
    );
  });
}

function resolveFromMoreActions() {
  fireEvent.click(
    screen.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' })
  );
  fireEvent.click(screen.getByRole('menuitem', { name: 'Resolver' }));
}

describe('RequirementDetail · #357 open tasks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateMutate.mockReset();
    vi.mocked(useUpdateRequirementModule.useUpdateRequirement).mockReturnValue({
      mutate: mockUpdateMutate,
      isPending: false,
    } as any);
    vi.mocked(useRequirementWorkedHoursModule.useRequirementWorkedHours).mockReturnValue({
      data: { requirementId: 5, totalMinutes: 0, byPerson: [] },
      isLoading: false,
      isError: false,
    } as any);
  });

  it('[REQ-40] resolving with open tasks shows how many and «Cerrar tareas y continuar» resends with closeOpenTasks', () => {
    refuseWithOpenTasks(3);
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    resolveFromMoreActions();

    const dialog = screen.getByRole('dialog', { name: 'Resolver el requisito' });
    expect(dialog).toHaveTextContent('El requisito tiene 3 tareas abiertas.');
    expect(dialog).toHaveTextContent('pasan a finalizadas');
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar tareas y continuar' }));

    expect(mockUpdateMutate).toHaveBeenCalledTimes(2);
    const [first, second] = mockUpdateMutate.mock.calls.map((call) => call[0].payload);
    expect(first.state).toBe('resuelto');
    expect(first.closeOpenTasks).toBeUndefined();
    expect(second).toEqual({ ...first, closeOpenTasks: true });
  });

  it('[REQ-40] cancelling with one open task and «Cancelar» leaves the requirement as it was', () => {
    refuseWithOpenTasks(1);
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(
      screen.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' })
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancelar requisito' }));

    const dialog = screen.getByRole('dialog', { name: 'Cancelar el requisito' });
    expect(dialog).toHaveTextContent(
      'El requisito tiene 1 tarea abierta. Si continuás, pasa a cancelada'
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(mockUpdateMutate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('[REQ-40] any other error is still a toast, without the dialog', () => {
    mockUpdateMutate.mockImplementationOnce((_vars, options) => {
      options?.onError?.(new RequirementUpdateError('Falló', 'internal_error'));
    });
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    resolveFromMoreActions();

    expect(toast.error).toHaveBeenCalledWith('Falló');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each(['resuelto', 'cancelado'] as const)(
    '[REQ-27] a %s requirement does not offer «Nueva tarea»',
    (state) => {
      render(<RequirementDetail requirement={{ ...baseRequirement, state }} />, {
        wrapper: createWrapper(),
      });
      expect(screen.queryByRole('link', { name: 'Nueva tarea' })).not.toBeInTheDocument();
    }
  );

  it('[REQ-27] an open requirement still offers «Nueva tarea»', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'desarrollo' }} />, {
      wrapper: createWrapper(),
    });
    expect(screen.getByRole('link', { name: 'Nueva tarea' })).toBeInTheDocument();
  });

  it('[REQ-40] resolving from the «Estado» chip with open tasks also asks before closing them', () => {
    refuseWithOpenTasks(2);
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'revision' }} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByRole('button', { name: /^Estado: / }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Resuelto' }));

    const dialog = screen.getByRole('dialog', { name: 'Resolver el requisito' });
    expect(dialog).toHaveTextContent('El requisito tiene 2 tareas abiertas.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar tareas y continuar' }));
    expect(mockUpdateMutate.mock.calls[1][0].payload).toEqual({
      state: 'resuelto',
      closeOpenTasks: true,
    });
  });

  it('[REQ-40] cancelling from the «Estado» chip with open tasks asks the same', () => {
    refuseWithOpenTasks(1);
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByRole('button', { name: /^Estado: / }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Cancelado' }));

    expect(screen.getByRole('dialog', { name: 'Cancelar el requisito' })).toBeInTheDocument();
  });
});
