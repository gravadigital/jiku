import React, { useEffect, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import NotFound from './not-found';
import { ShellFrame, StandaloneFrame } from './ShellFrame';

vi.mock('@/shared/components/layout/NotFoundContent', () => ({
  NotFoundContent: () => <h1>No encontramos esta página</h1>,
}));

function Frame({ children }: { readonly children: React.ReactNode }) {
  return (
    <ShellFrame
      sidebar={<nav aria-label="Navegación principal" />}
      topbar={<nav aria-label="Ruta" />}
      extras={<span data-testid="extras" />}
    >
      {children}
    </ShellFrame>
  );
}

describe('ShellFrame (requirement 134)', () => {
  it('[ACC-14] [ACC-20] frames a screen with the sidebar and the top bar', () => {
    render(<Frame><p>pantalla</p></Frame>);
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Ruta' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('pantalla');
  });

  it('[ACC-21] the 404 of a screen of the shell takes the sidebar and the top bar out of the DOM', () => {
    render(<Frame><NotFound /></Frame>);
    expect(screen.getByRole('heading', { name: 'No encontramos esta página' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Ruta' })).toBeNull();
    expect(screen.getByRole('banner')).toContainElement(screen.getAllByRole('img', { name: 'Jiku' })[0]);
    expect(screen.getByTestId('extras')).toBeInTheDocument();
  });

  it('[ACC-21] leaving the 404 brings the shell back, without remounting the content', () => {
    const mounts = vi.fn();
    function Screen() {
      const [notFound, setNotFound] = useState(true);
      useEffect(() => mounts(), []);
      return notFound ? (
        <StandaloneFrame>
          <button onClick={() => setNotFound(false)}>salir</button>
        </StandaloneFrame>
      ) : (
        <p>pantalla</p>
      );
    }
    render(<Frame><Screen /></Frame>);
    expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'salir' }));
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('pantalla');
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  it('[ACC-21] outside a ShellFrame StandaloneFrame only renders its content', () => {
    render(<StandaloneFrame><p>contenido</p></StandaloneFrame>);
    expect(screen.getByText('contenido')).toBeInTheDocument();
  });
});
