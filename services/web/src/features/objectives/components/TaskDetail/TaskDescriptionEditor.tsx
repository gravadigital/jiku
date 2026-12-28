'use client';
import React from 'react';
import { useReferenceUpload } from '@/features/attachments/hooks/useReferenceUpload';
import { workKitStyles } from '@/features/requirements/components/WorkKit';
import { Button } from '@/shared/components/ui';
import styles from './TaskDetail.module.scss';

/**
 * The description of a task edited in place (TAR-33) with «Adjuntar» under it (TAR-35), as the
 * in-place edit of a requirement's context: the file is uploaded, its reference is added to the
 * text, and «Guardar» links the files the text still references (TAR-27, DEC-59).
 */
export function TaskDescriptionEditor({
  draft,
  setDraft,
  disabled = false,
  onUploadingChange,
}: {
  readonly draft: string;
  readonly setDraft: (value: string) => void;
  readonly disabled?: boolean;
  readonly onUploadingChange: (uploading: boolean) => void;
}) {
  const upload = useReferenceUpload({
    onReference: (reference) => setDraft(draft + reference),
    onUploadingChange,
  });
  return (
    <div className={styles.descriptionEditor}>
      <textarea
        className={workKitStyles.ta}
        aria-label="Descripción"
        rows={8}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <input {...upload.inputProps} />
      <div className={styles.descriptionToolbar}>
        {upload.error && (
          <span className={styles.descriptionError} role="alert">
            {upload.error}
          </span>
        )}
        <span className={styles.grow} />
        <Button
          variant="ghost"
          size="sm"
          iconName="attach"
          onClick={upload.pick}
          disabled={disabled || upload.uploading}
        >
          {upload.uploading ? 'Subiendo...' : 'Adjuntar'}
        </Button>
      </div>
    </div>
  );
}
