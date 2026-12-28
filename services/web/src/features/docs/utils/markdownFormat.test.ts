import { describe, expect, it } from 'vitest';
import { applyFormat } from './markdownFormat';

describe('applyFormat', () => {
  it('[DOC-25] wraps the selection in bold, italic and code, and keeps it selected', () => {
    expect(applyFormat('hola mundo', 5, 10, 'bold')).toEqual({ text: 'hola **mundo**', selectionStart: 7, selectionEnd: 12 });
    expect(applyFormat('hola mundo', 0, 4, 'italic').text).toBe('_hola_ mundo');
    expect(applyFormat('usar npm', 5, 8, 'code').text).toBe('usar `npm`');
  });

  it('[DOC-25] inserts the format at the cursor with a placeholder selected', () => {
    const edit = applyFormat('ab', 1, 1, 'bold');
    expect(edit.text).toBe('a**texto en negrita**b');
    expect(edit.text.slice(edit.selectionStart, edit.selectionEnd)).toBe('texto en negrita');
  });

  it('[DOC-25] heading, list and numbered list prefix each line of the selection', () => {
    expect(applyFormat('uno\ndos', 0, 7, 'list').text).toBe('- uno\n- dos');
    expect(applyFormat('uno\ndos', 0, 7, 'numbered').text).toBe('1. uno\n2. dos');
    expect(applyFormat('intro\ntítulo\nfin', 8, 8, 'heading').text).toBe('intro\n## título\nfin');
  });

  it('[DOC-25] on an empty line the cursor stays after the prefix', () => {
    const edit = applyFormat('a\n', 2, 2, 'list');
    expect(edit.text).toBe('a\n- ');
    expect(edit.selectionStart).toBe(4);
    expect(edit.selectionEnd).toBe(4);
  });

  it('[DOC-25] a link takes the selection as its text and selects the URL', () => {
    const edit = applyFormat('ver aduana', 4, 10, 'link');
    expect(edit.text).toBe('ver [aduana](https://)');
    expect(edit.text.slice(edit.selectionStart, edit.selectionEnd)).toBe('https://');
    expect(applyFormat('', 0, 0, 'link').text).toBe('[texto del enlace](https://)');
  });
});
