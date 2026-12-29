'use client';

import Link from 'next/link';
import { Icon } from '@/shared/components/ui/Icon';
import { cn } from '@/shared/utils/cn';
import { shortDayLabel } from '../../utils/days';
import { formatShortHours } from '../../utils/formatMinutes';
import { announceOpenWorkedTimes } from '../../utils/openWorkedTimes';
import { joinDays, type SidebarHours } from '../../utils/sidebarHours';
import styles from './SidebarHoursPanel.module.scss';

interface SidebarHoursPanelProps {
  readonly hours: SidebarHours;
}

/**
 * The top of the sidebar's footer (`.sb-alert` and «Horas de hoy» of sidebar.html): the alert of
 * the own missing days (HOR-25), without today (DEC-40), and today's hours over «horas por día»
 * with their bar (HOR-26).
 */
export function SidebarHoursPanel({ hours }: SidebarHoursPanelProps) {
  const { missingDays, today } = hours;
  const count = missingDays.length === 1 ? '1 día' : `${missingDays.length} días`;

  return (
    <>
      {missingDays.length > 0 && (
        // The whole alert opens «Carga de horas» on its default day, today (HOR-25, DEC-40).
        <Link href="/worked-times" className={styles.alert} onClick={announceOpenWorkedTimes}>
          <span className={styles.alertHead}>
            <Icon name="warning" size={14} className={styles.alertIcon} />
            {`Te faltan horas en ${count}`}
          </span>
          <span className={styles.alertDays}>{joinDays(missingDays.map(shortDayLabel))}</span>
          <span className={styles.alertLink}>Completar carga →</span>
        </Link>
      )}
      <div
        role="group"
        aria-label="Horas de hoy"
        className={cn(styles.today, styles[today.state])}
        data-state={today.state}
      >
        <div className={styles.todayRow}>
          <span>Horas de hoy</span>
          <span className={styles.todayValue}>
            {`${formatShortHours(today.minutes)} / ${formatShortHours(today.minimumMinutes)}`}
          </span>
        </div>
        <div className={styles.track} aria-hidden="true">
          <i className={styles.fill} data-bar style={{ width: `${Math.round(today.ratio * 100)}%` }} />
        </div>
      </div>
    </>
  );
}
