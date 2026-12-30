'use client';

import React, { useState } from 'react';
import { cn } from '@/shared/utils/cn';
import styles from './DocumentAttachZone.module.scss';
import type { UploadProblem } from '../../hooks/useDocAttachmentUploads';

const CAPTION = 'Arrastrá archivos al editor para adjuntarlos · máx. 10 MB';

interface DocumentAttachZoneProps {
  /** The files dropped on the area (or chosen from the foot): the editor uploads them. */
  readonly onFiles: (files: File[]) => void;
  /** The name of the file being uploaded, if one is. */
  readonly uploading: string | null;
  /** The files that were not attached, each with why (DOC-E28). */
  readonly problems: readonly UploadProblem[];
  /** The file input of the area: «Adjuntar» of the pane's head opens it too. */
  readonly inputId: string;
  /** The area that also receives the dropped files: the markdown editor of the pane. */
  readonly children?: React.ReactNode;
  /** Drawn at the right of the foot line (the lines and characters of the editor). */
  readonly trailing?: React.ReactNode;
}

export const filesOf = (list: FileList | null | undefined): File[] => Array.from(list ?? []);

/** The text of a file that was not attached: «El archivo supera 10 MB (video.mp4)». */
export const problemText = ({ fileName, message }: UploadProblem): string =>
  `${message} (${fileName})`;

// The editor's attachment area (DOC-25, `documento-editar`): files dropped on the editor or chosen
// with «Adjuntar» are uploaded one after another; the foot is one line with the maximum size and
// the name of the file being uploaded in an `aria-live` line.
export function DocumentAttachZone({
  onFiles,
  uploading,
  problems,
  inputId,
  children,
  trailing,
}: DocumentAttachZoneProps) {
  const [dragOver, setDragOver] = useState(false);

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
    const files = filesOf(event.dataTransfer?.files);
    if (files.length === 0) return;
    event.preventDefault();
    onFiles(files);
  };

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
          multiple
          className={styles.input}
          onChange={(event) => {
            onFiles(filesOf(event.target.files));
            event.target.value = '';
          }}
        />
        <p className={styles.status} aria-live="polite">
          {uploading ? `Subiendo ${uploading}…` : ''}
        </p>
        {trailing}
      </div>
      {problems.length > 0 && (
        <ul className={styles.error} aria-live="assertive" aria-label="Archivos sin adjuntar">
          {problems.map((problem) => (
            <li key={`${problem.fileName}-${problem.message}`}>{problemText(problem)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
