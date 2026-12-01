const KB = 1024;
const MB = 1024 * KB;

/**
 * The size an attachment card shows: bytes under 1 KB (a file is at least 1 byte, so it never reads
 * «0 KB»), whole kilobytes under 1 MB, megabytes with one decimal above. The same in both frontends.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  // Rounded, a size just under 1 MB would read «1024 KB»: it goes to megabytes instead.
  const kilobytes = Math.round(bytes / KB);
  if (kilobytes < KB) return `${kilobytes} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}
