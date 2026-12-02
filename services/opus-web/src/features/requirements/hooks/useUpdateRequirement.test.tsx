import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { vi, type Mock } from 'vitest';
import { ListRequirementRow } from '../components/ListRequirementRow/ListRequirementRow';
import { requirementsApi } from '../services/requirementsApi';
import { showToast } from '@/shared/components/ui/Toast/Toast';
import type { Requirement } from '../types/requirement.types';

vi.mock('next-auth/react', () => ({ useSession: vi.fn() }));
vi.mock('../services/requirementsApi', () => ({
  requirementsApi: { updateRequirement: vi.fn() },
}));
vi.mock('@/shared/components/ui/Toast/Toast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  showToast: vi.fn(),
}));

const requirement: Requirement = {
  id: 7,
  title: 'Requisito con tareas',
  description: 'desc',
  type: 'funcionalidad',
  priority: 'media',
  state: 'revision',
  estimatedFinishDate: null,
  tags: [],
  projectId: 1,
  scheduledAt: null,
  inProgressAt: null,
  inReviewAt: null,
  finishedAt: null,
  resolutionComment: null,
  creator: { id: 'u1', name: 'Juan Pérez', email: 'juan@x.com' },
  createdAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
};

/** The api's 409 for open tasks, as axios rejects it. */
function openTasksRefusal(openTasks: number) {
  return {
    response: {
      status: 409,
      data: {
        code: 'requirement_has_open_tasks',
        message: 'El requisito tiene tareas abiertas',
        openTasks,
      },
    },
  };
}

function renderRow(onRowClick = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ListRequirementRow requirement={requirement} stateLabel="Revisión" onRowClick={onRowClick} />
    </QueryClientProvider>
  );
  return onRowClick;
}

function chooseState(label: string) {
  fireEvent.click(screen.getByRole('button', { name: /Revisión/ }));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('button', { name: label }));
}

describe('#357 portal state change with open tasks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useSession as Mock).mockReturnValue({ data: { user: { roles: ['user'] } } });
  });

  it('[POR-18] resolving with open tasks shows how many, and «Cerrar tareas y continuar» resends closing them', async () => {
    const update = requirementsApi.updateRequirement as Mock;
    update
      .mockRejectedValueOnce(openTasksRefusal(2))
      .mockResolvedValueOnce({ ...requirement, state: 'resuelto' });
    const onRowClick = renderRow();

    chooseState('Resuelto');

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Resolver el requisito');
    expect(dialog).toHaveTextContent('El requisito tiene 2 tareas abiertas.');
    expect(showToast).not.toHaveBeenCalledWith('Error al actualizar el estado');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar tareas y continuar' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenNthCalledWith(1, 7, { state: 'resuelto' });
    expect(update).toHaveBeenNthCalledWith(2, 7, { state: 'resuelto', closeOpenTasks: true });
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('Requisito actualizado correctamente', 'success')
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('[POR-18] «Cancelar» leaves the requirement as it was, without a second request', async () => {
    const update = requirementsApi.updateRequirement as Mock;
    update.mockRejectedValueOnce(openTasksRefusal(1));
    const onRowClick = renderRow();

    chooseState('Cancelado');

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Cancelar el requisito');
    expect(dialog).toHaveTextContent('El requisito tiene 1 tarea abierta. Si continuás, pasa a cancelada');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(update).toHaveBeenCalledTimes(1);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('[POR-18] another failure still shows «Error al actualizar el estado», without the dialog', async () => {
    (requirementsApi.updateRequirement as Mock).mockRejectedValueOnce({
      response: { status: 500, data: { code: 'internal_error', message: 'x' } },
    });
    renderRow();

    chooseState('Resuelto');

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Error al actualizar el estado'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
