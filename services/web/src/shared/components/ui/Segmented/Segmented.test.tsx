import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Segmented } from './Segmented';

const OPTIONS = [
  { value: 'semana', label: 'Semana' },
  { value: 'mes', label: 'Mes' },
];

describe('Segmented', () => {
  it('marks the chosen option as pressed', () => {
    render(<Segmented label="Período" options={OPTIONS} value="mes" onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Período' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mes' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Semana' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports the option chosen', async () => {
    const onChange = vi.fn();
    render(<Segmented label="Período" options={OPTIONS} value="mes" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Semana' }));
    expect(onChange).toHaveBeenCalledWith('semana');
  });

  it('[134-AC-01] draws the icon of an option before its label, keeping the label as its name', () => {
    render(
      <Segmented
        label="Visibilidad"
        options={[
          { value: 'interno', label: 'Interno', icon: 'lock' },
          { value: 'publico', label: 'Público', icon: 'globe' },
        ]}
        value="interno"
        onChange={vi.fn()}
      />,
    );
    const internal = screen.getByRole('button', { name: 'Interno' });
    expect(internal.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(screen.getByRole('button', { name: 'Público' }).querySelector('svg')).not.toBeNull();
  });

  it('(requirement 134) the strong tone marks the group, so the chosen one keeps --secondary in dark', () => {
    render(
      <Segmented
        label="Modo de asistencia"
        tone="strong"
        options={[
          { value: 'presente', label: 'Presente' },
          { value: 'ausente', label: 'Ausente' },
        ]}
        value="presente"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('group', { name: 'Modo de asistencia' }).className).toMatch(/strong/);
  });
});
