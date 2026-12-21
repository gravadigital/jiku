'use client';

import React, { useId, useState } from 'react';
import { cn } from '@/shared/utils/cn';
import { useUploadDocAttachment } from '../../hooks/useUploadDocAttachment';
import { attachmentMarkdown } from '../../utils/attachmentMarkdown';
import { attachmentErrorMessage } from '../../utils/docsErrors';
import styles from './DocumentAttachZone.module.scss';

/** The same client-side limit the shared `Dropzone` applied (P-16); core enforces its own policy. */
const MAX_SIZE = 10 * 1024 * 1024;
const CAPTION = 'Arrastrá archivos al editor para adjuntarlos';

interface DocumentAttachZoneProps {
  readonly documentId: string;
  /** Recibe el enlace markdown del adjunto ya confirmado, para insertarlo en el texto. */
  readonly onUploaded: (markdown: string) => void;
  /** The area that also receives the dropped files: the markdown editor of the pane. */
  readonly children?: React.ReactNode;
  /** Drawn at the right of the foot line (the lines and characters of the editor). */
  readonly trailing?: React.ReactNode;
}

// Zona de adjuntos del editor (requirement 134, `documento-editar`): soltar un archivo sobre el
// editor o hacer click en la línea del pie lo adjunta, de a un archivo por vez. El pie es una sola
// línea de texto; el nombre del archivo que sube va en una línea `aria-live`. No dice el tamaño
// máximo: la política de tamaño y tipo se configura en core.
export function DocumentAttachZone({
  documentId,
  onUploaded,
  children,
  trailing,
}: DocumentAttachZoneProps) {
  const inputId = useId();
  const upload = useUploadDocAttachment(documentId);
  const [fileName, setFileName] = useState('');
  const [rejection, setRejection] = useState<string | undefined>(undefined);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (files: FileList | null | undefined) => {
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX_SIZE) {
      setRejection('El archivo supera 10 MB');
      return;
    }
    setRejection(undefined);
    setFileName(file.name);
    upload.mutate(file, {
      onSuccess: (result) => onUploaded(attachmentMarkdown(result)),
    });
  };

  const hasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    setDragOver(false);
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    event.preventDefault();
    handleFiles(files);
  };

  const error = upload.isError ? attachmentErrorMessage(upload.error) : rejection;

  return (
    <div
      className={cn(styles.zone, { [styles.dragover]: dragOver })}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {children}
      <div className={styles.foot}>
        <label htmlFor={inputId} className={styles.caption}>
          {CAPTION}
        </label>
        <input
          id={inputId}
          type="file"
          className={styles.input}
          onChange={(event) => {
            handleFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <p className={styles.status} aria-live="polite">
          {upload.isPending ? `Subiendo ${fileName}…` : ''}
        </p>
        {trailing}
      </div>
      {error && (
        <p className={styles.error} aria-live="assertive">
          {error}
        </p>
      )}
    </div>
  );
}
