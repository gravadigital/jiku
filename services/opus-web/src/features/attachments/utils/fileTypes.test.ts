import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PORTAL_ACCEPT, PORTAL_ALLOWED_EXTENSIONS, resolveMimeType } from './fileTypes';

/**
 * The factory lists core decides with (ARC-04, `DEFAULT_ALLOWED_EXTENSIONS` and
 * `DEFAULT_ALLOWED_MIME_TYPES` in core's file settings), read from its source: the portal cannot
 * import core, and a copy here would drift exactly like #670.
 */
function coreFactoryList(name: string): string[] {
  const source = readFileSync(
    resolve(__dirname, '../../../../../core/src/commands/files/settings.ts'),
    'utf-8'
  );
  const match = source.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\];`));
  if (!match) throw new Error(`${name} not found in core's file settings`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
}

describe('portal file types', () => {
  it('[ARC-26] the portal offers and lets through exactly jpg, jpeg, png, gif, webp, pdf, doc, docx, xls, xlsx, txt, csv and md', () => {
    expect([...PORTAL_ALLOWED_EXTENSIONS].sort()).toEqual(
      [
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
        'txt',
        'csv',
        'md',
      ].sort()
    );
    expect(PORTAL_ACCEPT.split(',')).toEqual(expect.arrayContaining(['.txt', '.csv']));
    expect(PORTAL_ACCEPT.split(',')).not.toContain('.ppt');
    expect(PORTAL_ACCEPT.split(',')).not.toContain('.pptx');
  });

  it('[670-AC-01] every extension the portal offers is among the server factory allowed extensions, and the type it deduces among the allowed types', () => {
    const extensions = coreFactoryList('DEFAULT_ALLOWED_EXTENSIONS');
    const mimeTypes = coreFactoryList('DEFAULT_ALLOWED_MIME_TYPES');
    expect(extensions.length).toBeGreaterThan(0);

    for (const extension of PORTAL_ALLOWED_EXTENSIONS) {
      expect(extensions, `.${extension}`).toContain(`.${extension}`);
      const deduced = resolveMimeType(new File(['x'], `archivo.${extension}`, { type: '' }));
      expect(mimeTypes, `${extension} → ${deduced}`).toContain(deduced);
    }
    for (const accepted of PORTAL_ACCEPT.split(',')) {
      expect(extensions, accepted).toContain(accepted);
    }
  });

  it('[706-AC-01] the extensions the portal offers and lets through are exactly the server factory allowed extensions, and the type it deduces for each is among the allowed types', () => {
    const extensions = coreFactoryList('DEFAULT_ALLOWED_EXTENSIONS');
    const mimeTypes = coreFactoryList('DEFAULT_ALLOWED_MIME_TYPES');

    const offered = PORTAL_ALLOWED_EXTENSIONS.map((extension) => `.${extension}`);
    expect([...offered].sort()).toEqual([...extensions].sort());
    expect([...PORTAL_ACCEPT.split(',')].sort()).toEqual([...extensions].sort());
    for (const extension of extensions) {
      const deduced = resolveMimeType(
        new File(['x'], `ARCHIVO${extension.toUpperCase()}`, { type: '' })
      );
      expect(mimeTypes, `${extension} → ${deduced}`).toContain(deduced);
    }
  });

  it('[706-AC-02] the type the browser reports for a .csv or a .txt is sent as it is, and every one of them is among the allowed types', () => {
    const mimeTypes = coreFactoryList('DEFAULT_ALLOWED_MIME_TYPES');
    for (const [name, type] of [
      ['datos.csv', 'text/csv'],
      ['datos.csv', 'application/vnd.ms-excel'],
      ['notas.txt', 'text/plain'],
    ]) {
      const resolved = resolveMimeType(new File(['x'], name, { type }));
      expect(resolved).toBe(type);
      expect(mimeTypes, `${name} → ${type}`).toContain(resolved);
    }
    expect(resolveMimeType(new File(['x'], 'datos.csv', { type: '' }))).toBe('text/csv');
    expect(resolveMimeType(new File(['x'], 'notas.txt', { type: '' }))).toBe('text/plain');
  });
});
