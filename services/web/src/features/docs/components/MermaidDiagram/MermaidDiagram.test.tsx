import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MermaidDiagram } from './MermaidDiagram';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const FLOW = 'flowchart LR\n  A[Inicio] --> B[Fin]';
const BROKEN = 'flowchart LR\n  A --';

const drawn = () => screen.findByRole('button', { name: 'Ampliar diagrama' });

describe('MermaidDiagram', () => {
  it('[DOC-23] shows the diagram instead of the code', async () => {
    const { container } = render(<MermaidDiagram code={FLOW} />);
    const trigger = await drawn();
    expect(trigger.querySelector('svg')).not.toBeNull();
    expect(trigger).toHaveTextContent('Inicio');
    expect(container.querySelector('pre')).toBeNull();
    expect(screen.queryByText('No se pudo dibujar el diagrama.')).not.toBeInTheDocument();
  });

  it('[DOC-23] keeps its size and scrolls sideways below 60% of its natural width', async () => {
    render(<MermaidDiagram code={FLOW} />);
    const trigger = await drawn();
    expect(trigger.style.minWidth).toMatch(/^min\(100%, \d+px\)$/);
  });

  it('[DOC-24] opens full screen on click and closes with «Cerrar», back on the diagram', async () => {
    render(<MermaidDiagram code={FLOW} />);
    const trigger = await drawn();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Diagrama ampliado' });
    expect(dialog).toHaveAttribute('open');
    expect(dialog.querySelector('svg')).not.toBeNull();
    // Never smaller than its natural size; it grows to fill the screen.
    expect(dialog.querySelector<HTMLElement>('svg')!.parentElement!.style.width).toMatch(
      /^max\(\d+px/
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('[DOC-24] the diagram is a button, so the keyboard opens it, and Escape closes it', async () => {
    render(<MermaidDiagram code={FLOW} />);
    const trigger = await drawn();
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('type', 'button');

    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('[DOC-E26] a block that cannot be drawn shows its code with the notice and no enlarged view', async () => {
    const { container } = render(<MermaidDiagram code={BROKEN} />);
    expect(await screen.findByText('No se pudo dibujar el diagrama.')).toBeInTheDocument();
    expect(container.querySelector('pre code')?.textContent).toBe(BROKEN);
    expect(screen.queryByRole('button', { name: 'Ampliar diagrama' })).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('[DOC-E26] a failing block does not affect the other diagrams', async () => {
    render(
      <>
        <MermaidDiagram code={BROKEN} />
        <MermaidDiagram code={FLOW} />
      </>
    );
    expect(await screen.findByText('No se pudo dibujar el diagrama.')).toBeInTheDocument();
    expect(await drawn()).toBeInTheDocument();
  });
});
