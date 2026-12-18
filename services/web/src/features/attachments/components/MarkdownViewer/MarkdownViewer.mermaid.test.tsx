import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMermaid } from '@/features/docs/components/MermaidDiagram/loadMermaid';
import { MarkdownViewer } from './MarkdownViewer';

vi.mock('@/features/docs/components/MermaidDiagram/loadMermaid', async (original) => {
  const actual =
    await original<typeof import('@/features/docs/components/MermaidDiagram/loadMermaid')>();
  return { ...actual, loadMermaid: vi.fn(actual.loadMermaid) };
});

const DIAGRAM = '```mermaid\nsequenceDiagram\n  Alice->>Bob: Hola\n```';
const OTHER_CODE = '```js\nconst a = 1;\n```';

beforeEach(() => vi.mocked(loadMermaid).mockClear());

describe('MarkdownViewer and mermaid blocks', () => {
  it('[DOC-23] a document draws its mermaid block and leaves the other code blocks as code', async () => {
    const { container } = render(
      <MarkdownViewer mode="document" content={`# Flujo\n\n${DIAGRAM}\n\n${OTHER_CODE}`} />
    );
    const diagram = await screen.findByRole('button', { name: 'Ampliar diagrama' });
    expect(diagram.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/Alice->>Bob/)).not.toBeInTheDocument();
    const blocks = container.querySelectorAll('pre');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toHaveTextContent('const a = 1;');
  });

  it('[DOC-23] a block without the mermaid mark is not drawn, whatever its content', async () => {
    render(
      <MarkdownViewer mode="document" content={'```\nsequenceDiagram\n  Alice->>Bob: Hola\n```'} />
    );
    expect(screen.getByText(/Alice->>Bob/)).toBeInTheDocument();
    expect(loadMermaid).not.toHaveBeenCalled();
  });

  it('[DOC-23] comments and descriptions keep showing a mermaid block as code', () => {
    const { container } = render(<MarkdownViewer content={DIAGRAM} />);
    expect(container.querySelector('pre')).toHaveTextContent('Alice->>Bob');
    expect(loadMermaid).not.toHaveBeenCalled();
  });

  it('[781-AC-01] a document without mermaid blocks does not load the diagram library', () => {
    render(<MarkdownViewer mode="document" content={`# Título\n\nTexto.\n\n${OTHER_CODE}`} />);
    expect(loadMermaid).not.toHaveBeenCalled();
  });

  it('[781-AC-01] the library is loaded only when a mermaid block is shown', async () => {
    render(<MarkdownViewer mode="document" content={DIAGRAM} />);
    await screen.findByRole('button', { name: 'Ampliar diagrama' });
    expect(loadMermaid).toHaveBeenCalled();
  });
});
