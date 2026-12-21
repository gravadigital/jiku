import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { auth } from '@/lib/auth';
import NotFound from './not-found';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('./(loggedin)/AppShell', () => ({
  AppShell: ({ children, userName }: { children: React.ReactNode; userName: string }) => (
    <div data-testid="shell" data-user={userName}>
      {children}
    </div>
  ),
}));
vi.mock('@/shared/components/layout/NotFoundContent', () => ({
  NotFoundContent: () => <p>No encontramos esta página</p>,
}));

describe('app/not-found', () => {
  it('[ACC-21] with a session of the team, the 404 goes inside the shell', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['user'], name: 'Uriel Usuario' } } as never);
    render(await NotFound());
    expect(screen.getByTestId('shell')).toHaveAttribute('data-user', 'Uriel Usuario');
    expect(screen.getByText('No encontramos esta página')).toBeInTheDocument();
  });

  it('[ACC-21] without a session, the 404 goes in the frame of the pages outside the shell', async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    render(await NotFound());
    expect(screen.queryByTestId('shell')).toBeNull();
    expect(screen.getAllByRole('img', { name: 'Jiku' }).length).toBeGreaterThan(0);
    expect(screen.getByText('No encontramos esta página')).toBeInTheDocument();
  });

  it('[ACC-21] an external user does not get the shell', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['external-user'] } } as never);
    render(await NotFound());
    expect(screen.queryByTestId('shell')).toBeNull();
  });
});
