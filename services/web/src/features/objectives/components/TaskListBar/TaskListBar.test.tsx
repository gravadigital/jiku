import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskListBar } from './TaskListBar';

const push = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => searchParams,
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('@/features/auth', () => ({
  usePersons: () => ({ data: [{ id: 3, firstName: 'Uriel', lastName: 'Usuario' }] }),
}));
vi.mock('@/features/projects', () => ({
  useProjects: () => ({ data: [{ id: 7, name: 'Proyecto Alpha' }] }),
}));

function lastUrl(): URLSearchParams {
  const url = push.mock.calls.at(-1)![0] as string;
  expect(url.startsWith('/objectives?')).toBe(true);
  return new URLSearchParams(url.split('?')[1]);
}

describe('TaskListBar', () => {
  beforeEach(() => {
    push.mockClear();
    searchParams = new URLSearchParams();
  });

  it('[TAR-21] filters by «Activa» by default and shows it as a token', () => {
    render(<TaskListBar />);

    expect(screen.getByRole('button', { name: /Filtros/ })).toHaveTextContent('1');
    expect(
      screen.getByRole('button', { name: 'Quitar filtro Estado: Activa' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ordenar: Más recientes' })).toBeInTheDocument();
  });

  it('[TAR-21] removing the state filter lists every state and goes back to page 1', async () => {
    searchParams = new URLSearchParams('page=3');
    const user = userEvent.setup();
    render(<TaskListBar />);

    await user.click(screen.getByRole('button', { name: 'Quitar filtro Estado: Activa' }));
    expect(lastUrl().get('state')).toBe('all');
    expect(lastUrl().get('page')).toBe('1');
  });

  it('[TAR-21] «Filtros» adds a state, and chooses area and responsable', async () => {
    const user = userEvent.setup();
    render(<TaskListBar />);

    await user.click(screen.getByRole('button', { name: /Filtros/ }));
    await user.click(screen.getByRole('button', { name: 'En revisión' }));
    expect(lastUrl().get('state')).toBe('activo,en_revision');

    await user.click(screen.getByRole('button', { name: 'Diseño' }));
    expect(lastUrl().get('area')).toBe('diseño');

    await user.click(screen.getByRole('button', { name: 'Uriel Usuario' }));
    expect(lastUrl().get('personId')).toBe('3');
  });

  it('[TAR-21] the project combo filters by project', async () => {
    const user = userEvent.setup();
    render(<TaskListBar />);

    await user.click(screen.getByRole('combobox', { name: 'Proyecto' }));
    await user.click(screen.getByRole('menuitem', { name: 'Proyecto Alpha' }));
    expect(lastUrl().get('projectId')).toBe('7');
  });

  it('[TAR-16] the search applies the text after a pause', async () => {
    const user = userEvent.setup();
    render(<TaskListBar />);

    await user.type(screen.getByRole('searchbox', { name: 'Buscar tarea' }), 'login');
    await vi.waitFor(() => expect(lastUrl().get('search')).toBe('login'), { timeout: 2000 });
  });

  it('[TAR-21] sorts by the oldest', async () => {
    const user = userEvent.setup();
    render(<TaskListBar />);

    await user.click(screen.getByRole('button', { name: 'Ordenar: Más recientes' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Más antiguas' }));
    expect(lastUrl().get('sort')).toBe('createdAt');
  });
});
