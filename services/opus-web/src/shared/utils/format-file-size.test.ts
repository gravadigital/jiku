import { describe, expect, it } from 'vitest';
import { formatFileSize } from './format-file-size';

describe('formatFileSize', () => {
  it('[672-AC-01] shows a file under 1 KB in bytes, never as «0 KB»', () => {
    expect(formatFileSize(1)).toBe('1 B');
    expect(formatFileSize(300)).toBe('300 B');
    expect(formatFileSize(1023)).toBe('1023 B');
  });

  it('[672-AC-01] keeps kilobytes from 1 KB up to 1 MB and megabytes with one decimal above', () => {
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(43008)).toBe('42 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatFileSize(1572864)).toBe('1.5 MB');
  });

  it('[672-AC-01] never reads «1024 KB»: a size that rounds to 1024 KB shows as 1.0 MB', () => {
    expect(formatFileSize(1047552)).toBe('1023 KB');
    expect(formatFileSize(1048064)).toBe('1.0 MB');
    expect(formatFileSize(1048575)).toBe('1.0 MB');
  });
});
