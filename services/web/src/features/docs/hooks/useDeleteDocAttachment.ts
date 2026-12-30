'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteAttachment } from '../services/docsAttachmentsApi';
import { unwrap } from '../utils/docsResult';
import { withModuleInvalidation } from '../utils/moduleInvalidation';

/**
 * «Quitar» of an attachment in the reading (DOC-26). The document is read again whether it worked
 * or not: an attachment that no longer exists leaves the list (DOC-E29).
 */
export const useDeleteDocAttachment = (documentId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attachmentId: string) =>
      withModuleInvalidation(queryClient, async () => unwrap(await deleteAttachment(attachmentId))),
    retry: 0,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['docs-document', documentId] });
    },
  });
};
