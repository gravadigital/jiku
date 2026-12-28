import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'react-toastify';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import * as clientsApi from '../../services/clientsApi';
import * as projectsApi from '../../services/projectsApi';
import { ProjectForm } from './ProjectForm';

vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/projects/new',
}));
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('../../services/clientsApi', () => ({ getClients: vi.fn() }));
vi.mock('../../services/projectsApi', () => ({
  getProjectById: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
}));

const project = {
  id: 7,
  name: 'Videoconferencia',
  code: 'EXO_VC',
  description: 'Sistema de videollamadas',
  initDate: '2023-09-09T00:00:00.000Z',
  endDate: '',
  status: 'activo',
  type: 'comercial',
  priority: 0,
  client: { id: 2, name: 'EXO' },
  creator: { name: 'Ana Admin' },
  keyValuePairs: {
    documentacion: 'https://docs.example.com',
    mattermost_group_name: 'exo-team',
    board_de_tareas: '',
    diseño: '',
    entorno: 'producción',
  },
};

function renderForm(props: React.ComponentProps<typeof ProjectForm>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectForm {...props} />
    </QueryClientProvider>
  );
}

async function choose(label: string, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: new RegExp(`^${label}`) }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

describe('ProjectForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(clientsApi.getClients).mockResolvedValue([
      { id: 1, name: 'Acme' },
      { id: 2, name: 'EXO' },
    ]);
  });

  it('[PRY-06] shows the sections «Datos del proyecto», «Enlaces» and «Propiedades personalizadas», with Estado «En análisis»', async () => {
    renderForm({ mode: 'create' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo proyecto' })).toBeInTheDocument();
    for (const section of ['Datos del proyecto', 'Enlaces', 'Propiedades personalizadas']) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeInTheDocument();
    }
    expect(screen.getByRole('combobox', { name: /^Estado/ })).toHaveTextContent('En análisis');
    expect(screen.getByRole('textbox', { name: 'Mattermost group name' })).toBeInTheDocument();
    expect(screen.getByText('Sin propiedades personalizadas.')).toBeInTheDocument();
  });

  it('[134-AC-01] the URL fields of «Enlaces» lead with the link icon; the Mattermost group does not', async () => {
    renderForm({ mode: 'create' });
    for (const name of ['Documentación', 'Board de tareas', 'Diseño']) {
      const field = await screen.findByRole('textbox', { name });
      expect(field.parentElement?.querySelector('svg')).not.toBeNull();
    }
    const group = screen.getByRole('textbox', { name: 'Mattermost group name' });
    expect(group.parentElement?.querySelector('svg')).toBeNull();
  });

  it('[PRY-06] creates the project with every field and opens its detail', async () => {
    vi.mocked(projectsApi.createProject).mockResolvedValue({ ...project, id: 33 } as never);
    renderForm({ mode: 'create' });

    await userEvent.type(await screen.findByRole('textbox', { name: /^Nombre/ }), 'Portal');
    await userEvent.type(screen.getByRole('textbox', { name: /^Código/ }), 'POR');
    await userEvent.type(screen.getByRole('textbox', { name: /^Descripción/ }), 'Un portal');
    await choose('Tipo', 'Interno');
    await choose('Cliente', 'Acme');
    fireEvent.change(screen.getByLabelText(/^Fecha de inicio/), { target: { value: '2026-03-02' } });
    await userEvent.type(screen.getByRole('textbox', { name: 'Mattermost group name' }), 'portal-team');
    await userEvent.type(screen.getByRole('textbox', { name: 'Clave nueva' }), 'entorno');
    await userEvent.type(screen.getByRole('textbox', { name: 'Valor nuevo' }), 'qa');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar propiedad' }));
    await userEvent.click(screen.getByRole('button', { name: 'Crear proyecto' }));

    await waitFor(() => expect(projectsApi.createProject).toHaveBeenCalled());
    const payload = vi.mocked(projectsApi.createProject).mock.calls[0][0];
    expect(payload).toMatchObject({
      name: 'Portal',
      code: 'POR',
      description: 'Un portal',
      type: 'interno',
      status: 'analisis',
      clientId: 1,
      keyValuePairs: {
        documentacion: null,
        mattermost_group_name: 'portal-team',
        board_de_tareas: null,
        diseño: null,
        entorno: 'qa',
      },
    });
    expect(payload.initDate).toBe('2026-03-02');
    expect(payload).not.toHaveProperty('endDate');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/projects/33'));
    expect(toast.success).toHaveBeenCalledWith('Proyecto creado con éxito');
  });

  it('[PRY-06] without the required fields it says so and does not create', async () => {
    renderForm({ mode: 'create' });
    await userEvent.click(await screen.findByRole('button', { name: 'Crear proyecto' }));
    expect(toast.error).toHaveBeenCalledWith('Hay campos obligatorios sin completar');
    expect(projectsApi.createProject).not.toHaveBeenCalled();
  });

  it('[PRY-06] «Cancelar» goes back to «Proyectos» without saving', async () => {
    renderForm({ mode: 'create' });
    expect(await screen.findByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/projects');
  });

  it('[CLI-14] arrives with the client of the actor chosen', async () => {
    renderForm({ mode: 'create', initialClientId: 2 });
    expect(await screen.findByRole('combobox', { name: /^Cliente/ })).toHaveTextContent('EXO');
  });

  it('[PRY-11] «Editar» shows the project with «Estado», sends every field and goes back to the detail', async () => {
    vi.mocked(projectsApi.getProjectById).mockResolvedValue(project as never);
    vi.mocked(projectsApi.updateProject).mockResolvedValue(project as never);
    renderForm({ mode: 'edit', projectId: 7 });

    expect(await screen.findByRole('textbox', { name: /^Nombre/ })).toHaveValue('Videoconferencia');
    expect(screen.getByRole('heading', { level: 1, name: 'Editar proyecto' })).toBeInTheDocument();
    const subtitle = screen.getByText('Los campos con * son obligatorios').parentElement;
    expect(subtitle).toHaveTextContent('Videoconferencia·Los campos con * son obligatorios');
    expect(screen.getByRole('combobox', { name: /^Estado/ })).toHaveTextContent('Activo');
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/projects/7');
    expect(screen.getByRole('textbox', { name: 'Valor de entorno' })).toHaveValue('producción');

    await choose('Estado', 'Finalizado');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(projectsApi.updateProject).toHaveBeenCalled());
    const [id, payload] = vi.mocked(projectsApi.updateProject).mock.calls[0];
    expect(id).toBe(7);
    expect(payload).toMatchObject({
      name: 'Videoconferencia',
      code: 'EXO_VC',
      description: 'Sistema de videollamadas',
      status: 'finalizado',
      type: 'comercial',
      clientId: 2,
      keyValuePairs: {
        documentacion: 'https://docs.example.com',
        mattermost_group_name: 'exo-team',
        board_de_tareas: null,
        diseño: null,
        entorno: 'producción',
      },
    });
    expect(payload).not.toHaveProperty('endDate');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/projects/7'));
    expect(toast.success).toHaveBeenCalledWith('Proyecto editado con éxito');
  });

  describe.each(['America/Los_Angeles', 'Asia/Tokyo'])('with the browser in %s', (zone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', zone);
      vi.mocked(projectsApi.updateProject).mockResolvedValue(project as never);
      vi.mocked(projectsApi.getProjectById).mockResolvedValue({
        ...project,
        initDate: '2026-03-02T00:00:00.000Z',
        endDate: '2026-05-31T00:00:00.000Z',
      } as never);
    });
    afterEach(() => vi.unstubAllEnvs());

    it('[798-AC-02] saving without touching the dates sends the days the project had', async () => {
      renderForm({ mode: 'edit', projectId: 7 });
      expect(await screen.findByLabelText(/^Fecha de inicio/)).toHaveValue('2026-03-02');
      expect(screen.getByLabelText(/^Fecha de cierre estimada/)).toHaveValue('2026-05-31');

      await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(projectsApi.updateProject).toHaveBeenCalled());
      expect(vi.mocked(projectsApi.updateProject).mock.calls[0][1]).toMatchObject({
        initDate: '2026-03-02',
        endDate: '2026-05-31',
      });
    });

    it('[PRY-20] [PRY-12] sends the day chosen, and no estimated close when it is emptied', async () => {
      renderForm({ mode: 'edit', projectId: 7 });
      fireEvent.change(await screen.findByLabelText(/^Fecha de inicio/), { target: { value: '2026-04-01' } });
      fireEvent.change(screen.getByLabelText(/^Fecha de cierre estimada/), { target: { value: '' } });

      await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(projectsApi.updateProject).toHaveBeenCalled());
      const payload = vi.mocked(projectsApi.updateProject).mock.calls[0][1];
      expect(payload.initDate).toBe('2026-04-01');
      expect(payload).not.toHaveProperty('endDate');
    });
  });

  it('[PRY-11] a custom property can be removed before saving', async () => {
    vi.mocked(projectsApi.getProjectById).mockResolvedValue(project as never);
    renderForm({ mode: 'edit', projectId: 7 });
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar entorno' }));
    expect(screen.queryByRole('textbox', { name: 'Valor de entorno' })).not.toBeInTheDocument();
    expect(projectsApi.updateProject).not.toHaveBeenCalled();
  });

  it('[PRY-11] the error of saving is told', async () => {
    vi.mocked(projectsApi.getProjectById).mockResolvedValue(project as never);
    vi.mocked(projectsApi.updateProject).mockRejectedValue({ code: 'invalid_fields' });
    renderForm({ mode: 'edit', projectId: 7 });
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Hubo un error al editar el proyecto'));
    expect(push).not.toHaveBeenCalled();
  });

  it('while the project is read the form waits in «Cargando...»', () => {
    vi.mocked(projectsApi.getProjectById).mockReturnValue(new Promise(() => undefined));
    renderForm({ mode: 'edit', projectId: 7 });
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(within(document.body).queryByRole('form')).toBeNull();
  });
});
