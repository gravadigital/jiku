'use client';
import React, { useRef, useState } from 'react';
import { Button, ConfirmDialog, Icon } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { formatFileSize } from '@/shared/utils/format-file-size';
import { useAttachments } from '../../hooks/useAttachments';
import { useDeleteAttachment } from '../../hooks/useDeleteAttachment';
import { getPreviewUrl } from '../../services/attachmentsClientApi';
import { downloadAttachment } from '../../utils/downloadAttachment';
import { fileKind } from '../../utils/entityFileIds';
import { PreviewModal, getPreviewType } from '../PreviewModal';
import styles from './AttachmentsPanel.module.scss';
import type { AttachToEntity } from '../../hooks/useAttachToEntity';
import type { Attachment, EntityType } from '../../types/attachment.types';

interface AttachmentsPanelProps {
  readonly entityType: EntityType;
  readonly entityId: number;
  /** Who can unlink (ARC-25): without it the rows have no «Quitar». */
  readonly canUnlink: boolean;
  /** Upload and link of the detail (shared with the drop over the whole detail). */
  readonly attacher: AttachToEntity;
}

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * The «Adjuntos» panel of a requirement or task detail (ARC-34): the entity's active links, a
 * thumbnail per image and a row per file with its kind, name, size, who uploaded it and when;
 * download and remove on hover; an image or a PDF opens in the preview. «Adjuntar» and the drop
 * zone upload files and link them to the entity.
 */
export function AttachmentsPanel({
  entityType,
  entityId,
  canUnlink,
  attacher,
}: AttachmentsPanelProps) {
  const { data: attachments = [], isLoading, isError } = useAttachments(entityType, entityId);
  const { mutate: unlink, isPending: unlinking } = useDeleteAttachment();
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [removing, setRemoving] = useState<Attachment | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const images = attachments.filter((a) => a.mimeType.startsWith('image/'));

  const openPicker = () => inputRef.current?.click();

  const onPicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) attacher.attach(files);
  };

  const open = (attachment: Attachment) => {
    if (getPreviewType(attachment.mimeType) === 'unsupported') {
      void downloadAttachment(attachment);
      return;
    }
    setPreview(attachment);
  };

  return (
    <section className={styles.card} aria-label="Adjuntos">
      <div className={styles.sect}>
        <div className={styles.head}>
          <h2 className={styles.title}>
            Adjuntos <span className={styles.count}>{attachments.length}</span>
          </h2>
          <Button
            variant="ghost"
            size="sm"
            iconName="plus"
            onClick={openPicker}
            disabled={attacher.busy}
          >
            Adjuntar
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            className={styles.fileInput}
            aria-label="Elegir archivos para adjuntar"
            onChange={onPicked}
          />
        </div>

        {isLoading && <p className={styles.caption}>Cargando archivos...</p>}
        {isError && <p className={styles.caption}>Error al cargar archivos</p>}

        {images.length > 0 && (
          <div className={styles.thumbs}>
            {images.map((attachment) => (
              <button
                key={attachment.id}
                type="button"
                className={styles.thumb}
                title={attachment.fileName}
                aria-label={`Ver ${attachment.fileName}`}
                onClick={() => open(attachment)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a 302 to a signed link */}
                <img
                  src={getPreviewUrl(attachment.id)}
                  alt=""
                  className={styles.thumbImg}
                  loading="lazy"
                />
                <span className={styles.thumbN}>
                  {fileKind(attachment.mimeType, attachment.fileName).ext}
                </span>
              </button>
            ))}
          </div>
        )}

        {!isLoading && !isError && attachments.length === 0 && (
          <p className={styles.caption}>Sin archivos adjuntos.</p>
        )}

        {attachments.length > 0 && (
          <ul className={styles.rows} aria-label="Archivos adjuntos">
            {attachments.map((attachment) => {
              const { kind, ext } = fileKind(attachment.mimeType, attachment.fileName);
              return (
                <li key={attachment.id} className={styles.frow}>
                  <span className={cn(styles.ext, styles[kind])} aria-hidden="true">
                    {ext}
                  </span>
                  <span className={styles.info}>
                    <button
                      type="button"
                      className={styles.name}
                      title={attachment.fileName}
                      onClick={() => open(attachment)}
                    >
                      {attachment.fileName}
                    </button>
                    <span className={styles.meta}>
                      {formatFileSize(attachment.fileSize)} · {attachment.uploader?.name ?? ''} ·{' '}
                      {formatDay(attachment.createdAt)}
                    </span>
                  </span>
                  <span className={styles.fact}>
                    <button
                      type="button"
                      className={styles.factBtn}
                      aria-label={`Descargar ${attachment.fileName}`}
                      title="Descargar"
                      onClick={() => void downloadAttachment(attachment)}
                    >
                      <Icon name="download" size={16} />
                    </button>
                    {canUnlink && (
                      <button
                        type="button"
                        className={styles.factBtn}
                        aria-label={`Quitar ${attachment.fileName}`}
                        title="Quitar"
                        disabled={unlinking}
                        onClick={() => setRemoving(attachment)}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {attacher.busy && (
          <div className={styles.uploading} role="status">
            <span className={styles.caption}>
              {attacher.currentFileName
                ? `Subiendo ${attacher.currentFileName}... ${attacher.progress}%`
                : 'Adjuntando...'}
            </span>
            <span className={styles.upbar}>
              <i style={{ width: `${attacher.progress}%` }} />
            </span>
          </div>
        )}

        {attacher.messages.map((message) => (
          <div key={message} className={styles.ferr} role="alert">
            <Icon name="warning" size={16} />
            <span>{message}</span>
          </div>
        ))}

        <div className={styles.dz}>
          <Icon name="upload" size={18} />
          <span>
            Soltá archivos acá o{' '}
            <button
              type="button"
              className={styles.linkBtn}
              onClick={openPicker}
              disabled={attacher.busy}
            >
              elegilos
            </button>
          </span>
        </div>
      </div>

      {preview && <PreviewModal attachment={preview} onClose={() => setPreview(null)} />}

      <ConfirmDialog
        open={removing !== null}
        title="Quitar adjunto"
        body={`«${removing?.fileName ?? ''}» deja de estar adjunto. El archivo no se borra.`}
        confirmLabel="Quitar"
        cancelLabel="Cancelar"
        onConfirm={() => {
          if (removing) unlink(removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}

/**
 * The detail as a drop target (ARC-34): while files are dragged over it, a notice covers it;
 * dropping them attaches them.
 */
export function AttachmentsDropArea({
  attacher,
  children,
}: {
  readonly attacher: AttachToEntity;
  readonly children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const hasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  return (
    <div
      className={styles.dropArea}
      data-testid="attachments-drop-area"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(event.dataTransfer.files ?? []);
        if (files.length > 0) attacher.attach(files);
      }}
    >
      {children}
      {over && (
        <div className={styles.dzOver} role="status">
          <Icon name="upload" size={24} />
          <span>Soltá los archivos para adjuntarlos</span>
        </div>
      )}
    </div>
  );
}
