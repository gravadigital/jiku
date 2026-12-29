import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Priority } from './Priority';

describe('Priority', () => {
  it('shows the label with its dot', () => {
    render(<Priority level="urgente" label="Urgente" />);
    expect(screen.getByText('Urgente').className).toMatch(/alta/);
  });

  it('maps media to its own family', () => {
    render(<Priority level="media" label="Media" />);
    expect(screen.getByText('Media').className).toMatch(/media/);
  });
});
