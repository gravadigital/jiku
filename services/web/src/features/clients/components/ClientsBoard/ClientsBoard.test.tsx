import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ClientsBoard } from './ClientsBoard';
import type { Client, ClientFilters } from '../../types/client.types';

// The barrel of @/shared/components/ui pulls next-auth through CommentEditor.
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));
const push = vi.fn();
let searchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/clients',
  useSearchParams: () => searchParams,
}));

const baseFilters: ClientFilters = { sort: 'status-name' };
const project = (status: string) => ({ status }) as never;

const clients: Client[] = [
  { id: 1, name: 'Verifarma', description: 'Farmacia **online**', projects: [project('cancelado')] },
  { id: 2, name: 'EXO', projects: [project('activo')] },
  { id: 3, name: 'Grava', projects: [project('analisis')] },
];

const renderBoard = (filters = baseFilters, list = clients) => {
  const onEdit = vi.fn();
  const onCreate = vi.fn();
  render(<ClientsBoard clients={list} filters={filters} onEdit={onEdit} onCreate={onCreate} />);
  return { onEdit, onCreate };
};

describe('ClientsBoard', () => {
  it('[CLI-01] lists every actor with its state, its name, the link to its detail and the pencil', async () => {
    const { onEdit } = renderBoard();

    const link = screen.getByRole('link', { name: /EXO/ });
    expect(link).toHaveAttribute('href', '/clients/2');
    expect(within(link).getByText('Activo')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Verifarma/ })).getByText('Inactivo')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Editar EXO' }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });

  it('[CLI-03] puts the active actors first and then sorts by name', () => {
    renderBoard();
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(names).toEqual(['EXO', 'Grava', 'Verifarma']);
  });

  it('[134-AC-01] an actor no longer expands (CLI-05 removed): its description is not on the list', () => {
    renderBoard();
    expect(screen.queryByText(/Farmacia/)).not.toBeInTheDocument();
    expect(screen.queryByText('No hay proyectos asociados.')).not.toBeInTheDocument();
  });

  const many = Array.from({ length: 60 }, (_, i) => ({
    id: i + 1,
    name: `Actor ${String(i).padStart(2, '0')}`,
  }));

  it('[CLI-04] [LIS-09] shows 25 per page by default, with «{desde}–{hasta} de {total} actores» and no «Ver más»', () => {
    searchParams = new URLSearchParams();
    renderBoard(baseFilters, many);

    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(25);
    expect(document.body).toHaveTextContent('1–25 de 60 actores');
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeInTheDocument();
  });

  it('[CLI-04] pages in the browser over the filtered and sorted list, with the page in the address', async () => {
    searchParams = new URLSearchParams('search=Actor&sort=name');
    renderBoard({ ...baseFilters, search: 'Actor', sort: 'name', page: 3, limit: 25 }, many);

    expect(document.body).toHaveTextContent('51–60 de 60 actores');
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Actor 50');
    await userEvent.click(screen.getByRole('button', { name: 'Página 1' }));
    expect(push).toHaveBeenLastCalledWith('/clients?search=Actor&sort=name', { scroll: false });
  });

  it('[CLI-04] [LIS-09] 10 per page, and a page past the end shows the last one', () => {
    renderBoard({ ...baseFilters, page: 9, limit: 10 }, many);
    expect(document.body).toHaveTextContent('51–60 de 60 actores');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(10);
  });

  it('[CLI-04] with filters and no results it says so, without offering to create', () => {
    renderBoard({ ...baseFilters, search: 'no-existe' });
    const region = screen.getByText('No hay actores que coincidan con estos filtros.').closest('[aria-live="polite"]');
    expect(region).not.toBeNull();
    expect(screen.queryByRole('button', { name: /nuevo actor/i })).toBeNull();
  });

  it('[CLI-04] without actors it offers «Nuevo actor», which opens the dialog', async () => {
    const { onCreate } = renderBoard(baseFilters, []);
    expect(screen.getByText('Todavía no hay actores.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo actor' }));
    expect(onCreate).toHaveBeenCalled();
  });
});
