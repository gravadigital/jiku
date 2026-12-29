/** The formats of the editor's toolbar (DOC-25). */
export type MarkdownFormat = 'bold' | 'italic' | 'heading' | 'list' | 'numbered' | 'code' | 'link';

export interface Edit {
  text: string;
  /** The selection after the edit: what was selected, now formatted, or the placeholder inserted. */
  selectionStart: number;
  selectionEnd: number;
}

const INLINE: Record<'bold' | 'italic' | 'code', { mark: string; placeholder: string }> = {
  bold: { mark: '**', placeholder: 'texto en negrita' },
  italic: { mark: '_', placeholder: 'texto en itálica' },
  code: { mark: '`', placeholder: 'código' },
};

const LINE_PREFIX: Record<'heading' | 'list', string> = { heading: '## ', list: '- ' };

/** The start of the line the position is in, and the end of the line the other one is in. */
function lineBounds(text: string, start: number, end: number): [number, number] {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const newline = text.indexOf('\n', end);
  return [from, newline === -1 ? text.length : newline];
}

/**
 * Applies a format of the toolbar to the selection of the markdown, or inserts it at the cursor
 * with a placeholder selected (DOC-25). Inline formats wrap the selection; heading and lists prefix
 * each selected line; a link wraps the selection as its text, with `https://` selected as its URL.
 */
export function applyFormat(text: string, start: number, end: number, format: MarkdownFormat): Edit {
  const from = Math.max(0, Math.min(start, end, text.length));
  const to = Math.min(Math.max(start, end), text.length);
  const selected = text.slice(from, to);

  if (format === 'bold' || format === 'italic' || format === 'code') {
    const { mark, placeholder } = INLINE[format];
    const inner = selected || placeholder;
    const next = `${text.slice(0, from)}${mark}${inner}${mark}${text.slice(to)}`;
    return { text: next, selectionStart: from + mark.length, selectionEnd: from + mark.length + inner.length };
  }

  if (format === 'link') {
    const label = selected || 'texto del enlace';
    const url = 'https://';
    const inserted = `[${label}](${url})`;
    const next = `${text.slice(0, from)}${inserted}${text.slice(to)}`;
    const urlStart = from + label.length + 3;
    return { text: next, selectionStart: urlStart, selectionEnd: urlStart + url.length };
  }

  const [lineStart, lineEnd] = lineBounds(text, from, to);
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const prefixed = lines.map((line, index) => {
    const prefix = format === 'numbered' ? `${index + 1}. ` : LINE_PREFIX[format];
    return `${prefix}${line}`;
  });
  const block = prefixed.join('\n');
  const next = `${text.slice(0, lineStart)}${block}${text.slice(lineEnd)}`;
  if (from === to && lines.length === 1 && lines[0] === '') {
    const cursor = lineStart + block.length;
    return { text: next, selectionStart: cursor, selectionEnd: cursor };
  }
  return { text: next, selectionStart: lineStart, selectionEnd: lineStart + block.length };
}
