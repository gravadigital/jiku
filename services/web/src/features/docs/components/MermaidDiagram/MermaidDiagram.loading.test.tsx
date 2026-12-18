import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MermaidDiagram } from './MermaidDiagram';
import { renderMermaid, type RenderedDiagram } from './renderMermaid';

vi.mock('./renderMermaid', () => ({ renderMermaid: vi.fn() }));

const drawing = (label: string): RenderedDiagram => ({
  svg: `<svg xmlns="http://www.w3.org/2000/svg"><text>${label}</text></svg>`,
  width: 200,
  height: 100,
});

/** A drawing that finishes when the test says so. */
function pending() {
  let finish!: (diagram: RenderedDiagram) => void;
  const promise = new Promise<RenderedDiagram>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

describe('MermaidDiagram while a diagram is being drawn', () => {
  it('[DOC-23] shows the code of the block, without the notice, until the diagram is ready', async () => {
    const first = pending();
    vi.mocked(renderMermaid).mockReturnValueOnce(first.promise);
    const { container } = render(<MermaidDiagram code="flowchart LR" />);

    expect(container.querySelector('pre code')?.textContent).toBe('flowchart LR');
    expect(container.querySelector('[data-mermaid="loading"]')).not.toBeNull();
    expect(screen.queryByText('No se pudo dibujar el diagrama.')).not.toBeInTheDocument();

    await act(async () => first.finish(drawing('listo')));
    expect(await screen.findByRole('button', { name: 'Ampliar diagrama' })).toHaveTextContent(
      'listo'
    );
    expect(container.querySelector('pre')).toBeNull();
  });

  it('[DOC-23] in the preview, the previous drawing stays until the new one is ready', async () => {
    const first = pending();
    const second = pending();
    vi.mocked(renderMermaid).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { container, rerender } = render(<MermaidDiagram code="flowchart LR" />);
    await act(async () => first.finish(drawing('anterior')));
    const trigger = await screen.findByRole('button', { name: 'Ampliar diagrama' });
    expect(trigger).toHaveTextContent('anterior');

    // The author keeps typing: the block changes and is being drawn again.
    rerender(<MermaidDiagram code="flowchart TD" />);
    expect(screen.getByRole('button', { name: 'Ampliar diagrama' })).toHaveTextContent('anterior');
    expect(container.querySelector('pre')).toBeNull();

    await act(async () => second.finish(drawing('nuevo')));
    expect(screen.getByRole('button', { name: 'Ampliar diagrama' })).toHaveTextContent('nuevo');
  });
});
