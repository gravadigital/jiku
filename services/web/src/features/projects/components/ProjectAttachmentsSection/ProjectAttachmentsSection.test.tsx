import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as attachmentsApi from '@/features/attachments/services/attachmentsApi';
import * as clientApi from '@/features/attachments/services/attachmentsClientApi';
import * as projectsApi from '@/features/projects/services/projectsApi';
import { ProjectAttachmentsSection } from './ProjectAttachmentsSection';

let canUpload = true;
vi.mock('@/features/projects/hooks/useCanUploadToProject', () => ({
  useCanUploadToProject: () => canUpload,
}));
vi.mock('@/features/attachments/services/attachmentsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/services/attachmentsApi')>()),
  listAttachments: vi.fn(),
}));
vi.mock('@/features/attachments/services/attachmentsClientApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/services/attachmentsClientApi')>()),
  uploadFile: vi.fn(),
}));
vi.mock('@/features/projects/services/projectsApi', () => ({ linkProjectAttachments: vi.fn() }));
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() })),
}));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: { user: { roles: ['user'], zitadelId: 'z1' } } })),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const renderSection = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectAttachmentsSection projectId={7} />
    </QueryClientProvider>
  );
};

const pdf = () => new File(['%PDF'], 'contrato.pdf', { type: 'application/pdf' });

describe('ProjectAttachmentsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canUpload = true;
    vi.mocked(attachmentsApi.listAttachments).mockResolvedValue([]);
    vi.mocked(clientApi.uploadFile).mockResolvedValue(55);
    vi.mocked(projectsApi.linkProjectAttachments).mockResolvedValue([]);
  });

  it('[ARC-15] shows «Archivos adjuntos» and, without files, where to drop them', async () => {
    renderSection();
    expect(screen.getByRole('heading', { name: 'Archivos adjuntos' })).toBeInTheDocument();
    expect(await screen.findByText('Sin archivos · arrastrá acá para subir')).toBeInTheDocument();
    expect(attachmentsApi.listAttachments).toHaveBeenCalledWith('project', 7);
  });

  it('[ARC-15] «Subir» uploads the file and links it to the project', async () => {
    renderSection();
    expect(screen.getByRole('button', { name: 'Subir' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Elegir archivos para subir al proyecto'), {
      target: { files: [pdf()] },
    });
    await waitFor(() => expect(projectsApi.linkProjectAttachments).toHaveBeenCalledWith(7, [55]));
    expect(clientApi.uploadFile).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(attachmentsApi.listAttachments).toHaveBeenCalledTimes(2));
  });

  it('[ARC-15] dropping files on the card uploads and links them', async () => {
    renderSection();
    const card = screen.getByTestId('project-attachments');
    const dataTransfer = { types: ['Files'], files: [pdf()] };
    fireEvent.dragEnter(card, { dataTransfer });
    expect(screen.getByText('Soltá los archivos para subirlos al proyecto')).toBeInTheDocument();
    fireEvent.drop(card, { dataTransfer });
    await waitFor(() => expect(projectsApi.linkProjectAttachments).toHaveBeenCalledWith(7, [55]));
  });

  it('[ARC-15] when linking fails it is told', async () => {
    vi.mocked(projectsApi.linkProjectAttachments).mockRejectedValue({ code: 'file_not_owned', status: 403 });
    renderSection();
    fireEvent.change(screen.getByLabelText('Elegir archivos para subir al proyecto'), {
      target: { files: [pdf()] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No podés adjuntar un archivo que subió otra persona'
    );
  });

  it('[ARC-15] without admin or user there is no «Subir» and dropping does nothing', async () => {
    canUpload = false;
    renderSection();
    expect(screen.queryByRole('button', { name: 'Subir' })).toBeNull();
    const card = screen.getByTestId('project-attachments');
    fireEvent.drop(card, { dataTransfer: { types: ['Files'], files: [pdf()] } });
    expect(clientApi.uploadFile).not.toHaveBeenCalled();
    expect(await screen.findByText('Sin archivos')).toBeInTheDocument();
  });
});
