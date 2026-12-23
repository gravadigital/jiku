import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Requirements from './page';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/requirements',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { roles: [] } } }),
  signOut: vi.fn(),
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('@/features/requirements', () => ({
  RequirementList: () => <div>tabla</div>,
}));

describe('Requirements (listado)', () => {
  it('TS-98 (S-060): muestra el título "Requisitos" como <h1> y el botón "Nuevo requisito"', () => {
    render(<Requirements />);

    expect(screen.getByRole('heading', { level: 1, name: 'Requisitos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo requisito' })).toBeInTheDocument();
  });

  it('[REQ-25] renders the listing, which reads its filters from the address (LIS-04)', () => {
    render(<Requirements />);

    expect(screen.getByText('tabla')).toBeInTheDocument();
  });
});
