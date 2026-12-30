'use client';

import { useMemo, useRef } from 'react';
import { cn } from '@/shared/utils/cn';
import { DEFAULT_TIME_ZONE, weekdayOf } from '@/shared/utils/team-time-zone';
import { dayStatus, getWindowDates, teamToday } from '../../utils/days';
import { formatShortHours } from '../../utils/formatMinutes';
import styles from './DaySelector.module.scss';

interface DaySelectorProps {
  readonly selectedDate: string;
  readonly onDayChange: (date: string) => void;
  /** «zona horaria del equipo», given by the server (requirement 708). */
  readonly timeZone?: string;
  /** Worked plus absence minutes of each day, by `YYYY-MM-DD`. */
  readonly dailyMinutes?: Record<string, number>;
  /** «horas por día» × 60: the minimum of a working day (HOR-09, DEC-35). */
  readonly completedThreshold?: number;
}

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/**
 * The 11 days of the load window as the compact day cards of the design (`.dayc`, HOR-08): the
 * team's current day and the 10 before it, weekends included, oldest first, each with its weekday,
 * number, hours loaded and state (HOR-09): «Completo» in green, «Faltan {X}» in red, «No laborable»
 * in grey with a dashed border.
 */
export function DaySelector({
  selectedDate,
  onDayChange,
  dailyMinutes = {},
  completedThreshold = 360,
  timeZone = DEFAULT_TIME_ZONE,
}: DaySelectorProps) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  // HOR-08 (requirement 708): counted from the team's current day, in the team time zone: between
  // 21:00 and 24:00 in Buenos Aires a browser in UTC is already on tomorrow.
  const days = useMemo(() => {
    const today = teamToday(timeZone);
    return getWindowDates(timeZone).map((date) => ({
      date,
      weekday: DAY_NAMES[weekdayOf(date)],
      number: Number(date.slice(8, 10)),
      isToday: date === today,
    }));
  }, [timeZone]);

  const move = (index: number) => {
    const next = (index + days.length) % days.length;
    refs.current[next]?.focus();
    onDayChange(days[next].date);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      move(index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(index - 1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onDayChange(days[index].date);
    }
  };

  return (
    <div role="radiogroup" aria-label="Elegir día a cargar" className={styles.days}>
      {days.map((day, index) => {
        const minutes = dailyMinutes[day.date] ?? 0;
        const status = dayStatus(day.date, minutes, completedThreshold);
        const selected = day.date === selectedDate;
        const fill =
          completedThreshold > 0
            ? Math.min(100, Math.round((minutes / completedThreshold) * 100))
            : 0;
        return (
          <div
            key={day.date}
            ref={(el) => {
              refs.current[index] = el;
            }}
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={cn(styles.day, {
              [styles.ok]: status.state === 'ok',
              [styles.missing]: status.state === 'falta',
              [styles.weekend]: status.state === 'finde',
              [styles.selected]: selected,
            })}
            onClick={() => onDayChange(day.date)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className={styles.top}>
              <span className={styles.weekday}>{day.weekday}</span>{' '}
              <span className={styles.number}>{day.number}</span>
              {day.isToday && <span className={styles.tag}>Hoy</span>}
              <span className={styles.hours}>{formatShortHours(minutes)}</span>
            </span>
            <span className={styles.status}>{status.label}</span>
            <span className={styles.bar} aria-hidden="true">
              <i style={{ width: `${fill}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
