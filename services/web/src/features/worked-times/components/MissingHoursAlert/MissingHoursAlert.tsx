import { Icon } from '@/shared/components/ui/Icon';
import { shortDayLabel, type MissingDay } from '../../utils/days';
import { formatShortHours } from '../../utils/formatMinutes';
import styles from './MissingHoursAlert.module.scss';

interface MissingHoursAlertProps {
  /** The working days of the selector below the minimum, oldest first. */
  readonly days: readonly MissingDay[];
  readonly hoursPerDay: number;
}

/**
 * HOR-21: the `.miss` alert above the form, «Te faltan horas en {N} días: lun 19 (faltan 3h), … .
 * Cada día hábil necesita al menos {horas por día} h.». Nothing when no day is short.
 */
export function MissingHoursAlert({ days, hoursPerDay }: MissingHoursAlertProps) {
  if (days.length === 0) return null;
  const count = days.length === 1 ? '1 día' : `${days.length} días`;
  const list = days
    .map((day) => `${shortDayLabel(day.date)} (faltan ${formatShortHours(day.missingMinutes)})`)
    .join(', ');
  return (
    <div className={styles.miss} role="alert">
      <Icon name="warning" className={styles.icon} />
      <span>
        <b>{`Te faltan horas en ${count}:`}</b>{' '}
        {`${list}. Cada día hábil necesita al menos ${hoursPerDay} h.`}
      </span>
    </div>
  );
}
