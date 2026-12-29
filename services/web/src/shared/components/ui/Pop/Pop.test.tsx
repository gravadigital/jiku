import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pop, PopOption } from './Pop';

describe('Pop', () => {
  it('renders nothing while closed', () => {
    render(
      <Pop open={false} onClose={vi.fn()}>
        contenido
      </Pop>
    );
    expect(screen.queryByText('contenido')).toBeNull();
  });

  it('closes on Escape and on a click outside, not on a click inside', () => {
    const onClose = vi.fn();
    render(
      <div>
        <span>afuera</span>
        <Pop open onClose={onClose}>
          <span>adentro</span>
        </Pop>
      </div>
    );
    fireEvent.mouseDown(screen.getByText('adentro'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByText('afuera'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('exposes the chosen option as checked and reports the choice', async () => {
    const onSelect = vi.fn();
    render(
      <Pop open onClose={vi.fn()} role="menu">
        <PopOption label="Alta" selected onSelect={vi.fn()} />
        <PopOption label="Baja" onSelect={onSelect} />
      </Pop>
    );
    expect(screen.getByRole('menuitemradio', { name: 'Alta' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Baja' }));
    expect(onSelect).toHaveBeenCalled();
  });
});
