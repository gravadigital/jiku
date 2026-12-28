import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DOCUMENTS_UNAVAILABLE,
  GlobalSearch,
  MORE_RESULTS,
  nothingFound,
  PLACEHOLDER_WITH_DOCUMENTS,
  PLACEHOLDER_WITHOUT_DOCUMENTS,
  SEARCH_FAILED,
  TOO_SHORT,
} from './GlobalSearch';
import type { DocumentsSearchResponse, GlobalSearchResponse } from '../../types/search.types';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

let docsStatus: 'not_installed' | 'unavailable' | 'available' = 'available';
vi.mock('@/features/docs', () => ({
  useModule: () => ({ status: docsStatus, sharing: false, isKnown: true }),
}));

const EMPTY: GlobalSearchResponse = {
  projects: { items: [], hasMore: false },
  requirements: { items: [], hasMore: false },
  tasks: { items: [], hasMore: false },
  clients: { items: [], hasMore: false },
};

const RECORDS: GlobalSearchResponse = {
  projects: {
    items: [{ id: 3, name: 'Diseño de marca', code: 'MARCA', status: 'activo', client: { id: 1, name: 'Acme' } }],
    hasMore: false,
  },
  requirements: {
    items: [
      { id: 101, title: 'Cotización del diseño', state: 'desarrollo', project: { id: 3, name: 'Diseño de marca' } },
      { id: 102, title: 'Otro diseño', state: 'resuelto', project: { id: 3, name: 'Diseño de marca' } },
    ],
    hasMore: true,
  },
  tasks: { items: [], hasMore: false },
  clients: { items: [{ id: 1, name: 'Diseño SA', projectCount: 2 }], hasMore: false },
};

const DOCUMENTS: DocumentsSearchResponse = {
  items: [{ id: '01DOC', title: 'Manual de diseño', related: ['Diseño de marca', 'Acme'] }],
  hasMore: false,
};

type Reply = { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
let replies: Record<string, (text: string) => Reply>;
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = new URL(String(input), 'http://localhost');
  const reply = await replies[url.pathname](url.searchParams.get('q') ?? '');
  return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
});

function renderSearch() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <input aria-label="otro campo" />
      <GlobalSearch />
    </QueryClientProvider>
  );
}

const field = (name = PLACEHOLDER_WITH_DOCUMENTS) => screen.getByRole('combobox', { name });
const panel = () => screen.getByRole('dialog', { name: 'Búsqueda global' });
const calls = (path: string) => fetchMock.mock.calls.filter(([input]) => String(input).startsWith(path));

async function type(text: string, name?: string) {
  const user = userEvent.setup();
  await user.click(field(name));
  await user.type(field(name), text);
  return user;
}

