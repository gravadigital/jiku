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
    expect(screen.getByRole('link', { name: 'Requisitos' })).toHaveAttribute(
      'href',
      '/requirements'
    );
    expect(screen.getByRole('link', { name: 'Portal clientes' })).toHaveAttribute(
      'href',
      '/projects/3'
    );
    expect(screen.queryByRole('link', { name: '#24' })).toBeNull();
  });

  it('[ACC-20] marks the last segment as the current page, with its full text as title', () => {
    render(
      <Breadcrumbs
        crumbs={[{ label: 'Proyectos', href: '/projects' }, { label: 'Un nombre largo' }]}
      />
    );
    const current = screen.getByText('Un nombre largo');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveAttribute('title', 'Un nombre largo');
  });

  it('[ACC-20] draws a group without address as plain text', () => {
    render(<Breadcrumbs crumbs={[{ label: 'Tiempo' }, { label: 'Carga de horas' }]} />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('Tiempo')).toBeInTheDocument();
  });

  it('[ACC-20] keeps the whole label of every segment before the last as its title, to be read when shortened with «…»', () => {
    render(
      <Breadcrumbs
        crumbs={[
          { label: 'Conectores' },
          { label: 'Documentación', href: '/docs' },
          { label: 'Arquitectura del portal de clientes', href: '/docs/01KE2E' },
          { label: 'Editar' },
        ]}
      />
    );
    expect(screen.getByText('Conectores')).toHaveAttribute('title', 'Conectores');
    expect(screen.getByRole('link', { name: 'Documentación' })).toHaveAttribute(
      'title',
      'Documentación'
    );
    expect(
      screen.getByRole('link', { name: 'Arquitectura del portal de clientes' })
    ).toHaveAttribute('title', 'Arquitectura del portal de clientes');
  });

  it('[ACC-20] tells the route how many segments come before the current page, so it keeps room for them before cutting it', () => {
    const { rerender } = render(
      <Breadcrumbs
        crumbs={[
          { label: 'Conectores' },
          { label: 'Documentación', href: '/docs' },
          { label: 'Un documento', href: '/docs/1' },
          { label: 'Editar' },
        ]}
      />
    );
    const list = screen.getByRole('list');
    expect(list.style.getPropertyValue('--crumbs-before')).toBe('3');
    rerender(<Breadcrumbs crumbs={[{ label: 'Proyectos' }]} />);
    expect(screen.getByRole('list').style.getPropertyValue('--crumbs-before')).toBe('0');
  });

  it('renders nothing without crumbs', () => {
    const { container } = render(<Breadcrumbs crumbs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
