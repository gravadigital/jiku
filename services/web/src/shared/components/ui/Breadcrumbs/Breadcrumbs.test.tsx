import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Breadcrumbs } from './Breadcrumbs';

describe('Breadcrumbs', () => {
  it('[ACC-20] links every segment before the last to its screen', () => {
    render(
      <Breadcrumbs
        crumbs={[
          { label: 'Requisitos', href: '/requirements' },
          { label: 'Portal clientes', href: '/projects/3' },
          { label: '#24', mono: true },
        ]}
      />
    );
    expect(screen.getByRole('navigation', { name: 'Ruta' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Requisitos' })).toHaveAttribute('href', '/requirements');
    expect(screen.getByRole('link', { name: 'Portal clientes' })).toHaveAttribute('href', '/projects/3');
    expect(screen.queryByRole('link', { name: '#24' })).toBeNull();
  });

  it('[ACC-20] marks the last segment as the current page, with its full text as title', () => {
    render(<Breadcrumbs crumbs={[{ label: 'Proyectos', href: '/projects' }, { label: 'Un nombre largo' }]} />);
    const current = screen.getByText('Un nombre largo');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveAttribute('title', 'Un nombre largo');
  });

  it('[ACC-20] draws a group without address as plain text', () => {
    render(<Breadcrumbs crumbs={[{ label: 'Tiempo' }, { label: 'Carga de horas' }]} />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('Tiempo')).toBeInTheDocument();
  });

  it('renders nothing without crumbs', () => {
    const { container } = render(<Breadcrumbs crumbs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
