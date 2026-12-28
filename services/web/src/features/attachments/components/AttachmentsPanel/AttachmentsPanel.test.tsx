import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttachmentsDropArea, AttachmentsPanel } from './AttachmentsPanel';
import type { AttachToEntity } from '../../hooks/useAttachToEntity';
import type { Attachment } from '../../types/attachment.types';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/requirements/5',
}));

let mockAttachments: Partial<Attachment>[] = [];
const mockUnlink = vi.fn();

vi.mock('../../hooks/useAttachments', () => ({
  useAttachments: () => ({ data: mockAttachments, isLoading: false, isError: false }),
}));
vi.mock('../../hooks/useDeleteAttachment', () => ({
  useDeleteAttachment: () => ({ mutate: mockUnlink, isPending: false }),
}));
vi.mock('../PreviewModal', () => ({
  getPreviewType: (mime: string) =>
    mime.startsWith('image/') ? 'image' : mime === 'application/pdf' ? 'pdf' : 'unsupported',
  PreviewModal: ({ attachment }: { attachment: Attachment }) => (
    <div role="dialog" aria-label={`Vista previa ${attachment.fileName}`} />
  ),
}));

function attacher(overrides: Partial<AttachToEntity> = {}): AttachToEntity {
  return {
    attach: vi.fn(),
    busy: false,
    currentFileName: '',
    progress: 0,
    messages: [],
    dismiss: vi.fn(),
    ...overrides,
  } as AttachToEntity;
}

const IMAGE = {
  id: 1,
  fileId: 11,
  fileName: 'captura.png',
  fileSize: 2048,
  mimeType: 'image/png',
  uploader: { name: 'Ana Pérez' },
  createdAt: '2026-07-01T12:00:00Z',
} as Partial<Attachment>;
const PDF = {
  id: 2,
  fileId: 12,
  fileName: 'propuesta.pdf',
  fileSize: 1048576,
  mimeType: 'application/pdf',
  uploader: { name: 'Juan Gómez' },
  createdAt: '2026-07-02T12:00:00Z',
} as Partial<Attachment>;

describe('AttachmentsPanel', () => {
  beforeEach(() => {
    mockAttachments = [IMAGE, PDF];
    mockUnlink.mockReset();
  });

  it('[ARC-34] shows a thumbnail per image and a row per file with its kind, name, size, uploader and date', () => {
    render(
      <AttachmentsPanel entityType="requirement" entityId={5} canUnlink attacher={attacher()} />
    );

    const panel = screen.getByRole('region', { name: 'Adjuntos' });
    expect(within(panel).getByRole('heading', { name: /Adjuntos/ })).toHaveTextContent('2');
    expect(within(panel).getByRole('button', { name: 'Ver captura.png' })).toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: 'Archivos adjuntos' })).getAllByRole(
      'listitem'
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('PDF');
    expect(rows[1]).toHaveTextContent('propuesta.pdf');
    expect(rows[1]).toHaveTextContent('1.0 MB');
    expect(rows[1]).toHaveTextContent('Juan Gómez');
    expect(rows[1]).toHaveTextContent('02/07/2026');
    expect(
      within(rows[1]).getByRole('button', { name: 'Descargar propuesta.pdf' })
    ).toBeInTheDocument();
  });

  it('[ARC-34] an image opens in the preview', () => {
    render(
      <AttachmentsPanel entityType="requirement" entityId={5} canUnlink attacher={attacher()} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ver captura.png' }));
    expect(screen.getByRole('dialog', { name: 'Vista previa captura.png' })).toBeInTheDocument();
  });

  it('[ARC-34] [ARC-25] who can unlink removes a file after confirming; who cannot has no «Quitar»', () => {
    const { unmount } = render(
      <AttachmentsPanel entityType="objective" entityId={7} canUnlink attacher={attacher()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Quitar propuesta.pdf' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar' }));
    expect(mockUnlink).toHaveBeenCalledWith(2);
    unmount();

    render(
      <AttachmentsPanel
        entityType="objective"
        entityId={7}
        canUnlink={false}
        attacher={attacher()}
      />
    );
    expect(screen.queryByRole('button', { name: /^Quitar / })).not.toBeInTheDocument();
  });

  it('[ARC-34] «Adjuntar» hands the chosen files to the upload and link of the detail', () => {
    const attach = vi.fn();
    render(
      <AttachmentsPanel
        entityType="requirement"
        entityId={5}
        canUnlink
        attacher={attacher({ attach })}
      />
    );

    const file = new File(['hola'], 'nota.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Elegir archivos para adjuntar'), {
      target: { files: [file] },
    });
    expect(attach).toHaveBeenCalledWith([file]);
    expect(screen.getByText(/Soltá archivos acá o/)).toBeInTheDocument();
  });

  it('without files it says so, and an upload in progress shows its progress', () => {
    mockAttachments = [];
    render(
      <AttachmentsPanel
        entityType="requirement"
        entityId={5}
        canUnlink
        attacher={attacher({ busy: true, currentFileName: 'nota.txt', progress: 40 })}
      />
    );
    expect(screen.getByText('Sin archivos adjuntos.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Subiendo nota.txt... 40%');
  });
});

describe('AttachmentsDropArea', () => {
  it('[ARC-34] dragging files over the detail covers it with a notice; dropping them attaches them', () => {
    const attach = vi.fn();
    render(
      <AttachmentsDropArea attacher={attacher({ attach })}>
        <h1>Detalle</h1>
      </AttachmentsDropArea>
    );
    const area = screen.getByTestId('attachments-drop-area');
    const file = new File(['x'], 'plano.png', { type: 'image/png' });
    const dataTransfer = { types: ['Files'], files: [file] };

    fireEvent.dragEnter(area, { dataTransfer });
    expect(screen.getByRole('status')).toHaveTextContent('Soltá los archivos para adjuntarlos');

    fireEvent.drop(area, { dataTransfer });
    expect(attach).toHaveBeenCalledWith([file]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('dragging something that is not a file does nothing', () => {
    render(
      <AttachmentsDropArea attacher={attacher()}>
        <h1>Detalle</h1>
      </AttachmentsDropArea>
    );
    fireEvent.dragEnter(screen.getByTestId('attachments-drop-area'), {
      dataTransfer: { types: ['text/plain'], files: [] },
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
