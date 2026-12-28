import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'react-toastify';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCurrentUser } from '@/hooks/use-current-user';
import { useSaveDocument } from '../../hooks/useSaveDocument';
import { useUploadDocAttachment } from '../../hooks/useUploadDocAttachment';
import { uploadDocAttachment } from '../../services/docsClientApi';
import { DocumentEditor } from './DocumentEditor';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/features/clients', () => ({
  useClients: () => ({
    data: [
      { id: 4, name: 'EXO' },
      { id: 2, name: 'ACME' },
    ],
  }),
}));
vi.mock('@/features/projects/hooks/useProjects', () => ({
  useProjects: () => ({
    data: [
      { id: 12, name: 'Videoconferencia', client: { id: 4, name: 'EXO' } },
      { id: 31, name: 'Portal', client: { id: 2, name: 'ACME' } },
    ],
  }),
}));
vi.mock('../../hooks/useTopicSuggestions', () => ({
  useTopicSuggestions: () => ({ data: undefined, isFetching: false }),
}));
vi.mock('../../hooks/useCanRestrictDocs', () => ({ useCanRestrictDocs: vi.fn(() => false) }));
vi.mock('../../hooks/useSaveDocument', () => ({ useSaveDocument: vi.fn() }));
vi.mock('../../hooks/useUploadDocAttachment', () => ({ useUploadDocAttachment: vi.fn() }));
vi.mock('../../services/docsClientApi', () => ({ uploadDocAttachment: vi.fn(), releaseLockKeepalive: vi.fn() }));
vi.mock('../../services/docsApi', () => ({ getDocument: vi.fn() }));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: vi.fn(() => ({ id: '7f3c2a10-0000-4000-8000-000000000001', name: 'Yo', zitadelId: 'sub-yo' })),
}));

const ID = '01J9Z3K8M2Q4R6T8V0W2Y4A6C8';
const LINK = 'https://jiku.example.com/docs/attachments/01J9Z3K8M2Q4R6T8V0W2Y4A6D1';

const DOC = {
  id: ID,
  title: 'Arquitectura',
  fileName: 'arquitectura.md',
  version: 6,
  content: '# Arquitectura\n\nTexto',
};

const mutate = vi.fn();
const upload = vi.fn();
const release = vi.fn();
const markBlocked = vi.fn();
const onDone = vi.fn();

const makeSession = (over: Record<string, unknown> = {}) =>
  ({
    phase: 'editing',
    sessionId: '01J9Z3K8M2Q4R6T8V0W2Y4A6E2',
    blockedBy: null,
    start: vi.fn(),
    release,
    markBlocked,
    clearBlocked: vi.fn(),
    ...over,
  }) as never;

const renderEditor = (session = makeSession()) => {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <DocumentEditor doc={DOC as never} session={session} onDone={onDone} />
    </QueryClientProvider>
  );
};

const failWith = (error: unknown) =>
  mutate.mockImplementation((_payload, options) => options.onError(error));
const textbox = () => screen.getByRole('textbox', { name: 'Markdown' });

