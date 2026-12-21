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
});
