import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MiniTrack } from './MiniTrack';

const STEPS = [
  { key: 'analisis', label: 'Análisis' },
  { key: 'planificacion', label: 'Planificación' },
  { key: 'desarrollo', label: 'Desarrollo' },
  { key: 'revision', label: 'Revisión' },
];

describe('MiniTrack', () => {
  it('draws one diamond per step, without names, and says the current stage', () => {
    const { container } = render(<MiniTrack steps={STEPS} currentKey="desarrollo" />);
    expect(
      screen.getByRole('img', { name: 'Ciclo de vida: Desarrollo, etapa 3 de 4' })
    ).toBeInTheDocument();
    const states = Array.from(container.querySelectorAll('[data-state]')).map((el) =>
      el.getAttribute('data-state')
    );
    expect(states).toEqual(['done', 'done', 'now', 'pending']);
    expect(screen.queryByText('Desarrollo')).toBeNull();
  });

  it('draws every step as done for a terminal state outside the cycle', () => {
    const { container } = render(<MiniTrack steps={STEPS} currentKey="resuelto" />);
    expect(container.querySelectorAll('[data-state="done"]')).toHaveLength(4);
  });
});
