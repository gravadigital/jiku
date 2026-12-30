import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as docs from '@/features/docs';
import { updateRelations, searchDocuments } from '@/features/docs/services/docsApi';
import * as clientsApi from '../../services/clientsApi';
import { ClientDetail } from './ClientDetail';
import type { Client } from '../../types/client.types';

vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: ['admin'], zitadelId: 'z1' } } })),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/clients/4',
}));
vi.mock('../../services/clientsApi', () => ({
  getClientById: vi.fn(),
  getClientOpenRequirements: vi.fn(),
  createClient: vi.fn(),
  updateClient: vi.fn(),
}));
vi.mock('@/features/docs/services/docsApi', () => ({ searchDocuments: vi.fn(), updateRelations: vi.fn() }));
vi.mock('@/features/docs', () => ({
  useModule: vi.fn(() => ({ status: 'not_installed', sharing: false, isKnown: false })),
  useDocsCard: vi.fn(() => ({ data: undefined, isLoading: false, isError: false })),
  NewDocumentDialog: () => null,
}));

const client: Client = {
  id: 4,
  name: 'EXO',
  description: '',
  projects: [
    { id: 10, name: 'EXO - Videoconferencia', status: 'activo', initDate: '2023-09-09T00:00:00.000Z', endDate: '' } as never,
    { id: 11, name: 'EXO - Viejo', status: 'finalizado', initDate: '2022-01-10T00:00:00.000Z', endDate: '2022-05-01T00:00:00.000Z' } as never,
    { id: 12, name: 'EXO - Nuevo', status: 'analisis', initDate: '2026-02-01T00:00:00.000Z', endDate: '' } as never,
  ],
};

function renderDetail(value: Client = client) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ClientDetail client={value} />
    </QueryClientProvider>
  );
}

