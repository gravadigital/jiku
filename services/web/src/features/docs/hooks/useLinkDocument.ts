'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateRelations } from '../services/docsApi';
import { codeOf, PERMISSION_DENIED_MESSAGE } from '../utils/docsErrors';
import { unwrap } from '../utils/docsResult';
import { withModuleInvalidation } from '../utils/moduleInvalidation';
import type { DocsRelationsResult } from '../types/docs.types';

/** What «Vincular» relates the document to: the record whose detail shows the card (DOC-28). */
export interface LinkTarget {
  readonly kind: 'clients' | 'projects' | 'requirements' | 'tasks';
  readonly id: number;
}

export interface LinkChoice {
  readonly documentId: string;
  readonly version: number;
}

export const LINK_FAILED_MESSAGE = 'No se pudo vincular el documento. Intentá de nuevo.';

/** DOC-E30: «{persona} está editando este documento. Probá de nuevo cuando termine.» */
export const lockedLinkMessage = (holderName: unknown): string => {
  const who = typeof holderName === 'string' && holderName.trim() ? holderName : 'Otra persona';
  return `${who} está editando este documento. Probá de nuevo cuando termine.`;
};

/** The text the card shows when the document was not linked (DOC-E30). */
export function linkErrorMessage(error: unknown): string {
  switch (codeOf(error)) {
    case 'document_locked':
      return lockedLinkMessage((error as { details?: { holderName?: unknown } }).details?.holderName);
    case 'permission_denied':
      return PERMISSION_DENIED_MESSAGE;
    default:
      return LINK_FAILED_MESSAGE;
  }
}

const currentVersionOf = (error: unknown): number | null => {
  const value = (error as { details?: { currentVersion?: unknown } } | null)?.details?.currentVersion;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
};

/**
 * «Vincular» of the «Documentos» card (DOC-28): relates the chosen document to the card's record
 * without opening the editor. When the document changed since it was found, it links on the
 * current version (DOC-E30), once; a lock or a refusal leaves it unlinked and the card says why.
 */
export function useLinkDocument(target: LinkTarget) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: ({ documentId, version }: LinkChoice): Promise<DocsRelationsResult> =>
      withModuleInvalidation(queryClient, async () => {
        const add = { [target.kind]: [target.id] };
        try {
          return unwrap(await updateRelations(documentId, { baseVersion: version, add }));
        } catch (error) {
          const current = codeOf(error) === 'version_conflict' ? currentVersionOf(error) : null;
          if (current === null) throw error;
          return unwrap(await updateRelations(documentId, { baseVersion: current, add }));
        }
      }),
    retry: 0,
    onMutate: () => setNotice(null),
    onError: (error) => setNotice(linkErrorMessage(error)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['docs', 'documents'] });
      void queryClient.invalidateQueries({ queryKey: ['docs', 'search'] });
    },
  });

  return {
    link: (choice: LinkChoice) => mutation.mutate(choice),
    pending: mutation.isPending,
    notice,
    clearNotice: () => setNotice(null),
  };
}
