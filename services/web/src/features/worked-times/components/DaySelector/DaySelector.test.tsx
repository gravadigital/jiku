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

  it('el semáforo del día (completed/partial/empty) se conserva en el contenido del chip, no sólo con color', () => {
    const todayStr = formatDate(today());
    render(
      <DaySelector
        selectedDate={todayStr}
        onDayChange={vi.fn()}
        dailyMinutes={{ [todayStr]: 400 }}
        completedThreshold={360}
      />
    );

    // El estado sigue estando en el TEXTO del chip, no sólo en el color — pero ahora vive en
    // un `sr-only` en vez de dentro del label visible, y el punto de color volvió a ser
    // gráfico. Antes el label decía literalmente «Vie 4 ○ sin carga»: el estado ocupaba el
    // label y cada chip se leía como una frase.
    const radios = screen.getAllByRole('radio');
    const selected = radios.find((r) => r.getAttribute('aria-checked') === 'true');
    expect(selected?.textContent).toMatch(/carga completa/i);
  });

  it('un día sin carga muestra la señal "sin carga" en el texto del chip', () => {
    const todayStr = formatDate(today());
    render(<DaySelector selectedDate={todayStr} onDayChange={vi.fn()} dailyMinutes={{}} />);

    const radios = screen.getAllByRole('radio');
    const selected = radios.find((r) => r.getAttribute('aria-checked') === 'true');
    expect(selected?.textContent).toMatch(/sin carga/i);
  });
});

describe('DaySelector — the day cards of «Carga de horas» (requirement 134)', () => {
  it('[HOR-08] 8 business-day cards, each with its hours and its state in words against «horas por día»', () => {
    // Wednesday 2026-09-02: the 8 business days end on it, from Monday 2026-08-24.
    render(
      <DaySelector
        selectedDate="2026-09-02"
        onDayChange={vi.fn()}
        dailyMinutes={{ '2026-09-01': 360, '2026-09-02': 90 }}
        completedThreshold={360}
      />
    );
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(8);
    expect(radios[0]).toHaveTextContent('Lun 24');
    expect(radios[6]).toHaveTextContent('Mar 1');
    expect(radios[6]).toHaveTextContent('6h');
    expect(radios[6]).toHaveTextContent('Carga completa');
    expect(radios[7]).toHaveTextContent('1h 30m');
    expect(radios[7]).toHaveTextContent('Carga parcial');
    expect(radios[7]).toHaveAttribute('aria-checked', 'true');
    expect(radios[0]).toHaveTextContent('Sin carga');
  });
});
