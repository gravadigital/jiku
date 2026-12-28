import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundContent as NotFound } from './NotFoundContent';

const back = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/ruta-que-no-existe',
  useRouter: () => ({ back, push: vi.fn() }),
}));

describe('NotFoundContent (404)', () => {
  it('[ACC-21] says the page does not exist and shows the address asked for', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { level: 1, name: 'No encontramos esta página' })).toBeInTheDocument();
    expect(screen.getByText('/ruta-que-no-existe')).toBeInTheDocument();
    expect(screen.getByText(/no existe o fue movida/)).toBeInTheDocument();
  });

  it('[ACC-21] offers «Ir a Proyectos» and «Volver», which goes back in the history', async () => {
    render(<NotFound />);
    expect(screen.getByRole('link', { name: 'Ir a Proyectos' })).toHaveAttribute('href', '/projects');
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('[ACC-21] offers the shortcuts to Requisitos, Tareas, Carga de horas and Documentación', () => {
    render(<NotFound />);
    const expected: Record<string, string> = {
      Requisitos: '/requirements',
      Tareas: '/objectives',
      'Carga de horas': '/worked-times',
      Documentación: '/docs',
    };
    for (const [name, href] of Object.entries(expected)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });
});
