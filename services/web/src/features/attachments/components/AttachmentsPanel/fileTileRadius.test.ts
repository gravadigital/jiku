import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '../../../..');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

// The reference draws the tile of an attached file (`.ext`) with a 6px radius.
describe('the file tile radius (requirement 134)', () => {
  it('resolves to 6px through the token tiers', () => {
    expect(read('styles/_reference.scss')).toMatch(/--radius-6:\s*6px;/);
    expect(read('styles/_semantic.scss')).toMatch(/--radius-tile:\s*var\(--radius-6\);/);
    expect(read('styles/_component.scss')).toMatch(/--file-tile-radius:\s*var\(--radius-tile\);/);
  });

  it.each([
    'features/attachments/components/AttachmentsPanel/AttachmentsPanel.module.scss',
    'features/docs/components/DocumentAttachments/DocumentAttachments.module.scss',
  ])('%s draws its `.ext` tile with it', (file) => {
    expect(read(file)).toMatch(/\.ext\s*\{[^}]*border-radius:\s*var\(--file-tile-radius\);/s);
  });
});
