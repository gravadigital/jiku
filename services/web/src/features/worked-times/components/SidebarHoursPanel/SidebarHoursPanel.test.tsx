import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OPEN_WORKED_TIMES_EVENT } from '../../utils/openWorkedTimes';
import { SidebarHoursPanel } from './SidebarHoursPanel';
import type { SidebarHours } from '../../utils/sidebarHours';

const hours = (missingDays: string[], minutes: number, state: 'short' | 'complete' | 'weekend' = 'short'): SidebarHours => ({
  missingDays,
  today: { minutes, minimumMinutes: 360, state, ratio: Math.min(1, minutes / 360) },
});

describe('SidebarHoursPanel', () => {
  it('[HOR-25] the alert says the count and the days, oldest first, with «y» before the last', () => {
    render(<SidebarHoursPanel hours={hours(['2026-10-19', '2026-10-20', '2026-10-22'], 0)} />);
    const alert = screen.getByRole('link', { name: /Te faltan horas/ });
    expect(alert).toHaveTextContent('Te faltan horas en 3 días');
    expect(alert).toHaveTextContent('lun 19, mar 20 y jue 22');
    expect(alert).toHaveTextContent('Completar carga →');
    expect(alert).not.toHaveTextContent('hoy');
  });

  it('[HOR-25] one day: «en 1 día»', () => {
    render(<SidebarHoursPanel hours={hours(['2026-10-22'], 0)} />);
    expect(screen.getByRole('link', { name: /Te faltan horas/ })).toHaveTextContent('Te faltan horas en 1 díajue 22');
  });

  it('[HOR-25] the whole alert opens «Carga de horas» on its default day', () => {
    const listener = vi.fn();
    window.addEventListener(OPEN_WORKED_TIMES_EVENT, listener);
    render(<SidebarHoursPanel hours={hours(['2026-10-22'], 0)} />);
    const alert = screen.getByRole('link', { name: /Te faltan horas/ });
    expect(alert).toHaveAttribute('href', '/worked-times');
    fireEvent.click(alert);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_WORKED_TIMES_EVENT, listener);
  });

  it('[HOR-25] without missing days there is no alert', () => {
    render(<SidebarHoursPanel hours={hours([], 0)} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('[HOR-26] «Horas de hoy» with the minutes over «horas por día» and a bar in that proportion, red while short', () => {
    const { container } = render(<SidebarHoursPanel hours={hours([], 270)} />);
    const today = screen.getByRole('group', { name: 'Horas de hoy' });
    expect(today).toHaveTextContent('Horas de hoy4h 30m / 6h');
    expect(today).toHaveAttribute('data-state', 'short');
    const bar = container.querySelector('[data-bar]') as HTMLElement;
    expect(bar.style.width).toBe('75%');
  });

  it('[HOR-26] green once it reaches «horas por día», the bar full and no further', () => {
    const { container } = render(<SidebarHoursPanel hours={hours([], 450, 'complete')} />);
    expect(screen.getByRole('group', { name: 'Horas de hoy' })).toHaveAttribute('data-state', 'complete');
    expect(screen.getByRole('group', { name: 'Horas de hoy' })).toHaveTextContent('7h 30m / 6h');
    expect((container.querySelector('[data-bar]') as HTMLElement).style.width).toBe('100%');
  });

  it('[HOR-26] a Saturday or Sunday goes without red', () => {
    render(<SidebarHoursPanel hours={hours([], 0, 'weekend')} />);
    expect(screen.getByRole('group', { name: 'Horas de hoy' })).toHaveAttribute('data-state', 'weekend');
  });
});
