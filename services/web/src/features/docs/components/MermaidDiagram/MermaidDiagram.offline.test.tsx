import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MermaidDiagram } from './MermaidDiagram';

// The download of the diagram library fails (no connection, a blocked script).
vi.mock('mermaid', () => {
  throw new Error('the diagram library could not be downloaded');
});

describe('MermaidDiagram without the diagram library', () => {
  it('[DOC-E27] shows the code of the block with the notice', async () => {
    const code = 'flowchart LR\n  A --> B';
    const { container } = render(<MermaidDiagram code={code} />);
    expect(await screen.findByText('No se pudo dibujar el diagrama.')).toBeInTheDocument();
    expect(container.querySelector('pre code')?.textContent).toBe(code);
    expect(screen.queryByRole('button', { name: 'Ampliar diagrama' })).not.toBeInTheDocument();
  });
});
