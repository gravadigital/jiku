/**
 * The MIME type of each extension the product knows (ARC-33). Only used when the browser does
 * not report the file's type: some systems give `.md` (and others) an empty `File.type`.
 *
 * It is not a policy: which types are allowed is core's decision (ARC-04). An extension not in
 * this map is sent with the type empty, and the server refuses it (ARC-E1).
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

/**
 * What the file pickers offer: the extensions the product knows, as `accept` wants them. A
 * filter for the dialog, not the policy (core decides, ARC-04).
 */
export const ACCEPTED_FILE_EXTENSIONS = Object.keys(MIME_BY_EXTENSION)
  .map((extension) => `.${extension}`)
  .join(',');

/** The type the browser reports or, without one, the type of the file's extension, or `''`. */
export function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const dot = file.name.lastIndexOf('.');
  if (dot <= 0) return '';
  return MIME_BY_EXTENSION[file.name.slice(dot + 1).toLowerCase()] ?? '';
}