describe('ClientDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(clientsApi.getClientById).mockResolvedValue(client);
    vi.mocked(clientsApi.getClientOpenRequirements).mockResolvedValue({
      total: 12,
      items: [
        {
          id: 93,
          title: 'Analizar los costos',
          state: 'analisis',
          project: { id: 10, name: 'EXO - Videoconferencia' },
          responsiblePeople: [{ id: 1, firstName: 'Manuel', lastName: 'Pissolito', isLeader: true }],
        } as never,
        { id: 99, title: 'Librería', state: 'revision', project: { id: 10, name: 'EXO - Videoconferencia' }, responsiblePeople: [] } as never,
      ],
    });
  });

  it('[CLI-14] shows the state of the actor and its counts of active projects and open requirements', async () => {
    renderDetail();
    expect(screen.getByRole('heading', { level: 1, name: 'EXO' })).toBeInTheDocument();
    expect(screen.getAllByText('Activo').length).toBeGreaterThan(0);
    expect(screen.getByText('2 proyectos activos')).toBeInTheDocument();
    expect(await screen.findByText('12 requisitos abiertos')).toBeInTheDocument();
  });

  it('[CLI-14] «Nuevo proyecto» opens the project form with this client chosen', () => {
    renderDetail();
    expect(screen.getByRole('link', { name: 'Nuevo proyecto' })).toHaveAttribute(
      'href',
      '/projects/new?clientId=4'
    );
  });

  it('[CLI-07] «Editar» opens the actor dialog', async () => {
    renderDetail();
    await userEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    expect(await screen.findByRole('heading', { name: 'Editar actor' })).toBeInTheDocument();
  });

  it('[CLI-14] lists its projects with name, state, start and estimated close in «Activos» and «Todos»', async () => {
    renderDetail();
    const table = screen.getByRole('table', { name: 'Proyectos del actor' });
    let rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'EXO - Nuevo',
      'EXO - Videoconferencia',
    ]);
    expect(rows[1]).toHaveAttribute('href', '/projects/10');
    expect(within(rows[1]).getByText('09/09/2023')).toBeInTheDocument();
    expect(within(rows[1]).getByText('—')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Todos' }));
    rows = within(screen.getByRole('table', { name: 'Proyectos del actor' })).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[2]).getByText('Finalizado')).toBeInTheDocument();
  });

  it('[CLI-14] [PRY-20] projects that start the same day come the most recent first, each with its days', () => {
    const sameDay = (id: number) =>
      ({ id, name: `Proyecto ${id}`, status: 'activo', initDate: '2026-03-02T00:00:00.000Z', endDate: '2026-05-31T00:00:00.000Z' }) as never;
    renderDetail({ ...client, projects: [sameDay(20), sameDay(22), sameDay(21)] });
    const rows = within(screen.getByRole('table', { name: 'Proyectos del actor' })).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'Proyecto 22',
      'Proyecto 21',
      'Proyecto 20',
    ]);
    expect(rows[0]).toHaveTextContent('02/03/2026');
    expect(rows[0]).toHaveTextContent('31/05/2026');
  });

  it('[CLI-14] lists the open requirements of its projects and «Ver en Requisitos» filters by the actor', async () => {
    renderDetail();
    expect(clientsApi.getClientOpenRequirements).toHaveBeenCalledWith(4);
    const table = await screen.findByRole('table', { name: 'Requisitos abiertos del actor' });
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(first).toHaveAttribute('href', '/requirements/93');
    expect(first).toHaveTextContent('93');
    expect(first).toHaveTextContent('Analizar los costos');
    expect(first).toHaveTextContent('EXO - Videoconferencia');
    expect(first).toHaveTextContent('Análisis');
    expect(first).toHaveTextContent('Manuel Pissolito');
    expect(second).toHaveTextContent('Sin asignar');
    expect(screen.getByRole('link', { name: /Ver en Requisitos/ })).toHaveAttribute(
      'href',
      '/requirements?clientId=4'
    );
  });

  it('[CLI-14] without a description it says so', () => {
    renderDetail();
    expect(screen.getByText('Este actor todavía no tiene descripción.')).toBeInTheDocument();
  });

  it('[CLI-14] the description is shown as markdown', () => {
    renderDetail({ ...client, description: 'Cliente **grande**' });
    expect(screen.getByText('grande').tagName).toBe('STRONG');
  });

  it('[CLI-14] without the docs module there is no «Documentación»', () => {
    renderDetail();
    expect(screen.queryByRole('heading', { name: /Documentación/ })).not.toBeInTheDocument();
  });

  it('[CLI-14] with the docs module, its documents and «Ver todos» to «Documentación» filtered by the client', async () => {
    vi.mocked(docs.useModule).mockReturnValue({ status: 'available', sharing: false, isKnown: true });
    vi.mocked(docs.useDocsCard).mockReturnValue({
      data: {
        items: [{ id: 'd1', title: 'Arquitectura', updatedAt: '2026-10-24T10:00:00Z', topics: [], projectMatch: null }],
        page: { returned: 1, total: 1 },
      },
      isLoading: false,
      isError: false,
    } as never);
    renderDetail();
    expect(screen.getByRole('heading', { name: /Documentación/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Arquitectura' })).toHaveAttribute('href', '/docs/d1');
    const seeAll = screen.getByRole('link', { name: /Ver todos/ });
    expect(seeAll.getAttribute('href')).toMatch(/^\/docs\?/);
    expect(decodeURIComponent(seeAll.getAttribute('href') ?? '')).toContain('4');
    expect(vi.mocked(docs.useDocsCard).mock.calls[0][0].filters.clientId).toEqual([4]);
    await waitFor(() => expect(clientsApi.getClientOpenRequirements).toHaveBeenCalled());
  });

  it('[DOC-28] «Vincular» of the actor\'s card links a document found by its text to the actor', async () => {
    vi.mocked(docs.useModule).mockReturnValue({ status: 'available', sharing: false, isKnown: true });
    vi.mocked(docs.useDocsCard).mockReturnValue({
      data: { items: [], page: { returned: 0, total: 0 } },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(searchDocuments).mockResolvedValue({
      ok: true,
      data: { items: [{ documentId: 'D1', version: 3, title: 'Contrato EXO', snippet: '', headingPath: [] }] },
    } as never);
    vi.mocked(updateRelations).mockResolvedValue({
      ok: false,
      error: { code: 'document_locked', message: 'x', status: 409, details: { holderName: 'Uriel Usuario' } },
    } as never);
    renderDetail();
    await userEvent.click(screen.getByRole('button', { name: 'Vincular' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vincular documento' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Buscar documento' }), 'contrato');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Contrato EXO/ }));
    await waitFor(() =>
      expect(updateRelations).toHaveBeenCalledWith('D1', { baseVersion: 3, add: { clients: [4] } })
    );
    // DOC-E30: not linked, and the card says who is editing it.
    expect(
      await screen.findByText('Uriel Usuario está editando este documento. Probá de nuevo cuando termine.')
    ).toBeInTheDocument();
  });
});