describe('GlobalSearch (requirement 787)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    docsStatus = 'available';
    replies = {
      '/api/search': () => ({ status: 200, body: RECORDS }),
      '/api/search/documents': () => ({ status: 200, body: DOCUMENTS }),
    };
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('[BSQ-01] shows the field with Ctrl K outside macOS, and the shortcut focuses it from another text field', async () => {
    renderSearch();
    expect(field()).toHaveAttribute('placeholder', PLACEHOLDER_WITH_DOCUMENTS);
    expect(screen.getByText('Ctrl K')).toBeInTheDocument();

    screen.getByRole('textbox', { name: 'otro campo' }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'k', ctrlKey: true });
    expect(field()).toHaveFocus();
    expect(panel()).toHaveTextContent(TOO_SHORT);
  });

  it('[BSQ-01] on macOS the shortcut is ⌘K', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    renderSearch();
    expect(screen.getByText('⌘K')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(field()).not.toHaveFocus();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    expect(field()).toHaveFocus();
  });

  it('[BSQ-01] a click on the field opens the panel', async () => {
    renderSearch();
    await userEvent.setup().click(field());
    expect(field()).toHaveFocus();
    expect(panel()).toHaveTextContent(TOO_SHORT);
  });

  it('[BSQ-02] with less than 2 characters (spaces around do not count) asks for more and searches nothing', async () => {
    renderSearch();
    await type(' d ');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(panel()).toHaveTextContent(TOO_SHORT);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('[BSQ-02] shows the groups in order Proyectos, Requisitos, Tareas, Actores, Documentos, without the empty ones', async () => {
    renderSearch();
    await type('diseño');
    await waitFor(() => expect(within(panel()).getAllByRole('group')).toHaveLength(4));
    const heads = within(panel())
      .getAllByRole('group')
      .map((group) => group.firstElementChild?.textContent);
    expect(heads).toEqual(['Proyectos', 'Requisitos', 'Actores', 'Documentos']);
    expect(calls('/api/search?q=dise%C3%B1o')).toHaveLength(1);
  });

  it('[BSQ-02] never shows the results of an earlier text', async () => {
    let releaseFirst: (value: { status: number; body: unknown }) => void = () => undefined;
    replies['/api/search'] = (text) =>
      text === 'dis'
        ? new Promise((resolve) => (releaseFirst = resolve))
        : { status: 200, body: { ...EMPTY, clients: { items: [{ id: 9, name: 'Disco SA', projectCount: 0 }], hasMore: false } } };
    replies['/api/search/documents'] = () => ({ status: 200, body: { items: [], hasMore: false } });
    renderSearch();
    const user = await type('dis');
    await waitFor(() => expect(calls('/api/search?q=dis')).toHaveLength(1));
    await user.type(field(), 'co');
    await act(async () => releaseFirst({ status: 200, body: RECORDS }));
    await waitFor(() => expect(within(panel()).getByText('Disco SA')).toBeInTheDocument());
    expect(within(panel()).queryByText('Diseño de marca')).toBeNull();
  });

  it('[BSQ-03] [BSQ-04] [BSQ-05] [BSQ-11] each result shows its data, in the order of the api', async () => {
    renderSearch();
    await type('diseño');
    const options = await waitFor(() => {
      const found = within(panel()).getAllByRole('option');
      expect(found).toHaveLength(5);
      return found;
    });
    expect(options[0]).toHaveTextContent('MARCA');
    expect(options[0]).toHaveTextContent('Diseño de marca');
    expect(options[0]).toHaveTextContent('Acme');
    expect(options[0]).toHaveTextContent('Activo');
    expect(options[1]).toHaveTextContent('#101Cotización del diseñoDiseño de marca');
    expect(options[2]).toHaveTextContent('#102');
    expect(options[2]).toHaveTextContent('Resuelto');
    expect(options[3]).toHaveTextContent('Diseño SA2 proyectos');
    expect(options[4]).toHaveTextContent('Manual de diseñoDiseño de marca, Acme');
  });

  it('[BSQ-07] the documents are asked in parallel and shown before the api answers', async () => {
    replies['/api/search'] = () => new Promise(() => undefined);
    renderSearch();
    await type('diseño');
    await waitFor(() => expect(within(panel()).getByText('Manual de diseño')).toBeInTheDocument());
    expect(calls('/api/search/documents?q=dise%C3%B1o')).toHaveLength(1);
    expect(calls('/api/search?q=dise%C3%B1o')).toHaveLength(1);
  });

  it('[BSQ-08] a group with more results says so at its foot', async () => {
    renderSearch();
    await type('diseño');
    await waitFor(() => expect(within(panel()).getAllByText(MORE_RESULTS)).toHaveLength(1));
    const requirements = within(panel()).getAllByRole('group')[1];
    expect(requirements).toHaveTextContent(MORE_RESULTS);
  });

  it('[BSQ-09] the arrows go through every group and Enter opens the marked one, closing the panel and emptying the field', async () => {
    renderSearch();
    const user = await type('diseño');
    await waitFor(() => expect(within(panel()).getAllByRole('option')).toHaveLength(5));
    expect(within(panel()).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(within(panel()).getAllByRole('option')[4]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowUp}');
    expect(within(panel()).getAllByRole('option')[3]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/clients/1');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field()).toHaveValue('');
  });

  it('[BSQ-09] a click opens the result: project, requirement and document details', async () => {
    renderSearch();
    const user = await type('diseño');
    await waitFor(() => expect(within(panel()).getAllByRole('option')).toHaveLength(5));
    const hrefs = within(panel()).getAllByRole('option').map((option) => option.getAttribute('href'));
    expect(hrefs).toEqual(['/projects/3', '/requirements/101', '/requirements/102', '/clients/1', '/docs/01DOC']);
    await user.click(within(panel()).getByText('Manual de diseño'));
    expect(push).toHaveBeenCalledWith('/docs/01DOC');
    expect(field()).toHaveValue('');
  });

  it('[BSQ-09] Esc and a click outside close the panel and keep the text', async () => {
    renderSearch();
    const user = await type('diseño');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field()).toHaveValue('diseño');
    await user.type(field(), 's');
    expect(panel()).toBeInTheDocument();
    await user.click(screen.getByRole('textbox', { name: 'otro campo' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field()).toHaveValue('diseños');
  });

  it('[BSQ-09] says that nothing was found when no group has results', async () => {
    replies['/api/search'] = () => ({ status: 200, body: EMPTY });
    replies['/api/search/documents'] = () => ({ status: 200, body: { items: [], hasMore: false } });
    renderSearch();
    await type('zzz');
    await waitFor(() => expect(panel()).toHaveTextContent(nothingFound('zzz')));
  });

  it('[BSQ-E3] the api fails: the panel says so in place of its groups, and the documents are shown', async () => {
    replies['/api/search'] = () => ({ status: 502, body: { code: 'bad_gateway' } });
    renderSearch();
    await type('diseño');
    await waitFor(() => expect(panel()).toHaveTextContent(SEARCH_FAILED));
    await waitFor(() => expect(within(panel()).getByText('Manual de diseño')).toBeInTheDocument());
    expect(within(panel()).queryByText('Proyectos')).toBeNull();
  });

  it('[BSQ-E4] the docs module is unavailable or slow: the Documentos group says so, the others are shown', async () => {
    replies['/api/search/documents'] = () => ({ status: 502, body: { code: 'module_unavailable' } });
    renderSearch();
    await type('diseño');
    await waitFor(() => expect(panel()).toHaveTextContent(DOCUMENTS_UNAVAILABLE));
    await waitFor(() => expect(within(panel()).getAllByRole('option')).toHaveLength(4));
    const groups = within(panel()).getAllByRole('group');
    expect(groups[groups.length - 1]).toHaveTextContent(`Documentos${DOCUMENTS_UNAVAILABLE}`);
  });

  it('[BSQ-E5] without the docs module: the field does not name documents, and they are not searched', async () => {
    docsStatus = 'not_installed';
    renderSearch();
    expect(field(PLACEHOLDER_WITHOUT_DOCUMENTS)).toHaveAttribute('placeholder', PLACEHOLDER_WITHOUT_DOCUMENTS);
    await type('diseño', PLACEHOLDER_WITHOUT_DOCUMENTS);
    await waitFor(() => expect(within(panel()).getAllByRole('option')).toHaveLength(4));
    expect(within(panel()).queryByText('Documentos')).toBeNull();
    expect(calls('/api/search/documents')).toHaveLength(0);
  });
});
