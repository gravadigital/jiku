import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Objectives from './page';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const tableFilters = vi.fn();
vi.mock('@/features/objectives', () => ({
  ObjectivesTable: ({ filters }: { filters: unknown }) => {
    tableFilters(filters);
    return <div>tabla</div>;
  },
  TaskListBar: () => <div>barra</div>,
}));

describe('Objectives (listado)', () => {
  it('TS-2 (S-067): muestra título "Tareas" y botón "Nueva tarea"', async () => {
    const searchParams = Promise.resolve({});
    render(await Objectives({ searchParams }));

    expect(screen.getByRole('heading', { name: 'Tareas' })).toBeInTheDocument();
    expect(screen.getByText('Nueva tarea')).toBeInTheDocument();
  });

  it('[TAR-21] keeps the defaults of the listing: «activo», newest first, 20 per page', async () => {
    render(await Objectives({ searchParams: Promise.resolve({}) }));

    expect(tableFilters).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'activo', sort: '-createdAt', limit: 20, page: 1 })
    );
  });

  it('[TAR-21] passes the URL filters to the table', async () => {
    render(
      await Objectives({
        searchParams: Promise.resolve({
          state: 'all',
          area: 'diseño',
          personId: '3',
          projectId: '7',
          page: '2',
          limit: '30',
        }),
      })
    );

    expect(tableFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({
        state: 'all',
        area: 'diseño',
        personId: '3',
        projectId: '7',
        page: 2,
        limit: 30,
      })
    );
  });
});
