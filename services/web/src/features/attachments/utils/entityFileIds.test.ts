import { describe, expect, it } from 'vitest';
import { entityFileIds, fileKind, hasNewFiles } from './entityFileIds';

describe('entityFileIds', () => {
  it('[REQ-32] keeps every file already linked, also the ones the text does not reference', () => {
    const linked = [{ fileId: 10 }, { fileId: 11 }];
    expect(entityFileIds(linked, 'Texto sin archivos')).toEqual([10, 11]);
  });

  it('[REQ-32] adds the files the text references and the ones just uploaded, once each', () => {
    const linked = [{ fileId: 10 }];
    expect(entityFileIds(linked, 'ver ![file:12] y [file:10]', [13, 12])).toEqual([10, 12, 13]);
  });

  it('[TAR-27] tells whether an edit has a file the entity does not have yet', () => {
    expect(hasNewFiles([{ fileId: 1 }], [1])).toBe(false);
    expect(hasNewFiles([{ fileId: 1 }], [1, 2])).toBe(true);
  });
});

describe('fileKind', () => {
  it('[ARC-34] tells the kind of a file row by its type and shows its extension', () => {
    expect(fileKind('image/png', 'diagrama.png')).toEqual({ kind: 'img', ext: 'PNG' });
    expect(fileKind('application/pdf', 'propuesta.pdf')).toEqual({ kind: 'pdf', ext: 'PDF' });
    expect(
      fileKind('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx')
    ).toEqual({ kind: 'doc', ext: 'DOCX' });
    expect(fileKind('text/plain', 'logs')).toEqual({ kind: 'txt', ext: 'ARCH' });
  });
});
