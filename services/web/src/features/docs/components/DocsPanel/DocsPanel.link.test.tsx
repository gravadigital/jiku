import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocsCard } from '../../hooks/useDocsCard';
import { useModule } from '../../hooks/useModules';
import { searchDocuments, updateRelations } from '../../services/docsApi';
import { DocsPanel } from './DocsPanel';
import { queryResult } from './panelFixtures';
import type { DocsScope } from './DocsPanel';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../hooks/useDocsCard', () => ({ useDocsCard: vi.fn() }));
vi.mock('../../hooks/useModules', () => ({ useModule: vi.fn() }));
vi.mock('../NewDocumentDialog', () => ({ NewDocumentDialog: () => null }));
vi.mock('../../services/docsApi', () => ({ searchDocuments: vi.fn(), updateRelations: vi.fn() }));

const DOC = '01J9Z3K8M2Q4R6T8V0W2Y4A6C8';
const HIT = {
  documentId: DOC,
  version: 6,
  title: 'Arquitectura de videoconferencia',
  path: 'x.md',
  headingPath: [],
  snippet: 'El módulo de llamadas usa LiveKit.',
  score: 1,
  updatedAt: '2026-10-02T10:00:00.000Z',
  updatedBy: 'u',
};
const linked = (version: number) => ({
  ok: true,
  data: { id: DOC, version, relations: { clients: [], projects: [], requirements: [54], tasks: [] } },
});
const failure = (code: string, details?: Record<string, unknown>) => ({
  ok: false,
  error: { code, message: code, status: code === 'permission_denied' ? 403 : 409, ...(details ? { details } : {}) },
});

const renderPanel = (scope: DocsScope = { requirementId: 54 }) => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <DocsPanel scope={scope} />
    </QueryClientProvider>
  );
  return { invalidate };
};

const chooseDocument = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Vincular' }));
  const dialog = await screen.findByRole('dialog', { name: 'Vincular documento' });
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'Buscar documento' }), 'videoconf');
  await userEvent.click(
    await within(dialog).findByRole('button', { name: /Arquitectura de videoconferencia/ })
  );
};

describe('DocsPanel — «Vincular» (DOC-28)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useModule).mockReturnValue({ status: 'available', sharing: false, isKnown: true });
    vi.mocked(useDocsCard).mockReturnValue(queryResult() as never);
    // Two hits of the same document (two sections): one row.
    vi.mocked(searchDocuments).mockResolvedValue({
      ok: true,
      data: { items: [HIT, { ...HIT, headingPath: ['Grabaciones'] }] },
    } as never);
  });

  it('[DOC-28] finds a document by its text and links it to the requirement without the editor', async () => {
    vi.mocked(updateRelations).mockResolvedValue(linked(7) as never);
    const { invalidate } = renderPanel();
    await chooseDocument();
    expect(searchDocuments).toHaveBeenCalledWith({ q: 'videoconf', limit: 20 });
    await waitFor(() =>
      expect(updateRelations).toHaveBeenCalledWith(DOC, { baseVersion: 6, add: { requirements: [54] } })
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['docs', 'documents'] }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/No tenés permiso|está editando/)).toBeNull();
  });

  it.each([
    [{ taskId: 2716 }, { tasks: [2716] }],
    [{ projectId: 43 }, { projects: [43] }],
  ])('[DOC-28] the card of %j links to its record', async (scope, add) => {
    vi.mocked(updateRelations).mockResolvedValue(linked(7) as never);
    renderPanel(scope as DocsScope);
    await chooseDocument();
    await waitFor(() => expect(updateRelations).toHaveBeenCalledWith(DOC, { baseVersion: 6, add }));
  });

  it('[DOC-28] shows one row per document', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Vincular' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vincular documento' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Buscar documento' }), 'video');
    const list = await within(dialog).findByRole('list', { name: 'Documentos encontrados' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('[DOC-E30] a document someone else is editing is not linked: the card says who', async () => {
    vi.mocked(updateRelations).mockResolvedValue(failure('document_locked', { holderName: 'Ana Admin' }) as never);
    renderPanel();
    await chooseDocument();
    expect(
      await screen.findByText('Ana Admin está editando este documento. Probá de nuevo cuando termine.')
    ).toBeInTheDocument();
    expect(updateRelations).toHaveBeenCalledTimes(1);
  });

  it('[DOC-E30] a document the person cannot edit is not linked', async () => {
    vi.mocked(updateRelations).mockResolvedValue(failure('permission_denied') as never);
    renderPanel();
    await chooseDocument();
    expect(await screen.findByText('No tenés permiso para editar este documento.')).toBeInTheDocument();
  });

  it('[DOC-E30] a document that changed meanwhile links on its current version', async () => {
    vi.mocked(updateRelations)
      .mockResolvedValueOnce(failure('version_conflict', { currentVersion: 9 }) as never)
      .mockResolvedValueOnce(linked(10) as never);
    renderPanel();
    await chooseDocument();
    await waitFor(() => expect(updateRelations).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateRelations).mock.calls[1]).toEqual([
      DOC,
      { baseVersion: 9, add: { requirements: [54] } },
    ]);
    expect(screen.queryByText(/No se pudo vincular/)).toBeNull();
  });
});
