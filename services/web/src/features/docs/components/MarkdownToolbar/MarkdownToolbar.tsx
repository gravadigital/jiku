import React from 'react';
import styles from './MarkdownToolbar.module.scss';
import type { MarkdownFormat } from '../../utils/markdownFormat';

/** The buttons of the toolbar (DOC-25), as `documento-editar.html` draws them. */
const TOOLS: ReadonlyArray<{ format: MarkdownFormat; label: string; glyph: string }> = [
  { format: 'bold', label: 'Negrita', glyph: 'B' },
  { format: 'italic', label: 'Itálica', glyph: 'I' },
  { format: 'heading', label: 'Título', glyph: 'H' },
  { format: 'list', label: 'Lista', glyph: '•' },
  { format: 'numbered', label: 'Lista numerada', glyph: '1.' },
  { format: 'code', label: 'Código', glyph: '<>' },
  { format: 'link', label: 'Enlace', glyph: '↗' },
];

interface MarkdownToolbarProps {
  readonly onFormat: (format: MarkdownFormat) => void;
}

/**
 * The formatting bar of the markdown pane (requirement 792): the design's `.edtool`, a glyph in
 * mono, not an icon, so it is its own button and not an `IconButton`.
 */
export function MarkdownToolbar({ onFormat }: MarkdownToolbarProps) {
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Formato">
      {TOOLS.map((tool) => (
        <button
          key={tool.format}
          type="button"
          className={styles.tool}
          aria-label={tool.label}
          title={tool.label}
          // Keeps the selection of the markdown: the button never takes the focus.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onFormat(tool.format)}
        >
          <span aria-hidden="true">{tool.glyph}</span>
        </button>
      ))}
    </div>
  );
}
