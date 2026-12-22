import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { uploadFile } from '@/features/attachments/services/attachmentsClientApi';
import * as commentsApi from '../../services/commentsApi';
import * as objectivesApi from '../../services/objectivesApi';
import { TaskDetail } from './TaskDetail';
import type { Objective } from '../../types/objective.types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/objectives/9',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
let session: { user: { zitadelId: string; roles: string[] } } | null = null;
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: session }) }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/objectivesApi');
vi.mock('../../services/commentsApi');
vi.mock('@/features/attachments/services/attachmentsClientApi', () => ({ uploadFile: vi.fn() }));
vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}));
vi.mock('@/features/docs', () => ({
  DocsPanel: ({ scope }: { scope: object }) => (
    <section aria-label="Documentación" data-scope={JSON.stringify(scope)} />
  ),
}));
vi.mock('@/features/auth', () => ({
  usePersons: () => ({
    data: [
      { id: 1, firstName: 'Ana', lastName: 'Admin' },
      { id: 2, firstName: 'Uriel', lastName: 'Usuario' },
      { id: 5, firstName: 'Elena', lastName: 'Externa' },
    ],
  }),
}));
let requirement: { data?: { title: string }; isError: boolean } = {
  data: { title: 'Salida a producción' },
  isError: false,
};
vi.mock('@/features/requirements/hooks/useRequirement', () => ({
  useRequirement: () => requirement,
}));
let linked: Array<{ fileId: number }> | undefined = [];
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: linked, isLoading: false }),
}));
// What the server lists when the link asks for the attachments it has not loaded yet.
let listed: Array<{ fileId: number }> = [];
vi.mock('@/features/attachments/services/attachmentsApi', () => ({
  listAttachments: () => Promise.resolve(listed),
}));
const attachLink: { current: ((fileIds: number[]) => Promise<unknown>) | null } = { current: null };
vi.mock('@/features/attachments', async () => {
  const actual = await vi.importActual<object>('@/features/attachments/utils/entityFileIds');
  return {
    ...actual,
    useAttachToEntity: ({ link }: { link: (fileIds: number[]) => Promise<unknown> }) => {
      attachLink.current = link;
      return {
        attach: vi.fn(),
        busy: false,
        currentFileName: null,
        progress: 0,
        messages: [],
        dismiss: vi.fn(),
      };
    },
    AttachmentsPanel: ({ entityType, entityId, canUnlink }: Record<string, unknown>) => (
      <section
        aria-label="Adjuntos"
        data-entity={`${entityType}:${entityId}`}
        data-can-unlink={String(canUnlink)}
      />
    ),
    AttachmentsDropArea: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="attachments-drop-area">{children}</div>
    ),
  };
});

const TZ = 'America/Argentina/Buenos_Aires';

const baseTask = (over: Partial<Objective> = {}): Objective =>
  ({
    id: 9,
    title: 'Ajustar login',
    state: 'activo',
    area: 'desarrollo',
    priority: 0,
    description: 'Texto con [file:7]',
    estimatedFinishDate: '2020-05-10',
    startDate: '2020-05-01',
    finishedAt: null,
    visibilityLevel: 'internal',
    requirementId: 54,
    projectId: 3,
    project: { id: 3, name: 'Portal' },
    createdAt: '2026-01-02T12:00:00.000Z',
    updatedAt: '2026-01-05T12:00:00.000Z',
    creator: { id: 'z-creator', name: 'Carla Creadora', identityType: 'person' },
    persons: [
      {
        id: 2,
        firstName: 'Uriel',
        lastName: 'Usuario',
        userId: 'z-uriel',
        PersonObjective: { isLeader: false },
      },
      {
        id: 1,
        firstName: 'Ana',
        lastName: 'Admin',
        userId: 'z-ana',
        PersonObjective: { isLeader: true },
      },
    ],
    workedMinutes: 240,
    workedTime: [
      { id: 1, personId: 1, minutes: 60 },
      { id: 2, personId: 2, minutes: 120 },
      { id: 3, personId: 1, minutes: 60 },
    ],
    ObjectiveActivity: [],
    ...over,
  }) as unknown as Objective;

