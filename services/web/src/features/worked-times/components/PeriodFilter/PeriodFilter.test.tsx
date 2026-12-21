import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { PeriodFilter } from './PeriodFilter';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));

async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: /Período/ }));
  await user.click(screen.getByRole('menuitemradio', { name }));
}

describe('PeriodFilter', () => {
  it('[HOR-16] the 5 periods are the options of the «Período» menu, «Esta semana» first and chosen', async () => {
    const user = userEvent.setup();
    render(<PeriodFilter dateFrom="2026-09-01" dateTo="2026-09-07" onPeriodChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Período/ })).toHaveTextContent('Esta semana');
    await user.click(screen.getByRole('button', { name: /Período/ }));
    const radios = screen.getAllByRole('menuitemradio');
    expect(radios).toHaveLength(5);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    expect(radios.map((r) => r.textContent)).toEqual([
      'Esta semana',
      'Semana pasada',
      'Este mes',
      'Mes pasado',
      'Rango personalizado',
    ]);
  });

  it('TS-87: elegir el período personalizado muestra dos Input variant date con label asociado', async () => {
    const user = userEvent.setup();
    render(<PeriodFilter dateFrom="2026-09-01" dateTo="2026-09-07" onPeriodChange={vi.fn()} />);

    await choose(user, 'Rango personalizado');

    expect(screen.getByLabelText('Desde')).toBeInTheDocument();
    expect(screen.getByLabelText('Hasta')).toBeInTheDocument();
  });

  // TS-87 comprobaba que no hubiera `<input>` CRUDO (sin pasar por el DS), pero lo asertaba
  // por `type="date"` — que era correcto sólo mientras `Input variant="date"` renderizaba
  // `type="text"`. Arreglada esa variante, el campo del DS es un `type="date"` legítimo: lo
  // que hay que verificar es que venga del componente, no que el tipo no exista.
  it('TS-87: los campos de rango vienen del Input del DS, no de un <input> crudo', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PeriodFilter dateFrom="2026-09-01" dateTo="2026-09-07" onPeriodChange={vi.fn()} />
    );

    await choose(user, 'Rango personalizado');

    const desde = screen.getByLabelText('Desde');
    expect(desde).toHaveAttribute('type', 'date');
    // La clase hasheada del módulo del DS es la marca de que salió del componente.
    expect(desde.className).toMatch(/_field_/);
    expect(container.querySelectorAll('input[type="date"]')).toHaveLength(2);
  });

  it('elegir "Semana pasada" dispara onPeriodChange con el rango correspondiente', async () => {
    const user = userEvent.setup();
    const onPeriodChange = vi.fn();
    render(
      <PeriodFilter dateFrom="2026-09-01" dateTo="2026-09-07" onPeriodChange={onPeriodChange} />
    );

    await choose(user, 'Semana pasada');

    expect(onPeriodChange).toHaveBeenCalledWith(expect.any(String), expect.any(String));
  });

  it('cambiar la fecha "Desde" en el rango personalizado dispara onPeriodChange', async () => {
    const user = userEvent.setup();
    const onPeriodChange = vi.fn();
    render(
      <PeriodFilter dateFrom="2026-09-01" dateTo="2026-09-07" onPeriodChange={onPeriodChange} />
    );

    await choose(user, 'Rango personalizado');
    const desde = screen.getByLabelText('Desde');
    await user.clear(desde);
    await user.type(desde, '2026-09-10');

    expect(onPeriodChange).toHaveBeenCalled();
  });
});
