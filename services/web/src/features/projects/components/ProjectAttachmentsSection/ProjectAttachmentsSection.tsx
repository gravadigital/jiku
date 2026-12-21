'use client';

import React, { useCallback, useRef, useState } from 'react';
import { AttachmentsList, useAttachToEntity } from '@/features/attachments';
import { useAttachments } from '@/features/attachments/hooks/useAttachments';
import { useCanUploadToProject } from '@/features/projects/hooks/useCanUploadToProject';
import { linkProjectAttachments } from '@/features/projects/services/projectsApi';
import { Button, IconButton } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './ProjectAttachmentsSection.module.scss';

interface ProjectAttachmentsSectionProps {
  readonly projectId: number;
}

const hasFiles = (event: React.DragEvent) =>
  Array.from(event.dataTransfer?.types ?? []).includes('Files');

/**
 * «Archivos adjuntos» of a project (ARC-15): its `project` links and, for `admin` and `user`,
 * «Subir» and the card itself as the place to drop files. Each file is uploaded (permit + PUT)
 * and the uploaded ones are linked to the project in one `POST /projects/{id}/attachments`.
 */
export function ProjectAttachmentsSection({ projectId }: ProjectAttachmentsSectionProps) {
  const canUpload = useCanUploadToProject();
  const { data: attachments } = useAttachments('project', projectId);
  const link = useCallback(
    (fileIds: number[]) => linkProjectAttachments(projectId, fileIds),
    [projectId]
  );
  const attacher = useAttachToEntity({ entityType: 'project', entityId: projectId, link });
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const count = attachments?.length ?? 0;

  const dropHandlers = canUpload
    ? {
        onDragEnter: (event: React.DragEvent) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          depth.current += 1;
          setOver(true);
        },
        onDragOver: (event: React.DragEvent) => {
          if (hasFiles(event)) event.preventDefault();
        },
        onDragLeave: (event: React.DragEvent) => {
          if (!hasFiles(event)) return;
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setOver(false);
        },
        onDrop: (event: React.DragEvent) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          depth.current = 0;
          setOver(false);
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length > 0) attacher.attach(files);
        },
      }
    : {};

  return (
    <section
      className={cn(styles.card, { [styles.over]: over })}
      aria-labelledby="project-attachments-title"
      data-testid="project-attachments"
      {...dropHandlers}
    >
      <div className={styles.head}>
        <div className={styles.heading}>
          <h2 id="project-attachments-title" className={styles.title}>
            Archivos adjuntos
          </h2>
          {count === 0 && (
            <span className={styles.caption}>
              {canUpload ? 'Sin archivos · arrastrá acá para subir' : 'Sin archivos'}
            </span>
          )}
        </div>
        {canUpload && (
          <>
            <Button
              variant="tertiary"
              size="sm"
              iconName="upload"
              onClick={() => inputRef.current?.click()}
              loading={attacher.busy}
            >
              Subir
            </Button>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              className={styles.fileInput}
              aria-label="Elegir archivos para subir al proyecto"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length > 0) attacher.attach(files);
              }}
            />
          </>
        )}
      </div>

      {attacher.busy && attacher.currentFileName && (
        <p className={styles.progress} role="status">
          Subiendo {attacher.currentFileName} · {attacher.progress}%
        </p>
      )}

      {attacher.messages.length > 0 && (
        <div className={styles.problems} role="alert">
          <ul>
            {attacher.messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
          <IconButton icon="close" label="Descartar" tone="bare" size="sm" onClick={attacher.dismiss} />
        </div>
      )}

      {count > 0 && (
        <div className={styles.list}>
          <AttachmentsList entityType="project" entityId={projectId} />
        </div>
      )}

      {over && (
        <div className={styles.dropHint} role="status">
          Soltá los archivos para subirlos al proyecto
        </div>
      )}
    </section>
  );
}
