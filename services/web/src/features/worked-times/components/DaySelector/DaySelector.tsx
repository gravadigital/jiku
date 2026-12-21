'use client';

import { useMemo, useRef } from 'react';
import { cn } from '@/shared/utils/cn';
import { DEFAULT_TIME_ZONE, addDays, dayIn, weekdayOf } from '@/shared/utils/team-time-zone';
import { formatShortHours } from '../../utils/formatMinutes';
import styles from './DaySelector.module.scss';

type DayStatus = 'completed' | 'partial' | 'empty';

interface DaySelectorProps {
  readonly selectedDate: string;
  readonly onDayChange: (date: string) => void;
  /** «zona horaria del equipo», given by the server (requirement 708). */
  readonly timeZone?: string;
  readonly dailyMinutes?: Record<string, number>;
  /** «horas por día» × 60: a day reaching it is complete (HOR-09). */
  readonly completedThreshold?: number;
}

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const getDayStatus = (minutes: number | undefined, threshold: number): DayStatus => {
  if (!minutes || minutes === 0) return 'empty';
  if (minutes >= threshold) return 'completed';
  return 'partial';
};

// HOR-09: the three states, said in the card's text and not only by its colour.
const STATUS_LABEL: Record<DayStatus, string> = {
  completed: 'Carga completa',
  partial: 'Carga parcial',
  empty: 'Sin carga',
};

/**
 * The last 8 weekdays as the compact day cards of the design (`.dayc`, requirement 134): day,
 * number, hours loaded and state, complete in green and partial or empty in red.
 */
export function DaySelector({
  selectedDate,
  onDayChange,
  dailyMinutes = {},
  completedThreshold = 360,
  timeZone = DEFAULT_TIME_ZONE,
}: DaySelectorProps) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  // HOR-08 (requirement 708): the last 8 weekdays counted from the team's current day, in the team
  // time zone: between 21:00 and 24:00 in Buenos Aires a browser in UTC is already on tomorrow.
  const days = useMemo(() => {
    const today = dayIn(new Date(), timeZone);
    const allDays: { date: string; weekday: string; number: number; isToday: boolean }[] = [];
    let daysBack = 0;
    while (allDays.length < 8) {
      const day = addDays(today, -daysBack);
      const dayOfWeek = weekdayOf(day);
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        allDays.unshift({
          date: day,
          weekday: DAY_NAMES[dayOfWeek],
          number: Number(day.slice(8, 10)),
          isToday: daysBack === 0,
        });
      }
      daysBack++;
    }
    return allDays;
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
        const status = getDayStatus(minutes, completedThreshold);
        const selected = day.date === selectedDate;
        const fill = Math.min(100, Math.round((minutes / completedThreshold) * 100));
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
              [styles.ok]: status === 'completed',
              [styles.missing]: status !== 'completed',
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
            <span className={styles.status}>{STATUS_LABEL[status]}</span>
            <span className={styles.bar} aria-hidden="true">
              <i style={{ width: `${fill}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
