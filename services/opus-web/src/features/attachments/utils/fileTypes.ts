/**
 * The extensions the portal lets through before asking the upload permit (ARC-26): a
 * CONVENIENCE check to fail fast, not the source of truth — core decides with the lists in
 * `system_settings` (ARC-04), which is why the messages name no extension. Every one of them is
 * among core's factory extensions (670-AC-01, checked by `fileTypes.test.ts`): the portal never
 * offers a file the server refuses, as it did with .ppt and .pptx (DEC-28).
 */
export const PORTAL_ALLOWED_EXTENSIONS: readonly string[] = [
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'md',
];

/** `accept` of the file pickers: the same list. */
export const PORTAL_ACCEPT = PORTAL_ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(
  ','
);

/**
 * The MIME type of each extension the portal knows (ARC-33). Only used when the browser does not
 * report the file's type: some systems give `.md` an empty `File.type`. An extension not in this
 * map is sent with the type empty, and the server refuses it (ARC-E1).
 */
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
};

/** The type the browser reports or, without one, the type of the file's extension, or `''`. */
export function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const dot = file.name.lastIndexOf('.');
  if (dot <= 0) return '';
  return MIME_BY_EXTENSION[file.name.slice(dot + 1).toLowerCase()] ?? '';
}
