'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadFile } from '../services/attachmentsClientApi';
import { fileErrorMessage } from '../utils/fileErrorMessages';
import { validateFile } from '../utils/fileValidation';
import { ACCEPTED_FILE_EXTENSIONS, resolveMimeType } from '../utils/resolveMimeType';

interface UseReferenceUploadOptions {
  /** Receives the reference to insert in the text: `[file:N]`, or `![file:N]` for an image. */
  readonly onReference: (reference: string) => void;
  /** Told when an upload starts and when it ends, and `false` when the editor goes away. */
  readonly onUploadingChange?: (uploading: boolean) => void;
}

/**
 * «Adjuntar» of a text editor that references its files (ARC-14, TAR-35): uploads the chosen file,
 * one at a time, with the usual permit and direct PUT (ARC-01 to ARC-05), and hands back its
 * reference. Nothing is linked here: the entity links the files its text references when it is
 * saved (DEC-52). The browser refuses only an empty file (ARC-27); the upload errors are the usual
 * ones (ARC-27, ARC-28), kept in `error` until the next file is chosen.
 */
export function useReferenceUpload({ onReference, onUploadingChange }: UseReferenceUploadOptions) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  // The latest callbacks: an upload ends after renders that changed the text around it.
  const latest = useRef({ onReference, onUploadingChange });
  useEffect(() => {
    latest.current = { onReference, onUploadingChange };
  });

  useEffect(() => {
    latest.current.onUploadingChange?.(uploading);
  }, [uploading]);
  // An editor closed mid-upload (a block removed, the in-place edit cancelled) blocks nothing.
  useEffect(() => () => latest.current.onUploadingChange?.(false), []);

  const pick = useCallback(() => inputRef.current?.click(), []);

  const onFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    const check = validateFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Archivo no válido');
      return;
    }
    setUploading(true);
    try {
      // Without a type from the browser, the one of the extension, as the permit got it (ARC-33).
      const isImage = resolveMimeType(file).startsWith('image/');
      const fileId = await uploadFile(file);
      latest.current.onReference(isImage ? `![file:${fileId}]` : `[file:${fileId}]`);
    } catch (failure) {
      setError(fileErrorMessage(failure, 'Hubo un error al subir el archivo'));
    } finally {
      setUploading(false);
    }
  }, []);

  return {
    /** Props of the hidden `<input type="file">` that «Adjuntar» opens. */
    inputProps: {
      ref: inputRef,
      type: 'file' as const,
      accept: ACCEPTED_FILE_EXTENSIONS,
      onChange: onFileChange,
      'aria-label': 'Adjuntar archivo',
      // `globals.scss` gives every `input` `display: block`, which beats the `hidden` attribute.
      style: { display: 'none' },
    },
    pick,
    uploading,
    error,
  };
}
