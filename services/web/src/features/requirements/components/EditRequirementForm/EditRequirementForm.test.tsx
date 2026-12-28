import { readFileSync } from 'fs';
import path from 'path';
import React, { forwardRef, useImperativeHandle } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import * as usePersonsModule from '@/features/auth/hooks/usePersons';
import * as useRequirementTagSuggestionsModule from '../../hooks/useRequirementTagSuggestions';
import * as useUpdateRequirementModule from '../../hooks/useUpdateRequirement';
import { RequirementUpdateError } from '../../utils/requirementUpdateError';
import { EditRequirementForm } from './EditRequirementForm';
import type { Requirement } from '../../types/requirement.types';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({
  auth: () => Promise.resolve(null),
}));

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: null })),
}));

vi.mock('../../hooks/useUpdateRequirement');
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: vi.fn(() => ({ data: [] })),
}));
vi.mock('@/features/attachments/services/attachmentsApi', () => ({
  deleteAttachment: vi.fn(),
  listAttachments: vi.fn(() => Promise.resolve([])),
  getAttachmentById: vi.fn(),
  requestUploadTicket: vi.fn(),
}));
vi.mock('@/features/auth/hooks/usePersons');
vi.mock('../../hooks/useRequirementTagSuggestions');

vi.mock('../RequirementRichTextEditor', () => ({
  RequirementRichTextEditor: forwardRef(function MockEditor(
    props: {
      ariaLabel?: string;
      onChange?: (v: string) => void;
      onRemoveAttachment?: (id: number) => void;
    },
    ref: React.Ref<unknown>
  ) {
    useImperativeHandle(ref, () => ({
      getValue: () => '',
      clear: () => props.onChange?.(''),
      insertAttachment: () => true,
      removeAttachment: () => {},
      focus: () => {},
      openFilePicker: () => {},
    }));
    return (
      <textarea aria-label={props.ariaLabel} onChange={(e) => props.onChange?.(e.target.value)} />
    );
  }),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// S-057: `Select` del DS reemplazó a `react-select` (TS-22 del guardia). No tiene búsqueda por
// escritura (decisión 4 del Story Plan): se abre con click, nunca con focus+ArrowDown, y las
// opciones se eligen por click directo sobre el role="option".
async function selectDsOption(labelMatcher: RegExp, optionText: string) {
  const select = screen.getByLabelText(labelMatcher);
  fireEvent.click(select);
  fireEvent.click(await screen.findByRole('option', { name: optionText }));
}

// El control `multiple` de `Select` NO cierra el menú al elegir una opción (a diferencia de
// `single`), así que sucesivas elecciones no necesitan reabrirlo con otro click.
async function selectMultipleOption(labelMatcher: RegExp, optionText: string, isFirst = false) {
  const select = screen.getByLabelText(labelMatcher);
  if (isFirst) fireEvent.click(select);
  fireEvent.click(await screen.findByRole('option', { name: optionText }));
}

const mockMutate = vi.fn();

const mockRequirement: Requirement = {
  id: 42,
  title: 'Requisito de prueba',
  description: 'Descripción inicial',
  type: 'mejora',
  priority: 'alta',
  state: 'analisis',
  visibilityLevel: 'public',
  estimatedFinishDate: '2026-09-01',
  projectId: 1,
  project: { id: 1, name: 'Proyecto Alpha' },
  responsiblePeople: [],
  createdBy: 'usuario@test.com',
  creator: { id: 'u1', name: 'Usuario Test', email: 'usuario@test.com' },
  tags: [{ key: 'env', value: 'prod' }],
  createdAt: '2026-01-15T10:00:00Z',
  updatedAt: '2026-06-01T12:00:00Z',
  scope: null,
  technicalSolution: null,
  acceptanceCriteria: null,
};

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

describe('EditRequirementForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useAttachments).mockReturnValue({ data: [] } as never);

    vi.mocked(useUpdateRequirementModule.useUpdateRequirement).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
    } as any);

    vi.mocked(usePersonsModule.usePersons).mockReturnValue({
      data: [],
      isLoading: false,
    } as any);

    vi.mocked(useRequirementTagSuggestionsModule.useRequirementTagSuggestions).mockReturnValue({
      data: [],
      isLoading: false,
    } as any);
  });

  // TS-08: labels tienen font-weight 400 — el componente renderiza labels accesibles con las clases correctas
  it('TS-08: labels del formulario de edición están presentes como elementos label', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    // CA-2: labels con font-weight: 400 en SCSS. Verificamos que los labels se renderizan correctamente.
    expect(screen.getByText(/^título/i).tagName.toLowerCase()).toBe('label');
    expect(screen.getByText(/^proyecto/i).tagName.toLowerCase()).toBe('label');
    expect(screen.getByText(/^tipo/i).tagName.toLowerCase()).toBe('label');
  });

  // TS-05: campos se precargan con los valores del requisito
  it('TS-05: precarga título, tipo y prioridad del requisito', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    expect(screen.getByLabelText(/^título/i)).toHaveValue('Requisito de prueba');
    expect(screen.getByText('Mejora')).toBeInTheDocument();
    expect(screen.getByText('Alta')).toBeInTheDocument();
  });

  // TS-06: campo Proyecto es read-only
  // S-057: migra a `Input variant="locked"`, cuya convención del DS es `readOnly` (deja el
  // valor seleccionable/copiable, sin sacarlo del tab order) en vez de `disabled`.
  it('TS-06: el campo Proyecto es de solo lectura (Input variant="locked")', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    const proyectoInput = screen.getByLabelText(/proyecto/i);
    expect(proyectoInput).toHaveAttribute('readonly');
  });

  // TS-07: submit llama a useUpdateRequirement con el payload correcto
  it('TS-07: submit válido invoca updateRequirement con reqid y payload correctos', async () => {
    mockMutate.mockImplementation((_params: any, options: any) => {
      options?.onSuccess?.();
    });
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.change(screen.getByLabelText(/^título/i), {
      target: { value: 'Título actualizado' },
    });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          reqid: 42,
          payload: expect.objectContaining({
            title: 'Título actualizado',
            type: 'mejora',
          }),
        }),
        expect.any(Object)
      );
    });
  });

  // TS-07 continuación: redirige a /requirements/[reqid] en éxito
  it('redirige a /requirements/42 tras guardar exitoso', async () => {
    mockMutate.mockImplementation((_params: any, options: any) => {
      options?.onSuccess?.();
    });
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/requirements/42');
    });
  });

  // TS-09: validación título requerido
  // S-057: Título migró a `Input` del DS, que no muestra un texto de error propio en este
  // formulario — la validación sigue bloqueando el submit, que es lo que importa.
  it('TS-09: título vacío no llama a updateRequirement', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    fireEvent.change(screen.getByLabelText(/^título/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).not.toHaveBeenCalled();
    });
  });

  // S-088 (CA-3, TS-5): Título de solo espacios no pasa validación en edición
  it('TS-5: Título con solo espacios en blanco no llama a updateRequirement', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    fireEvent.change(screen.getByLabelText(/^título/i), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).not.toHaveBeenCalled();
    });
  });

  // S-088 (CA-3, TS-13): Título con espacios circundantes y contenido real sigue siendo válido en edición
  it('TS-13: Título con espacios al inicio/fin y contenido real en el medio sigue siendo válido', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    fireEvent.change(screen.getByLabelText(/^título/i), { target: { value: '  Nuevo título  ' } });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ title: '  Nuevo título  ' }),
        }),
        expect.anything()
      );
    });
  });

  // S-088 (CA-6, TS-10): Tipo ya no es obligatorio — "Sin tipo" es un valor real y válido
  it('TS-10: guardar con "Sin tipo" seleccionado envía type: null y llama a updateRequirement', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    await selectDsOption(/^tipo/i, 'Sin tipo');

    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ type: null }) }),
        expect.anything()
      );
    });
  });

  // S-088 (CA-7, TS-11): el Select Tipo precarga "Sin tipo" cuando requirement.type es null
  it('TS-11: precarga "Sin tipo" cuando requirement.type es null', () => {
    render(<EditRequirementForm requirement={{ ...mockRequirement, type: null }} />, {
      wrapper: createWrapper(),
    });

    expect(screen.getByText('Sin tipo')).toBeInTheDocument();
  });

  // S-088 (CA-6, no-regresión): seleccionar un tipo real sigue funcionando igual
  it('guardar con un tipo real seleccionado envía ese valor sin cambios', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ type: 'mejora' }) }),
        expect.anything()
      );
    });
  });

  // Requirement 134: «Cancelar» of the form footer goes back to the detail.
  it('«Cancelar» goes back to /requirements/42', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute(
      'href',
      '/requirements/42'
    );
  });

  it('shows the header of requisitos-editar: «Editar requisito», the id, the creation and the stage', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    expect(screen.getByRole('heading', { level: 1, name: 'Editar requisito' })).toBeInTheDocument();
    expect(screen.getByText('#42')).toBeInTheDocument();
    expect(screen.getByText(/Etapa actual: /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
    expect(screen.getByText('Obligatorio', { exact: false })).toHaveTextContent('* Obligatorio');
  });

  // etiqueta existente se muestra precargada
  it('muestra las etiquetas existentes del requisito', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    expect(screen.getByRole('button', { name: 'Eliminar tag env:prod' })).toBeInTheDocument();
  });

  // TS-15/TS-17 (AC-11): multi-select de responsables
  describe('Responsables — multi-select (AC-11)', () => {
    const requirementWithResponsables: Requirement = {
      ...mockRequirement,
      responsiblePeople: [
        { id: 1, firstName: 'Ana', lastName: 'Pérez', isLeader: true },
        { id: 2, firstName: 'Juan', lastName: 'Gómez', isLeader: null },
      ],
    };

    beforeEach(() => {
      vi.mocked(usePersonsModule.usePersons).mockReturnValue({
        data: [
          { id: 1, firstName: 'Ana', lastName: 'Pérez' },
          { id: 2, firstName: 'Juan', lastName: 'Gómez' },
          { id: 3, firstName: 'Rita', lastName: 'Díaz' },
        ],
        isLoading: false,
      } as any);
    });

    it('se inicializa con todos los responsables existentes, no solo el líder', () => {
      render(<EditRequirementForm requirement={requirementWithResponsables} />, {
        wrapper: createWrapper(),
      });

      expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
      expect(screen.getByText('Juan Gómez')).toBeInTheDocument();
    });

    // Corrige bug reportado: el líder no siempre viene primero en responsiblePeople[] (la API
    // no garantiza ese orden en el array), y la precarga del Select debe mostrarlo primero de
    // todos modos, igual que ya hace RequirementList/RequirementDetail.
    it('precarga al líder primero en el multi-select aunque venga después en responsiblePeople[]', async () => {
      const requirementLeaderNotFirst: Requirement = {
        ...mockRequirement,
        responsiblePeople: [
          { id: 2, firstName: 'Juan', lastName: 'Gómez', isLeader: null },
          { id: 1, firstName: 'Ana', lastName: 'Pérez', isLeader: true },
        ],
      };
      mockMutate.mockImplementation((_params: any, options: any) => {
        options?.onSuccess?.();
      });
      render(<EditRequirementForm requirement={requirementLeaderNotFirst} />, {
        wrapper: createWrapper(),
      });

      fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({ responsiblePersonIds: [1, 2] }),
          }),
          expect.any(Object)
        );
      });
    });

    it('TS-15: cambiar la selección de responsables y guardar envía responsiblePersonIds actualizado', async () => {
      mockMutate.mockImplementation((_params: any, options: any) => {
        options?.onSuccess?.();
      });
      render(<EditRequirementForm requirement={requirementWithResponsables} />, {
        wrapper: createWrapper(),
      });

      await selectMultipleOption(/^responsable/i, 'Rita Díaz', true);

      fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith(
          expect.objectContaining({
            reqid: 42,
            payload: expect.objectContaining({ responsiblePersonIds: [1, 2, 3] }),
          }),
          expect.any(Object)
        );
      });
    });

    // TS-16 (AC-11, Tarea 8): invalid_responsible_person muestra el mensaje del backend
    it('TS-16: invalid_responsible_person muestra toast de error y no navega', async () => {
      const { toast } = await import('react-toastify');
      mockMutate.mockImplementation((_params: any, options: any) => {
        options?.onError?.({ code: 'invalid_responsible_person', message: 'Responsable inválido' });
      });
      render(<EditRequirementForm requirement={requirementWithResponsables} />, {
        wrapper: createWrapper(),
      });

      fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Responsable inválido');
      });
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('TS-17: guardar sin tocar responsables igual incluye responsiblePersonIds con la lista actual', async () => {
      mockMutate.mockImplementation((_params: any, options: any) => {
        options?.onSuccess?.();
      });
      render(<EditRequirementForm requirement={requirementWithResponsables} />, {
        wrapper: createWrapper(),
      });

      fireEvent.change(screen.getByLabelText(/^título/i), { target: { value: 'Otro título' } });
      fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith(
          expect.objectContaining({
            reqid: 42,
            payload: expect.objectContaining({ responsiblePersonIds: [1, 2] }),
          }),
          expect.any(Object)
        );
      });
    });
  });

  it('[REQ-40] saving as Cancelado with open tasks asks, and «Cerrar tareas y continuar» saves with closeOpenTasks', async () => {
    mockMutate
      .mockImplementationOnce((_params: any, options: any) => {
        options?.onError?.(
          new RequirementUpdateError('Tareas abiertas', 'requirement_has_open_tasks', 2)
        );
      })
      .mockImplementationOnce((_params: any, options: any) => {
        options?.onSuccess?.();
      });
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByLabelText(/^estado/i));
    fireEvent.click(screen.getByRole('option', { name: 'Cancelado' }));
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Cancelar el requisito' });
    expect(dialog).toHaveTextContent('El requisito tiene 2 tareas abiertas.');
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar tareas y continuar' }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/requirements/42'));
    expect(mockMutate).toHaveBeenCalledTimes(2);
    expect(mockMutate.mock.calls[1][0].payload).toEqual(
      expect.objectContaining({ state: 'cancelado', closeOpenTasks: true })
    );
  });

  it('[REQ-40] «Cancelar» in the dialog does not save', async () => {
    mockMutate.mockImplementationOnce((_params: any, options: any) => {
      options?.onError?.(
        new RequirementUpdateError('Tareas abiertas', 'requirement_has_open_tasks', 1)
      );
    });
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByLabelText(/^estado/i));
    fireEvent.click(screen.getByRole('option', { name: 'Resuelto' }));
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Resolver el requisito' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('TS-13: Select Estado muestra las 7 opciones, todas seleccionables (S-065/TS-13)', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    const estadoSelect = screen.getByLabelText(/^estado/i);
    fireEvent.click(estadoSelect);

    const expectedLabels = [
      'Análisis',
      'Planificación',
      'En cola',
      'Desarrollo',
      'Revisión',
      'Resuelto',
      'Cancelado',
    ];
    expectedLabels.forEach((label) => {
      const option = screen.getByRole('option', { name: label });
      expect(option).not.toHaveAttribute('aria-disabled', 'true');
    });
  });

  it('TS-14b: no incluye campos Alcance, Solución técnica ni Criterios de aceptación (S-065/TS-14b)', () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    expect(screen.queryByLabelText('Alcance')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Solución técnica')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Criterios de aceptación')).not.toBeInTheDocument();
  });

  it('REQ-012: para type=incidencia, el Select Estado sigue ofreciendo "En cola" (7 opciones, sin recorte por tipo)', () => {
    render(<EditRequirementForm requirement={{ ...mockRequirement, type: 'incidencia' }} />, {
      wrapper: createWrapper(),
    });

    const estadoSelect = screen.getByLabelText(/^estado/i);
    fireEvent.click(estadoSelect);

    [
      'Análisis',
      'Planificación',
      'En cola',
      'Desarrollo',
      'Revisión',
      'Resuelto',
      'Cancelado',
    ].forEach((label) => {
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    });
  });

  it('REQ-012: cambiar Tipo a incidencia con state=en_cola ya cargado no lo limpia, y sigue ofreciéndolo', async () => {
    render(
      <EditRequirementForm
        requirement={{ ...mockRequirement, type: 'funcionalidad', state: 'en_cola' }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.getByText('En cola')).toBeInTheDocument();

    await selectDsOption(/^tipo/i, 'Incidencia');

    // El valor seleccionado del Select Estado sigue siendo "En cola", sin forzarse ni limpiarse.
    expect(screen.getByText('En cola')).toBeInTheDocument();

    // Desde REQ-012, "En cola" sigue apareciendo como opción del listado también para incidencia.
    const estadoSelect = screen.getByLabelText(/^estado/i);
    fireEvent.click(estadoSelect);

    expect(screen.getByRole('option', { name: 'En cola' })).toBeInTheDocument();
  });

  // `fileIds` conserva la semántica de conjunto COMPLETO que tenía
  // `attachmentIds`: son todos los archivos que deben quedar vinculados tras
  // este guardado, y el backend deduce el diff.
  it('TS-19 (CA-5): guardar sin tocar la descripción envía fileIds vacío, sin attachmentIds', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ fileIds: [] }) }),
        expect.anything()
      );
    });
    const { payload } = mockMutate.mock.calls[0][0] as { payload: Record<string, unknown> };
    expect(payload).not.toHaveProperty('attachmentIds');
    expect(payload).not.toHaveProperty('attachmentScope');
  });

  it('TS-19 (CA-5): un archivo recién subido viaja por su fileId, no por el id del vínculo', async () => {
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.change(screen.getByLabelText(/^contexto/i), {
      target: { value: 'Descripción con ![file:1234]' },
    });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ fileIds: [1234] }) }),
        expect.anything()
      );
    });
  });

  it('[REQ-32] every file already linked stays in fileIds, also the ones the text does not reference', async () => {
    vi.mocked(useAttachments).mockReturnValue({
      data: [
        { id: 5, fileId: 500 },
        { id: 9, fileId: 900 },
      ],
    } as never);
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.change(screen.getByLabelText(/^contexto/i), {
      target: { value: 'Viejo ![attach:5] y nuevo ![file:1234]' },
    });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ fileIds: [500, 900, 1234] }),
        }),
        expect.anything()
      );
    });
    // El id del vínculo (5) NO se manda como si fuera un fileId.
    const { payload } = mockMutate.mock.calls[0][0] as { payload: { fileIds: number[] } };
    expect(payload.fileIds).not.toContain(5);
  });

  it('[REQ-32] taking a file out of the text does not unlink it: only the «Adjuntos» panel does', async () => {
    vi.mocked(useAttachments).mockReturnValue({
      data: [{ id: 5, fileId: 500 }],
    } as never);
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.change(screen.getByLabelText(/^contexto/i), {
      target: { value: 'Descripción sin el adjunto' },
    });
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ fileIds: [500] }) }),
        expect.anything()
      );
    });
  });

  it('[REQ-32] before the linked files load, «Guardar cambios» is blocked and sends no set without them', async () => {
    vi.mocked(useAttachments).mockReturnValue({ data: undefined, isLoading: true } as never);
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    const save = screen.getByRole('button', { name: /guardar/i });
    expect(save).toBeDisabled();
    fireEvent.click(save);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('[REQ-32] if the linked files cannot be read, it says so and does not save', async () => {
    vi.mocked(useAttachments).mockReturnValue({ data: undefined, isError: true } as never);
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los archivos adjuntos: recargá la página para guardar'
    );
    expect(screen.getByRole('button', { name: /guardar/i })).toBeDisabled();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  // TS-28 (CA-8): descartar la edición descarta la VINCULACIÓN, no el archivo
  it('TS-28 (CA-8): «Cancelar» does not clean up files nor ask for confirmation', async () => {
    const { deleteAttachment } = await import('@/features/attachments/services/attachmentsApi');
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.change(screen.getByLabelText(/^contexto/i), {
      target: { value: 'Con dos archivos ![file:1] y ![file:2]' },
    });

    const cancel = screen.getByRole('link', { name: 'Cancelar' });
    expect(cancel).toHaveAttribute('href', `/requirements/${mockRequirement.id}`);
    fireEvent.click(cancel);

    expect(deleteAttachment).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // TS-24/TS-25 (CA-9): titularidad como permisos, sin rama por rol
  it('TS-24/TS-25 (CA-9): un file_not_owned se muestra como permisos, igual para cualquier rol', async () => {
    const { toast } = await import('react-toastify');
    mockMutate.mockImplementation((_vars: unknown, options: { onError?: (e: unknown) => void }) => {
      options?.onError?.({ code: 'file_not_owned', status: 403, message: 'File not owned' });
    });
    render(<EditRequirementForm requirement={mockRequirement} />, { wrapper: createWrapper() });

    fireEvent.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'No podés adjuntar un archivo que subió otra persona'
      );
    });
    expect(toast.error).not.toHaveBeenCalledWith('File not owned');
    expect(mockPush).not.toHaveBeenCalled();
  });

  // Requirement 134: the form is a centered column of 880px with two columns of fields that stack
  // on a phone (requisitos-editar.html).
  describe('layout of requisitos-editar', () => {
    const scssContent = readFileSync(
      path.resolve(__dirname, '../RequirementFormLayout/RequirementFormLayout.module.scss'),
      'utf8'
    );

    it('the form card is at most 880px wide and centered', () => {
      expect(scssContent).toMatch(/max-width:\s*880px/);
      expect(scssContent).toMatch(/margin:\s*0 auto/);
    });

    it('the two columns of fields stack on a phone', () => {
      expect(scssContent.replace(/\s+/g, ' ')).toMatch(
        /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*@include mobile \{ grid-template-columns: minmax\(0, 1fr\);/
      );
    });
  });
});
