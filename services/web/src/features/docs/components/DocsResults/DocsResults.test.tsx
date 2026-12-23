import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocsResults } from './DocsResults';
import type { DocsRowModel } from '../DocumentRow';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
let mockUser: { id: string; name: string; zitadelId: string | null } = {
  id: '7f3c2a10-0000-4000-8000-000000000001',
  name: 'Yo',
  zitadelId: 'sub-yo',
};
vi.mock('@/hooks/use-current-user', () => ({ useCurrentUser: () => mockUser }));

const row = (id: string, patch: Partial<DocsRowModel> = {}): DocsRowModel => ({
  id,
  version: 1,
  title: `Doc ${id}`,
  updatedAt: '2026-10-24T14:30:00.000Z',
  updatedBy: 'sub-ana',
  updatedByName: 'Ana Pérez',
  clientRefs: [{ id: 4, name: 'EXO' }],
  projectRefs: [{ id: 12, name: 'Videoconferencia', code: 'VID', clientId: 4 }],
  ...patch,
});

const rows = (n: number, prefix = 'd', patch: Partial<DocsRowModel> = {}) =>
  Array.from({ length: n }, (_, i) => row(`${prefix}${i + 1}`, patch));

const base = {
  mode: 'listado' as const,
  layout: 'default' as const,
  orden: 'recientes' as const,
  pagina: 1,
  porPagina: 25,
  onPageChange: vi.fn(),
  onPageSizeChange: vi.fn(),
  isLoading: false,
  q: '',
};

