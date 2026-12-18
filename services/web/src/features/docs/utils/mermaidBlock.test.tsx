import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { mermaidSource } from './mermaidBlock';

const code = (className: string | undefined, text: string) =>
  createElement('code', { className }, text);

describe('mermaidSource', () => {
  it('[DOC-23] returns the text of a block marked as mermaid, without its last line break', () => {
    expect(mermaidSource(code('language-mermaid', 'flowchart LR\n  A --> B\n'))).toBe(
      'flowchart LR\n  A --> B'
    );
  });

  it.each([
    ['no mark', undefined],
    ['another language', 'language-js'],
    ['a mark that only contains the word', 'language-mermaidx'],
    ['another spelling of the mark', 'language-Mermaid'],
  ])('[DOC-23] is null for a block with %s', (_case, className) => {
    expect(mermaidSource(code(className, 'sequenceDiagram\n  A->>B: hola\n'))).toBeNull();
  });

  it('[DOC-23] is null for what is not a single code element', () => {
    expect(mermaidSource('texto')).toBeNull();
    expect(
      mermaidSource([code('language-mermaid', 'a'), code('language-mermaid', 'b')])
    ).toBeNull();
  });
});
