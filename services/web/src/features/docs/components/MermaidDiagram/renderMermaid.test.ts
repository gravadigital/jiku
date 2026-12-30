import { describe, expect, it } from 'vitest';
import { MERMAID_MAX_EDGES, MERMAID_MAX_SOURCE_LENGTH } from './loadMermaid';
import { makeInert, renderMermaid } from './renderMermaid';

const FLOW = 'flowchart LR\n  A[Inicio] --> B{Decide}\n  B -->|sí| C[Fin]';
const SEQUENCE = 'sequenceDiagram\n  Alice->>Bob: Hola\n  Bob-->>Alice: Chau';

const chain = (edges: number) =>
  `flowchart LR\n${Array.from({ length: edges }, (_, i) => `  n${i} --> n${i + 1}`).join('\n')}`;

const parse = (svg: string) =>
  new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;

describe('renderMermaid', () => {
  it.each([
    ['flowchart', FLOW],
    ['sequence', SEQUENCE],
    ['class', 'classDiagram\n  Animal <|-- Duck'],
    ['state', 'stateDiagram-v2\n  [*] --> Still\n  Still --> Moving'],
    ['entity-relationship', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places'],
    ['gantt', 'gantt\n  dateFormat YYYY-MM-DD\n  section A\n  Tarea :a1, 2026-01-01, 30d'],
  ])('[DOC-23] draws a %s diagram as an SVG with its natural width', async (_type, code) => {
    const diagram = await renderMermaid('t', code, 'light');
    expect(parse(diagram.svg).nodeName).toBe('svg');
    expect(diagram.width).toBeGreaterThan(0);
    expect(diagram.height).toBeGreaterThan(0);
  });

  it('[DOC-23] draws with the colors of the screen theme', async () => {
    const light = await renderMermaid('t', FLOW, 'light');
    const dark = await renderMermaid('t', FLOW, 'dark');
    expect(dark.svg).not.toBe(light.svg);
  });

  it('[DOC-23] the diagram is static: no links, click actions, scripts or HTML from the document', async () => {
    const code = [
      'flowchart LR',
      '  A["<b>negrita</b><img src=x onerror=alert(1)><script>alert(2)</script>"] --> B --> C',
      '  click A "https://example.com" "tip"',
      '  click B href "javascript:alert(1)"',
      '  click C "/docs/01J9Z3K8M2Q4R6T8V0W2Y4A6D1"',
    ].join('\n');
    const root = parse((await renderMermaid('t', code, 'light')).svg);
    expect(root.querySelector('a')).toBeNull();
    expect(root.querySelector('script, foreignObject, img, b')).toBeNull();
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.toLowerCase().startsWith('on')).toBe(false);
        if (attr.name === 'href' || attr.name.endsWith(':href')) expect(attr.value).toMatch(/^#/);
      }
    }
  });

  it('[DOC-23] a document cannot loosen the security of its own diagrams', async () => {
    const body = 'flowchart LR\n  A --> B\n  click A "https://example.com"\n  click B call alert()';
    const attempts = [
      `%%{init: {"securityLevel": "loose"}}%%\n${body}`,
      `---\nconfig:\n  securityLevel: loose\n---\n${body}`,
    ];
    for (const code of attempts) {
      const outcome = await renderMermaid('t', code, 'light').then(
        (diagram) => parse(diagram.svg),
        () => null
      );
      // Either it is refused, or it is drawn as inert as any other.
      if (outcome === null) continue;
      expect(outcome.querySelector('a, script, foreignObject')).toBeNull();
      expect(outcome.outerHTML).not.toMatch(/example\.com|alert\(|\son[a-z]+=/);
    }
  });

  it('[DOC-E26] rejects a block with a syntax error', async () => {
    await expect(renderMermaid('t', 'flowchart LR\n  A --', 'light')).rejects.toThrow();
    await expect(renderMermaid('t', 'esto no es un diagrama', 'light')).rejects.toThrow();
  });

  it('[DOC-E26] rejects a block over 500 connections and draws one with exactly 500', async () => {
    expect(MERMAID_MAX_EDGES).toBe(500);
    await expect(renderMermaid('t', chain(501), 'light')).rejects.toThrow();
    await expect(renderMermaid('t', chain(500), 'light')).resolves.toBeDefined();
  });

  it('[DOC-E26] rejects a block over 50,000 characters and draws one with exactly 50,000', async () => {
    expect(MERMAID_MAX_SOURCE_LENGTH).toBe(50_000);
    const withLength = (length: number) => {
      const frame = 'flowchart LR\n  A["x"] --> B';
      return frame.replace('x', 'x'.repeat(length - frame.length + 1));
    };
    expect(withLength(50_000)).toHaveLength(50_000);
    await expect(renderMermaid('t', withLength(50_001), 'light')).rejects.toThrow();
    await expect(renderMermaid('t', withLength(50_000), 'light')).resolves.toBeDefined();
  });
});

describe('makeInert', () => {
  it('[DOC-23] unwraps links, drops scripts, embedded HTML and event attributes, keeps internal references', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="x()">' +
      '<a href="https://example.com"><text onclick="x()">nodo</text></a>' +
      '<script>x()</script><foreignObject><div>html</div></foreignObject>' +
      '<use href="#marker"/><use xlink:href="https://example.com/x.svg#m"/></svg>';
    const root = parse(makeInert(svg));
    expect(root.querySelector('a, script, foreignObject')).toBeNull();
    expect(root.querySelector('text')?.textContent).toBe('nodo');
    expect(root.hasAttribute('onload')).toBe(false);
    expect(root.querySelector('text')?.hasAttribute('onclick')).toBe(false);
    const uses = root.querySelectorAll('use');
    expect(uses[0].getAttribute('href')).toBe('#marker');
    expect(uses[1].attributes).toHaveLength(0);
  });

  it('[DOC-E26] refuses what is not an SVG', () => {
    expect(() => makeInert('<p>no</p>')).toThrow();
  });
});