function renderDetail(task: Objective = baseTask()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  vi.mocked(objectivesApi.getObjectiveById).mockResolvedValue(task);
  return render(
    <QueryClientProvider client={client}>
      <TaskDetail objectiveId={9} initialObjective={task} timeZone={TZ} />
    </QueryClientProvider>
  );
}

const fullEdit = {
  title: 'Ajustar login',
  state: 'activo',
  area: 'desarrollo',
  priority: 0,
  personIds: [1, 2],
  requirementId: 54,
  visibilityLevel: 'internal',
  description: 'Texto con [file:7]',
  estimatedFinishDate: '2020-05-10',
};

beforeEach(() => {
  vi.clearAllMocks();
  session = { user: { zitadelId: 'z-other', roles: ['user'] } };
  requirement = { data: { title: 'Salida a producción' }, isError: false };
  linked = [{ fileId: 7 }];
  listed = [{ fileId: 7 }];
  vi.mocked(objectivesApi.updateObjective).mockResolvedValue({} as never);
});

describe('TaskDetail header', () => {
  it('[TAR-33] shows the id, the title, the four chips and the actions', () => {
    renderDetail();

    expect(screen.getByRole('heading', { level: 1, name: 'Ajustar login' })).toBeInTheDocument();
    expect(screen.getByText('#9')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Estado: Activa' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Prioridad: Sin prioridad (0)' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Área: Desarrollo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Visibilidad: Interno' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute(
      'href',
      '/objectives/edit/9'
    );
    expect(screen.getByRole('button', { name: 'Pasar a En revisión' })).toBeInTheDocument();
  });

  it('[TAR-33] the state chip sends the complete edit with the new state and no fileIds', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Estado: Activa' }));
    expect(screen.getAllByRole('menuitemradio').map((option) => option.textContent)).toEqual([
      'Backlog',
      'Activa',
      'En revisión',
      'Finalizada',
      'Cancelada',
    ]);
    await user.click(screen.getByRole('menuitemradio', { name: 'Backlog' }));

    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
        ...fullEdit,
        state: 'backlog',
      })
    );
  });

  it('[TAR-33] «Pasar a» leads to the next state of the lifecycle', async () => {
    const user = userEvent.setup();
    renderDetail(baseTask({ state: 'en_revision' }));

    await user.click(screen.getByRole('button', { name: 'Pasar a Finalizada' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
        ...fullEdit,
        state: 'finalizado',
      })
    );
  });

  it.each(['finalizado', 'cancelado'])('[TAR-33] from %s there is no «Pasar a»', (state) => {
    renderDetail(baseTask({ state }));
    expect(screen.queryByRole('button', { name: /^Pasar a / })).not.toBeInTheDocument();
  });

  it('[TAR-33] [TAR-05] priority, area and visibility change from their chips', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Prioridad: Sin prioridad (0)' }));
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(6);
    await user.click(screen.getByRole('menuitemradio', { name: 'Urgente (5)' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        priority: 5,
      })
    );

    await user.click(screen.getByRole('button', { name: 'Área: Desarrollo' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Investigación' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        area: 'investigacion',
      })
    );

    await user.click(screen.getByRole('button', { name: 'Visibilidad: Interno' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Público' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        visibilityLevel: 'public',
      })
    );
  });
});

describe('TaskDetail description', () => {
  it('[TAR-33] edits the description in place with «Editar», «Cancelar» and «Guardar»', async () => {
    const user = userEvent.setup();
    renderDetail();
    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });
    expect(within(card).getByRole('tab', { name: 'Descripción' })).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    await user.click(within(card).getByRole('button', { name: 'Cancelar' }));
    expect(objectivesApi.updateObjective).not.toHaveBeenCalled();

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    const box = within(card).getByRole('textbox', { name: 'Descripción' });
    await user.clear(box);
    await user.type(box, 'Nueva descripción');
    await user.click(within(card).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
        ...fullEdit,
        description: 'Nueva descripción',
      })
    );
  });

  it('[TAR-27] a description that references a file the task does not have sends the complete set', async () => {
    const user = userEvent.setup();
    renderDetail();
    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    const box = within(card).getByRole('textbox', { name: 'Descripción' });
    await user.clear(box);
    await user.type(box, 'Ver [[file:8]');
    await user.click(within(card).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
        ...fullEdit,
        description: 'Ver [file:8]',
        fileIds: [7, 8],
      })
    );
  });
});

