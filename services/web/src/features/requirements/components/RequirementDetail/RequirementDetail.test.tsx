import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { toast } from 'react-toastify';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as useRequirementWorkedHoursModule from '../../hooks/useRequirementWorkedHours';
import * as useUpdateRequirementModule from '../../hooks/useUpdateRequirement';
import { RequirementDetail } from './RequirementDetail';
import type { Requirement } from '../../types/requirement.types';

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

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { roles: ['user'] } } }),
}));

const mockPersons = [
  { id: 2, firstName: 'Ana', lastName: 'Pérez' },
  { id: 3, firstName: 'Juan', lastName: 'Gómez' },
];
vi.mock('@/features/auth', () => ({
  usePersons: () => ({ data: mockPersons }),
}));

let mockLinked: { id: number; fileId: number }[] | undefined = [];
// What the server lists when the link asks for the attachments it has not loaded yet.
let mockListed: Array<{ id: number; fileId: number }> = [];
vi.mock('@/features/attachments/services/attachmentsApi', () => ({
  listAttachments: () => Promise.resolve(mockListed),
}));
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: mockLinked, isLoading: false, isError: false }),
}));

// The panel has its own tests (features/attachments); here what matters is where it is and how
// the detail links what it uploads.
let capturedLink: ((fileIds: number[]) => Promise<unknown>) | null = null;
vi.mock('@/features/attachments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/attachments')>();
  return {
    ...actual,
    useAttachToEntity: ({ link }: { link: (fileIds: number[]) => Promise<unknown> }) => {
      capturedLink = link;
      return {
        attach: vi.fn(),
        busy: false,
        currentFileName: '',
        progress: 0,
        messages: [],
        dismiss: vi.fn(),
      };
    },
    AttachmentsPanel: ({
      entityType,
      entityId,
      canUnlink,
    }: {
      entityType: string;
      entityId: number;
      canUnlink: boolean;
    }) => (
      <section
        aria-label="Adjuntos"
        data-entity={`${entityType}:${entityId}`}
        data-can-unlink={String(canUnlink)}
      />
    ),
    AttachmentsDropArea: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="drop-area">{children}</div>
    ),
  };
});

vi.mock('../RequirementActivityForm', () => ({
  RequirementActivityForm: () => <div data-testid="activity-form" />,
}));

// La card de horas se carga sola, con su propia query (S-045): se mockea el hook para que los
// tests existentes de RequirementDetail no intenten una request real.
vi.mock('../../hooks/useRequirementWorkedHours');

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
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
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

const workKitScss = fs.readFileSync(
  path.resolve(__dirname, '../WorkKit/WorkKit.module.scss'),
  'utf8'
);

function lastPayload() {
  const calls = mockUpdateMutate.mock.calls;
  return calls[calls.length - 1]?.[0];
}

function chip(name: RegExp) {
  return screen.getByRole('button', { name });
}

function choose(chipName: RegExp, option: string) {
  fireEvent.click(chip(chipName));
  fireEvent.click(screen.getByRole('menuitemradio', { name: option }));
}

function ddOf(term: string): HTMLElement {
  const dt = screen.getAllByText(term).find((el) => el.tagName === 'DT');
  return dt?.nextElementSibling as HTMLElement;
}

const mockUpdateMutate = vi.fn();
const mockUpdateMutateAsync = vi.fn(() => Promise.resolve({}));

