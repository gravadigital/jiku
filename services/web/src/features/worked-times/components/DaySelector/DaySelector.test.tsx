import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { DaySelector } from './DaySelector';

const formatDate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// El reloj se fija en un MIÉRCOLES, y no es cosmético: `DaySelector` sólo arma días hábiles
// (salta sábado y domingo), así que con el reloj real estos tests fallaban todos los fines de
// semana — "hoy" no estaba entre los chips renderizados y `aria-checked="true"` no matcheaba
// nada. Es la misma clase de dependencia del entorno que `TZ: 'UTC'` resuelve en el config de
// Vitest: un test que pasa de lunes a viernes y falla sábado y domingo no está midiendo el
// componente, está midiendo el calendario.
const MIERCOLES = new Date('2026-09-02T12:00:00Z');

beforeAll(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(MIERCOLES);
});

afterAll(() => {
  vi.useRealTimers();
});

const today = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

describe('DaySelector', () => {
  it('TS-84: renderiza un role="radiogroup" con un role="radio" por día, sin <button> crudos', () => {
    render(
      <DaySelector selectedDate={formatDate(today())} onDayChange={vi.fn()} dailyMinutes={{}} />
    );

    const group = screen.getByRole('radiogroup');
    expect(group).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.length).toBeGreaterThan(0);
  });

  it('TS-84: las flechas mueven la selección con wraparound', async () => {
    const user = userEvent.setup();
    const onDayChange = vi.fn();
    render(
      <DaySelector selectedDate={formatDate(today())} onDayChange={onDayChange} dailyMinutes={{}} />
    );

    const radios = screen.getAllByRole('radio');
    radios[0].focus();
    await user.keyboard('{ArrowRight}');

    expect(onDayChange).toHaveBeenCalled();
  });

  it('el día seleccionado se marca con aria-checked', () => {
    render(
      <DaySelector selectedDate={formatDate(today())} onDayChange={vi.fn()} dailyMinutes={{}} />
    );

    const checkedRadios = screen
      .getAllByRole('radio')
      .filter((r) => r.getAttribute('aria-checked') === 'true');
    expect(checkedRadios).toHaveLength(1);
  });

  it('[HOR-09] el estado del día se dice en el texto de la tarjeta, no sólo con el color', () => {
    const todayStr = formatDate(today());
    render(
      <DaySelector
        selectedDate={todayStr}
        onDayChange={vi.fn()}
        dailyMinutes={{ [todayStr]: 400 }}
        completedThreshold={360}
      />
    );

    const radios = screen.getAllByRole('radio');
    const selected = radios.find((r) => r.getAttribute('aria-checked') === 'true');
    expect(selected?.textContent).toMatch(/Completo/);
  });
});

describe('DaySelector — the load window of «Carga de horas» (requirement 789)', () => {
  // Wednesday 2026-09-02: the window goes from Sunday 2026-08-23 to it.
  const renderWindow = (dailyMinutes: Record<string, number>, threshold = 360) =>
    render(
      <DaySelector
        selectedDate="2026-09-02"
        onDayChange={vi.fn()}
        dailyMinutes={dailyMinutes}
        completedThreshold={threshold}
      />
    );

  it('[HOR-08] the 11 days of the window, weekends included, oldest first, today with «Hoy» and chosen', () => {
    renderWindow({});
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(11);
    const expected = ['Dom 23', 'Lun 24', 'Mar 25', 'Mié 26', 'Jue 27', 'Vie 28', 'Sáb 29', 'Dom 30', 'Lun 31', 'Mar 1', 'Mié 2'];
    expected.forEach((day, i) => expect(radios[i]).toHaveTextContent(day));
    expect(radios[10]).toHaveTextContent('Hoy');
    expect(radios[10]).toHaveAttribute('aria-checked', 'true');
    expect(screen.getAllByText('Hoy')).toHaveLength(1);
    // No future day, none before the window.
    expect(screen.queryByText(/Jue 3/)).toBeNull();
    expect(screen.queryByText(/Sáb 22/)).toBeNull();
  });

  it('[HOR-09] «Completo» when worked plus absences reach «horas por día», «Faltan {X}» on a short weekday, «No laborable» on a weekend', () => {
    renderWindow({ '2026-08-24': 360, '2026-08-25': 210, '2026-08-29': 120, '2026-09-01': 450 });
    const radios = screen.getAllByRole('radio');
    // Monday 24: 6h of 6h.
    expect(radios[1]).toHaveTextContent('6h');
    expect(radios[1]).toHaveTextContent('Completo');
    // Tuesday 25: 3h 30m.
    expect(radios[2]).toHaveTextContent('3h 30m');
    expect(radios[2]).toHaveTextContent('Faltan 2h 30m');
    // Wednesday 26, empty: short of the whole minimum.
    expect(radios[3]).toHaveTextContent('Faltan 6h');
    // Saturday 29 with 2h and Sunday 30 empty: never short.
    expect(radios[6]).toHaveTextContent('2h');
    expect(radios[6]).toHaveTextContent('No laborable');
    expect(radios[7]).toHaveTextContent('No laborable');
    // Tuesday 1: above the minimum.
    expect(radios[9]).toHaveTextContent('7h 30m');
    expect(radios[9]).toHaveTextContent('Completo');
    // Today, empty, is short too.
    expect(radios[10]).toHaveTextContent('Faltan 6h');
  });

  it('[HOR-09] the minimum is «horas por día»: with 8, 6h is short by 2h', () => {
    renderWindow({ '2026-08-24': 360 }, 480);
    expect(screen.getAllByRole('radio')[1]).toHaveTextContent('Faltan 2h');
  });
});
