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
  it('[ARC-26] the portal offers and lets through exactly jpg, jpeg, png, gif, webp, pdf, doc, docx, xls, xlsx and md', () => {
    expect([...PORTAL_ALLOWED_EXTENSIONS].sort()).toEqual(
      ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'md'].sort()
    );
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
});