// S-057: `Pagination` usa `Select variant="inline"` para el tamaño de página — un
// <button role="combobox"> que no reacciona a `fireEvent.change`. Se abre con click y se
// elige la opción por su label visible.
function changePageSize(size: number) {
  fireEvent.click(screen.getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', { name: `${size} por página` }));
}

describe('RequirementDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLinked = [];
    capturedLink = null;
    vi.mocked(useUpdateRequirementModule.useUpdateRequirement).mockReturnValue({
      mutate: mockUpdateMutate,
      mutateAsync: mockUpdateMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useRequirementWorkedHoursModule.useRequirementWorkedHours).mockReturnValue({
      data: { requirementId: 5, totalMinutes: 0, byPerson: [] },
      isLoading: false,
      isError: false,
    } as any);
  });

  it('[REQ-15] [REQ-18] shows the id, the title and the chips Estado, Prioridad, Tipo and Visibilidad', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByRole('heading', { level: 1, name: 'Req test' })).toBeInTheDocument();
    expect(screen.getByText('#5')).toBeInTheDocument();
    expect(chip(/^Estado: /)).toHaveTextContent('Análisis');
    expect(chip(/^Prioridad: /)).toHaveTextContent('Alta');
    expect(chip(/^Tipo: /)).toHaveTextContent('Funcionalidad');
    expect(chip(/^Visibilidad: /)).toHaveTextContent('Público');
  });

  it('[REQ-15] the «Estado» chip draws the work path in diamonds', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'desarrollo' }} />, {
      wrapper: createWrapper(),
    });

    const track = chip(/^Estado: /).querySelector('[role="img"]');
    expect(track?.getAttribute('aria-label')).toMatch(/Desarrollo/);
  });

  it.each([
    ['analisis', 'funcionalidad', 'Pasar a Planificación', 'planificacion'],
    ['planificacion', 'funcionalidad', 'Pasar a En cola', 'en_cola'],
    ['planificacion', 'incidencia', 'Pasar a Desarrollo', 'desarrollo'],
    ['en_cola', 'mejora', 'Pasar a Desarrollo', 'desarrollo'],
    ['desarrollo', 'funcionalidad', 'Pasar a Revisión', 'revision'],
    ['resuelto', 'funcionalidad', 'Pasar a Desarrollo', 'desarrollo'],
    ['cancelado', 'incidencia', 'Pasar a Desarrollo', 'desarrollo'],
  ] as const)(
    '[REQ-15] from %s a %s offers «%s» and it changes the state',
    (state, type, label, target) => {
      render(<RequirementDetail requirement={{ ...baseRequirement, state, type }} />, {
        wrapper: createWrapper(),
      });

      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(lastPayload()).toEqual({ reqid: 5, payload: { state: target } });
    }
  );

  it('[REQ-15] from «Revisión» there is no «Pasar a»', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'revision' }} />, {
      wrapper: createWrapper(),
    });

    expect(screen.queryByRole('button', { name: /^Pasar a/ })).not.toBeInTheDocument();
  });

  it('[REQ-18] the chips change the state, the priority, the type and the visibility', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    choose(/^Estado: /, 'En cola');
    expect(lastPayload().payload).toEqual({ state: 'en_cola' });
    choose(/^Prioridad: /, 'Urgente');
    expect(lastPayload().payload).toEqual({ priority: 'urgente' });
    choose(/^Tipo: /, 'Incidencia');
    expect(lastPayload().payload).toEqual({ type: 'incidencia' });
    choose(/^Tipo: /, 'Sin tipo');
    expect(lastPayload().payload).toEqual({ type: null });
    choose(/^Visibilidad: /, 'Interno');
    expect(lastPayload().payload).toEqual({ visibilityLevel: 'internal' });
  });

  it('[REQ-15] the texts are in tabs Contexto, Alcance, Propuesta and Criterios de aceptación, with a dot on the empty ones', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, scope: 'Acordado' }} />, {
      wrapper: createWrapper(),
    });

    const texts = screen.getByRole('region', { name: 'Textos del requisito' });
    const tabs = within(texts).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Contexto',
      'Alcance',
      'Propuesta',
      'Criterios de aceptación',
    ]);
    expect(within(tabs[0]).queryByLabelText('Sin completar')).not.toBeInTheDocument();
    expect(within(tabs[1]).queryByLabelText('Sin completar')).not.toBeInTheDocument();
    expect(within(tabs[2]).getByLabelText('Sin completar')).toBeInTheDocument();
    expect(within(tabs[3]).getByLabelText('Sin completar')).toBeInTheDocument();
    expect(screen.getByTestId('markdown-viewer')).toHaveTextContent('## Descripción');
  });

  it('[REQ-15] «Editar» turns a text into its editor; «Guardar» saves it and «Cancelar» leaves it as it was', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, scope: 'Acordado' }} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Alcance' }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const editor = screen.getByLabelText('Alcance', { selector: 'textarea' });
    fireEvent.change(editor, { target: { value: 'Nuevo alcance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mockUpdateMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Alcance', { selector: 'textarea' }), {
      target: { value: 'Nuevo alcance' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(lastPayload().payload).toEqual({ scope: 'Nuevo alcance' });
  });

  it('[REQ-15] an empty text offers «Completar», which opens its editor', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByRole('tab', { name: /Propuesta/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Completar' }));
    fireEvent.change(screen.getByLabelText('Propuesta', { selector: 'textarea' }), {
      target: { value: 'Enfoque' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(lastPayload().payload).toEqual({ technicalSolution: 'Enfoque' });
  });

  it('[REQ-15] the estimated close is changed in «Detalles»', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(ddOf('Cierre est.')).toHaveTextContent('30/06/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar cierre estimado' }));
    fireEvent.change(screen.getByLabelText('Cierre estimado', { selector: 'input' }), {
      target: { value: '2026-08-15' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(lastPayload().payload).toEqual({ estimatedFinishDate: '2026-08-15' });
  });

  it('[REQ-18] «Responsable» shows one person and «+N», and its panel adds or removes responsables', () => {
    render(
      <RequirementDetail
        requirement={{
          ...baseRequirement,
          responsiblePeople: [
            { id: 2, firstName: 'Ana', lastName: 'Pérez', isLeader: true },
            { id: 3, firstName: 'Juan', lastName: 'Gómez', isLeader: false },
          ],
        }}
      />,
      { wrapper: createWrapper() }
    );

    expect(ddOf('Responsable')).toHaveTextContent('Ana Pérez+1');
    expect(screen.queryByText('Responsable (líder)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar responsable' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Juan Gómez' }));
    expect(lastPayload().payload).toEqual({ responsiblePersonIds: [2] });
  });

  it('[REQ-18] «Etiquetas» adds a tag with its key and value and removes one with its ×', () => {
    render(
      <RequirementDetail
        requirement={{ ...baseRequirement, tags: [{ key: 'cliente', value: 'Grava' }] }}
      />,
      { wrapper: createWrapper() }
    );

    const tags = screen.getByRole('region', { name: 'Etiquetas' });
    fireEvent.click(within(tags).getByRole('button', { name: 'Agregar' }));
    fireEvent.change(within(tags).getByLabelText('Clave'), { target: { value: 'sprint' } });
    fireEvent.change(within(tags).getByLabelText('Valor'), { target: { value: '12' } });
    fireEvent.click(within(tags).getByRole('button', { name: 'Agregar' }));
    expect(lastPayload().payload).toEqual({
      tags: [
        { key: 'cliente', value: 'Grava' },
        { key: 'sprint', value: '12' },
      ],
    });

    fireEvent.click(within(tags).getByRole('button', { name: 'Eliminar etiqueta cliente:Grava' }));
    expect(lastPayload().payload).toEqual({ tags: [{ key: 'sprint', value: '12' }] });
  });

  it('[REQ-18] without tags «Etiquetas» says so', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByText('Sin etiquetas registradas.')).toBeInTheDocument();
  });

  it('[REQ-18] «Editar» goes to the form that changes every field', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute(
      'href',
      '/requirements/5/edit'
    );
  });

  it('[REQ-32] saving «Contexto» sends the files already linked plus the ones it references', () => {
    mockLinked = [
      { id: 90, fileId: 10 },
      { id: 91, fileId: 11 },
    ];
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const texts = screen.getByRole('region', { name: 'Textos del requisito' });
    const editor = within(texts)
      .getByRole('tabpanel')
      .querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'Nuevo contexto ![file:12]' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(lastPayload().payload).toEqual({
      description: 'Nuevo contexto ![file:12]',
      fileIds: [10, 11, 12],
    });
  });

  it('[REQ-32] [ARC-34] the files uploaded from «Adjuntos» are linked with the edit and the complete set', async () => {
    mockLinked = [{ id: 90, fileId: 10 }];
    mockListed = [{ id: 90, fileId: 10 }];
    render(
      <RequirementDetail requirement={{ ...baseRequirement, description: 'ver [file:11]' }} />,
      {
        wrapper: createWrapper(),
      }
    );

    await capturedLink?.([20, 21]);
    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
      reqid: 5,
      payload: { fileIds: [10, 11, 20, 21] },
    });
  });

  it('[REQ-32] before the linked files load, «Contexto» and «Adjuntos» send no set without them', async () => {
    mockLinked = undefined;
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    mockListed = [{ id: 90, fileId: 10 }];
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    // «Contexto» (the first text card) cannot be saved until the list loads.
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(mockUpdateMutateAsync).not.toHaveBeenCalled();

    // A file attached while the screen loads waits for the list: the set keeps the linked file.
    await capturedLink!([20]);
    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({ reqid: 5, payload: { fileIds: [10, 20] } });
  });

  it('[ARC-34] the detail has the «Adjuntos» panel of the requirement, as a drop target, unlinkable by admin and user', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    const panel = screen.getByRole('region', { name: 'Adjuntos' });
    expect(panel).toHaveAttribute('data-entity', 'requirement:5');
    expect(panel).toHaveAttribute('data-can-unlink', 'true');
    expect(screen.getByTestId('drop-area')).toContainElement(
      screen.getByRole('heading', { level: 1 })
    );
  });

  it('[REQ-40] resolving from «…» goes through the same edit, which asks about open tasks', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'revision' }} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' })
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Resolver' }));
    expect(lastPayload().payload).toEqual({ state: 'resuelto' });

    fireEvent.click(
      screen.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' })
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancelar requisito' }));
    expect(lastPayload().payload).toEqual({ state: 'cancelado' });
  });

  it('a closed requirement offers «Reabrir» in «…», back to Desarrollo', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'cancelado' }} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Más acciones: resolver, cancelar requisito' })
    );
    expect(screen.queryByRole('menuitem', { name: 'Resolver' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reabrir' }));
    expect(lastPayload().payload).toEqual({ state: 'desarrollo' });
  });

  it('an incidencia keeps its resolution card (tipo de resolución, conclusión interna, nota para cliente)', () => {
    render(
      <RequirementDetail
        requirement={{ ...baseRequirement, type: 'incidencia', state: 'revision' }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.getByRole('heading', { name: 'Resolución' })).toBeInTheDocument();
    expect(screen.getByText('Tipo de resolución')).toBeInTheDocument();
    expect(screen.getByLabelText('Conclusión interna')).toBeInTheDocument();
    expect(screen.getByLabelText('Nota para cliente')).toBeInTheDocument();
  });

  it('a requirement that is not an incidencia has no resolution card: it is resolved from «…»', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.queryByRole('heading', { name: 'Resolución' })).not.toBeInTheDocument();
  });

  it('TS-15: a defensive refusal of the api (resolution_required) is a toast and does not change the state', () => {
    mockUpdateMutate.mockImplementation((_vars, options) => {
      options?.onError?.(
        Object.assign(new Error('Se requiere tipo y conclusión'), { code: 'resolution_required' })
      );
    });
    render(<RequirementDetail requirement={{ ...baseRequirement, state: 'revision' }} />, {
      wrapper: createWrapper(),
    });

    choose(/^Estado: /, 'Resuelto');
    expect(toast.error).toHaveBeenCalledWith('Se requiere tipo y conclusión');
    mockUpdateMutate.mockReset();
  });

  it('the right column has Detalles, Horas trabajadas, the docs card, Etiquetas and Adjuntos, in that order', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    const order = ['Detalles', 'Horas trabajadas', 'docs-panel', 'Etiquetas', 'Adjuntos'].map(
      (name) => screen.getByRole('region', { name })
    );
    order.slice(1).forEach((region, index) => {
      expect(
        order[index].compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });
    expect(screen.getByLabelText('docs-panel')).toHaveAttribute(
      'data-scope',
      JSON.stringify({ requirementId: 5 })
    );
  });

  it('TS-17: the detail renders whole even if the hours card fails (S-045)', () => {
    vi.mocked(useRequirementWorkedHoursModule.useRequirementWorkedHours).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    } as any);
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByText('No se pudieron cargar las horas')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Actividad' })).toBeInTheDocument();
  });

  it('«Actividad» has the comment form and the feed, with its caption', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    const activity = screen.getByRole('region', { name: 'Actividad' });
    expect(within(activity).getByText('Comentarios y cambios de estado')).toBeInTheDocument();
    expect(within(activity).getByTestId('activity-form')).toBeInTheDocument();
    expect(within(activity).getByTestId('activity-feed')).toBeInTheDocument();
  });

  it('«Detalles» links the project and shows who created it', () => {
    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByRole('link', { name: 'PRJ-1' })).toHaveAttribute('href', '/projects/1');
    expect(ddOf('Creado por')).toHaveTextContent('Iván López');
    expect(screen.queryByText('ivan@grava.io')).not.toBeInTheDocument();
  });

  it('a closed estimated date is red with «Vencido hace N días» while the requirement is open', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-03T12:00:00Z'));
    render(<RequirementDetail requirement={baseRequirement} timeZone="UTC" />, {
      wrapper: createWrapper(),
    });

    const date = within(ddOf('Cierre est.')).getByText('30/06/2026');
    expect(date).toHaveAttribute('title', 'Vencido hace 3 días');
    expect(date.className).toMatch(/overdue/);
    vi.useRealTimers();
  });

  it('[REQ-27] a closed requirement does not offer «Nueva tarea»; an open one links to it', () => {
    const { unmount } = render(
      <RequirementDetail requirement={{ ...baseRequirement, state: 'resuelto' }} />,
      { wrapper: createWrapper() }
    );
    expect(screen.queryByRole('link', { name: 'Nueva tarea' })).not.toBeInTheDocument();
    unmount();

    render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });
    expect(screen.getByRole('link', { name: 'Nueva tarea' })).toHaveAttribute(
      'href',
      '/objectives/new?requirementId=5&projectId=1'
    );
  });

  it('the detail grid is a main column and a 360px aside, so it does not overflow at 1200px', () => {
    expect(workKitScss.replace(/\s+/g, ' ')).toContain(
      'grid-template-columns: minmax(0, 1fr) 360px'
    );
  });

  it('TS-7 / TS-20 (S-067): card "Tareas" está presente en el DOM', () => {
    render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives: [] }} />, {
      wrapper: createWrapper(),
    });

    expect(screen.getByRole('heading', { name: 'Tareas' })).toBeInTheDocument();
  });

  // TS-8/TS-9/TS-10 (AC-6/AC-7): card de Objetivos migrada a linkedObjectives
  describe('Card Tareas — linkedObjectives (AC-6/AC-7)', () => {
    const linkedObjectives = [
      {
        id: 1,
        title: 'Obj A',
        state: 'activo',
        createdAt: '2026-01-01T00:00:00Z',
        estimatedFinishDate: '2026-02-01T00:00:00Z',
        persons: [{ id: 1, firstName: 'Ana', lastName: 'Pérez' }],
      },
      {
        id: 2,
        title: 'Obj B',
        state: 'activo',
        createdAt: '2026-01-05T00:00:00Z',
        estimatedFinishDate: null,
        persons: [
          { id: 1, firstName: 'Ana', lastName: 'Pérez' },
          { id: 2, firstName: 'Juan', lastName: 'Gómez' },
        ],
      },
    ] as any;

    it('la tab "Activo" está seleccionada por defecto al entrar al detalle', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives }} />, {
        wrapper: createWrapper(),
      });

      const activeTab = screen.getByText('Activo').closest('button');
      expect(activeTab?.className).toMatch(/tabActive/);
    });

    it('TS-8: muestra los objetivos vinculados con sus columnas, sin fetch adicional', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives }} />, {
        wrapper: createWrapper(),
      });

      expect(screen.getByText('Obj A')).toBeInTheDocument();
      expect(screen.getByText('Obj B')).toBeInTheDocument();
    });

    it('TS-9 / TS-20 (S-067): linkedObjectives vacío muestra "Sin tareas en esta etapa"', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives: [] }} />, {
        wrapper: createWrapper(),
      });

      expect(screen.getByText('Sin tareas en esta etapa')).toBeInTheDocument();
    });

    // S-057: el título de la fila migró a un <Link target="_blank"> (Table no ofrece un
    // mecanismo de click de fila) — se verifica el destino del enlace, no `window.open`.
    it('TS-10: el título del objetivo enlaza a /objectives/1 en una pestaña nueva', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives }} />, {
        wrapper: createWrapper(),
      });

      const link = screen.getByRole('link', { name: 'Obj A' });
      expect(link).toHaveAttribute('href', '/objectives/1');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('columna Responsable usa formato "Nombre +N" cuando hay más de un responsable', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives }} />, {
        wrapper: createWrapper(),
      });

      const who = screen.getByTitle('Ana Pérez, Juan Gómez');
      expect(who).toHaveTextContent('Ana Pérez+1');
    });

    // S-057: `Pagination` usa `Select variant="inline"` — un <button role="combobox"> cuyas
    // opciones (<li role="option">) solo están en el DOM con el menú abierto.
    it('incluye selector de tamaño de página con opciones 5 y 10', () => {
      render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives }} />, {
        wrapper: createWrapper(),
      });

      fireEvent.click(screen.getByRole('combobox'));
      expect(screen.getByRole('option', { name: '5 por página' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: '10 por página' })).toBeInTheDocument();
    });

    describe('Paginado unificado con el de detalle de proyecto (S-039)', () => {
      const objectivesActivos = (n: number) =>
        Array.from({ length: n }, (_, i) => ({
          id: i + 1,
          title: `Obj ${i + 1}`,
          state: 'activo',
          createdAt: '2026-01-01T00:00:00Z',
          estimatedFinishDate: null,
          persons: [],
        })) as any;

      it('TS-1: el paginador unificado se renderiza en la card de tareas', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeInTheDocument();
        // El glifo de las flechas cambió de '<'/'>' a '‹'/'›' con la capa visual del DS
        // (S-054, componente Pagination compartido) — el contrato accesible que este
        // test verifica es el nombre accesible del control, no el glifo visual exacto.
        expect(screen.getByRole('button', { name: 'Página anterior' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeInTheDocument();
      });

      it('TS-2: con ≤ 10 páginas se muestran todos los números, sin elipsis', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        expect(screen.getByRole('button', { name: 'Página 1' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Página 2' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Página 3' })).toBeInTheDocument();
        expect(screen.queryByText('…')).not.toBeInTheDocument();
      });

      it('TS-3: con más de 10 páginas, la ventana se pega al inicio en la página 1', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(60) }}
          />,
          { wrapper: createWrapper() }
        );

        changePageSize(5);

        for (let i = 1; i <= 10; i += 1) {
          expect(screen.getByRole('button', { name: `Página ${i}` })).toBeInTheDocument();
        }
        expect(screen.queryByRole('button', { name: 'Página 11' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Página 12' })).not.toBeInTheDocument();

        const nav = screen.getByRole('navigation', { name: 'Paginación' });
        const pageButtons = within(nav)
          .getAllByRole('button')
          .filter((btn) => /^Página \d+$/.test(btn.getAttribute('aria-label') ?? ''));
        expect(pageButtons).toHaveLength(10);
      });

      it('TS-4: la ventana se desliza y queda centrada en la página actual', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(125) }}
          />,
          { wrapper: createWrapper() }
        );

        changePageSize(5);
        fireEvent.click(screen.getByRole('button', { name: 'Página 10' }));
        fireEvent.click(screen.getByRole('button', { name: 'Página 13' }));

        for (let i = 8; i <= 17; i += 1) {
          expect(screen.getByRole('button', { name: `Página ${i}` })).toBeInTheDocument();
        }
        expect(screen.queryByRole('button', { name: 'Página 7' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Página 18' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Página 13' })).toHaveAttribute(
          'aria-current',
          'page'
        );
      });

      it('TS-5: cambiar de página no navega por URL', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));

        expect(mockPush).not.toHaveBeenCalled();
        expect(screen.getByText('Obj 6')).toBeInTheDocument();
        expect(screen.queryByText('Obj 1')).not.toBeInTheDocument();
      });

      it('TS-6: la página activa se marca correctamente tras el click', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        fireEvent.click(screen.getByRole('button', { name: 'Página 3' }));

        expect(screen.getByRole('button', { name: 'Página 3' })).toHaveAttribute(
          'aria-current',
          'page'
        );
        expect(screen.getByRole('button', { name: 'Página 3' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Página 1' })).not.toHaveAttribute(
          'aria-current'
        );
      });

      // S-054: ya no se oculta con 0 ítems — se renderiza deshabilitada, sin páginas navegables.
      it('TS-7: con 0 tareas en la tab activa, el paginador se muestra deshabilitado, sin páginas navegables', () => {
        render(<RequirementDetail requirement={{ ...baseRequirement, linkedObjectives: [] }} />, {
          wrapper: createWrapper(),
        });

        expect(screen.getByText('Sin tareas en esta etapa')).toBeInTheDocument();
        const nav = screen.getByRole('navigation', { name: 'Paginación' });
        expect(nav).toBeInTheDocument();
        expect(within(nav).getByRole('button', { name: 'Página anterior' })).toBeDisabled();
        expect(within(nav).getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
        expect(within(nav).queryByRole('button', { name: 'Página 2' })).not.toBeInTheDocument();
      });

      it('TS-8: bajar el total de páginas por debajo de la página actual reajusta la vista', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        fireEvent.click(screen.getByRole('button', { name: 'Página 3' }));

        expect(() => changePageSize(10)).not.toThrow();

        expect(screen.getByText('Obj 1')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Página 1' })).toHaveAttribute(
          'aria-current',
          'page'
        );
        expect(screen.queryByRole('button', { name: 'Página 3' })).not.toBeInTheDocument();
      });

      it('TS-9: los extremos se deshabilitan en la primera y la última página', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Página siguiente' })).not.toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Página 3' }));

        expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Página anterior' })).not.toBeDisabled();
      });

      // S-057: `Pagination` (componente único del DS) aporta el selector de tamaño de página
      // vía `Select variant="inline"`, montado dentro del propio <nav> — a diferencia del
      // <select> crudo de antes, que vivía fuera del paginador. Deja de tener sentido afirmar
      // que están en contenedores distintos: ahora comparten uno solo, que es justamente lo
      // que TS-12 (más abajo) confirma como el objetivo de "un paginador único, sin código
      // duplicado".
      it('TS-10: el selector de tamaño de página sigue presente y con sus dos opciones', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(12) }}
          />,
          { wrapper: createWrapper() }
        );

        const select = screen.getByRole('combobox');
        expect(select).toBeInTheDocument();
        fireEvent.click(select);
        expect(screen.getByRole('option', { name: '5 por página' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: '10 por página' })).toBeInTheDocument();
        expect(screen.getByRole('navigation', { name: 'Paginación' })).toContainElement(select);
      });

      it('TS-11: cambiar el tamaño de página resetea a la página 1 sin tocar la URL', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(60) }}
          />,
          { wrapper: createWrapper() }
        );

        changePageSize(5);
        fireEvent.click(screen.getByRole('button', { name: 'Página 4' }));
        changePageSize(10);

        expect(screen.getByRole('button', { name: 'Página 1' })).toHaveAttribute(
          'aria-current',
          'page'
        );
        expect(screen.getByText('Obj 1')).toBeInTheDocument();
        expect(mockPush).not.toHaveBeenCalled();
      });

      it('TS-12: el código y los estilos del paginador inline quedan eliminados', () => {
        render(
          <RequirementDetail
            requirement={{ ...baseRequirement, linkedObjectives: objectivesActivos(60) }}
          />,
          { wrapper: createWrapper() }
        );

        changePageSize(5);

        // El paginador compartido (S-054) reutiliza '‹'/'›' en sus propias flechas, así
        // que ya no sirven para detectar al paginador inline descartado — lo que importa
        // acá es que la elipsis del paginador inline viejo no sobreviva.
        expect(screen.queryByText('…')).not.toBeInTheDocument();

        const scssPath = path.join(__dirname, 'RequirementDetail.module.scss');
        const scssContent = fs.readFileSync(scssPath, 'utf-8');
        expect(scssContent).not.toMatch(/\.objPagination\s*\{/);
        expect(scssContent).not.toMatch(/\.pageBtn\s*\{/);
        expect(scssContent).not.toMatch(/\.pageBtnActive\s*\{/);
        expect(scssContent).not.toMatch(/\.objPaginationEllipsis\s*\{/);
      });
    });
  });

  describe('Marca de identidad automática (S-019)', () => {
    it('TS-7: la fila "Creado por" muestra el nombre y la marca cuando el creador es una identidad de servicio', () => {
      render(
        <RequirementDetail
          requirement={{
            ...baseRequirement,
            creator: {
              id: 'u-svc',
              name: 'Conector Portal',
              email: 'conector@grava.io',
              identityType: 'service',
            },
          }}
        />,
        { wrapper: createWrapper() }
      );

      const row = ddOf('Creado por');
      expect(row).toHaveTextContent('Conector Portal');
      expect(row).toHaveTextContent('Automático');
    });

    it('TS-8: la fila "Creado por" de una persona no muestra la marca', () => {
      render(
        <RequirementDetail
          requirement={{
            ...baseRequirement,
            creator: {
              id: 'u1',
              name: 'Iván López',
              email: 'ivan@grava.io',
              identityType: 'person',
            },
          }}
        />,
        { wrapper: createWrapper() }
      );

      const row = ddOf('Creado por');
      expect(row).toHaveTextContent('Iván López');
      expect(screen.queryByText('Automático')).not.toBeInTheDocument();
    });

    it('no muestra la marca cuando el creador llega sin identityType (api vieja)', () => {
      render(<RequirementDetail requirement={baseRequirement} />, { wrapper: createWrapper() });

      const row = ddOf('Creado por');
      expect(row).toHaveTextContent('Iván López');
      expect(screen.queryByText('Automático')).not.toBeInTheDocument();
    });
  });
});
