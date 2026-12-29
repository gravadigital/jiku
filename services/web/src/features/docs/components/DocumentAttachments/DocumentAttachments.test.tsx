import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteAttachment } from '../../services/docsAttachmentsApi';
import { uploadDocAttachment } from '../../services/docsClientApi';
import { DocumentAttachments } from './DocumentAttachments';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../services/docsAttachmentsApi', () => ({ deleteAttachment: vi.fn() }));
vi.mock('../../services/docsClientApi', () => ({ uploadDocAttachment: vi.fn() }));

const DOC_ID = '01J9Z3K8M2Q4R6T8V0W2Y4A6C8';
const ATT = {
  id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E0',
  documentId: DOC_ID,
  fileName: 'diagrama.png',
  mimeType: 'image/png',
  sizeBytes: 1,
  link: 'x',
  uploadedBy: 'u',
  createdAt: '2026-10-02T10:00:00.000Z',
};
const CSV = {
  ...ATT,
  id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E1',
  fileName: 'export.csv',
  mimeType: 'text/csv',
};

const renderPanel = (props: Partial<React.ComponentProps<typeof DocumentAttachments>> = {}) => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <DocumentAttachments attachments={[ATT, CSV]} documentId={DOC_ID} content="" {...props} />
    </QueryClientProvider>
  );
  return { invalidate };
};

const fileInput = () => document.querySelector('input[type=file]') as HTMLInputElement;

describe('DocumentAttachments (TS-25)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('título con la cantidad y enlace al adjunto', () => {
    renderPanel();
    expect(screen.getByRole('heading', { name: 'Adjuntos 2' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'diagrama.png' })).toHaveAttribute(
      'href',
      '/docs/attachments/01J9Z3K8M2Q4R6T8V0W2Y4A6E0'
    );
  });

  it('vacío', () => {
    renderPanel({ attachments: [] });
    expect(screen.getByRole('heading', { name: 'Adjuntos' })).toBeInTheDocument();
    expect(screen.getByText('Sin adjuntos.')).toBeInTheDocument();
  });

  it('[DOC-26] an old version on screen only lists them: no «Adjuntar» nor «Quitar»', () => {
    renderPanel({ documentId: undefined });
    expect(screen.queryByText('Adjuntar')).toBeNull();
    expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Descargar export.csv' })).toBeInTheDocument();
  });
});

