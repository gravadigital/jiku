import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Input } from './Input';

describe('Input', () => {
  it('asocia el label al campo (TS-12)', () => {
    render(<Input label="Nombre del proyecto" value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Nombre del proyecto')).toBeInTheDocument();
  });

  it('marca la obligatoriedad de forma accesible (TS-13)', () => {
    render(<Input label="Nombre" required value="" onChange={vi.fn()} />);

    const input = screen.getByLabelText(/Nombre/);
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  it('con error string marca aria-invalid y enlaza el mensaje (TS-14)', () => {
    render(
      <Input
        label="Email"
        error="Ingresá un email válido"
        value="juan@"
        onChange={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Ingresá un email válido');
  });

  it('sin error no marca aria-invalid (TS-15)', () => {
    render(<Input label="Email" value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid', 'true');
  });

  // El calendario de la variant `date` lo dibuja el navegador dentro del propio
  // `type="date"`, y ES el control que abre el selector. Un icono decorativo nuestro se
  // sumaba al nativo: dos calendarios en el mismo campo, y el clickeable era sólo uno.
  it('variant date no dibuja icono propio: el del navegador es el control real (TS-16)', () => {
    const { container } = render(
      <Input variant="date" label="Fecha de cierre estimada" value="" onChange={vi.fn()} />,
    );

    expect(screen.getByLabelText('Fecha de cierre estimada')).toHaveAttribute('type', 'date');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('variant search sí conserva su lupa decorativa', () => {
    const { container } = render(
      <Input variant="search" label="Búsqueda" value="" onChange={vi.fn()} />,
    );

    expect(container.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
  });

  // El DS especifica que `date` ofrece un selector ademas de la escritura
  // (components/input.md, "Teclado"). Renderizaba `type="text"`: el icono de calendario
  // era decorativo, no abria nada, y el campo aceptaba cualquier texto.
  it('variant date renderiza un campo de fecha real, no texto (TS-17)', () => {
    render(<Input variant="date" label="Fecha" value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Fecha')).toHaveAttribute('type', 'date');
  });

  it('variant date emite el valor en formato ISO al cambiar (TS-17b)', () => {
    const onChange = vi.fn();
    render(<Input variant="date" label="Fecha" value="" onChange={onChange} />);

    const input = screen.getByLabelText('Fecha');
    expect(input).not.toHaveAttribute('readonly');

    fireEvent.change(input, { target: { value: '2026-09-07' } });

    expect(onChange).toHaveBeenCalledWith('2026-09-07');
  });

  it('las demas variantes siguen siendo campos de texto', () => {
    render(<Input label="Nombre" value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Nombre')).toHaveAttribute('type', 'text');
  });

  it('variant search renderiza lupa y placeholder configurable (TS-18)', () => {
    const { container } = render(
      <Input variant="search" label="Buscar" placeholder="Buscar proyecto" value="" onChange={vi.fn()} />,
    );

    expect(screen.getByLabelText('Buscar')).toHaveAttribute('placeholder', 'Buscar proyecto');
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('variant textarea renderiza un <textarea> (TS-19)', () => {
    render(<Input variant="textarea" label="Descripción" value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Descripción').tagName).toBe('TEXTAREA');
  });

  it('variant locked no es editable (TS-20)', async () => {
    const onChange = vi.fn();
    render(<Input variant="locked" label="Estado" value="Análisis" onChange={onChange} />);

    const input = screen.getByLabelText('Estado');
    expect(input).toHaveAttribute('readonly');

    await userEvent.type(input, 'x');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('propaga el valor escrito (TS-21)', async () => {
    const onChange = vi.fn();
    render(<Input label="Nombre" value="" onChange={onChange} />);

    await userEvent.type(screen.getByLabelText('Nombre'), 'EXO');

    expect(onChange).toHaveBeenCalledTimes(3);
  });

  // S-058: hideLabel oculta el label visualmente sin sacarlo del nombre accesible
  it('S-058: hideLabel mantiene el nombre accesible pero oculta el label en pantalla', () => {
    render(<Input label="Porcentaje" hideLabel value="" onChange={vi.fn()} />);

    expect(screen.getByLabelText('Porcentaje')).toBeInTheDocument();
    const label = screen.getByText('Porcentaje');
    expect(label.className).toMatch(/labelHidden/);
  });

  it('ariaLabel nombra el campo sin renderizar un <label> visible', () => {
    const { container } = render(
      <Input variant="date" label="Cierre estimado" ariaLabel="Cierre estimado" value="" onChange={vi.fn()} />
    );

    // El campo se sigue encontrando por su nombre accesible...
    expect(screen.getByLabelText('Cierre estimado')).toHaveAttribute('type', 'date');
    // ...pero el texto no queda duplicado en el DOM, que es el punto de la prop.
    expect(container.querySelector('label')).toBeNull();
    expect(screen.queryByText('Cierre estimado')).not.toBeInTheDocument();
  });

  it('[134-AC-01] draws the named icon at the start of the field', () => {
    const { container } = render(<Input label="Documentación" icon="link" value="" onChange={vi.fn()} />);

    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByLabelText('Documentación').className).toMatch(/withIcon/);
  });
});
