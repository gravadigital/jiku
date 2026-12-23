import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DocumentAttachZone } from './DocumentAttachZone';

const choose = (files: File[]) =>
  fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, {
    target: { files },
  });

const zone = (over: Partial<React.ComponentProps<typeof DocumentAttachZone>> = {}) => (
  <DocumentAttachZone onFiles={vi.fn()} uploading={null} problems={[]} inputId="att" {...over}>
    <textarea aria-label="Markdown" />
  </DocumentAttachZone>
);

describe('DocumentAttachZone', () => {
  it('[DOC-25] takes several files at once, chosen or dropped', () => {
    const onFiles = vi.fn();
    render(zone({ onFiles }));
    expect(document.querySelector('input[type=file]')).toHaveAttribute('multiple');
    const a = new File(['a'], 'a.png', { type: 'image/png' });
    const b = new File(['b'], 'b.txt', { type: 'text/plain' });
    choose([a, b]);
    expect(onFiles).toHaveBeenCalledWith([a, b]);

    fireEvent.drop(screen.getByLabelText('Markdown'), { dataTransfer: { files: [b], types: ['Files'] } });
    expect(onFiles).toHaveBeenLastCalledWith([b]);
  });

  it('[DOC-25] the foot says the maximum size and the name of the file being uploaded', () => {
    render(zone({ uploading: 'diagrama.png' }));
    expect(screen.getByText('Arrastrá archivos al editor para adjuntarlos · máx. 10 MB')).toBeInTheDocument();
    expect(screen.getByText('Subiendo diagrama.png…')).toBeInTheDocument();
  });

  it('[DOC-E28] lists each file that was not attached', () => {
    render(zone({ problems: [{ fileName: 'video.mp4', message: 'El archivo supera 10 MB' }] }));
    expect(screen.getByText('El archivo supera 10 MB (video.mp4)')).toBeInTheDocument();
  });
});