describe('DocsResults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: '7f3c2a10-0000-4000-8000-000000000001', name: 'Yo', zitadelId: 'sub-yo' };
  });

  const ownLock = {
    sessionId: 's',
    holder: 'sub-yo',
    holderName: 'Yo',
    via: 'human' as const,
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  };
  const mine = () =>
    row('m1', {
      title: 'Arquitectura de videoconferencia',
      updatedBy: 'sub-yo',
      updatedByName: 'Yo',
      lock: ownLock,
    });

  it('TS-18: pasa el zitadelId: "vos" y "Lo estás editando"', () => {
    render(<DocsResults {...base} mode="listado" items={[mine()]} total={1} />);
    expect(screen.getByText('vos')).toBeInTheDocument();
    expect(screen.getByText('Lo estás editando')).toBeInTheDocument();
  });

  it('TS-19: sin zitadelId no reconoce nada como propio', () => {
    mockUser = { id: 'sub-yo', name: 'Yo', zitadelId: null };
    render(<DocsResults {...base} mode="listado" items={[mine()]} total={1} />);
    expect(screen.queryByText('vos')).not.toBeInTheDocument();
    expect(screen.queryByText('Lo estás editando')).not.toBeInTheDocument();
    expect(screen.getByText('Yo')).toBeInTheDocument();
  });

  it('[DOC-04] the list has no grouped home: every document in one table, with the design columns', () => {
    render(
      <DocsResults
        {...base}
        mode="listado"
        unfiltered
        items={[row('a'), row('b', { clientRefs: [], projectRefs: [], updatedByName: null })]}
        total={2}
      />
    );
    expect(screen.queryByText('En mis proyectos activos')).not.toBeInTheDocument();
    expect(screen.queryByText('Editados recientemente')).not.toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);
    for (const name of [
      'Documento · 2 de 2',
      'Cliente · proyecto',
      'Visibilidad',
      'Actualizado',
      'Editado por',
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByText('EXO · Videoconferencia').length).toBeGreaterThan(0);
    expect(screen.getByText('Sin cliente · Sin proyecto')).toBeInTheDocument();
    expect(screen.getAllByText('24/10/2026').length).toBeGreaterThan(0);
    for (const forbidden of ['Vistas', 'Carpeta', '/clientes']) {
      expect(screen.queryByText(forbidden)).not.toBeInTheDocument();
    }
  });

  it('[DOC-04] with no document at all, the empty list invites to create the first one', () => {
    render(<DocsResults {...base} mode="listado" unfiltered items={[]} total={0} />);
    expect(
      screen.getByText('Todavía no hay documentos. Creá el primero con «Nuevo documento».')
    ).toBeInTheDocument();
  });

  it('TS-32: texto con fragmento resaltado, orden Relevancia por defecto', () => {
    render(
      <DocsResults
        {...base}
        mode="texto"
        orden="relevancia"
        q="arquitectura"
        items={[row('a', { snippet: '…la <b>arquitectura</b> del…' })]}
      />
    );
    expect(screen.getByRole('columnheader', { name: 'Documento · 1 de 1' })).toBeInTheDocument();
    expect(screen.getByText('arquitectura').tagName).toBe('MARK');
  });

  it('TS-33: texto en el tope, paginado en memoria', async () => {
    const onPageChange = vi.fn();
    render(
      <DocsResults
        {...base}
        mode="texto"
        orden="relevancia"
        q="arquitectura"
        items={rows(50)}
        onPageChange={onPageChange}
      />
    );
    expect(screen.getByRole('columnheader', { name: 'Documento · 25 de 50+' })).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('texto: "Más recientes" ordena por fecha y pagina la segunda página', () => {
    const items = [
      ...rows(25, 'old', { updatedAt: '2026-01-01T00:00:00.000Z' }),
      row('new', { updatedAt: '2026-12-01T00:00:00.000Z' }),
    ];
    const { rerender } = render(
      <DocsResults {...base} mode="texto" orden="recientes" q="doc" items={items} />
    );
    expect(screen.getByText('Doc new')).toBeInTheDocument();
    rerender(
      <DocsResults {...base} mode="texto" orden="recientes" q="doc" items={items} pagina={2} />
    );
    expect(screen.getByText('Doc old25')).toBeInTheDocument();
    expect(screen.queryByText('Doc new')).not.toBeInTheDocument();
  });

  it('TS-34 [LIS-09]: listado con conteo, total de páginas y el pie «{desde}–{hasta} de {total} documentos»', () => {
    render(<DocsResults {...base} porPagina={10} pagina={2} items={rows(10)} total={45} />);
    expect(screen.getByRole('columnheader', { name: 'Documento · 10 de 45' })).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 5')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('11–20 de 45 documentos');
  });

  it('[DOC-04] touching the project of a row adds its label', async () => {
    const onProject = vi.fn();
    render(<DocsResults {...base} items={[row('a')]} total={1} onProject={onProject} />);
    await userEvent.click(screen.getByRole('button', { name: 'Videoconferencia' }));
    expect(onProject).toHaveBeenCalledWith(12, 'Videoconferencia');
  });

  it('[DOC-04] touching a topic of a row adds its label', async () => {
    const onTopic = vi.fn();
    render(
      <DocsResults
        {...base}
        layout="temas"
        items={[row('a', { topics: ['arquitectura'] })]}
        total={1}
        onTopic={onTopic}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'arquitectura' }));
    expect(onTopic).toHaveBeenCalledWith('arquitectura');
  });

  it('[DOC-04] in the listing, touching a topic under the title adds its label, and a row without topics says «Sin tema»', async () => {
    const onTopic = vi.fn();
    render(
      <DocsResults
        {...base}
        items={[row('a', { topics: ['arquitectura'] }), row('b', { topics: [] })]}
        total={2}
        onTopic={onTopic}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'arquitectura' }));
    expect(onTopic).toHaveBeenCalledWith('arquitectura');
    expect(screen.getByText('Sin tema')).toBeInTheDocument();
  });

  it('TS-36: columna Temas desde un proyecto', () => {
    render(<DocsResults {...base} layout="temas" items={[row('a', { topics: [] })]} total={1} />);
    expect(screen.getByRole('columnheader', { name: 'Temas' })).toBeInTheDocument();
    expect(
      screen.queryByRole('columnheader', { name: 'Cliente · Proyecto' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('Sin tema')).toBeInTheDocument();
  });

  it('TS-46: columnas de sin proyecto', () => {
    render(
      <DocsResults
        {...base}
        layout="sinProyecto"
        items={[row('a')]}
        total={1}
        renderAction={() => <button>Asignar proyecto</button>}
      />
    );
    for (const name of ['Documento · 1 de 1', 'Cliente', 'Actualizado', 'Acción']) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Asignar proyecto' })).toBeInTheDocument();
  });
});

describe('DocsResults — estados', () => {
  it('TS-37 [LIS-08]: vacíos y región live', async () => {
    const onClearAll = vi.fn();
    const { container, rerender } = render(
      <DocsResults {...base} items={[]} total={0} onClearAll={onClearAll} />
    );
    expect(screen.getByText('Ningún documento coincide')).toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('Sin resultados');
    await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros y búsqueda' }));
    expect(onClearAll).toHaveBeenCalled();
    rerender(<DocsResults {...base} layout="sinProyecto" items={[]} total={0} />);
    expect(screen.getByText('Ningún documento coincide')).toBeInTheDocument();
    rerender(<DocsResults {...base} mode="listado" unfiltered items={[]} total={0} />);
    expect(
      screen.getByText('Todavía no hay documentos. Creá el primero con «Nuevo documento».')
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).not.toBeInTheDocument();
  });

  it('cargando: loader y sin paginación', () => {
    render(<DocsResults {...base} isLoading />);
    expect(
      within(screen.getByRole('status')).getByText('Cargando documentación…')
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).not.toBeInTheDocument();
  });

  it('TS-38: errores de consulta', () => {
    const error = { code: 'internal_error', message: 'x', status: 500 };
    const { rerender } = render(<DocsResults {...base} error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudo cargar la documentación. Actualizá la página.'
    );
    rerender(<DocsResults {...base} mode="texto" q="ab" error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo buscar. Intentá de nuevo.');
  });
});
