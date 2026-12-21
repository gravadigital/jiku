import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ErrorPage from './error';

describe('login/enter/error.tsx', () => {
  it('[134-AC-01] says the sign-in could not be completed, with the reason', () => {
    render(<ErrorPage error={{ message: 'Algo falló', name: 'Error' } as never} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'No pudimos completar el ingreso' })
    ).toBeInTheDocument();
    expect(screen.getByText('Algo falló')).toBeInTheDocument();
  });

  it('[134-AC-01] offers the way back to the sign-in', () => {
    render(<ErrorPage error={{ message: 'Algo falló', name: 'Error' } as never} />);

    expect(screen.getByRole('link', { name: 'Volver a intentar' })).toHaveAttribute('href', '/login');
  });
});
