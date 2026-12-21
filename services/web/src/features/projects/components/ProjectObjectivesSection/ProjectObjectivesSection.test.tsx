import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as useObjectivesModule from '@/features/objectives/hooks/useObjectives';
import { ProjectObjectivesSection } from './ProjectObjectivesSection';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/features/objectives/hooks/useObjectives');

const task = (id: number, state: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Tarea ${id}`,
  state,
  createdAt: '2026-03-02T02:00:00.000Z',
  persons: [],
  ...extra,
});

const tasks = [
  ...Array.from({ length: 7 }, (_, i) => task(i + 1, 'activo')),
  task(20, 'backlog'),
  task(21, 'backlog'),
  task(30, 'en_revision'),
  task(40, 'finalizado'),
  task(50, 'cancelado', {
    persons: [
      { id: 1, firstName: 'Ana', lastName: 'Gómez' },
      { id: 2, firstName: 'Juan', lastName: 'Pérez' },
    ],
  }),
];

function mockTasks(data: unknown[], isLoading = false) {
  vi.mocked(useObjectivesModule.useObjectives).mockReturnValue({ data, isLoading } as never);
}

const renderSection = () =>
  render(<ProjectObjectivesSection projectId={3} timeZone="America/Argentina/Buenos_Aires" />);

describe('ProjectObjectivesSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTasks(tasks);
  });

  it('[PRY-13] a tab per state with its count, opening in «Activas»', () => {
    renderSection();
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      expect.stringMatching(/^Activas7/),
      expect.stringMatching(/^Backlog2/),
      expect.stringMatching(/^En revisión1/),
      expect.stringMatching(/^Finalizadas1/),
      expect.stringMatching(/^Canceladas1/),
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(useObjectivesModule.useObjectives).toHaveBeenCalledWith({ filters: { projectId: 3 } });
  });

  it('[PRY-13] 5 per page, with ID, title, responsible and the day it was created', async () => {
    renderSection();
    const table = screen.getByRole('table', { name: 'Tareas del proyecto' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveAttribute('href', '/objectives/1');
    expect(within(rows[0]).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      '1',
      'Tarea 1',
      'Sin asignar',
      '01/03/2026',
    ]);
    expect(screen.getByText('5 de 7 activas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
  });

  it('[PRY-13] another tab shows its tasks; several people show the first and how many more', async () => {
    renderSection();
    await userEvent.click(within(screen.getByRole('tablist')).getByRole('tab', { name: /Canceladas/ }));
    const row = within(screen.getByRole('table')).getAllByRole('row')[1];
    expect(row).toHaveTextContent('Ana Gómez');
    expect(row).toHaveTextContent('y 1 responsable más');
  });

  it('[134-AC-01] the «+N» of several people goes after the name, not between the avatar and the name', async () => {
    renderSection();
    await userEvent.click(within(screen.getByRole('tablist')).getByRole('tab', { name: /Canceladas/ }));
    const row = within(screen.getByRole('table')).getAllByRole('row')[1];
    const cell = within(row).getAllByRole('cell')[2];
    expect(cell.textContent).toMatch(/^AGAna Gómez\+1/);
  });

  it('[PRY-13] «Nueva tarea» opens the task form in the project', () => {
    renderSection();
    expect(screen.getByRole('link', { name: 'Nueva tarea' })).toHaveAttribute(
      'href',
      '/objectives/new?projectId=3'
    );
  });

  it('[134-AC-01] a tab of one page has no foot: no count line and no pager', async () => {
    renderSection();
    await userEvent.click(within(screen.getByRole('tablist')).getByRole('tab', { name: /Backlog/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByText(/de 2 backlog/)).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).not.toBeInTheDocument();
  });

  it('without tasks in the tab it says so', () => {
    mockTasks([]);
    renderSection();
    expect(screen.getByText('No se encontraron tareas')).toBeInTheDocument();
  });

  it('shows the loading indicator while the list is pending', () => {
    mockTasks([], true);
    renderSection();
    expect(screen.getByRole('status', { name: 'Cargando' })).toBeInTheDocument();
  });
});