describe('DocumentAttachments in the reading (DOC-26)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('[DOC-26] each attachment offers «Descargar» and «Quitar»; images show as tiles', () => {
    renderPanel();
    expect(screen.getByRole('link', { name: 'Descargar diagrama.png' })).toHaveAttribute(
      'download',
      'diagrama.png'
    );
    expect(screen.getByRole('button', { name: 'Quitar export.csv' })).toBeInTheDocument();
    const tiles = screen.getByRole('list', { name: 'Imágenes adjuntas' });
    expect(within(tiles).getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByText(/Ruta de almacenamiento/)).toBeNull();
  });

  it('[DOC-26] «Adjuntar» and the drop area upload several files without the editor', async () => {
    vi.mocked(uploadDocAttachment).mockResolvedValue({
      id: 'N',
      fileName: 'a.txt',
      mimeType: 'text/plain',
      link: 'l',
    });
    const { invalidate } = renderPanel();
    expect(screen.getByText('Adjuntar').closest('label')).toHaveAttribute('for', fileInput().id);
    fireEvent.change(fileInput(), {
      target: { files: [new File(['a'], 'a.txt'), new File(['b'], 'b.txt')] },
    });
    await waitFor(() => expect(uploadDocAttachment).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['docs-document', DOC_ID] })
    );
    const zone = screen.getByText(/Soltá archivos acá/).closest('div') as HTMLElement;
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['c'], 'c.txt')], types: ['Files'] } });
    await waitFor(() => expect(uploadDocAttachment).toHaveBeenCalledTimes(3));
  });

  it('[DOC-E28] a file over 10 MB is not uploaded and says so; the others are', async () => {
    vi.mocked(uploadDocAttachment).mockResolvedValue({
      id: 'N',
      fileName: 'a.txt',
      mimeType: 'text/plain',
      link: 'l',
    });
    renderPanel();
    const big = new File(['x'], 'video.mp4');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(fileInput(), { target: { files: [big, new File(['a'], 'a.txt')] } });
    expect(await screen.findByText('El archivo supera 10 MB (video.mp4)')).toBeInTheDocument();
    expect(uploadDocAttachment).toHaveBeenCalledTimes(1);
    expect(vi.mocked(uploadDocAttachment).mock.calls[0]![1].name).toBe('a.txt');
  });

  it('[DOC-26] «Quitar» asks first and removes it on confirmation', async () => {
    vi.mocked(deleteAttachment).mockResolvedValue({ ok: true, data: { id: CSV.id } } as never);
    const { invalidate } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar export.csv' }));
    const dialog = screen.getByRole('dialog', { name: 'Quitar adjunto' });
    expect(dialog).toHaveTextContent('«export.csv» se quita del documento.');
    expect(dialog).not.toHaveTextContent('referencia');
    expect(deleteAttachment).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(deleteAttachment).toHaveBeenCalledWith(CSV.id));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['docs-document', DOC_ID] })
    );
  });

  it('[DOC-26] warns when the text of the document shows the attachment', async () => {
    renderPanel({
      content: `Mirá ![diagrama.png](http://localhost:3000/docs/attachments/${ATT.id})`,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Quitar diagrama.png' }));
    expect(screen.getByRole('dialog', { name: 'Quitar adjunto' })).toHaveTextContent(
      'El texto del documento lo muestra: esa referencia va a quedar rota.'
    );
  });

  it('[DOC-E29] a refusal of the module keeps it and says so', async () => {
    vi.mocked(deleteAttachment).mockResolvedValue({
      ok: false,
      error: { code: 'permission_denied', message: 'x', status: 403 },
    } as never);
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar export.csv' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar' })
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tenés permiso para quitar este adjunto.'
    );
    expect(screen.getByRole('link', { name: 'export.csv' })).toBeInTheDocument();
  });

  it('[DOC-E29] an attachment that no longer exists refreshes the list without a message', async () => {
    vi.mocked(deleteAttachment).mockResolvedValue({
      ok: false,
      error: { code: 'attachment_not_found', message: 'x', status: 404 },
    } as never);
    const { invalidate } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar export.csv' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar' })
    );
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['docs-document', DOC_ID] })
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('DocumentAttachments: who uploaded each one (DOC-29)', () => {
  beforeEach(() => vi.clearAllMocks());

  const caption = (fileName: string) =>
    screen.getByRole('link', { name: fileName }).nextElementSibling as HTMLElement;

  it('[DOC-29] each row shows «{size} · {person} · {date}»: «vos», the name, or «—»', () => {
    const mine = {
      ...CSV,
      id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E2',
      fileName: 'mio.csv',
      sizeBytes: 245760,
      uploadedBy: 'sub-me',
      uploadedByName: 'Yo Mismo',
    };
    const named = {
      ...CSV,
      id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E3',
      fileName: 'ajeno.csv',
      sizeBytes: 245760,
      uploadedBy: 'sub-ana',
      uploadedByName: 'Ana Admin',
    };
    const unresolved = {
      ...CSV,
      id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E4',
      fileName: 'sin-nombre.csv',
      uploadedBy: 'sub-gone',
      uploadedByName: null,
    };
    // A module older than the field: no `uploadedByName` at all.
    const older = {
      ...CSV,
      id: '01J9Z3K8M2Q4R6T8V0W2Y4A6E5',
      fileName: 'viejo.csv',
      uploadedBy: 'sub-ana',
    };
    renderPanel({ attachments: [mine, named, unresolved, older], currentUserSub: 'sub-me' });
    expect(caption('mio.csv')).toHaveTextContent(/^240 KB · vos · 02\/10\/2026$/);
    expect(caption('ajeno.csv')).toHaveTextContent(/^240 KB · Ana Admin · 02\/10\/2026$/);
    expect(caption('sin-nombre.csv')).toHaveTextContent(/ · — · 02\/10\/2026$/);
    expect(caption('viejo.csv')).toHaveTextContent(/ · — · 02\/10\/2026$/);
  });

  it('[DOC-29] without a known viewer, the uploader is never «vos»', () => {
    const named = { ...CSV, uploadedBy: 'sub-me', uploadedByName: 'Yo Mismo' };
    renderPanel({ attachments: [named], currentUserSub: null });
    expect(caption('export.csv')).toHaveTextContent(' · Yo Mismo · ');
  });
});
