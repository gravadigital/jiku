import React from 'react';
import { Card } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { formatFileSize } from '@/shared/utils/format-file-size';
import { formatDay } from '../../utils/dates';
import styles from './DocumentAttachments.module.scss';
import type { DocsAttachment } from '../../types/docs.types';

interface DocumentAttachmentsProps {
  readonly attachments: readonly DocsAttachment[];
}

/** «PNG»: the extension of the file, as the design's file tile (`.ext`) shows it. */
const extensionOf = (fileName: string): string => {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot + 1, dot + 5).toUpperCase() : '—';
};

/** The tint of the tile: images on the primary family, PDF on the error one, documents on plan. */
const kindOf = (attachment: DocsAttachment): 'img' | 'pdf' | 'doc' | null => {
  if (attachment.mimeType.startsWith('image/')) return 'img';
  if (attachment.mimeType === 'application/pdf') return 'pdf';
  if (/word|document|text\//.test(attachment.mimeType)) return 'doc';
  return null;
};

/**
 * «Adjuntos» of the document's information column: each file as the design's `.frow` (requirement
 * 134), its extension tile, its name (opens it) and its size and date.
 */
export function DocumentAttachments({ attachments }: DocumentAttachmentsProps) {
  const title = attachments.length > 0 ? `Adjuntos (${attachments.length})` : 'Adjuntos';
  return (
    <Card variant="panel" title={title} headingLevel="h2">
      {attachments.length === 0 ? (
        <p className={styles.empty}>Sin adjuntos.</p>
      ) : (
        <ul className={styles.list}>
          {attachments.map((attachment) => {
            const kind = kindOf(attachment);
            return (
              <li key={attachment.id} className={styles.row}>
                <span className={cn(styles.ext, kind && styles[kind])} aria-hidden="true">
                  {extensionOf(attachment.fileName)}
                </span>
                <span className={styles.file}>
                  <a
                    href={`/docs/attachments/${attachment.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    {attachment.fileName}
                  </a>
                  <span className={styles.caption}>
                    {`${formatFileSize(attachment.sizeBytes)} · ${formatDay(attachment.createdAt)}`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
