import 'should';

import {
  BROWSER_VIEWABLE_MIME_TYPES,
  effectiveDisposition,
  servedContentType,
} from '../src';

describe('nats-protocol · what a read link shows in the browser (#631)', () => {
  it('[DEC-26] the list is the raster images, PDF and the three text types, and nothing else', () => {
    [...BROWSER_VIEWABLE_MIME_TYPES].sort().should.eql([
      'application/pdf',
      'image/gif',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/csv',
      'text/markdown',
      'text/plain',
    ]);
  });

  it('[ARC-18] [ARC-31] inline stays inline only for a viewable type; anything else is attachment', () => {
    for (const mime of BROWSER_VIEWABLE_MIME_TYPES) {
      effectiveDisposition(mime, 'inline').should.equal('inline', mime);
    }
    for (const mime of [
      'image/svg+xml',
      'text/html',
      'application/xhtml+xml',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream',
      '',
    ]) {
      effectiveDisposition(mime, 'inline').should.equal('attachment', mime);
    }
  });

  it('[ARC-18] a download is always attachment, whatever the type', () => {
    effectiveDisposition('image/png', 'attachment').should.equal('attachment');
    effectiveDisposition('text/plain', 'attachment').should.equal('attachment');
  });

  it('[ARC-31] the comparison ignores case and parameters, and does not match by prefix', () => {
    effectiveDisposition('IMAGE/PNG', 'inline').should.equal('inline');
    effectiveDisposition('text/plain; charset=latin1', 'inline').should.equal('inline');
    effectiveDisposition('image/png-evil', 'inline').should.equal('attachment');
  });

  it('[ARC-32] the text types are served as UTF-8 text; other types keep the stored type', () => {
    for (const mime of ['text/plain', 'text/csv', 'text/markdown']) {
      servedContentType(mime, 'inline')!.should.equal('text/plain; charset=utf-8');
    }
    servedContentType('text/markdown', 'attachment')!.should.equal('text/markdown; charset=utf-8');
    servedContentType('text/csv', 'attachment')!.should.equal('text/csv; charset=utf-8');
    (servedContentType('image/png', 'inline') === undefined).should.be.true();
    (servedContentType('application/pdf', 'attachment') === undefined).should.be.true();
  });
});
