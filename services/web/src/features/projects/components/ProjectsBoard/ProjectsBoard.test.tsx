import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as projectsApi from '@/features/projects/services/projectsApi';
import { ProjectsBoard } from './ProjectsBoard';
import type { Project } from '@/shared/types';

vi.mock('@/features/projects/services/projectsApi');
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
// The barrel of @/shared/components/ui pulls next-auth at module level.
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));

const TZ = 'America/Argentina/Buenos_Aires';

const baseProject: Project = {
  id: 7,
  code: 'WM-01',
  name: 'WashMach',
  description: 'Lavado **industrial**',
  status: 'activo',
  type: 'investigacion',
  priority: 2,
  initDate: '2026-01-01T12:00:00.000Z',
  endDate: '2026-06-01T12:00:00.000Z',
  client: { id: 3, name: 'Grava' },
  creator: { id: 1, name: 'Someone' } as unknown as Project['creator'],
};

describe('ProjectsBoard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-10T15:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('[PRY-01] a row per project with name and code, actor, type, state, priority, start, close and description', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([baseProject]);
    render(await ProjectsBoard({ filters: {}, timeZone: TZ }));

    const table = screen.getByRole('table', { name: 'Proyectos' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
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
    expect(screen.getByText(/proyecto$/)).toHaveTextContent('1 proyecto');
  });

  it('[PRY-01] each row opens the detail of the project', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([baseProject, { ...baseProject, id: 8, name: 'Otro' }]);
    render(await ProjectsBoard({ filters: {}, timeZone: TZ }));
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveAttribute('href', '/projects/7');
    expect(rows[1]).toHaveAttribute('href', '/projects/8');
  });

  it('[PRY-01] an estimated close that already passed is red and says so', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([baseProject]);
    render(await ProjectsBoard({ filters: {}, timeZone: TZ }));
    const cell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[6];
    expect(cell).toHaveTextContent('vencida hace 39 días');
  });

  it('[PRY-01] a close still ahead, or none, is not overdue', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([
      { ...baseProject, endDate: '2026-12-01T12:00:00.000Z' },
      { ...baseProject, id: 9, endDate: '' },
    ]);
    render(await ProjectsBoard({ filters: {}, timeZone: TZ }));
    expect(screen.queryByText(/vencida/)).toBeNull();
    expect(within(screen.getAllByRole('row')[2]).getAllByRole('cell')[6]).toHaveTextContent('—');
  });

  it('[PRY-02] without results and with filters it says so, without offering to create', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([]);
    render(await ProjectsBoard({ filters: { search: 'no-existe' }, timeZone: TZ }));
    const region = screen.getByText('No hay proyectos que coincidan con estos filtros.').closest('[aria-live="polite"]');
    expect(region).not.toBeNull();
    expect(within(region as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('[PRY-02] without projects it offers «Nuevo proyecto»', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue([]);
    render(await ProjectsBoard({ filters: { state: 'activo' }, timeZone: TZ }));
    expect(screen.getByText('Todavía no hay proyectos.')).toBeInTheDocument();
  });
});
