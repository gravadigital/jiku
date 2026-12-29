import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChipOption } from './ChipOption';

describe('ChipOption', () => {
  it('exposes its state as pressed and toggles on click', async () => {
    const onToggle = vi.fn();
    render(<ChipOption label="Bug" selected onToggle={onToggle} />);
    const chip = screen.getByRole('button', { name: 'Bug' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
