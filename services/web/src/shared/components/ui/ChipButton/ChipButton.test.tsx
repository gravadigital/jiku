import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChipButton } from './ChipButton';

const OPTIONS = [
  { value: 'alta', label: 'Alta' },
  { value: 'baja', label: 'Baja' },
];

describe('ChipButton', () => {
  it('shows the field and its value, and opens the menu on click', async () => {
    render(<ChipButton label="Prioridad" options={OPTIONS} value="alta" onChange={vi.fn()} />);
    const chip = screen.getByRole('button', { name: /Prioridad.*Alta/ });
    expect(chip).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(chip);
    expect(chip).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Prioridad' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'Alta' })).toHaveAttribute('aria-checked', 'true');
  });

  it('closes after one choice and reports it', async () => {
    const onChange = vi.fn();
    render(<ChipButton label="Prioridad" options={OPTIONS} value={null} onChange={onChange} />);
    expect(screen.getByRole('button', { name: /Sin definir/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Prioridad/ }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Baja' }));
    expect(onChange).toHaveBeenCalledWith('baja');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps the menu open while picking several', async () => {
    const onChange = vi.fn();
    render(<ChipButton multiple label="Tipo" options={OPTIONS} value={['alta']} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Tipo/ }));
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Baja' }));
    expect(onChange).toHaveBeenCalledWith(['alta', 'baja']);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});
