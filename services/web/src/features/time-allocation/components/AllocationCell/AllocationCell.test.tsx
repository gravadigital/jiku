import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AllocationCell } from './AllocationCell';

const props = {
  cellId: '1-10',
  personName: 'Ana Gomez',
  projectName: 'Proyecto X',
  minutes: 900,
  hoursPerDay: 6,
  editable: true,
  open: false,
  onOpen: vi.fn(),
  onClose: vi.fn(),
  onPick: vi.fn(),
};

describe('AllocationCell', () => {
  it('[704-AC-03] one node per cell for the keyboard: a button named after the person and the project, no <label>', () => {
    const { container } = render(<AllocationCell {...props} />);
    expect(
      screen.getByRole('button', { name: 'Horas de Ana Gomez en Proyecto X' })
    ).toHaveAttribute('aria-haspopup', 'menu');
    expect(container.querySelector('label')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
  });

  it('[ASG-05] a click asks to open its menu; a value picked is passed in minutes', () => {
    const onOpen = vi.fn();
    const onPick = vi.fn();
    const { rerender } = render(<AllocationCell {...props} onOpen={onOpen} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith('1-10');

    rerender(<AllocationCell {...props} onOpen={onOpen} onPick={onPick} open />);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^21h/ }));
    expect(onPick).toHaveBeenCalledWith('1-10', 1260);
  });

  it('[ASG-11] read-only, it is no button', () => {
    render(<AllocationCell {...props} editable={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTitle('Ana Gomez · Proyecto X · 15h')).toHaveTextContent('15h50%');
  });

  it('[ASG-05] the open menu follows its cell when the window scrolls or resizes', () => {
    const onClose = vi.fn();
    render(<AllocationCell {...props} open onClose={onClose} />);
    const button = screen.getByRole('button', { name: 'Horas de Ana Gomez en Proyecto X' });
    const anchor = screen.getByRole('menu').parentElement!;
    expect(anchor.style.top).toBe('0px');
    button.getBoundingClientRect = () =>
      ({ top: 120, left: 40, width: 96, height: 38, bottom: 158, right: 136 }) as DOMRect;
    act(() => {
      fireEvent.scroll(window);
    });
    expect(anchor.style.top).toBe('120px');
    expect(anchor.style.left).toBe('40px');
    act(() => {
      fireEvent(window, new Event('resize'));
    });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
