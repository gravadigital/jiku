import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon, ICON_NAMES } from './Icon';

describe('Icon', () => {
  it('is decorative without a label', () => {
    const { container } = render(<Icon name="clock" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('has an accessible name with a label', () => {
    render(<Icon name="lock" label="Bloqueado" />);
    expect(screen.getByRole('img', { name: 'Bloqueado' })).toBeInTheDocument();
  });

  it('draws every icon of the set on the 24px grid', () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
      expect(svg?.childElementCount).toBeGreaterThan(0);
      unmount();
    }
  });
});