describe('DocumentEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCurrentUser).mockReturnValue({
      id: '7f3c2a10-0000-4000-8000-000000000001',
      name: 'Yo',
      zitadelId: 'sub-yo',
    });
    vi.mocked(useSaveDocument).mockReturnValue({ mutate, isPending: false } as never);
    vi.mocked(useUploadDocAttachment).mockReturnValue({
      mutate: upload,
      isPending: false,
      isError: false,
      error: null,
    } as never);
    release.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('TS-73: el editor, la vista previa, adjuntos, mensaje y acciones; foco en el editor', () => {
    renderEditor();
    expect(
      screen.getByText(
        // Requirement 134: «Estás editando.» in bold, then the rest, as the design's notice.
        (_, el) =>
          el?.tagName === 'P' &&
          el.querySelector('b')?.textContent === 'Estás editando.' &&
          el.textContent ===
            'Estás editando.Nadie más puede guardar este documento hasta que guardes o canceles.'
      )
    ).toBeInTheDocument();
    expect(textbox()).toHaveValue('# Arquitectura\n\nTexto');
    expect(textbox()).toHaveFocus();
    expect(screen.getByRole('heading', { level: 2, name: 'Vista previa' })).toBeInTheDocument();
    expect(screen.getByText(/Arrastrá archivos al editor/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje de la versión (opcional)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar/ })).toBeInTheDocument();
  });

  it('TS-20: el editor muestra el cuerpo y la vista previa no tiene frontmatter', () => {
    const content =
      '---\ntitle: Arquitectura\njiku:\n  projects: [12]\n---\n# Contexto\n\nTexto.\n';
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <DocumentEditor
          doc={{ ...DOC, content } as never}
          session={makeSession()}
          onDone={onDone}
        />
      </QueryClientProvider>
    );
    expect(screen.getByRole('heading', { name: 'Contexto' })).toBeInTheDocument();
    const preview = screen.getByRole('heading', { name: 'Vista previa' })
      .parentElement as HTMLElement;
    expect(preview).not.toHaveTextContent('jiku:');
    expect(preview).not.toHaveTextContent('title: Arquitectura');
    expect(textbox()).toHaveValue('# Contexto\n\nTexto.\n');
  });

  it('TS-76: la vista previa se actualiza con debounce de 300 ms', () => {
    vi.useFakeTimers();
    renderEditor();
    fireEvent.change(textbox(), { target: { value: '# Arquitectura\n\nTexto\n\n## Nuevo' } });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByRole('heading', { name: 'Nuevo' })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('heading', { name: 'Nuevo' })).toBeInTheDocument();
  });

  it('TS-77: guarda con la base, libera, avisa y vuelve a la lectura', async () => {
    mutate.mockImplementation((_payload, options) => options.onSuccess({ id: ID, version: 7 }));
    renderEditor();
    fireEvent.change(textbox(), { target: { value: '# Arquitectura v7' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Mensaje de la versión (opcional)' }), {
      target: { value: 'agrego pasos' },
    });
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(mutate.mock.calls[0][0]).toEqual({
      baseVersion: 6,
      content: '# Arquitectura v7',
      sessionId: '01J9Z3K8M2Q4R6T8V0W2Y4A6E2',
      message: 'agrego pasos',
    });
    expect(release).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Guardaste la versión 7. Quedó protegida.');
    expect(onDone).toHaveBeenCalled();
  });

  it('TS-79: con aviso de secreto usa toast.warning', async () => {
    mutate.mockImplementation((_payload, options) =>
      options.onSuccess({ id: ID, version: 7, warnings: ['possible_secret_detected'] })
    );
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(toast.warning).toHaveBeenCalledWith(
      'Guardaste la versión 7. Revisalo: parece contener una clave o un token.'
    );
    expect(onDone).toHaveBeenCalled();
  });

  it('TS-78: la base no cambia aunque el query del documento se actualice', async () => {
    mutate.mockImplementation((_p, options) => options.onSuccess({ id: ID, version: 7 }));
    const client = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <DocumentEditor doc={DOC as never} session={makeSession()} onDone={onDone} />
      </QueryClientProvider>
    );
    rerender(
      <QueryClientProvider client={client}>
        <DocumentEditor
          doc={{ ...DOC, version: 8, content: 'otro' } as never}
          session={makeSession()}
          onDone={onDone}
        />
      </QueryClientProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(mutate.mock.calls[0][0].baseVersion).toBe(6);
    expect(textbox()).toHaveValue('# Arquitectura\n\nTexto');
  });

  it('TS-83: document_locked al guardar conserva el texto y marca el bloqueo', async () => {
    const details = { holder: 'sub-ana', via: 'human', expiresAt: '2026-10-24T14:40:00.000Z' };
    failWith({ code: 'document_locked', message: 'x', status: 409, details });
    renderEditor();
    fireEvent.change(textbox(), { target: { value: 'mi texto' } });
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(markBlocked).toHaveBeenCalledWith(details);
    expect(textbox()).toHaveValue('mi texto');
  });

  describe('reserva propia (S-101)', () => {
    const blockedBy = {
      holder: 'sub-yo',
      holderName: 'Yo',
      via: 'human' as const,
      expiresAt: '2026-10-26T15:45:00.000Z',
    };
    it('TS-25: reconoce la reserva propia de otra pestaña por sub', () => {
      renderEditor(makeSession({ phase: 'lost', blockedBy }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Lo estás editando en otra pestaña o ventana.'
      );
    });
    it('TS-26: sin zitadelId no la reconoce', () => {
      vi.mocked(useCurrentUser).mockReturnValue({ id: 'sub-yo', name: 'Yo', zitadelId: null });
      renderEditor(makeSession({ phase: 'lost', blockedBy }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Yo lo está editando hasta las 15:45. Podés leerlo mientras tanto.'
      );
      expect(screen.queryByText(/Lo estás editando/)).toBeNull();
    });
  });

  it('muestra el bloqueo cuando la sesión lo trae (P-14)', () => {
    renderEditor(
      makeSession({
        phase: 'lost',
        blockedBy: {
          holder: 'sub-ana',
          holderName: 'Ana Gómez',
          via: 'human',
          expiresAt: '2026-10-24T14:40:00.000Z',
        },
      })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ana Gómez lo está editando hasta las 14:40. Podés leerlo mientras tanto.'
    );
    expect(screen.queryByText(/Se perdió la reserva/)).toBeNull();
    expect(screen.getByRole('button', { name: /Guardar/ })).toBeEnabled();
    expect(textbox()).toBeInTheDocument();
  });

  it.each([
    [
      { code: 'frontmatter_invalid', message: 'falta cerrar ---' },
      'Las propiedades no son válidas: falta cerrar ---.',
    ],
    [
      { code: 'invalid_relation', message: 'projects: 999' },
      'Uno de los vínculos no existe: projects: 999.',
    ],
    [
      { code: 'content_too_large', message: 'El contenido supera los 256 KiB' },
      'El documento supera los 256 KiB que se pueden guardar desde acá.',
    ],
  ])('TS-84: error de validación %j', async (error, text) => {
    failWith({ ...error, status: 400 });
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(textbox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar/ })).toBeEnabled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    { code: 'gateway_timeout', status: 504 },
    { code: 'internal_error', status: 500 },
    { code: 'module_unavailable', status: 503 },
  ])('TS-85: error de sistema %j', async (error) => {
    failWith({ ...error, message: 'x' });
    renderEditor();
    fireEvent.change(textbox(), { target: { value: 'mi texto' } });
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(toast.error).toHaveBeenCalledWith(
      'No se pudo guardar. Tu texto sigue en el editor; intentá de nuevo.'
    );
    expect(textbox()).toHaveValue('mi texto');
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('TS-86: permission_denied pasa a solo lectura', async () => {
    failWith({ code: 'permission_denied', message: 'x', status: 403 });
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(toast.error).toHaveBeenCalledWith('No tenés permiso para editar este documento.');
    expect(textbox()).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Guardar/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('TS-87: reserva perdida', () => {
    renderEditor(makeSession({ phase: 'lost' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Se perdió la reserva de edición. Tu texto sigue acá; si nadie más lo tomó, vas a poder guardar igual.'
    );
    expect(screen.queryByText(/Lo estás editando/)).toBeNull();
    expect(textbox()).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vista previa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar/ })).toBeEnabled();
  });

  it('TS-88: cancelar sin cambios libera y vuelve sin diálogo', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(release).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalled();
  });

  it('TS-89: cancelar con cambios pide confirmar con O-02', async () => {
    renderEditor();
    fireEvent.change(textbox(), { target: { value: 'cambié algo' } });
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    const dialog = screen.getByRole('dialog', { name: 'Descartar cambios' });
    expect(dialog).toHaveTextContent(
      'Vas a perder lo que escribiste desde la última vez que guardaste.'
    );
    expect(screen.getByRole('button', { name: 'Seguir editando' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(release).not.toHaveBeenCalled();
    expect(textbox()).toHaveValue('cambié algo');

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(release).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalled();
  });

  it('TS-90: beforeunload solo con cambios sin guardar', () => {
    renderEditor();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(textbox(), { target: { value: 'cambié algo' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('suppressNotices oculta los avisos del editor', () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <DocumentEditor
          doc={DOC as never}
          session={makeSession({ phase: 'lost' })}
          suppressNotices
          onDone={onDone}
        />
      </QueryClientProvider>
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  describe('adjuntos (TS-93, TS-94)', () => {
    const choose = (...files: File[]) =>
      fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, {
        target: { files },
      });

    it('TS-93: inserta la imagen en la posición del cursor', async () => {
      vi.mocked(uploadDocAttachment).mockResolvedValue({ id: 'D1', fileName: 'diagrama.png', mimeType: 'image/png', link: LINK });
      renderEditor();
      fireEvent.change(textbox(), { target: { value: 'Hola mundo' } });
      (textbox() as HTMLTextAreaElement).setSelectionRange(4, 4);
      fireEvent.select(textbox());
      choose(new File(['x'], 'diagrama.png', { type: 'image/png' }));
      await waitFor(() => expect(textbox()).toHaveValue(`Hola![diagrama.png](${LINK}) mundo`));
    });

    it('TS-94: sin posición previa inserta al final un archivo que no es imagen', async () => {
      vi.mocked(uploadDocAttachment).mockResolvedValue({ id: 'D1', fileName: 'export.csv', mimeType: 'text/csv', link: LINK });
      renderEditor();
      choose(new File(['a,b'], 'export.csv', { type: 'text/csv' }));
      await waitFor(() =>
        expect((textbox() as HTMLTextAreaElement).value.endsWith(`[export.csv](${LINK})`)).toBe(true)
      );
      expect((textbox() as HTMLTextAreaElement).value.startsWith('# Arquitectura')).toBe(true);
    });

    it('[DOC-25] «Adjuntar» opens the file input of the editor, which takes several files', () => {
      renderEditor();
      const input = document.querySelector('input[type=file]') as HTMLInputElement;
      expect(input).toHaveAttribute('multiple');
      expect(screen.getByText('Adjuntar').closest('label')).toHaveAttribute('for', input.id);
    });

    it('[DOC-25] [DOC-E28] a file over 10 MB is not uploaded and says so; the others are inserted', async () => {
      vi.mocked(uploadDocAttachment).mockResolvedValue({ id: 'D2', fileName: 'nota.txt', mimeType: 'text/plain', link: LINK });
      renderEditor();
      const big = new File(['x'], 'video.mp4', { type: 'video/mp4' });
      Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
      choose(big, new File(['hola'], 'nota.txt', { type: 'text/plain' }));
      expect(await screen.findByText('El archivo supera 10 MB (video.mp4)')).toBeInTheDocument();
      expect(uploadDocAttachment).toHaveBeenCalledTimes(1);
      expect(vi.mocked(uploadDocAttachment).mock.calls[0]![1].name).toBe('nota.txt');
      expect((textbox() as HTMLTextAreaElement).value).toContain(`[nota.txt](${LINK})`);
    });
  });

  describe('barra de formato y ⌘S (DOC-25)', () => {
    it('[DOC-25] each button applies its markdown to the selection', async () => {
      renderEditor();
      fireEvent.change(textbox(), { target: { value: 'hola mundo' } });
      const area = textbox() as HTMLTextAreaElement;
      for (const [label, expected] of [
        ['Negrita', 'hola **mundo**'],
        ['Itálica', 'hola _mundo_'],
        ['Código', 'hola `mundo`'],
        ['Enlace', 'hola [mundo](https://)'],
        ['Título', '## hola mundo'],
        ['Lista', '- hola mundo'],
        ['Lista numerada', '1. hola mundo'],
      ] as const) {
        fireEvent.change(area, { target: { value: 'hola mundo' } });
        area.setSelectionRange(5, 10);
        await userEvent.click(screen.getByRole('button', { name: label }));
        expect(area).toHaveValue(expected);
      }
    });

    it('[DOC-25] with no selection it inserts at the cursor', async () => {
      renderEditor();
      const area = textbox() as HTMLTextAreaElement;
      fireEvent.change(area, { target: { value: 'ab' } });
      area.setSelectionRange(1, 1);
      await userEvent.click(screen.getByRole('button', { name: 'Negrita' }));
      expect(area).toHaveValue('a**texto en negrita**b');
    });

    it('[DOC-25] Ctrl+S and ⌘S save as «Guardar» does', async () => {
      mutate.mockReset();
      renderEditor();
      fireEvent.change(textbox(), { target: { value: 'nuevo' } });
      fireEvent.keyDown(textbox(), { key: 's', ctrlKey: true });
      expect(mutate).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(document.body, { key: 'S', metaKey: true });
      expect(mutate).toHaveBeenCalledTimes(2);
      expect(mutate.mock.calls[0]![0].content).toContain('nuevo');
    });

    it('[DOC-25] counts lines and characters', () => {
      renderEditor();
      fireEvent.change(textbox(), { target: { value: 'uno\ndos' } });
      expect(screen.getByText('2 líneas · 7 caracteres')).toBeInTheDocument();
    });
  });
});
