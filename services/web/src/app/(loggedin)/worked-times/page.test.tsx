import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { auth } from '@/lib/auth';
import WorkedTimes from './page';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/features/worked-times', () => ({
  WorkedTimesPage: () => <div data-testid="worked-times-page" />,
  LoadWindowSubtitle: () => (
    <>Podés cargar hasta 10 días hacia atrás · mínimo 6 h por día hábil</>
  ),
}));

describe('worked-times/page — TS-61, TS-62', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('[HOR-20] has no redirect of its own: the layout sends a client user to «Acceso no autorizado» (ACC-07)', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['external-user'] } } as any);

    await WorkedTimes();

    expect(redirect).not.toHaveBeenCalled();
    const content = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
    expect(content).not.toMatch(/redirect\(/);
  });

  it('[HOR-08] the screen is «Carga de horas»: its <h1> in the ViewHeader', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['admin'] } } as any);

    const element = await WorkedTimes();
    render(element);

    expect(screen.getByRole('heading', { level: 1, name: 'Carga de horas' })).toBeInTheDocument();
  });

  it('TS-62: no importa PageLayout', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
    expect(content).not.toMatch(/PageLayout/);
  });

  it('no queda un <main> anidado dentro del <main> del shell', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { roles: ['admin'] } } as any);

    const element = await WorkedTimes();
    const { container } = render(element);

    expect(container.querySelectorAll('main')).toHaveLength(0);
  });
});
