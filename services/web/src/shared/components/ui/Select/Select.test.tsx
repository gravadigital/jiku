import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Select } from './Select';

describe('Select', () => {
  it('asocia el label al control (TS-22)', () => {
    render(
      <Select label="Cliente" options={[{ value: '1', label: 'EXO' }]} value="" onChange={vi.fn()} />,
    );

    expect(screen.getByRole('combobox', { name: 'Cliente' })).toBeInTheDocument();
  });

  it('abre el menú y muestra las opciones (TS-23)', async () => {
    render(
      <Select
        label="Estado"
        options={[
          { value: 'dev', label: 'Desarrollo' },
          { value: 'rev', label: 'Revisión' },
        ]}
        value=""
        onChange={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole('combobox'));

    expect(screen.getByRole('option', { name: 'Desarrollo' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Revisión' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
  });

  it('cerrado no expone las opciones (TS-24)', () => {
    render(
      <Select
        label="Estado"
        options={[{ value: 'dev', label: 'Desarrollo' }]}
        value=""
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole('option', { name: 'Desarrollo' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
  });

  it('single devuelve el value elegido (TS-25)', async () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Estado"
        options={[
          { value: 'dev', label: 'Desarrollo' },
          { value: 'rev', label: 'Revisión' },
        ]}
        value=""
        onChange={onChange}
      />,
    );

    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(screen.getByRole('option', { name: 'Desarrollo' }));

    expect(onChange).toHaveBeenCalledWith('dev');
  });

  it('es operable sólo con teclado (TS-26)', async () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Estado"
        options={[
          { value: 'dev', label: 'Desarrollo' },
          { value: 'rev', label: 'Revisión' },
        ]}
        value=""
        onChange={onChange}
      />,
    );

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith('rev');
  });

  it('Esc cierra el menú y devuelve el foco al control (TS-27)', async () => {
    render(
      <Select
        label="Estado"
        options={[{ value: 'dev', label: 'Desarrollo' }]}
        value=""
        onChange={vi.fn()}
      />,
    );

    const control = screen.getByRole('combobox');
    await userEvent.click(control);
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(control).toHaveFocus();
  });

  it('multiple renderiza un chip por valor, con acción de remoción etiquetada (TS-28)', () => {
    render(
      <Select
        variant="multiple"
        label="Estado"
        options={[
          { value: 'plan', label: 'Planificación' },
          { value: 'cola', label: 'En cola' },
        ]}
        value={['plan', 'cola']}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Quitar En cola' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quitar Planificación' })).toBeInTheDocument();
  });

  it('multiple quita un chip y devuelve el resto (TS-29)', async () => {
    const onChange = vi.fn();
    render(
      <Select
        variant="multiple"
        label="Estado"
        options={[
          { value: 'plan', label: 'Planificación' },
          { value: 'cola', label: 'En cola' },
        ]}
        value={['plan', 'cola']}
        onChange={onChange}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Quitar En cola' }));

    expect(onChange).toHaveBeenCalledWith(['plan']);
  });

  it('con error string marca aria-invalid y enlaza el mensaje (TS-30)', () => {
    render(
      <Select label="Cliente" error="Elegí un cliente" options={[]} value="" onChange={vi.fn()} />,
    );

    const control = screen.getByRole('combobox');
    expect(control).toHaveAttribute('aria-invalid', 'true');
    const describedBy = control.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Elegí un cliente');
  });

  it('locked no abre el menú (TS-31)', async () => {
    const onChange = vi.fn();
    render(
      <Select
        variant="locked"
        label="Estado"
        options={[{ value: 'a', label: 'Análisis' }]}
        value="a"
        onChange={onChange}
      />,
    );

    await userEvent.click(screen.getByRole('combobox'));

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('inline no exige label visible pero conserva nombre accesible (TS-32)', () => {
    render(
      <Select
        variant="inline"
        options={[{ value: '5', label: '5 por página' }]}
        value="5"
        onChange={vi.fn()}
      />,
    );

    const control = screen.getByRole('combobox');
    expect(control.getAttribute('aria-label') || control.textContent).toBeTruthy();
    expect(screen.queryByText('5 por página')?.tagName).not.toBe('LABEL');
  });

  it('no importa react-select directamente ni copia selectStyles/customStyles (TS-33)', () => {
    const source = fs.readFileSync(path.join(__dirname, 'Select.tsx'), 'utf-8');

    expect(source).not.toMatch(/from ['"]react-select['"]/);
    expect(source).not.toMatch(/selectStyles|customStyles/);
  });

  it('[134-AC-01] the required mark follows the label with no space before the «*»', () => {
    const { container } = render(<Select label="Tipo" required options={[]} value="" onChange={vi.fn()} />);

    expect(container.querySelector('label')?.textContent).toBe('Tipo*');
  });

  it('[134-AC-01] draws a leading icon when given one, in single and multiple', () => {
    const { rerender } = render(
      <Select label="Proyecto" icon="search" searchable options={[]} value="" onChange={vi.fn()} />,
    );
    expect(screen.getByRole('combobox', { name: 'Proyecto' }).querySelectorAll('svg')).toHaveLength(2);

    rerender(<Select variant="multiple" label="Proyecto" icon="projects" options={[]} value={[]} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Proyecto' }).querySelectorAll('svg')).toHaveLength(2);
  });

  it('[134-AC-01] without an icon only the chevron is drawn', () => {
    render(<Select label="Proyecto" options={[]} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Proyecto' }).querySelectorAll('svg')).toHaveLength(1);
  });

  it('[134-AC-01] multiple with chipAvatar leads each chip with the initials of the person', () => {
    render(
      <Select
        variant="multiple"
        label="Responsables"
        chipAvatar
        options={[{ value: '1', label: 'Manuel Pissolito' }]}
        value={['1']}
        onChange={vi.fn()}
      />,
    );

    const remove = screen.getByRole('button', { name: 'Quitar Manuel Pissolito' });
    expect(remove.parentElement).toHaveTextContent('MPManuel Pissolito');
  });

  it('(requirement 134) without a placeholder, the option whose value is empty shows as the value', () => {
    render(
      <Select
        label="Tipo"
        options={[
          { value: '', label: 'Sin tipo' },
          { value: 'mejora', label: 'Mejora' },
        ]}
        value=""
        onChange={vi.fn()}
      />,
    );
    const value = screen.getByRole('combobox', { name: 'Tipo' });
    expect(value).toHaveTextContent('Sin tipo');
    expect(value.querySelector('[class*="placeholder"]')).toBeNull();
  });

  it('(requirement 134) with a placeholder, an empty value still shows the placeholder', () => {
    render(
      <Select
        label="Cliente"
        placeholder="Sin cliente"
        options={[{ value: '', label: 'Sin cliente' }]}
        value=""
        onChange={vi.fn()}
      />,
    );
    const value = screen.getByRole('combobox', { name: 'Cliente' });
    expect(value.querySelector('[class*="placeholder"]')).toHaveTextContent('Sin cliente');
  });

  it('(requirement 134) the meta of the chosen option leads its label in the value, muted', () => {
    render(
      <Select
        label="Requisito"
        options={[{ value: '54', label: 'Salida a producción', meta: '#54' }]}
        value="54"
        onChange={vi.fn()}
      />,
    );
    const value = screen.getByRole('combobox', { name: 'Requisito' });
    expect(value).toHaveTextContent('#54 Salida a producción');
    expect(value.querySelector('[class*="meta"]')).toHaveTextContent('#54');
  });
});

describe('Select — shortcut (requirement 789)', () => {
  const options = [
    { value: 'a', label: 'Proyectos — Alpha (ALP)' },
    { value: 'b', label: 'Proyectos — Beta (BET)' },
  ];

  it('[789-AC-01] shows the key in place of the chevron and opens with it from the page, not while typing in a field', async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Nota" />
        <Select label="Destino" searchable shortcut="/" options={options} value="" onChange={vi.fn()} />
      </>
    );
    expect(screen.getByText('/')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Nota'));
    await user.keyboard('/');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nota')).toHaveValue('/');

    await user.click(document.body);
    await user.keyboard('/');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
  });
});
