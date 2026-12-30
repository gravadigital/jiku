'use client';

import React, { useId, useState } from 'react';
import { Card, ConfirmDialog, Icon, IconButton } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { formatFileSize } from '@/shared/utils/format-file-size';
import { useDeleteDocAttachment } from '../../hooks/useDeleteDocAttachment';
import { useDocAttachmentUploads } from '../../hooks/useDocAttachmentUploads';
import { formatDay } from '../../utils/dates';
import { codeOf } from '../../utils/docsErrors';
import { editorLabel } from '../../utils/editorLabel';
import { filesOf, problemText } from '../DocumentAttachZone';
import styles from './DocumentAttachments.module.scss';
import type { DocsAttachment } from '../../types/docs.types';

export const REMOVE_DENIED_MESSAGE = 'No tenés permiso para quitar este adjunto.';
export const REMOVE_FAILED_MESSAGE = 'No se pudo quitar el adjunto. Intentá de nuevo.';

interface DocumentAttachmentsProps {
  readonly attachments: readonly DocsAttachment[];
  /**
   * The document whose attachments these are: with it, the panel attaches files and offers
   * «Quitar» (DOC-26). Without it (an old version on screen), it only lists them.
   */
  readonly documentId?: string;
  /** The markdown on screen: «Quitar» warns when it shows the attachment. */
  readonly content?: string;
  /** The Zitadel `sub` of whoever is looking: their own uploads read «vos» (DOC-29). */
  readonly currentUserSub?: string | null;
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
 * Who uploaded it (DOC-29), with the rule of the version history: «vos» for the person looking, the
 * name the docs module gives (DEC-60), or «—» when it gives none (an older module, or a name it
 * cannot resolve).
 */
const uploaderOf = (attachment: DocsAttachment, currentUserSub: string | null) =>
  editorLabel({ name: attachment.uploadedByName, sub: attachment.uploadedBy, currentUserSub });

const hrefOf = (attachment: DocsAttachment) => `/docs/attachments/${attachment.id}`;

/** Whether the markdown shows the attachment: its stable link appears in it (D-5). */
export const contentShows = (content: string | undefined, attachment: DocsAttachment): boolean =>
  Boolean(content?.includes(hrefOf(attachment)));

const removeBody = (attachment: DocsAttachment, shown: boolean) =>
  shown
    ? `«${attachment.fileName}» se quita del documento. El texto del documento lo muestra: esa referencia va a quedar rota.`
    : `«${attachment.fileName}» se quita del documento.`;

/**
 * «Adjuntos» of the document's information column (requirements 134 and 792): the images as
 * tiles, each file as the design's `.frow` with «Descargar» and «Quitar», and the area that
 * attaches files with «Adjuntar» or by dropping them, without entering edit mode (DOC-26).
 */
export function DocumentAttachments({
  attachments,
  documentId,
  content,
  currentUserSub = null,
}: DocumentAttachmentsProps) {
  const editable = Boolean(documentId);
  const inputId = useId();
  const headingId = useId();
  const uploads = useDocAttachmentUploads(documentId ?? '');
  const remove = useDeleteDocAttachment(documentId ?? '');
  const [confirming, setConfirming] = useState<DocsAttachment | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const images = attachments.filter((a) => a.mimeType.startsWith('image/'));

  const attach = (files: File[]) => {
    if (files.length === 0) return;
    setRemoveError(null);
    void uploads.upload(files);
  };

  const confirmRemove = () => {
    const attachment = confirming;
    if (!attachment) return;
    remove.mutate(attachment.id, {
      onSuccess: () => setConfirming(null),
      onError: (error) => {
        setConfirming(null);
        // DOC-E29: an attachment that no longer exists just leaves the list (the document is read
        // again); a refusal of the module says so.
        if (codeOf(error) === 'attachment_not_found') return;
        setRemoveError(
          codeOf(error) === 'permission_denied' ? REMOVE_DENIED_MESSAGE : REMOVE_FAILED_MESSAGE
        );
      },
    });
  };

  const hasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  return (
    <Card
      variant="panel"
      headingLevel="h2"
      header={
        <div className={styles.head}>
          <h2 id={headingId} className={styles.heading}>
            Adjuntos{' '}
            {attachments.length > 0 && <span className={styles.count}>{attachments.length}</span>}
          </h2>
          {editable && (
            <label htmlFor={inputId} className={styles.attach}>
              <Icon name="plus" size={14} />
              Adjuntar
            </label>
          )}
        </div>
      }
    >
      {images.length > 0 && (
        <ul className={styles.thumbs} aria-label="Imágenes adjuntas">
          {images.map((attachment) => (
            <li key={attachment.id}>
              <a
                className={styles.thumb}
                href={hrefOf(attachment)}
                target="_blank"
                rel="noopener noreferrer"
                title={attachment.fileName}
                aria-label={`Ver ${attachment.fileName}`}
              >
                <span className={styles.thumbName}>{extensionOf(attachment.fileName)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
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
                    href={hrefOf(attachment)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    {attachment.fileName}
                  </a>
                  <span className={styles.caption}>
                    <span
                      className={styles.captionPart}
                    >{`${formatFileSize(attachment.sizeBytes)} · `}</span>
                    <span
                      className={styles.uploader}
                      title={uploaderOf(attachment, currentUserSub)}
                    >
                      {uploaderOf(attachment, currentUserSub)}
                    </span>
                    <span
                      className={styles.captionPart}
                    >{` · ${formatDay(attachment.createdAt)}`}</span>
                  </span>
                </span>
                <span className={styles.actions}>
                  <a
                    className={styles.action}
                    href={hrefOf(attachment)}
                    download={attachment.fileName}
                    aria-label={`Descargar ${attachment.fileName}`}
                    title="Descargar"
                  >
                    <Icon name="download" size={14} />
                  </a>
                  {editable && (
                    <IconButton
                      icon="trash"
                      tone="bare"
                      size="sm"
                      label={`Quitar ${attachment.fileName}`}
                      onClick={() => {
                        setRemoveError(null);
                        setConfirming(attachment);
                      }}
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {removeError && (
        <p role="alert" className={styles.error}>
          {removeError}
        </p>
      )}
      {editable && (
        <div
          className={cn(styles.dropzone, { [styles.dragover]: dragOver })}
          onDragOver={(event) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            setDragOver(false);
          }}
          onDrop={(event) => {
            setDragOver(false);
            const files = filesOf(event.dataTransfer?.files);
            if (files.length === 0) return;
            event.preventDefault();
            attach(files);
          }}
        >
          <Icon name="upload" size={16} />
          <span>
            Soltá archivos acá o{' '}
            <label htmlFor={inputId} className={styles.choose}>
              elegilos
            </label>
          </span>
          <span className={styles.dropCaption}>Máx. 10 MB por archivo</span>
          <input
            id={inputId}
            type="file"
            multiple
            className={styles.input}
            aria-labelledby={headingId}
            onChange={(event) => {
              attach(filesOf(event.target.files));
              event.target.value = '';
            }}
          />
          <p className={styles.status} aria-live="polite">
            {uploads.uploading ? `Subiendo ${uploads.uploading}…` : ''}
          </p>
          {uploads.problems.length > 0 && (
            <ul className={styles.problems} aria-label="Archivos sin adjuntar">
              {uploads.problems.map((problem) => (
                <li key={problem.fileName} role="alert">
                  {problemText(problem)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          open
          title="Quitar adjunto"
          body={removeBody(confirming, contentShows(content, confirming))}
          confirmLabel="Quitar"
          pending={remove.isPending}
          onConfirm={confirmRemove}
          onCancel={() => setConfirming(null)}
        />
      )}
    </Card>
  );
}