describe('TaskDetail «Detalles»', () => {
  it('[TAR-33] [TAR-36] shows responsable, requirement, project, team, creator, start, close and update', () => {
    renderDetail();
    const details = screen.getByRole('region', { name: 'Detalles' });

    const terms = within(details)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual([
      'Responsable',
      'Requisito',
      'Proyecto',
      'Equipo',
      'Creada por',
      'Inicio',
      'Finalización',
      'Actualizada',
    ]);
    const responsable = within(details).getByRole('button', { name: 'Cambiar responsable' });
    expect(responsable).toHaveTextContent('Ana Admin');
    expect(responsable).not.toHaveTextContent('+1');
    expect(within(details).getByRole('button', { name: 'Cambiar equipo' })).toHaveTextContent(
      'Uriel Usuario'
    );
    expect(within(details).getByRole('link', { name: '#54 Salida a producción' })).toHaveAttribute(
      'href',
      '/requirements/54'
    );
    expect(within(details).getByRole('link', { name: 'Portal' })).toHaveAttribute(
      'href',
      '/projects/3'
    );
    expect(details).toHaveTextContent('Carla Creadora');
    // «Creación» is not in «Detalles» (TAR-33): 02/01/2026 is the creation day.
    expect(details).not.toHaveTextContent('02/01/2026');
    expect(within(details).getByRole('button', { name: 'Cambiar inicio' })).toHaveTextContent(
      '01/05/2020'
    );
    expect(details).toHaveTextContent('05/01/2026');
    const close = within(details).getByText('10/05/2020');
    expect(close).toHaveAttribute('title', expect.stringMatching(/^Vencida hace \d+ días$/));
    expect(close.className).toMatch(/overdue/);
  });

  it('[TAR-36] a task with only its responsable says «Solo el responsable»', () => {
    renderDetail(
      baseTask({
        persons: [
          { id: 1, firstName: 'Ana', lastName: 'Admin', PersonObjective: { isLeader: true } },
        ],
      } as Partial<Objective>)
    );
    expect(screen.getByRole('button', { name: 'Cambiar equipo' })).toHaveTextContent(
      'Solo el responsable'
    );
  });

  it('[TAR-36] without responsables it says «Sin responsable» and «Sin equipo»', () => {
    renderDetail(baseTask({ persons: [] } as Partial<Objective>));
    expect(screen.getByRole('button', { name: 'Cambiar responsable' })).toHaveTextContent(
      'Sin responsable'
    );
    const team = screen.getByRole('button', { name: 'Cambiar equipo' });
    expect(team).toHaveTextContent('Sin equipo');
    expect(team).toBeDisabled();
  });

  it('[TAR-33] a task without a start date says «Sin definir»', () => {
    renderDetail(baseTask({ startDate: null } as Partial<Objective>));
    expect(screen.getByRole('button', { name: 'Cambiar inicio' })).toHaveTextContent('Sin definir');
  });

  it('[TAR-33] a task without requirement says «Sin requisito»', () => {
    renderDetail(baseTask({ requirementId: null }));
    expect(screen.getByRole('region', { name: 'Detalles' })).toHaveTextContent('Sin requisito');
  });

  it('[TAR-36] choosing another «Responsable» puts it first and takes the previous one out', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Cambiar responsable' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Elena Externa' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        personIds: [5, 2],
      })
    );
  });

  it('[TAR-36] a team member chosen as «Responsable» leaves the team', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Cambiar responsable' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Uriel Usuario' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        personIds: [2],
      })
    );
  });

  it('[TAR-36] [TAR-09] «Equipo» adds and removes the other responsables, without the leader', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Cambiar equipo' }));
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Ana Admin' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Elena Externa' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        personIds: [1, 2, 5],
      })
    );
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Uriel Usuario' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        personIds: [1],
      })
    );
  });

  it('[TAR-33] [TAR-37] «Inicio» is changed or emptied from its row', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Cambiar inicio' }));
    const field = within(screen.getByRole('dialog', { name: 'Inicio' })).getByLabelText('Inicio');
    await user.clear(field);
    await user.type(field, '2020-05-03');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        startDate: '2020-05-03',
      })
    );

    await user.click(screen.getByRole('button', { name: 'Cambiar inicio' }));
    await user.click(screen.getByRole('button', { name: 'Quitar fecha' }));
    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
        ...fullEdit,
        startDate: null,
      })
    );
  });

  it('[TAR-E19] a start after the estimated close, or a close before the start, is said and not saved', async () => {
    const user = userEvent.setup();
    renderDetail();
    const message = 'La fecha estimada de finalización no puede ser anterior al inicio';

    await user.click(screen.getByRole('button', { name: 'Cambiar inicio' }));
    const start = within(screen.getByRole('dialog', { name: 'Inicio' })).getByLabelText('Inicio');
    await user.clear(start);
    await user.type(start, '2020-05-20');
    // Said on «Finalización estimada», the field TAR-E19 names, drawn inside the open «Inicio»
    // panel (which covers the «Finalización» row), not as the «Inicio» input's own error.
    const panel = within(screen.getByRole('dialog', { name: 'Inicio' }));
    expect(panel.getByRole('alert')).toHaveTextContent(message);
    expect(panel.getByText('Finalización estimada')).toBeInTheDocument();
    expect(start).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.queryByText(message)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cambiar finalización estimada' }));
    const finish = within(
      screen.getByRole('dialog', { name: 'Finalización estimada' })
    ).getByLabelText('Finalización estimada');
    await user.clear(finish);
    await user.type(finish, '2020-04-30');
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(objectivesApi.updateObjective).not.toHaveBeenCalled();
  });

  it('[TAR-08] the estimated close is changed or removed from its picker', async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole('button', { name: 'Cambiar finalización estimada' }));
    await user.click(screen.getByRole('button', { name: 'Quitar fecha' }));
    await waitFor(() => expect(objectivesApi.updateObjective).toHaveBeenCalled());
    expect(vi.mocked(objectivesApi.updateObjective).mock.calls[0][1]).not.toHaveProperty(
      'estimatedFinishDate'
    );
  });

  it('[TAR-22] «Horas trabajadas» shows the total and the hours of each person', () => {
    renderDetail();
    const hours = screen.getByRole('region', { name: 'Horas trabajadas' });
    // The total is the figure of the card head (tareas-detalle.html), read whole.
    expect(within(hours).getByRole('img', { name: 'Total: 4h 0m' })).toBeInTheDocument();
    const names = within(hours).getAllByRole('term');
    const values = within(hours).getAllByRole('definition');
    expect(names[0]).toHaveTextContent('Ana Admin');
    expect(values[0]).toHaveTextContent('2h 0m');
    expect(names[1]).toHaveTextContent('Uriel Usuario');
  });
});

