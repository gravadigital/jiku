import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Objectives from './page';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const tableProps = vi.fn();
vi.mock('@/features/objectives', () => ({
  ObjectivesTable: (props: unknown) => {
    tableProps(props);
    return <div>tabla</div>;
  },
  TaskListBar: () => <div>barra</div>,
}));

describe('Objectives (listado)', () => {
  it('TS-2 (S-067): muestra título "Tareas" y botón "Nueva tarea"', () => {
    render(<Objectives />);

    expect(screen.getByRole('heading', { name: 'Tareas' })).toBeInTheDocument();
    expect(screen.getByText('Nueva tarea')).toBeInTheDocument();
    expect(screen.getByText('barra')).toBeInTheDocument();
  });

  it('[708-AC-01] passes the team time zone, read on the server, to the table', () => {
    const original = process.env.JIKU_TIME_ZONE;
    process.env.JIKU_TIME_ZONE = 'Asia/Tokyo';
    try {
      render(<Objectives />);
      expect(tableProps).toHaveBeenLastCalledWith({ timeZone: 'Asia/Tokyo' });
    } finally {
      if (original === undefined) delete process.env.JIKU_TIME_ZONE;
      else process.env.JIKU_TIME_ZONE = original;
    }
  });
});
