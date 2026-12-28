import { dayStatus, isWorkingDay } from './days';

/** The state of «Horas de hoy» (HOR-26): red while short on a working day, green once complete. */
export type TodayState = 'short' | 'complete' | 'weekend';

export interface TodayHours {
  /** Worked plus absence minutes of the team's current day. */
  readonly minutes: number;
  /** «horas por día» × 60 (DEC-35). */
  readonly minimumMinutes: number;
  readonly state: TodayState;
  /** How full the bar is, from 0 to 1. */
  readonly ratio: number;
}

export interface SidebarHours {
  /** The days before today, oldest first, that HOR-09 marks «Faltan {X}» (HOR-24, DEC-40). */
  readonly missingDays: readonly string[];
  readonly today: TodayHours;
}

/**
 * What the sidebar shows of the person's own hours (HOR-24, HOR-25, HOR-26), from the days of the
 * selector of «Carga de horas» (`windowDates`, oldest first, the last one today) and the worked
 * plus absence minutes of each day. Today never counts as missing until it ends (DEC-40): it only
 * shows in «Horas de hoy».
 */
export function sidebarHours(
  windowDates: readonly string[],
  dailyMinutes: Record<string, number>,
  minimumMinutes: number
): SidebarHours {
  const today = windowDates[windowDates.length - 1];
  const missingDays = windowDates
    .slice(0, -1)
    .filter((date) => dayStatus(date, dailyMinutes[date] ?? 0, minimumMinutes).state === 'falta');

  const minutes = dailyMinutes[today] ?? 0;
  let state: TodayState = 'weekend';
  if (isWorkingDay(today)) state = minutes >= minimumMinutes ? 'complete' : 'short';
  const ratio = minimumMinutes > 0 ? Math.min(1, minutes / minimumMinutes) : 1;

  return { missingDays, today: { minutes, minimumMinutes, state, ratio } };
}

/** «lun 19, mar 20 y jue 22» (HOR-25). */
export function joinDays(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}
