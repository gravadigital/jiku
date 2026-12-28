'use client';

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { uploadDocAttachment } from '../services/docsClientApi';
import { attachmentErrorMessage } from '../utils/docsErrors';
import { withModuleInvalidation } from '../utils/moduleInvalidation';
import type { UploadedDocAttachment } from '../types/docs.types';

/** «Tamaño máximo de un adjunto de documento subido desde el gestor» (parameters.md, #792). */
export const MAX_DOC_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const TOO_LARGE_MESSAGE = 'El archivo supera 10 MB';

export interface UploadProblem {
  readonly fileName: string;
  readonly message: string;
}

/**
 * Uploads the files a person chose or dropped on a document, one after another (DOC-25, DOC-26):
 * a file over 10 MB is not uploaded and says so (DOC-E28), and the others are. Each confirmed
 * upload is handed to `onUploaded` (the editor inserts its markdown) and refreshes the document, so
 * the «Adjuntos» panel lists it.
 */
export function useDocAttachmentUploads(documentId: string) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState<string | null>(null);
  const [problems, setProblems] = useState<UploadProblem[]>([]);

  const upload = useCallback(
    async (files: readonly File[], onUploaded?: (attachment: UploadedDocAttachment) => void) => {
      const found: UploadProblem[] = [];
      setProblems([]);
      for (const file of files) {
        if (file.size > MAX_DOC_ATTACHMENT_BYTES) {
          found.push({ fileName: file.name, message: TOO_LARGE_MESSAGE });
          continue;
        }
        setUploading(file.name);
        try {
          const attachment = await withModuleInvalidation(queryClient, () =>
            uploadDocAttachment(documentId, file)
          );
          onUploaded?.(attachment);
        } catch (error) {
          found.push({ fileName: file.name, message: attachmentErrorMessage(error) });
        }
      }
      setUploading(null);
      setProblems(found);
      void queryClient.invalidateQueries({ queryKey: ['docs-document', documentId] });
    },
    [documentId, queryClient]
  );

  return { upload, uploading, problems, clearProblems: () => setProblems([]) };
}
