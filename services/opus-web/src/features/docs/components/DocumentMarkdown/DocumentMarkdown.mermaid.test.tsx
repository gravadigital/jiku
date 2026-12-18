import { render, screen } from '@testing-library/react';
import { loadMermaid } from '../MermaidDiagram/loadMermaid';
import { DocumentMarkdown } from './DocumentMarkdown';

vi.mock('../MermaidDiagram/loadMermaid', async (original) => {
  const actual = await original<typeof import('../MermaidDiagram/loadMermaid')>();
  return { ...actual, loadMermaid: vi.fn(actual.loadMermaid) };
});

const DOC_ID = '01JC7Z4X9QH2M5N8R3T6V0W1YA';
const DIAGRAM = '```mermaid\nsequenceDiagram\n  Alice->>Bob: Hola\n```';
const OTHER_CODE = '```js\nconst a = 1;\n```';

beforeEach(() => vi.mocked(loadMermaid).mockClear());

describe('DocumentMarkdown and mermaid blocks', () => {
  it('[DOC-23] a portal document draws its mermaid block and leaves the other code blocks as code', async () => {
    const { container } = render(
      <DocumentMarkdown documentId={DOC_ID} content={`# Flujo\n\n${DIAGRAM}\n\n${OTHER_CODE}`} />
    );
    const diagram = await screen.findByRole('button', { name: 'Ampliar diagrama' });
    expect(diagram.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/Alice->>Bob/)).not.toBeInTheDocument();
    const blocks = container.querySelectorAll('pre');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toHaveTextContent('const a = 1;');
  });

  it('[DOC-23] a block without the mermaid mark is not drawn, whatever its content', () => {
    render(
      <DocumentMarkdown
        documentId={DOC_ID}
        content={'```\nsequenceDiagram\n  Alice->>Bob: Hola\n```'}
      />
    );
    expect(screen.getByText(/Alice->>Bob/)).toBeInTheDocument();
    expect(loadMermaid).not.toHaveBeenCalled();
  });

  it('[DOC-E26] a block with an error shows its code with the notice, and the next diagram is drawn', async () => {
    render(
      <DocumentMarkdown
        documentId={DOC_ID}
        content={`\`\`\`mermaid\nflowchart LR\n  A --\n\`\`\`\n\n${DIAGRAM}`}
      />
    );
    expect(await screen.findByText('No se pudo dibujar el diagrama.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Ampliar diagrama' })).toBeInTheDocument();
  });

  it('[781-AC-01] a document without mermaid blocks does not load the diagram library', () => {
    render(
      <DocumentMarkdown documentId={DOC_ID} content={`# Título\n\nTexto.\n\n${OTHER_CODE}`} />
    );
    expect(loadMermaid).not.toHaveBeenCalled();
  });

  it('[781-AC-01] the library is loaded only when a mermaid block is shown', async () => {
    render(<DocumentMarkdown documentId={DOC_ID} content={DIAGRAM} />);
    await screen.findByRole('button', { name: 'Ampliar diagrama' });
    expect(loadMermaid).toHaveBeenCalled();
  });
});
