'use client';
import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fileErrorMessage } from '../utils/fileErrorMessages';
import { validateFile } from '../utils/fileValidation';
import { useUploadAttachment } from './useUploadAttachment';
import type { EntityType } from '../types/attachment.types';

interface UseAttachToEntityOptions {
  readonly entityType: EntityType;
  readonly entityId: number;
  /**
   * Links the uploaded files to the entity: for a requirement or a task, the existing edit with
   * the complete file set (REQ-32, TAR-27). Rejects with the api error when it fails.
   */
  readonly link: (fileIds: number[]) => Promise<unknown>;
}

/**
 * «Adjuntar» and dropping files on a detail (ARC-34): uploads each file (one permit and one PUT
 * per file, as everywhere) and then links the uploaded ones to the entity in one edit. A file the
 * browser refuses (empty, ARC-27) or that fails to upload is told and the others go on.
 */
export function useAttachToEntity({ entityType, entityId, link }: UseAttachToEntityOptions) {
  const queryClient = useQueryClient();
  const uploaded = useRef<number[]>([]);
  const [linking, setLinking] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const finish = useCallback(async () => {
    const fileIds = uploaded.current;
    uploaded.current = [];
    if (fileIds.length === 0) return;
    setLinking(true);
    try {
      await link(fileIds);
    } catch (error) {
      setProblems((current) => [
        ...current,
        fileErrorMessage(error, 'No se pudieron adjuntar los archivos'),
      ]);
    } finally {
      setLinking(false);
      await queryClient.invalidateQueries({ queryKey: ['attachments', entityType, entityId] });
    }
  }, [link, queryClient, entityType, entityId]);

  const queue = useUploadAttachment({
    entityType,
    entityId,
    onFileUploaded: (fileId) => {
      uploaded.current.push(fileId);
    },
    onSettled: () => {
      void finish();
    },
  });

  const attach = useCallback(
    (files: readonly File[]) => {
      const refused: string[] = [];
      const accepted = files.filter((file) => {
        const check = validateFile(file);
        if (!check.valid) refused.push(check.error ?? `El archivo "${file.name}" no es válido`);
        return check.valid;
      });
      setProblems(refused);
      queue.clearErrors();
      if (accepted.length > 0) void queue.uploadFiles(accepted);
    },
    [queue]
  );

  const messages = [
    ...problems,
    ...queue.errors.map((error) => `${error.fileName}: ${error.message}`),
  ];

  return {
    attach,
    busy: queue.isUploading || linking,
    currentFileName: queue.currentFileName,
    progress: queue.progress,
    messages,
    dismiss: () => {
      setProblems([]);
      queue.clearErrors();
    },
  };
}

export type AttachToEntity = ReturnType<typeof useAttachToEntity>;
