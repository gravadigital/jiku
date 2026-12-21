'use client';
import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-toastify';
import { AttachmentPlaceholder } from '@/features/attachments/components/MarkdownViewer/AttachmentPlaceholder';
import { uploadFile } from '@/features/attachments/services/attachmentsClientApi';
import { fileErrorMessage } from '@/features/attachments/utils/fileErrorMessages';
import { validateFile } from '@/features/attachments/utils/fileValidation';
import { resolveMimeType } from '@/features/attachments/utils/resolveMimeType';
import { Button, IconButton, Segmented } from '@/shared/components/ui';
import {
  InlineCommentEditor,
  type InlineCommentEditorHandle,
} from '@/shared/components/ui/InlineCommentEditor';
import { createComment } from '../../services/commentsApi';
import styles from './TaskDetail.module.scss';

/** A file already uploaded and not linked yet: it is linked when the comment is sent (TAR-14). */
interface PendingAttachment {
  readonly id: number;
  readonly kind: 'image' | 'file';
  readonly fileName: string;
}

type Visibility = 'internal' | 'public';

const VISIBILITY_OPTIONS = [
  { value: 'internal' as const, label: 'Interno' },
  { value: 'public' as const, label: 'Público' },
];

/**
 * The comment box of «Actividad» (requirement 134, TAR-33): text, «Adjuntar», «Interno» or
 * «Público» (internal by default, TAR-14) and «Enviar».
 */
export function TaskCommentForm({ objectiveId }: { readonly objectiveId: number }) {
  const queryClient = useQueryClient();
  const editorRef = useRef<InlineCommentEditorHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [visibility, setVisibility] = useState<Visibility>('internal');
  const [isEmpty, setIsEmpty] = useState(true);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [upload, setUpload] = useState<{ fileName: string; progress: number } | null>(null);

  const onPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const validation = validateFile(file);
    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }
    setUpload({ fileName: file.name, progress: 0 });
    try {
      const fileId = await uploadFile(file, {
        onProgress: (progress) => setUpload({ fileName: file.name, progress }),
      });
      setAttachments((current) => [
        ...current,
        {
          id: fileId,
          kind: resolveMimeType(file).startsWith('image/') ? 'image' : 'file',
          fileName: file.name,
        },
      ]);
      setIsEmpty(false);
    } catch (error) {
      toast.error(fileErrorMessage(error, 'Hubo un error al subir el archivo'));
    } finally {
      setUpload(null);
    }
  };

  const remove = (id: number) => {
    setAttachments((current) => {
      const next = current.filter((attachment) => attachment.id !== id);
      if (next.length === 0 && (editorRef.current?.getValue() ?? '').trim().length === 0) {
        setIsEmpty(true);
      }
      return next;
    });
  };

  const buildComment = () => {
    const text = editorRef.current?.getValue() ?? '';
    const links = attachments
      .map((attachment) =>
        attachment.kind === 'image'
          ? `![${attachment.fileName}](/api/files/${attachment.id}/preview)`
          : `[${attachment.fileName}](/api/files/${attachment.id}/preview)`
      )
      .join('\n');
    return links ? `${text}\n${links}` : text;
  };

  const send = () => {
    const comment = buildComment();
    if (!comment.trim()) {
      toast.error('El comentario no puede estar vacío');
      return;
    }
    setSending(true);
    createComment(objectiveId, {
      comment,
      visibilityLevel: visibility,
      fileIds: attachments.map((attachment) => attachment.id),
    })
      .then(async () => {
        toast.success('Comentario agregado exitosamente');
        editorRef.current?.clear();
        setAttachments([]);
        setVisibility('internal');
        setIsEmpty(true);
        await queryClient.invalidateQueries({ queryKey: ['objective', objectiveId] });
      })
      .catch((error: unknown) => {
        toast.error(fileErrorMessage(error, 'Hubo un error al agregar el comentario'));
      })
      .finally(() => setSending(false));
  };

  return (
    <div className={styles.commentBox}>
      <InlineCommentEditor
        ref={editorRef}
        ariaLabel="Comentario"
        placeholder="Escribí un comentario…"
        onChange={(markdown) =>
          setIsEmpty(markdown.trim().length === 0 && attachments.length === 0)
        }
        disabled={sending}
      />
      {attachments.length > 0 && (
        <ul className={styles.pendingList}>
          {attachments.map((attachment) => (
            <li key={attachment.id} className={styles.pendingRow}>
              <AttachmentPlaceholder
                attachmentId={attachment.id}
                resource="file"
                fileName={attachment.fileName}
              />
              <IconButton
                icon="close"
                label={`Quitar ${attachment.fileName}`}
                onClick={() => remove(attachment.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {upload && (
        <p className={styles.uploading} role="status">
          Subiendo {upload.fileName}… {upload.progress}%
        </p>
      )}
      <div className={styles.commentActions}>
        <input
          ref={inputRef}
          type="file"
          hidden
          className={styles.fileInput}
          aria-label="Elegir archivo para el comentario"
          onChange={(event) => void onPicked(event)}
        />
        <Button
          variant="ghost"
          size="sm"
          iconName="attach"
          onClick={() => inputRef.current?.click()}
          disabled={sending || upload !== null}
        >
          Adjuntar
        </Button>
        <span className={styles.grow} />
        <Segmented
          label="Visibilidad del comentario"
          options={VISIBILITY_OPTIONS}
          value={visibility}
          onChange={setVisibility}
        />
        <Button size="sm" onClick={send} loading={sending} disabled={isEmpty || upload !== null}>
          Enviar
        </Button>
      </div>
    </div>
  );
}
