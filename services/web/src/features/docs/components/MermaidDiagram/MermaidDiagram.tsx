'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@/shared/components/ui/Button';
import styles from './MermaidDiagram.module.scss';
import { renderMermaid, type MermaidTheme, type RenderedDiagram } from './renderMermaid';

interface MermaidDiagramProps {
  /** The text of the `mermaid` code block. */
  readonly code: string;
  readonly theme?: MermaidTheme;
}

/**
 * The least a diagram shrinks to, as a share of its natural width: in a narrower column it keeps
 * that size and its box scrolls sideways.
 */
const MIN_SCALE = 0.6;

/**
 * Full screen, the drawing grows until it fills the width or the height of the screen, and is
 * never smaller than its natural size: a diagram larger than the screen scrolls.
 */
function enlargedSize({ width, height }: RenderedDiagram): CSSProperties {
  const ratio = height > 0 ? width / height : 1;
  return {
    width: `max(${Math.round(width)}px, min(100%, calc((100vh - 6rem) * ${ratio.toFixed(4)})))`,
  };
}

type Outcome = { readonly code: string; readonly diagram: RenderedDiagram | null };

/**
 * A `mermaid` code block of a document drawn as a diagram (DOC-23), with its enlarged view
 * (DOC-24). While it is being drawn, and when it cannot be (DOC-E26), the code is shown as text.
 */
export function MermaidDiagram({ code, theme = 'light' }: MermaidDiagramProps) {
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [enlarged, setEnlarged] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    renderMermaid(id, code, theme).then(
      (diagram) => {
        if (!cancelled) setOutcome({ code, diagram });
      },
      () => {
        if (!cancelled) setOutcome({ code, diagram: null });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, code, theme]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (enlarged && dialog && !dialog.open) dialog.showModal();
  }, [enlarged]);

  // Closing goes through the dialog itself, so «Cerrar», Escape and the browser's own ways of
  // dismissing it all end in `onClose`.
  const close = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else setEnlarged(false);
  }, []);

  // Back to the document where the reader was (DOC-24). The focus moves once the dialog is gone:
  // while a modal dialog is open the rest of the page cannot take it.
  const wasEnlarged = useRef(false);
  useEffect(() => {
    if (wasEnlarged.current && !enlarged) triggerRef.current?.focus({ preventScroll: true });
    wasEnlarged.current = enlarged;
  }, [enlarged]);

  const diagram = outcome?.diagram ?? null;

  if (!diagram) {
    // Still drawing the first time, or it cannot be drawn: the code, as any other block.
    const failed = outcome !== null && outcome.code === code;
    return (
      <div className={styles.block} data-mermaid={failed ? 'error' : 'loading'}>
        <pre>
          <code>{code}</code>
        </pre>
        {failed && (
          <p className={styles.notice} role="note">
            No se pudo dibujar el diagrama.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={styles.block} data-mermaid="ready">
      <div className={styles.scroll}>
        <button
          ref={triggerRef}
          type="button"
          className={styles.diagram}
          style={{ minWidth: `${Math.round(diagram.width * MIN_SCALE)}px` }}
          aria-label="Ampliar diagrama"
          onClick={() => setEnlarged(true)}
          dangerouslySetInnerHTML={{ __html: diagram.svg }}
        />
      </div>
      {enlarged && (
        <dialog
          ref={dialogRef}
          className={styles.enlarged}
          aria-label="Diagrama ampliado"
          onClose={() => setEnlarged(false)}
          onKeyDown={(event) => {
            // The browser closes a modal dialog on Escape by itself; this covers what does not.
            if (event.key === 'Escape') close();
          }}
        >
          <div className={styles.toolbar}>
            <Button variant="secondary-dismiss" onClick={close}>
              Cerrar
            </Button>
          </div>
          <div className={styles.stage}>
            <div
              className={styles.canvas}
              style={enlargedSize(diagram)}
              dangerouslySetInnerHTML={{ __html: diagram.svg }}
            />
          </div>
        </dialog>
      )}
    </div>
  );
}
