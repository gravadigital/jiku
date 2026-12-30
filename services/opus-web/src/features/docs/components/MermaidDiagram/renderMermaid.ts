import { loadMermaid } from './loadMermaid';

export type MermaidTheme = 'light' | 'dark';

export interface RenderedDiagram {
  /** Inert SVG markup: no links, no scripts, no event attributes, no embedded HTML. */
  readonly svg: string;
  /** Natural size of the drawing, in CSS pixels. */
  readonly width: number;
  readonly height: number;
}

const FORBIDDEN_ELEMENTS = 'script, foreignObject, iframe, object, embed, style';

/**
 * Second barrier after Mermaid's own security level: whatever it returns, what reaches the page
 * carries no link, no script and no event handler (DOC-23). Internal references (`#id`, used by
 * arrow markers) are the only `href` kept.
 */
export function makeInert(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('Mermaid did not return an SVG');
  root.querySelectorAll(FORBIDDEN_ELEMENTS).forEach((el) => el.remove());
  root.querySelectorAll('a').forEach((a) => a.replaceWith(...Array.from(a.childNodes)));
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const isLink = name === 'href' || name.endsWith(':href');
      if (name.startsWith('on') || (isLink && !attr.value.trim().startsWith('#'))) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(root);
}

/** Draws one `mermaid` block. Rejects when it cannot be drawn (syntax, limits, download). */
export async function renderMermaid(
  id: string,
  code: string,
  theme: MermaidTheme
): Promise<RenderedDiagram> {
  const mermaid = await loadMermaid();
  const result = await mermaid.render(id, code, {
    config: { theme: theme === 'dark' ? 'dark' : 'default' },
  });
  return { svg: makeInert(result.svg), width: result.width, height: result.height };
}
