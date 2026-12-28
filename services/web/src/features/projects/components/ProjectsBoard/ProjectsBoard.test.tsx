import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as projectsApi from '@/features/projects/services/projectsApi';
import { ProjectsBoard } from './ProjectsBoard';
import type { Project } from '@/shared/types';

const push = vi.fn();
const replace = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('@/features/projects/services/projectsApi');
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => '/projects',
  useSearchParams: () => searchParams,
}));
// The barrel of @/shared/components/ui pulls next-auth at module level.
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));
vi.mock('@/features/auth/services/personsApi', () => ({
  getPersons: vi.fn().mockResolvedValue([]),
}));

const baseProject: Project = {
  id: 7,
  code: 'WM-01',
  name: 'WashMach',
  description: 'Lavado **industrial**',
  status: 'activo',
  type: 'investigacion',
  priority: 2,
  initDate: '2026-01-01T00:00:00.000Z',
  endDate: '2026-06-01T00:00:00.000Z',
  client: { id: 3, name: 'Grava' },
  creator: { id: 1, name: 'Someone' } as unknown as Project['creator'],
};

const TZ = 'America/Argentina/Buenos_Aires';

async function renderBoard(projects: Project[], total = projects.length) {
  vi.mocked(projectsApi.getProjects).mockResolvedValue(projects);
  vi.mocked(projectsApi.countProjects).mockResolvedValue(total);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectsBoard timeZone={TZ} />
    </QueryClientProvider>
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain(`de ${total} proyectos`));
  if (projects.length > 0) await screen.findByRole('table', { name: 'Proyectos' });
}

describe('ProjectsBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-10T15:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('[PRY-01] a row per project with name and code, actor, type, state, priority, start, close and description', async () => {
    await renderBoard([baseProject]);

    const table = screen.getByRole('table', { name: 'Proyectos' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)
    ).toEqual([
      'Proyecto',
      'Actor',
      'Tipo',
      'Estado',
      'Prioridad',
      'Inicio',
      'Cierre est.',
      'Descripción',
    ]);
    const row = within(table).getAllByRole('row')[1];
    const cells = within(row).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('WashMach WM-01');
    expect(cells[1]).toHaveTextContent('Grava');
    expect(cells[2]).toHaveTextContent('Investigación');
    expect(cells[3]).toHaveTextContent('Activo');
    expect(cells[4]).toHaveTextContent('2');
    expect(cells[5]).toHaveTextContent('01/01/2026');
    expect(cells[6]).toHaveTextContent('01/06/2026');
    expect(cells[7]).toHaveTextContent('Lavado industrial');
  });

  it('[PRY-01] each row opens the detail of the project', async () => {
    await renderBoard([baseProject, { ...baseProject, id: 8, name: 'Otro' }]);
    expect(screen.getByRole('link', { name: /WashMach/ })).toHaveAttribute('href', '/projects/7');
    expect(screen.getByRole('link', { name: /Otro/ })).toHaveAttribute('href', '/projects/8');
  });

  it('[LIS-10] touching the actor of a row filters the listing by it', async () => {
    await renderBoard([baseProject]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Grava' }));
    const url = new URL(push.mock.calls[0][0] as string, 'http://x');
    expect(url.searchParams.get('clientId')).toBe('3');
    expect(url.searchParams.get('state')).toBe('activo');
  });

  it('[PRY-01] an estimated close that already passed is red and says so', async () => {
    await renderBoard([baseProject]);
    const cell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[6];
    expect(cell).toHaveTextContent('vencida hace 39 días');
  });

  it('[PRY-01] a close still ahead, or none, is not overdue', async () => {
    await renderBoard([
      { ...baseProject, endDate: '2026-12-01T00:00:00.000Z' },
      { ...baseProject, id: 9, endDate: '' },
    ]);
    expect(screen.queryByText(/vencida/)).toBeNull();
    expect(within(screen.getAllByRole('row')[2]).getAllByRole('cell')[6]).toHaveTextContent('—');
  });

  it('[PRY-03] [LIS-04] asks the api for «Activos», newest first, 25 per page, with its total', async () => {
    await renderBoard([baseProject]);
    expect(projectsApi.getProjects).toHaveBeenCalledWith({
      state: 'activo',
      sort: '-initDate',
      page: 1,
      limit: 25,
    });
    expect(projectsApi.countProjects).toHaveBeenCalledWith({ state: 'activo' });
  });

  it('[LIS-09] the foot reads «{desde}–{hasta} de {total} proyectos» and pages in the server', async () => {
    searchParams = new URLSearchParams('state=analisis,activo&type=interno&page=2&limit=10');
    await renderBoard([baseProject], 23);
    expect(document.body).toHaveTextContent('11–20 de 23 proyectos');
    expect(projectsApi.getProjects).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, limit: 10, type: 'interno' })
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Página 3' }));
    const url = new URL(push.mock.calls[0][0] as string, 'http://x');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('type')).toBe('interno');
  });

  it('[PRY-02] [LIS-08] without results and with filters: «Ningún proyecto coincide» and its exit', async () => {
    searchParams = new URLSearchParams('search=no-existe');
    await renderBoard([]);
    const region = (await screen.findByText('Ningún proyecto coincide')).closest(
      '[aria-live="polite"]'
    );
    expect(region).not.toBeNull();
    await userEvent
      .setup()
      .click(
        within(region as HTMLElement).getByRole('button', { name: 'Limpiar filtros y búsqueda' })
      );
    expect(push.mock.calls[0][0]).toBe('/projects?state=activo');
  });

  it('[PRY-02] without projects nor filters it offers «Nuevo proyecto»', async () => {
    searchParams = new URLSearchParams('state=all');
    await renderBoard([]);
    expect(await screen.findByText('Todavía no hay proyectos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo proyecto' })).toBeInTheDocument();
  });
});
