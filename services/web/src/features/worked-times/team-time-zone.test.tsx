import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isOverdue } from '@/features/objectives/utils/objectiveHelpers';
import { calculateDaysLeft } from '@/shared/utils/calculate-days-left';
import { DaySelector } from './components/DaySelector';
import { PeriodFilter } from './components/PeriodFilter';
import { getWindowDates, teamToday } from './utils/days';
import { periodRange } from './utils/periods';

/**
 * Requirement 708 (DEC-31): the screens count «today» in the team time zone, never in the
 * browser's. Vitest runs with `TZ=UTC` (the browser here is in UTC), and the clock is fixed between
 * 21:00 and 24:00 in Buenos Aires, when UTC is already the next day: before 708 these screens
 * moved to tomorrow.
 */
const BA = 'America/Argentina/Buenos_Aires';

function at(instant: string) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(instant));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('«Carga de horas»: the day selector (HOR-08)', () => {
  it('[HOR-08] [708-AC-01] at 22:00 on Thursday in Buenos Aires (Friday in UTC) the last card is Thursday', () => {
    at('2026-12-04T01:00:00Z');
    render(
      <DaySelector
        selectedDate="2026-12-03"
        onDayChange={vi.fn()}
        dailyMinutes={{}}
        timeZone={BA}
      />
    );

    const chips = screen.getAllByRole('radio');
    expect(chips).toHaveLength(11);
    expect(chips[chips.length - 1]).toHaveTextContent('Jue 3');
    expect(chips[chips.length - 1]).toHaveTextContent('Hoy');
    expect(chips[0]).toHaveTextContent('Lun 23');
    expect(screen.queryByText(/Vie 4/)).toBeNull();
  });

  it('[HOR-08] [708-AC-01] the window and the default day are counted from the Buenos Aires day', () => {
    // Monday 2026-12-07 22:00 in Buenos Aires = Tuesday 2026-12-08 01:00 UTC.
    const now = new Date('2026-12-08T01:00:00Z');
    expect(teamToday(BA, now)).toBe('2026-12-07');
    expect(teamToday('UTC', now)).toBe('2026-12-08');
    expect(getWindowDates(BA, now)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ]);
    // Saturday 2026-12-05 22:00 in Buenos Aires = Sunday 01:00 UTC: Saturday is today, weekends included.
    expect(teamToday(BA, new Date('2026-12-06T01:00:00Z'))).toBe('2026-12-05');
  });
});

describe('«Reporte de horas»: the periods (HOR-16)', () => {
  // Monday 2026-11-30 22:00 in Buenos Aires = Tuesday 2026-12-01 01:00 UTC: still November there.
  const NOW = '2026-12-01T01:00:00Z';

  it('[HOR-16] [708-AC-01] at 22:00 on November 30 in Buenos Aires the periods are the Buenos Aires ones', () => {
    const now = new Date(NOW);
    expect(periodRange('this-week', BA, now)).toEqual({
      dateFrom: '2026-11-30',
      dateTo: '2026-12-06',
    });
    expect(periodRange('last-week', BA, now)).toEqual({
      dateFrom: '2026-11-23',
      dateTo: '2026-11-29',
    });
    expect(periodRange('this-month', BA, now)).toEqual({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    });
    expect(periodRange('last-month', BA, now)).toEqual({
      dateFrom: '2026-10-01',
      dateTo: '2026-10-31',
    });
    // In UTC it is already December.
    expect(periodRange('this-month', 'UTC', now)).toEqual({
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
    // January: «Mes pasado» is December of the previous year.
    expect(periodRange('last-month', BA, new Date('2027-01-15T12:00:00Z'))).toEqual({
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
  });

  it('[HOR-16] [708-AC-01] «Este mes» chosen at 22:00 on November 30 in Buenos Aires asks for November', async () => {
    at(NOW);
    const onPeriodChange = vi.fn();
    render(
      <PeriodFilter
        dateFrom="2026-11-30"
        dateTo="2026-12-06"
        onPeriodChange={onPeriodChange}
        timeZone={BA}
      />
    );

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: /Período/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Este mes' }));
    expect(onPeriodChange).toHaveBeenLastCalledWith('2026-11-01', '2026-11-30');
    await user.click(screen.getByRole('button', { name: /Período/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Esta semana' }));
    expect(onPeriodChange).toHaveBeenLastCalledWith('2026-11-30', '2026-12-06');
  });
});

describe('the deadline of a task (TAR-32)', () => {
  // Thursday 2026-12-03 22:00 in Buenos Aires = Friday 2026-12-04 01:00 UTC.
  const now = new Date('2026-12-04T01:00:00Z');
  const thursday = new Date(2026, 11, 3);
  const friday = new Date(2026, 11, 4);

  it('[TAR-32] [708-AC-01] at 22:00 in Buenos Aires a task due on Thursday is due today, not overdue', () => {
    expect(calculateDaysLeft(thursday, BA, now)).toBe(0);
    expect(isOverdue('activo', '2026-12-03', BA, now)).toBe(false);
    // Counted in UTC it was already a day late.
    expect(calculateDaysLeft(thursday, 'UTC', now)).toBe(-1);
    expect(isOverdue('activo', '2026-12-03', 'UTC', now)).toBe(true);
  });

  it('[TAR-32] [708-AC-01] at 22:00 in Buenos Aires a task due on Friday still has one weekday left', () => {
    expect(calculateDaysLeft(friday, BA, now)).toBe(1);
    expect(calculateDaysLeft(friday, 'UTC', now)).toBe(0);
  });
});
