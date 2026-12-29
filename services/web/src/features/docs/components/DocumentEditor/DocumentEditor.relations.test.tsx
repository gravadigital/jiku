import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanRestrictDocs } from '../../hooks/useCanRestrictDocs';
import { useSaveDocument } from '../../hooks/useSaveDocument';
import { useUploadDocAttachment } from '../../hooks/useUploadDocAttachment';
import { DocumentEditor } from './DocumentEditor';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/features/clients', () => ({
  useClients: () => ({
    data: [
      { id: 1, name: 'EXO' },
      { id: 2, name: 'ACME' },
    ],
  }),
}));
// Forma de `GET /api/projects` (con `clientId`).
vi.mock('@/features/projects/hooks/useProjects', () => ({
  useProjects: () => ({
    data: [
      {
        id: 43,
        name: 'EXO - Videoconferencia',
        code: 'VID',
        clientId: 1,
        client: { id: 1, name: 'EXO' },
      },
      { id: 50, name: 'Migración', code: 'MIG', clientId: 1 },
    ],
  }),
}));
vi.mock('../../hooks/useTopicSuggestions', () => ({
  useTopicSuggestions: () => ({ data: undefined, isFetching: false }),
}));
vi.mock('../../hooks/useCanRestrictDocs', () => ({ useCanRestrictDocs: vi.fn() }));
vi.mock('../../hooks/useSaveDocument', () => ({ useSaveDocument: vi.fn() }));
vi.mock('../../hooks/useUploadDocAttachment', () => ({ useUploadDocAttachment: vi.fn() }));
vi.mock('../../services/docsApi', () => ({ getDocument: vi.fn() }));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: vi.fn(() => ({ id: '7f3c2a10-0000-4000-8000-000000000001', name: 'Yo', zitadelId: 'sub-yo' })),
}));

const ID = '01J9Z3K8M2Q4R6T8V0W2Y4A6C8';
const SESSION = '01J9Z3K8M2Q4R6T8V0W2Y4A6S1';
const DOC = {
  id: ID,
  title: 'Arquitectura',
  version: 6,
  visibility: 'internal',
  content: `---\ntitle: Arquitectura\nvisibility: internal\njiku:\n  clients: [1]\n  projects: [43]\n  tasks: [2716]\n---\n# Contexto\n`,
  clientRefs: [{ id: 1, name: 'EXO' }],
  projectRefs: [{ id: 43, name: 'EXO - Videoconferencia', code: 'VID', clientId: 1 }],
  requirementRefs: [],
  taskRefs: [{ id: 2716, title: 'Mejoras para CDM', projectId: 43 }],
};
// `GET /api/search` (the global search of the api, BSQ-04/BSQ-05).
const SEARCH = {
  projects: { items: [{ id: 50, name: 'Migración', code: 'MIG', status: 'activo', client: { id: 2, name: 'ACME' } }], hasMore: false },
  requirements: { items: [{ id: 54, title: 'Salida a producción', state: 'analisis', project: { id: 43, name: 'EXO - Videoconferencia' } }], hasMore: false },
  tasks: { items: [], hasMore: false },
  clients: { items: [], hasMore: false },
};
const mutate = vi.fn();
const session = {
  phase: 'editing',
  sessionId: SESSION,
  blockedBy: null,
  start: vi.fn(),
  release: vi.fn(),
  markBlocked: vi.fn(),
  clearBlocked: vi.fn(),
} as never;

const renderEditor = (doc: Record<string, unknown> = DOC) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocumentEditor doc={doc as never} session={session} onDone={vi.fn()} />
    </QueryClientProvider>
  );

const savedContent = () => mutate.mock.calls[0]![0].content as string;

describe('DocumentEditor — «Vinculado a» (DOC-27)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCanRestrictDocs).mockReturnValue(false);
    vi.mocked(useSaveDocument).mockReturnValue({ mutate, isPending: false } as never);
    vi.mocked(useUploadDocAttachment).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(SEARCH), { status: 200 }))
    );
  });

  it('[DOC-27] shows the actor, project, requirements and tasks of the document as chips', () => {
    renderEditor();
    const chips = screen.getByRole('list', { name: 'Vínculos del documento' });
    expect(chips).toHaveTextContent('Cliente EXO');
    expect(chips).toHaveTextContent('Proyecto EXO - Videoconferencia');
    expect(chips).toHaveTextContent('Tarea #2716');
  });

  it('[DOC-27] finds a requirement by number and adds it; removing a chip takes it out', async () => {
    renderEditor();
    await userEvent.type(screen.getByRole('combobox', { name: 'Vinculado a' }), '#54');
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/search?q=%2354', expect.anything()));
    await userEvent.click(await screen.findByRole('option', { name: 'Requisito #54 · Salida a producción' }));
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Tarea #2716' }));
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    const content = savedContent();
    expect(content).toContain('  requirements: [54]\n');
    expect(content).toContain('  tasks: []\n');
    expect(content).toContain('  projects: [43]\n');
  });

  it('[DOC-27] choosing a project also relates its actor', async () => {
    renderEditor();
    await userEvent.type(screen.getByRole('combobox', { name: 'Vinculado a' }), 'migra');
    await userEvent.click(await screen.findByRole('option', { name: 'Proyecto Migración' }));
    expect(screen.getByRole('list', { name: 'Vínculos del documento' })).toHaveTextContent('Cliente ACME');
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    const content = savedContent();
    expect(content).toMatch(/clients:[\s\S]*1[\s\S]*2/);
    expect(content).toMatch(/projects:[\s\S]*43[\s\S]*50/);
  });

  it('[DOC-27] removes the actor and the project', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Cliente EXO' }));
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Proyecto EXO - Videoconferencia' }));
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    const content = savedContent();
    expect(content).toContain('  clients: []\n');
    expect(content).toContain('  projects: []\n');
  });
});
