import React, { useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as rtlRender, screen, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { uploadFile } from '@/features/attachments/services/attachmentsClientApi';
import {
  RequirementRichTextEditor,
  type RequirementRichTextEditorHandle,
} from './RequirementRichTextEditor';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/features/attachments/services/attachmentsClientApi', () => ({
  uploadFile: vi.fn(),
  getPreviewUrl: (id: number) => `/api/attachments/${id}/preview`,
  getFilePreviewUrl: (id: number) => `/api/files/${id}/preview`,
  getDownloadUrl: (id: number) => `/api/attachments/${id}/download`,
}));
vi.mock('@/features/attachments/utils/fileValidation', () => ({
  validateFile: vi.fn(() => ({ valid: true })),
}));

interface HarnessProps {
  readonly onChange?: (v: string) => void;
  readonly onUploadError?: (e: string) => void;
  readonly onReady: (handle: RequirementRichTextEditorHandle) => void;
}

function Harness({ onChange, onUploadError, onReady }: HarnessProps) {
  const ref = useRef<RequirementRichTextEditorHandle>(null);
  const setRef = (h: RequirementRichTextEditorHandle | null) => {
    (ref as React.MutableRefObject<RequirementRichTextEditorHandle | null>).current = h;
    if (h) onReady(h);
  };
  return (
    <RequirementRichTextEditor
      ref={setRef}
      ariaLabel="Contexto"
      placeholder="Describe el requisito..."
      onChange={onChange}
      onUploadError={onUploadError}
    />
  );
}

/**
 * El editor renderiza `AttachmentPlaceholder` para todo adjunto que no sea imagen, y ese
 * componente resuelve su metadata con `useAttachmentMeta` — un `useQuery`. Sin provider el hook
 * lanza, y como lo hace durante el render de React el error queda fuera del `it`: Vitest lo
 * reporta como unhandled y los `expect` del caso pasan sin que el placeholder haya renderizado.
 * Por eso el provider va en TODOS los render, no solo en los que lo necesitan hoy.
 */
function render(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function renderEditor(
  opts: {
    onChange?: (v: string) => void;
    onUploadError?: (e: string) => void;
  } = {}
): { handle: RequirementRichTextEditorHandle } {
  let captured: RequirementRichTextEditorHandle | null = null;
  render(
    <Harness
      {...opts}
      onReady={(h) => {
        captured = h;
      }}
    />
  );
  if (!captured) throw new Error('Editor handle not captured');
  return { handle: captured };
}

describe('RequirementRichTextEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza el área de texto con placeholder', () => {
    renderEditor();
    expect(screen.getByPlaceholderText('Describe el requisito...')).toBeInTheDocument();
  });

  it('getValue retorna string vacío inicialmente', () => {
    const { handle } = renderEditor();
    expect(handle.getValue()).toBe('');
  });

  it('clear limpia el valor', () => {
    const { handle } = renderEditor();
    act(() => {
      handle.clear();
    });
    expect(handle.getValue()).toBe('');
  });

  // S-057: el botón visible de la toolbar migró a `Button` del DS, cuyo nombre accesible es
  // el texto visible "Adjuntar" (no "Adjuntar archivo", que sigue siendo el aria-label del
  // <input type="file"> oculto — un elemento distinto, sin rol "button" para las queries de
  // Testing Library).
  it('renderiza el botón de adjuntar', () => {
    renderEditor();
    expect(screen.getByRole('button', { name: 'Adjuntar' })).toBeInTheDocument();
  });

  it('el botón de adjuntar es type=button', () => {
    renderEditor();
    const btn = screen.getByRole('button', { name: 'Adjuntar' });
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('[ARC-06] the file picker offers .md and not .svg', () => {
    renderEditor();
    const accepted = (
      document.querySelector('input[type="file"]') as HTMLInputElement
    ).accept.split(',');
    expect(accepted).toContain('.md');
    expect(accepted).not.toContain('.svg');
  });

  it('sube con uploadFile y emite un placeholder [file:N] con el fileId', async () => {
    vi.mocked(uploadFile).mockResolvedValue(1234);
    const onChange = vi.fn();
    render(<Harness onReady={() => {}} onChange={onChange} />);
    const file = new File(['contenido'], 'foto.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(uploadFile).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(uploadFile).mock.calls[0][0]).toBe(file);
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.stringContaining('![file:1234]'));
    });
    // No usa el espacio de ids de vinculos para un archivo sin vincular.
    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining('attach:1234'));
  });

  it('[ARC-33] [ARC-14] an image the browser gives no type is still inserted as an image, by its extension', async () => {
    vi.mocked(uploadFile).mockResolvedValue(4321);
    const onChange = vi.fn();
    render(<Harness onReady={() => {}} onChange={onChange} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(['contenido'], 'foto.png', { type: '' })] },
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.stringContaining('![file:4321]'));
    });
  });

  it('un archivo que no es imagen emite [file:N] sin el bang', async () => {
    vi.mocked(uploadFile).mockResolvedValue(99);
    const onChange = vi.fn();
    render(<Harness onReady={() => {}} onChange={onChange} />);
    const file = new File(['contenido'], 'informe.pdf', { type: 'application/pdf' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.stringContaining('[file:99]'));
    });
    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining('![file:99]'));
  });

  it('monta el adjunto no-imagen en el editor', async () => {
    vi.mocked(uploadFile).mockResolvedValue(99);
    // `AttachmentPlaceholder` resuelve la metadata con un HEAD via `useAttachmentMeta`, asi que
    // sin este mock la query queda pendiente para siempre y el placeholder no pasa del skeleton.
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="informe.pdf"',
          'Content-Length': '9',
        }),
      })
    ) as unknown as typeof fetch;
    render(<Harness onReady={() => {}} />);
    const file = new File(['contenido'], 'informe.pdf', { type: 'application/pdf' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });

    // Es lo que confirma que el placeholder monto de verdad: sin el provider este render
    // explotaba durante el render de React y el caso de arriba pasaba igual, en falso.
    expect(await screen.findByRole('button', { name: 'Eliminar' })).toBeInTheDocument();
  });

  it('avisa que hay una subida en curso y cuando termina', async () => {
    let resolveUpload: (id: number) => void = () => {};
    vi.mocked(uploadFile).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolveUpload = resolve;
        })
    );
    const onUploadingChange = vi.fn();
    render(<RequirementRichTextEditor onUploadingChange={onUploadingChange} />);
    const file = new File(['contenido'], 'foto.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onUploadingChange).toHaveBeenCalledWith(true);
    });

    await act(async () => {
      resolveUpload(7);
    });

    await waitFor(() => {
      expect(onUploadingChange).toHaveBeenLastCalledWith(false);
    });
  });

  it('reporta el progreso real del archivo en curso', async () => {
    vi.mocked(uploadFile).mockImplementation(async (_file, options) => {
      options?.onProgress?.(42);
      return 1;
    });
    const onUploadProgress = vi.fn();
    render(<RequirementRichTextEditor onUploadProgress={onUploadProgress} />);
    const file = new File(['contenido'], 'foto.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onUploadProgress).toHaveBeenCalledWith(42, 'foto.png');
    });
  });
});
