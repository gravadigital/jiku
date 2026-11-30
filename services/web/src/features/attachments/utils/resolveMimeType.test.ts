import { describe, it, expect } from 'vitest';
import { resolveMimeType } from './resolveMimeType';

describe('resolveMimeType', () => {
  it('[ARC-33] keeps the type the browser reports', () => {
    expect(resolveMimeType(new File(['x'], 'informe.pdf', { type: 'application/pdf' }))).toBe(
      'application/pdf'
    );
  });

  it('[ARC-33] deduces it from the extension, without case, when the browser reports none', () => {
    const cases: Array<[string, string]> = [
      ['notas.md', 'text/markdown'],
      ['NOTAS.MD', 'text/markdown'],
      ['foto.jpg', 'image/jpeg'],
      ['foto.jpeg', 'image/jpeg'],
      ['foto.png', 'image/png'],
      ['anim.gif', 'image/gif'],
      ['foto.webp', 'image/webp'],
      ['informe.pdf', 'application/pdf'],
      ['carta.doc', 'application/msword'],
      ['carta.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      ['planilla.xls', 'application/vnd.ms-excel'],
      ['planilla.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      ['notas.txt', 'text/plain'],
      ['datos.csv', 'text/csv'],
    ];
    for (const [name, type] of cases) {
      expect(resolveMimeType(new File(['x'], name, { type: '' })), name).toBe(type);
    }
  });

  it('[ARC-33] [ARC-E1] sends the type empty when the extension is not known', () => {
    expect(resolveMimeType(new File(['x'], 'foto.heic', { type: '' }))).toBe('');
    expect(resolveMimeType(new File(['x'], 'sin-extension', { type: '' }))).toBe('');
    expect(resolveMimeType(new File(['x'], 'logo.svg', { type: '' }))).toBe('');
  });
});
