import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProjects } from '@/features/projects/services/projectsApi';
import { useModule } from '../../hooks/useModules';
import { listDocuments, searchDocuments } from '../../services/docsApi';
import { DocsSearchPage } from './DocsSearchPage';

const replace = vi.fn();
const push = vi.fn();
let params = new URLSearchParams();

vi.mock('@/shared/components/layout', async () => ({
  PageCrumbs: (await import('../DocumentView/crumbsMock')).PageCrumbsMock,
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => '/docs',
  useSearchParams: () => params,
}));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    id: '7f3c2a10-0000-4000-8000-000000000001',
    name: 'Yo',
    zitadelId: 'sub-yo',
  }),
}));
vi.mock('../../services/docsApi', () => ({
  listDocuments: vi.fn(),
  searchDocuments: vi.fn(),
  getDocsSuggestions: vi.fn(),
  getSuggestedRelations: vi.fn(),
  updateRelations: vi.fn(),
}));
vi.mock('../../hooks/useModules', () => ({ useModule: vi.fn() }));
vi.mock('../NewDocumentDialog', () => ({
  NewDocumentDialog: ({ open, initial }: { open: boolean; initial?: unknown }) =>
    open ? (
      <div role="dialog" data-initial={JSON.stringify(initial ?? null)}>
        nuevo
      </div>
    ) : null,
}));
vi.mock('@/features/projects/hooks/useProject', () => ({
  useProject: () => ({ data: { name: 'Videoconferencia' } }),
}));
vi.mock('@/features/clients/hooks/useClient', () => ({
  useClient: () => ({ data: { name: 'EXO' } }),
}));
vi.mock('@/features/auth/hooks/usePersons', () => ({ usePersons: () => ({ data: [] }) }));
vi.mock('@/features/requirements/hooks/useRequirement', () => ({
  useRequirement: () => ({ data: { title: 'Videollamadas' } }),
}));
vi.mock('@/features/objectives/hooks/useObjective', () => ({
  useObjective: () => ({ data: { title: 'Migrar video' } }),
}));
vi.mock('@/features/projects/hooks/useProjects', () => ({ useProjects: () => ({ data: [] }) }));
vi.mock('@/features/projects/services/projectsApi', () => ({ getProjects: vi.fn() }));

const ID_A = '01J9Z3K8M2Q4R6T8V0W2Y4A6C8';
const ID_B = '01J9Z3K8M2Q4R6T8V0W2Y4A6D0';
const DOC_A = {
  id: ID_A,
  title: 'Arquitectura de videoconferencia',
  version: 6,
  visibility: 'internal',
  updatedAt: '2026-10-24T14:30:00.000Z',
  updatedBy: 'sub-ana',
  updatedByName: 'Ana Pérez',
  clients: [4],
  projects: [12],
  clientRefs: [{ id: 4, name: 'EXO' }],
  projectRefs: [{ id: 12, name: 'Videoconferencia', code: 'VID', clientId: 4 }],
  topics: [],
  lock: null,
};
const DOC_B = {
  ...DOC_A,
  id: ID_B,
  title: 'Notas de reunión',
  visibility: 'public',
  updatedByName: null,
  updatedBy: 'sub-bot',
  clientRefs: [],
  projectRefs: [],
  clients: [],
  projects: [],
};

const page = (items: unknown[], extra: object = {}) =>
  ({ ok: true, data: { items, page: { limit: 20, returned: items.length, ...extra } } }) as never;

function renderPage(qs = '') {
  params = new URLSearchParams(qs);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <DocsSearchPage />
      </QueryClientProvider>
    ),
  };
}

