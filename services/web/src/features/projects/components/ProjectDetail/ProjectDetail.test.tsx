import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as docs from '@/features/docs';
import * as useObjectivesModule from '@/features/objectives/hooks/useObjectives';
import * as requirementsApi from '@/features/requirements/services/requirementsApi';
import * as projectsApi from '../../services/projectsApi';
import { ProjectDetail } from './ProjectDetail';

vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: ['admin'], zitadelId: 'z1' } } })),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/projects/12',
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/projectsApi', () => ({
  getProjectById: vi.fn(),
  linkProjectAttachments: vi.fn(),
}));
vi.mock('@/features/requirements/services/requirementsApi', () => ({
  getRequirements: vi.fn(),
  getRequirementsCount: vi.fn(),
}));
vi.mock('@/features/objectives/hooks/useObjectives');
vi.mock('@/features/attachments/services/attachmentsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/services/attachmentsApi')>()),
  listAttachments: vi.fn(() => Promise.resolve([])),
}));
vi.mock('@/features/docs', () => ({
  useModule: vi.fn(() => ({ status: 'not_installed', sharing: false, isKnown: false })),
  useDocsCard: vi.fn(() => ({ data: undefined })),
  DocsPanel: ({ scope }: { scope: { projectId: number } }) => (
    <div data-testid="docs-panel">{scope.projectId}</div>
  ),
}));

const project = {
  id: 12,
  name: 'EXO - Videoconferencia',
  code: 'EXO_VC',
  description: 'Sistema de gestión de videollamadas profesional.',
  status: 'activo',
  type: 'comercial',
  priority: 1,
  initDate: '2023-09-09T12:00:00.000Z',
  endDate: '',
  client: { id: 4, name: 'EXO' },
  creator: { name: 'Ana Admin', identityType: 'person' },
  keyValuePairs: {
    documentacion: 'https://docs.exo.com/vc',
    mattermost_group_name: 'exo-vc',
    board_de_tareas: '',
    diseño: null,
    entorno: 'producción',
  },
};

const COUNTS: Record<string, number> = {
  analisis: 3,
  planificacion: 0,
  en_cola: 0,
  desarrollo: 1,
  revision: 1,
  resuelto: 1,
  cancelado: 0,
};

const task = (id: number, state: string) => ({ id, title: `T${id}`, state, createdAt: '2026-01-01', persons: [] });

function renderDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectDetail projectId={12} timeZone="America/Argentina/Buenos_Aires" />
    </QueryClientProvider>
  );
}

