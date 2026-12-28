import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'react-toastify';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as clientsApi from '../../services/clientsApi';
import { ClientDialog } from './ClientDialog';

vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: [], zitadelId: 'z1' } } })),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/clientsApi', () => ({
  getClientById: vi.fn(),
  createClient: vi.fn(),
  updateClient: vi.fn(),
}));

function renderDialog(target: 'new' | number) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ClientDialog target={target} onClose={onClose} />
    </QueryClientProvider>
  );
  return { onClose };
}

describe('ClientDialog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('[CLI-06] «Nuevo actor» asks for the name and the description and creates it trimmed', async () => {
    vi.mocked(clientsApi.createClient).mockResolvedValue({ id: 9, name: 'Acme' });
    const { onClose } = renderDialog('new');

    expect(screen.getByRole('heading', { name: 'Nuevo actor' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: /^Nombre/ }), '  Acme  ');
    await userEvent.type(screen.getByRole('textbox', { name: 'Descripción' }), ' Un **cliente** ');
    await userEvent.click(screen.getByRole('button', { name: 'Crear actor' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(vi.mocked(clientsApi.createClient).mock.calls[0][0]).toEqual({
      name: 'Acme',
      description: 'Un **cliente**',
    });
    expect(toast.success).toHaveBeenCalledWith('Actor creado con éxito');
  });

  it('[CLI-06] «Cancelar» closes the dialog without creating', async () => {
    const { onClose } = renderDialog('new');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalled();
    expect(clientsApi.createClient).not.toHaveBeenCalled();
  });

  it('[CLI-E1] [CLI-E2] says what is missing before sending', async () => {
    renderDialog('new');
    await userEvent.click(screen.getByRole('button', { name: 'Crear actor' }));
    expect(screen.getByRole('alert')).toHaveTextContent('No hay cambios para guardar');
    await userEvent.type(screen.getByRole('textbox', { name: 'Descripción' }), 'algo');
    await userEvent.click(screen.getByRole('button', { name: 'Crear actor' }));
    expect(screen.getByRole('alert')).toHaveTextContent('El nombre es obligatorio');
    expect(clientsApi.createClient).not.toHaveBeenCalled();
  });

  it('[CLI-E12] the error of the api is shown, or the default one', async () => {
    vi.mocked(clientsApi.createClient).mockRejectedValue({});
    renderDialog('new');
    await userEvent.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'Acme');
    await userEvent.click(screen.getByRole('button', { name: 'Crear actor' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Hubo un error al crear el actor'));
  });

  it('[CLI-07] «Editar actor» loads the name and the description and saves with «Guardar cambios»', async () => {
    vi.mocked(clientsApi.getClientById).mockResolvedValue({
      id: 4,
      name: 'EXO',
      description: 'desc',
      projects: [{ status: 'activo' } as never],
    });
    vi.mocked(clientsApi.updateClient).mockResolvedValue({ id: 4, name: 'EXO 2' });
    const { onClose } = renderDialog(4);

    const name = await screen.findByRole('textbox', { name: /^Nombre/ });
    expect(name).toHaveValue('EXO');
    expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveValue('desc');
    expect(screen.getByText('EXO · 1 proyecto activo')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.getByRole('alert')).toHaveTextContent('No hay cambios para guardar');
    expect(clientsApi.updateClient).not.toHaveBeenCalled();

    await userEvent.type(name, ' 2');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(clientsApi.updateClient).toHaveBeenCalledWith(4, { name: 'EXO 2', description: 'desc' });
    expect(toast.success).toHaveBeenCalledWith('Actor actualizado con éxito');
  });

  it('[CLI-E13] when reading the actor fails the dialog stays in «Cargando...»', async () => {
    vi.mocked(clientsApi.getClientById).mockRejectedValue({ code: 'internal_error' });
    renderDialog(4);
    await waitFor(() => expect(clientsApi.getClientById).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getAllByText('Cargando...').length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox', { name: /^Nombre/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });
});