describe('TaskDetail activity, documents and attachments', () => {
  it('[TAR-33] [TAR-14] «Actividad» comments as «Interno» by default, or «Público»', async () => {
    vi.mocked(commentsApi.createComment).mockResolvedValue({} as never);
    const user = userEvent.setup();
    renderDetail();
    const activity = screen.getByRole('region', { name: 'Actividad' });
    expect(activity).toHaveTextContent('Comentarios y cambios de estado');
    expect(activity).toHaveTextContent('Sin actividad registrada.');

    const visibility = within(activity).getByRole('group', { name: 'Visibilidad del comentario' });
    expect(within(visibility).getByRole('button', { name: 'Interno' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(within(visibility).getByRole('button', { name: 'Público' }));
    await user.type(within(activity).getByRole('textbox', { name: 'Comentario' }), 'Listo');
    await user.click(within(activity).getByRole('button', { name: 'Enviar' }));

    await waitFor(() =>
      expect(commentsApi.createComment).toHaveBeenCalledWith(9, {
        comment: 'Listo',
        visibilityLevel: 'public',
        fileIds: [],
      })
    );
  });

  it('[ARC-34] [TAR-27] files attached to the task link with the complete set in one edit', async () => {
    renderDetail();
    expect(screen.getByTestId('attachments-drop-area')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Adjuntos' })).toHaveAttribute(
      'data-entity',
      'objective:9'
    );

    await attachLink.current!([12, 13]);
    expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
      ...fullEdit,
      fileIds: [7, 12, 13],
    });
  });

  it('[TAR-27] before the linked files load, no edit sends a file set without them', async () => {
    linked = undefined;
    const user = userEvent.setup();
    renderDetail();

    // A file attached while the screen loads waits for the list: the set keeps the linked file.
    await attachLink.current!([12]);
    expect(objectivesApi.updateObjective).toHaveBeenLastCalledWith(9, {
      ...fullEdit,
      fileIds: [7, 12],
    });
    vi.mocked(objectivesApi.updateObjective).mockClear();

    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });
    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    expect(within(card).getByRole('button', { name: 'Guardar' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Pasar a En revisión' }));
    await waitFor(() => expect(objectivesApi.updateObjective).toHaveBeenCalled());
    expect(vi.mocked(objectivesApi.updateObjective).mock.calls[0][1]).not.toHaveProperty('fileIds');
  });

  it('[ARC-25] only an admin, the creator or a responsable can unlink attachments', () => {
    const { unmount } = renderDetail();
    expect(screen.getByRole('region', { name: 'Adjuntos' })).toHaveAttribute(
      'data-can-unlink',
      'false'
    );
    unmount();

    session = { user: { zitadelId: 'z-uriel', roles: ['user'] } };
    renderDetail();
    expect(screen.getByRole('region', { name: 'Adjuntos' })).toHaveAttribute(
      'data-can-unlink',
      'true'
    );
  });

  it('keeps the documents of the task', () => {
    renderDetail();
    expect(screen.getByRole('region', { name: 'Documentación' })).toHaveAttribute(
      'data-scope',
      JSON.stringify({ taskId: 9 })
    );
  });

  it('[TAR-35] «Adjuntar» of the in-place edit uploads the file, adds its reference and «Guardar» links it', async () => {
    vi.mocked(uploadFile).mockResolvedValue(31);
    const user = userEvent.setup();
    renderDetail();
    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    await user.upload(
      within(card).getByLabelText('Adjuntar archivo'),
      new File(['png'], 'captura.png', { type: 'image/png' })
    );
    const box = within(card).getByRole('textbox', { name: 'Descripción' });
    await waitFor(() => expect(box).toHaveValue('Texto con [file:7]![file:31]'));
    await user.click(within(card).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(objectivesApi.updateObjective).toHaveBeenCalledWith(9, {
        ...fullEdit,
        description: 'Texto con [file:7]![file:31]',
        fileIds: [7, 31],
      })
    );
  });

  it('[TAR-E18] «Guardar» of the in-place edit waits while a file uploads; «Cancelar» links nothing', async () => {
    let finish: (fileId: number) => void = () => {};
    vi.mocked(uploadFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderDetail();
    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    await user.upload(
      within(card).getByLabelText('Adjuntar archivo'),
      new File(['pdf'], 'plan.pdf', { type: 'application/pdf' })
    );
    expect(await within(card).findByRole('button', { name: 'Subiendo...' })).toBeDisabled();
    const save = within(card).getByRole('button', { name: 'Guardar' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(objectivesApi.updateObjective).not.toHaveBeenCalled();

    finish(40);
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Guardar' })).toBeEnabled()
    );
    await user.click(within(card).getByRole('button', { name: 'Cancelar' }));
    expect(objectivesApi.updateObjective).not.toHaveBeenCalled();
  });

  it('[TAR-35] an upload error of the in-place edit shows under the description (ARC-28)', async () => {
    vi.mocked(uploadFile).mockRejectedValue(
      new Error('La URL de subida venció. Volvé a intentarlo.')
    );
    const user = userEvent.setup();
    renderDetail();
    const card = screen.getByRole('region', { name: 'Descripción de la tarea' });

    await user.click(within(card).getByRole('button', { name: 'Editar' }));
    await user.upload(
      within(card).getByLabelText('Adjuntar archivo'),
      new File(['pdf'], 'plan.pdf', { type: 'application/pdf' })
    );

    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'La URL de subida venció. Volvé a intentarlo.'
    );
    expect(within(card).getByRole('button', { name: 'Guardar' })).toBeEnabled();
  });
});
