import type { Mermaid } from 'mermaid';

/** Limits of DOC-E26: over either one the block is shown as code with the notice. */
export const MERMAID_MAX_SOURCE_LENGTH = 50_000;
export const MERMAID_MAX_EDGES = 500;

let instance: Promise<Mermaid> | null = null;

/**
 * The only place that imports Mermaid, and it does so on demand: a document without a `mermaid`
 * block never downloads the library (781-AC-01).
 *
 * `stricter` drops every external link and click callback (DOC-23: the diagram is static); HTML in
 * labels is never rendered by this build of Mermaid. `suppressErrorRendering` keeps Mermaid from
 * drawing its own error image: the product shows the code and its notice (DOC-E26).
 */
export function loadMermaid(): Promise<Mermaid> {
  instance ??= import('mermaid')
    .then(({ createMermaid }) => {
      const mermaid = createMermaid();
      mermaid.initialize({
        securityLevel: 'stricter',
        suppressErrorRendering: true,
        limits: { maxSourceLength: MERMAID_MAX_SOURCE_LENGTH, maxEdges: MERMAID_MAX_EDGES },
      });
      return mermaid;
    })
    .catch((error: unknown) => {
      // Not kept, so a later call asks again. In practice the bundler remembers a chunk that
      // failed to load, so what brings the diagrams back is reloading the page (DOC-E27).
      instance = null;
      throw error;
    });
  return instance;
}
