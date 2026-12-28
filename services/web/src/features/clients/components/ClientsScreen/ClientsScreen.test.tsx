import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import * as clientsApi from '../../services/clientsApi';
import { ClientsScreen } from './ClientsScreen';

vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => '/clients',
  useSearchParams: () => new URLSearchParams('new=1'),
}));
vi.mock('../../services/clientsApi', () => ({
  getClients: vi.fn(),
  getClientById: vi.fn(),
  createClient: vi.fn(),
  updateClient: vi.fn(),
}));

function renderScreen(initialDialog: 'new' | null = null) {
  vi.mocked(clientsApi.getClients).mockResolvedValue([
    { id: 1, name: 'EXO', projects: [{ status: 'activo' } as never] },
    { id: 2, name: 'Grava', projects: [{ status: 'activo' } as never] },
    { id: 3, name: 'Verifarma', projects: [] },
  ]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ClientsScreen filters={{ sort: 'status-name' }} initialDialog={initialDialog} />
    </QueryClientProvider>
  );
}

describe('ClientsScreen', () => {
  it('[CLI-01] shows clients as «Actores», with its counts and «Nuevo actor»', async () => {
    renderScreen();
    expect(screen.getByRole('heading', { level: 1, name: 'Actores' })).toBeInTheDocument();
    expect(await screen.findByText('2 activos')).toBeInTheDocument();
    expect(screen.getByText('1 inactivo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /EXO/ })).toHaveAttribute('href', '/clients/1');
  });

  it('[CLI-06] «Nuevo actor» opens the dialog over «Actores» and «Cancelar» closes it', async () => {
    renderScreen();
    await screen.findByText('2 activos');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo actor' }));
    expect(screen.getByRole('heading', { name: 'Nuevo actor', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Actores' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('heading', { name: 'Nuevo actor', level: 2 })).not.toBeInTheDocument();
  });

  it('[CLI-06] the dialog opened from the address leaves the address when it closes', async () => {
    renderScreen('new');
    expect(screen.getByRole('heading', { name: 'Nuevo actor', level: 2 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(replace).toHaveBeenCalledWith('/clients');
  });
});