describe('ProjectDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(projectsApi.getProjectById).mockResolvedValue(project as never);
    vi.mocked(requirementsApi.getRequirementsCount).mockImplementation(({ state } = {}) =>
      Promise.resolve(COUNTS[state as string] ?? 0)
    );
    vi.mocked(requirementsApi.getRequirements).mockResolvedValue([]);
    vi.mocked(useObjectivesModule.useObjectives).mockReturnValue({
      data: [task(1, 'activo'), task(2, 'activo'), task(3, 'backlog'), task(4, 'finalizado'), task(5, 'cancelado')],
      isLoading: false,
    } as never);
  });

  it('[PRY-E12] stays in «Cargando...» while the project cannot be read', async () => {
    vi.mocked(projectsApi.getProjectById).mockRejectedValue({ code: 'internal_error' });
    renderDetail();
    await waitFor(() => expect(projectsApi.getProjectById).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
  });

  it('[PRY-13] the header shows name, state, type, actor, code, «Desde» and the description, with «Editar» and «Nuevo requisito»', async () => {
    renderDetail();
    expect(await screen.findByRole('heading', { level: 1, name: 'EXO - Videoconferencia' })).toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Activo')).toBeInTheDocument();
    expect(within(header).getByText('Comercial')).toBeInTheDocument();
    expect(within(header).getByText('EXO')).toBeInTheDocument();
    expect(within(header).getByText('EXO_VC')).toBeInTheDocument();
    expect(within(header).getByText('09/09/2023')).toBeInTheDocument();
    expect(within(header).getByText('Sistema de gestión de videollamadas profesional.')).toBeInTheDocument();
    expect(within(header).getByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/projects/edit/12');
    expect(within(header).getByRole('link', { name: 'Nuevo requisito' })).toHaveAttribute(
      'href',
      '/requirements/new?projectId=12'
    );
  });

  it('[PRY-13] a long description opens as markdown', async () => {
    vi.mocked(projectsApi.getProjectById).mockResolvedValue({
      ...project,
      description: 'Primera línea\n\nUna **segunda** parte',
    } as never);
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: 'Ver descripción' }));
    expect(screen.getByText('segunda').tagName).toBe('STRONG');
    expect(screen.getByRole('button', { name: 'Ocultar descripción' })).toBeInTheDocument();
  });

  it('[PRY-13] the metrics: open requirements with the count per state, active and finished tasks, attachments', async () => {
    renderDetail();
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(screen.getByText('de 6 · 1 resuelto')).toBeInTheDocument());
    expect(screen.getByRole('img', { name: 'Análisis 3 · Desarrollo 1 · Revisión 1 · Resuelto 1' })).toBeInTheDocument();
    expect(screen.getByText('1 en backlog · 0 en revisión')).toBeInTheDocument();
    expect(screen.getByText('1 canceladas · 5 en total')).toBeInTheDocument();
    expect(screen.getByText('Archivos adjuntos', { selector: 'span' })).toBeInTheDocument();
  });

  it('[PRY-13] with the docs module the last metric counts the documents and the attachments', async () => {
    vi.mocked(docs.useModule).mockReturnValue({ status: 'available', sharing: false, isKnown: true });
    vi.mocked(docs.useDocsCard).mockReturnValue({ data: { items: [], page: { limit: 5, returned: 4, total: 4 } } } as never);
    renderDetail();
    expect(await screen.findByText('Documentos')).toBeInTheDocument();
    expect(screen.getByText('0 archivos adjuntos')).toBeInTheDocument();
    expect(vi.mocked(docs.useDocsCard).mock.calls[0][0].filters.projectId).toEqual([12]);
  });

  it('[PRY-13] «Información general» with code, actor, type, state, priority, dates and «Creado por»', async () => {
    renderDetail();
    const card = (await screen.findByRole('heading', { name: 'Información general' })).closest('section') as HTMLElement;
    const text = card.textContent ?? '';
    for (const value of ['EXO_VC', 'EXO', 'Comercial', 'Activo', '09/09/2023', 'Sin definir', 'Ana Admin']) {
      expect(text).toContain(value);
    }
    expect(within(card).getByText('Cierre estimado').nextSibling).toHaveTextContent('Sin definir');
    expect(within(card).getByText('Prioridad')).toBeInTheDocument();
  });

  it('[PRY-13] «Enlaces» shows each link or «Sin definir», and the other properties apart', async () => {
    renderDetail();
    const links = (await screen.findByRole('heading', { name: 'Enlaces' })).closest('section') as HTMLElement;
    expect(within(links).getByRole('link', { name: /docs\.exo\.com/ })).toHaveAttribute('href', 'https://docs.exo.com/vc');
    expect(within(links).getByText('exo-vc')).toBeInTheDocument();
    expect(within(links).getByText('Board de tareas').nextSibling).toHaveTextContent('Sin definir');
    expect(within(links).getByText('Diseño').nextSibling).toHaveTextContent('Sin definir');
    const props = screen.getByRole('heading', { name: 'Propiedades' }).closest('section') as HTMLElement;
    expect(within(props).getByText('Entorno').nextSibling).toHaveTextContent('producción');
  });

  it('[PRY-13] has Requisitos, Tareas, Documentación and Archivos adjuntos', async () => {
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'Requisitos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tareas' })).toBeInTheDocument();
    expect(screen.getByTestId('docs-panel')).toHaveTextContent('12');
    expect(screen.getByRole('heading', { name: 'Archivos adjuntos' })).toBeInTheDocument();
  });
});
