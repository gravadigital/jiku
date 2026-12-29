import { extractFileIds } from './extractFileIds';
import type { Attachment } from '../types/attachment.types';

/**
 * The complete set of `fileIds` a requirement or task edit sends (REQ-32, TAR-27): the files
 * already linked to the entity — the ones of the «Adjuntos» panel and the ones its text shows as
 * `[attach:N]` are the same links — plus the files the text references as `[file:N]` and the
 * ones just added. A file leaves the set only when it is removed from the panel, which unlinks it
 * on its own; an edit never unlinks a file in passing.
 */
export function entityFileIds(
  linked: readonly Pick<Attachment, 'fileId'>[],
  text: string | null | undefined,
  added: readonly number[] = []
): number[] {
  return [...new Set([...linked.map((a) => a.fileId), ...extractFileIds(text ?? ''), ...added])];
}

/**
 * Whether an edit has files to link that the entity does not have yet. Lets a caller leave
 * `fileIds` out (nothing changes) when there is nothing new to link.
 */
export function hasNewFiles(
  linked: readonly Pick<Attachment, 'fileId'>[],
  fileIds: readonly number[]
): boolean {
  const current = new Set(linked.map((a) => a.fileId));
  return fileIds.some((id) => !current.has(id));
}

export type FileKind = 'img' | 'pdf' | 'doc' | 'txt';

/** The `.ext` badge of a file row: its kind (colour) and its extension (text). */
export function fileKind(mimeType: string, fileName: string): { kind: FileKind; ext: string } {
  const dot = fileName.lastIndexOf('.');
  const ext = (dot > 0 ? fileName.slice(dot + 1) : '').slice(0, 4).toUpperCase() || 'ARCH';
  if (mimeType.startsWith('image/')) return { kind: 'img', ext };
  if (mimeType === 'application/pdf') return { kind: 'pdf', ext };
  if (
    /word|officedocument|msword|excel|spreadsheet|presentation|powerpoint|opendocument/.test(mimeType)
  ) {
    return { kind: 'doc', ext };
  }
  return { kind: 'txt', ext };
}
