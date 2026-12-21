import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import NotFound from './not-found';

vi.mock('@/shared/components/layout/NotFoundContent', () => ({
  NotFoundContent: () => <p>No encontramos esta página</p>,
}));

describe('app/not-found', () => {
  it('[ACC-21] the 404 renders standalone: the logo bar, without the sidebar or the top bar', () => {
    render(<NotFound />);
    expect(screen.getAllByRole('img', { name: 'Jiku' }).length).toBeGreaterThan(0);
    expect(screen.getByText('No encontramos esta página')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();
  });
});
