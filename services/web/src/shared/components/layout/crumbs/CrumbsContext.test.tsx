import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrumbsProvider, PageCrumbs, useCrumbs } from './CrumbsContext';

const pathnameMock = vi.fn(() => '/projects/3');
vi.mock('next/navigation', () => ({ usePathname: () => pathnameMock() }));

function Shown() {
  return <span data-testid="crumbs">{useCrumbs().map((c) => c.label).join(' / ')}</span>;
}

describe('CrumbsProvider', () => {
  beforeEach(() => pathnameMock.mockReturnValue('/projects/3'));

  it('[ACC-20] shows the default crumbs of the route when the page sets none', () => {
    render(
      <CrumbsProvider>
        <Shown />
      </CrumbsProvider>
    );
    expect(screen.getByTestId('crumbs')).toHaveTextContent('Proyectos / #3');
  });

  it('[ACC-20] a page replaces them with its own', () => {
    render(
      <CrumbsProvider>
        <PageCrumbs crumbs={[{ label: 'Proyectos', href: '/projects' }, { label: 'Portal clientes' }]} />
        <Shown />
      </CrumbsProvider>
    );
    expect(screen.getByTestId('crumbs')).toHaveTextContent('Proyectos / Portal clientes');
  });

  it('[ACC-20] the page crumbs leave with the page', () => {
    const { rerender } = render(
      <CrumbsProvider>
        <PageCrumbs crumbs={[{ label: 'Otra cosa' }]} />
        <Shown />
      </CrumbsProvider>
    );
    rerender(
      <CrumbsProvider>
        <Shown />
      </CrumbsProvider>
    );
    expect(screen.getByTestId('crumbs')).toHaveTextContent('Proyectos / #3');
  });
});