describe('DocsSearchPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useModule).mockReturnValue({ status: 'available', sharing: false, isKnown: true });
  });

  it('[DOC-04] opens on the list of every document, most recently updated first, with no grouped home', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A, DOC_B], { total: 2 }));
    renderPage();
    expect(
      await screen.findByRole('columnheader', { name: 'Documento · 2 de 2' })
    ).toBeInTheDocument();
    // The list once; the other calls are the counts of the quick filters (limit 1).
    expect(vi.mocked(listDocuments).mock.calls.filter(([f]) => f.limit !== 1)).toHaveLength(1);
    expect(listDocuments).toHaveBeenCalledWith({ sort: '-updatedAt', limit: 25, count: true });
    expect(screen.queryByText('En mis proyectos activos')).not.toBeInTheDocument();
    expect(screen.queryByText('Editados recientemente')).not.toBeInTheDocument();
    expect(screen.getByText('Sin cliente · Sin proyecto')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Buscá texto/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solo visibles para el cliente' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('button', { name: /Ordenar por.*Más recientes/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Documentación' })).toBeInTheDocument();
  });

  it('TS-32: búsqueda de texto', async () => {
    vi.mocked(searchDocuments).mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            documentId: ID_A,
            version: 6,
            title: DOC_A.title,
            path: '/x.md',
            headingPath: [],
            snippet: '…la <b>arquitectura</b> del…',
            score: 1,
            updatedAt: DOC_A.updatedAt,
            updatedBy: 'sub-ana',
            updatedByName: 'Ana Pérez',
          },
        ],
      },
    });
    renderPage('q=arquitectura');
    expect(
      await screen.findByRole('columnheader', { name: 'Documento · 1 de 1' })
    ).toBeInTheDocument();
    expect(searchDocuments).toHaveBeenCalledWith({ q: 'arquitectura', limit: 50 });
    await userEvent.click(screen.getByRole('button', { name: /Ordenar por.*Relevancia/ }));
    expect(screen.getByRole('menuitemradio', { name: 'Relevancia' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('menuitemradio', { name: 'Más recientes' })).toBeInTheDocument();
  });

  it('TS-34: listado con conteo y siguiente página', async () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      ...DOC_A,
      id: `id${i}`,
      title: `D${i}`,
    }));
    vi.mocked(listDocuments).mockResolvedValue(page(items, { cursor: 'c1', total: 45 }));
    renderPage('cliente=4');
    expect(
      await screen.findByRole('columnheader', { name: 'Documento · 25 de 45' })
    ).toBeInTheDocument();
    expect(listDocuments).toHaveBeenCalledWith({
      clientId: [4],
      sort: '-updatedAt',
      limit: 25,
      count: true,
    });
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('1–25 de 45 documentos');
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(replace).toHaveBeenCalledWith('/docs?cliente=4&pagina=2', { scroll: false });
  });

  it('TS-18: una página inexistente se corrige a la última', async () => {
    vi.mocked(listDocuments).mockImplementation(async (filters) =>
      filters.cursor ? page([DOC_B], { total: 21 }) : page([DOC_A], { cursor: 'c1', total: 21 })
    );
    renderPage('cliente=4&pagina=5');
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/docs?cliente=4&pagina=2', { scroll: false })
    );
  });

  it('TS-36: filtrado desde una ficha', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    const { unmount } = renderPage('proyecto=12&origen=proyecto');
    // Requirement 134: the screen stays «Documentación», the token says the scope and the crumbs
    // lead back to the project (the design has no «Volver» button).
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Documentación' })
    ).toBeInTheDocument();
    // [786-AC-01] The same table as «Documentación», as its visual reference draws it.
    expect(
      await screen.findByRole('columnheader', { name: 'Cliente · proyecto' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Temas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Volver/ })).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Ruta' });
    expect(within(nav).getByRole('link', { name: 'Proyectos' })).toHaveAttribute(
      'href',
      '/projects'
    );
    expect(within(nav).getByRole('link', { name: 'Videoconferencia' })).toHaveAttribute(
      'href',
      '/projects/12'
    );
    expect(within(nav).getByText('Documentación')).toHaveAttribute('aria-current', 'page');
    unmount();

    const second = renderPage('requisito=5&origen=requisito');
    expect(await screen.findByRole('link', { name: 'Videollamadas' })).toHaveAttribute(
      'href',
      '/requirements/5'
    );
    second.unmount();

    renderPage('tarea=7&origen=tarea');
    expect(await screen.findByRole('link', { name: 'Migrar video' })).toHaveAttribute(
      'href',
      '/objectives/7'
    );
  });

  it('TS-36: el destino de "Volver" nunca sale de la query', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([], { total: 0 }));
    renderPage('proyecto=12&origen=proyecto&volver=https://evil.example');
    expect(await screen.findByRole('link', { name: 'Videoconferencia' })).toHaveAttribute(
      'href',
      '/projects/12'
    );
  });

  it('sin el token de origen no hay botón Volver y el título es "Documentación"', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    renderPage('origen=proyecto&tema=video');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Documentación' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Volver/ })).not.toBeInTheDocument();
  });

  it('TS-39: orden y visibilidad escriben la URL sin página', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    renderPage('cliente=4&pagina=2');
    await userEvent.click(await screen.findByRole('button', { name: /Ordenar por/ }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'A–Z' }));
    expect(replace).toHaveBeenLastCalledWith('/docs?cliente=4&orden=az', { scroll: false });
    // The order asked before is kept although the (mocked) address has not moved yet (LIS-04).
    await userEvent.click(screen.getByRole('button', { name: 'Solo visibles para el cliente' }));
    expect(replace).toHaveBeenLastCalledWith('/docs?cliente=4&publico=1&orden=az', {
      scroll: false,
    });
  });

  it('[LIS-07] «Limpiar filtros» under the bar removes the labels and keeps the rest', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    renderPage('cliente=4&tema=api&publico=1&orden=az');
    await userEvent.click(await screen.findByRole('button', { name: 'Limpiar filtros' }));
    expect(replace).toHaveBeenLastCalledWith('/docs?publico=1&orden=az', { scroll: false });
  });

  it('without labels there is no «Limpiar filtros»', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    renderPage();
    await screen.findByRole('button', { name: /Ordenar por/ });
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument();
  });

  it('TS-39: con orden=az pide sort title', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_A], { total: 1 }));
    renderPage('cliente=4&orden=az');
    await screen.findByRole('columnheader', { name: /Documento/ });
    expect(listDocuments).toHaveBeenCalledWith(expect.objectContaining({ sort: 'title' }));
  });

  it('TS-46: vista sin proyecto', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([DOC_B], { total: 1 }));
    renderPage('sinProyecto=1');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sin proyecto' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Documentos que todavía no están vinculados a un proyecto/)
    ).toBeInTheDocument();
    for (const name of ['Documento · 1 de 1', 'Cliente', 'Actualizado', 'Acción']) {
      expect(await screen.findByRole('columnheader', { name })).toBeInTheDocument();
    }
    expect(screen.getByText(/Escribí «sin» para encontrar/)).toBeInTheDocument();
    expect(listDocuments).toHaveBeenCalledWith({
      hasProject: false,
      sort: '-updatedAt',
      limit: 25,
      count: true,
    });
  });

  describe('[DOC-04] quick filters', () => {
    const totals = (filters: Record<string, unknown>) => {
      if (filters.hasProject === false) return 3;
      if (filters.hasTopic === false) return 5;
      if (filters.projectId) return 4;
      return 23;
    };
    beforeEach(() => {
      vi.mocked(getProjects).mockResolvedValue([{ id: 12, name: 'Videoconferencia' }] as never);
      vi.mocked(listDocuments).mockImplementation(async (filters) =>
        page([DOC_A], { total: totals(filters as Record<string, unknown>) })
      );
    });

    it('[LIS-04] opens with «Todos» marked and its total', async () => {
      renderPage();
      const quick = await screen.findByRole('button', { name: 'Filtro rápido: Todos' });
      await waitFor(() => expect(quick).toHaveTextContent('Todos23'));
      expect(getProjects).toHaveBeenCalledWith({ mine: 'true', state: 'activo' });
    });

    it('[LIS-05] each option shows its count, and the footer text', async () => {
      renderPage();
      await userEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
      const menu = screen.getByRole('menu', { name: 'Filtro rápido' });
      await waitFor(() =>
        expect(
          within(menu)
            .getAllByRole('menuitemradio')
            .map((o) => o.textContent)
        ).toEqual(['Todos23', 'Mis proyectos activos4', 'Sin proyecto3', 'Sin tema5'])
      );
      expect(menu).toHaveTextContent('Cada filtro rápido completa varios filtros a la vez.');
    });

    it('«Mis proyectos activos» puts one Proyecto label per active project and keeps the text', async () => {
      renderPage('q=video&publico=1&tema=api');
      await userEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
      await userEvent.click(screen.getByRole('menuitemradio', { name: /Mis proyectos activos/ }));
      expect(replace).toHaveBeenLastCalledWith('/docs?proyecto=12&q=video', { scroll: false });
    });

    it('«Mis proyectos activos» without active projects shows 0 and cannot be chosen', async () => {
      vi.mocked(getProjects).mockResolvedValue([]);
      renderPage();
      await userEvent.click(await screen.findByRole('button', { name: /Filtro rápido/ }));
      const option = screen.getByRole('menuitemradio', { name: /Mis proyectos activos/ });
      await waitFor(() => expect(option).toHaveTextContent('Mis proyectos activos0'));
      expect(option).toBeDisabled();
    });

    it('[LIS-03] «Sin tema» is marked by its label; another label unmarks it; the text does not', async () => {
      const first = renderPage('sinTema=1&q=video');
      expect(
        await screen.findByRole('button', { name: 'Filtro rápido: Sin tema' })
      ).toBeInTheDocument();
      first.unmount();
      renderPage('sinTema=1&cliente=4');
      expect(await screen.findByRole('button', { name: 'Filtro rápido' })).toBeInTheDocument();
    });

    it('[LIS-08] the empty list with filters says «Ningún documento coincide» and its exit goes to «Todos»', async () => {
      vi.mocked(listDocuments).mockResolvedValue(page([], { total: 0 }));
      renderPage('cliente=4&publico=1');
      expect(await screen.findByText('Ningún documento coincide')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros y búsqueda' }));
      expect(replace).toHaveBeenLastCalledWith('/docs', { scroll: false });
    });

    it('[LIS-09] the rows per page live in the address as «porPagina»', async () => {
      renderPage('porPagina=10');
      await waitFor(() =>
        expect(listDocuments).toHaveBeenCalledWith({ sort: '-updatedAt', limit: 10, count: true })
      );
      await userEvent.click(await screen.findByRole('combobox', { name: /por página/i }));
      await userEvent.click(screen.getByRole('option', { name: '50 por página' }));
      expect(replace).toHaveBeenLastCalledWith('/docs?porPagina=50', { scroll: false });
    });

    it('[DOC-04] touching the project of a row adds its label', async () => {
      renderPage();
      await userEvent.click(await screen.findByRole('button', { name: 'Videoconferencia' }));
      expect(replace).toHaveBeenLastCalledWith('/docs?proyecto=12', { scroll: false });
    });

    it('[LIS-01] «/» takes the focus to the search', async () => {
      renderPage();
      const search = await screen.findByPlaceholderText(/Buscá texto/);
      fireEvent.keyDown(document.body, { key: '/' });
      expect(document.activeElement).toBe(search);
    });
  });

  it('TS-48: módulo no disponible', () => {
    vi.mocked(useModule).mockReturnValue({ status: 'unavailable', sharing: false, isKnown: true });
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'La documentación no está disponible en este momento. Probá de nuevo en unos minutos.'
    );
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Solo visibles para el cliente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Nuevo documento' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Ordenar por/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Enter/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(listDocuments).not.toHaveBeenCalled();
    expect(searchDocuments).not.toHaveBeenCalled();
  });

  it('TS-49: module_unavailable en una consulta invalida los módulos', async () => {
    vi.mocked(listDocuments).mockResolvedValue({
      ok: false,
      error: { code: 'module_unavailable', message: 'x', status: 503 },
    });
    const { client } = renderPage('cliente=4');
    const spy = vi.spyOn(client, 'invalidateQueries');
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['modules'] }));
  });

  it('"Nuevo documento" abre el diálogo', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([], { total: 0 }));
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo documento' }));
    expect(within(screen.getByRole('dialog')).getByText('nuevo')).toBeInTheDocument();
  });

  it('TS-33: el diálogo recibe el filtro de origen como `initial`', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([], { total: 0 }));
    const first = renderPage('proyecto=12&origen=proyecto');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo documento' }));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-initial', '{"projectId":12}');
    first.unmount();

    renderPage('cliente=4');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo documento' }));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-initial', '{"clientId":4}');
  });

  it('TS-33: sin filtros el diálogo no recibe `initial`', async () => {
    vi.mocked(listDocuments).mockResolvedValue(page([], { total: 0 }));
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo documento' }));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-initial', 'null');
  });

  it('con el módulo no instalado no se pinta nada', () => {
    vi.mocked(useModule).mockReturnValue({
      status: 'not_installed',
      sharing: false,
      isKnown: false,
    });
    const { container } = renderPage();
    expect(container).toBeEmptyDOMElement();
  });
});
