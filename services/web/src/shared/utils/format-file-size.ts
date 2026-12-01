const KB = 1024;
const MB = 1024 * KB;

/**
 * The size an attachment card shows: bytes under 1 KB (a file is at least 1 byte, so it never reads
 * «0 KB»), whole kilobytes under 1 MB, megabytes with one decimal above. The same in both frontends.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / KB)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}
