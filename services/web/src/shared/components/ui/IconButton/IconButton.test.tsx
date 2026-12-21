import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from './IconButton';

describe('IconButton', () => {
  it('uses the label as accessible name and tooltip', () => {
    render(<IconButton icon="edit" label="Editar actor" />);
    const button = screen.getByRole('button', { name: 'Editar actor' });
    expect(button).toHaveAttribute('title', 'Editar actor');
  });

  it('calls onClick', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="logout" label="Cerrar sesión" tone="sidebar" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick when disabled', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="trash" label="Quitar" disabled onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
