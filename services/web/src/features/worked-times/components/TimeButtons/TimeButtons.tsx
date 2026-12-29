'use client';

import { Button } from '@/shared/components/ui/Button';
import { ChoiceChips } from '../ChoiceChips';
import styles from './TimeButtons.module.scss';

interface TimeButtonsProps {
  readonly selectedHours: number;
  readonly selectedMinutes: number;
  readonly onHoursChange: (hours: number) => void;
  readonly onMinutesChange: (minutes: number) => void;
  /** «horas por día»: the last hour chip; «Otro» goes from the next one up to 16 (HOR-12). */
  readonly hoursPerDay: number;
}

/** The most hours «Otro» reaches (HOR-12). */
export const MAX_OTHER_HOURS = 16;

const MINUTE_OPTIONS = [0, 10, 20, 30, 40, 50].map((m) => ({ value: String(m), label: String(m) }));
const OTHER = 'other';

/**
 * The time of a load (HOR-12): hour chips from 0 to «horas por día» and «Otro», which shows − / +
 * to choose from «horas por día» + 1 up to 16, and minute chips every 10 (`.chip-opt`, `.stepr` of
 * the design). «Otro» is chosen whenever the hours are above «horas por día», so editing a load of
 * more hours opens on it.
 */
export function TimeButtons({
  selectedHours,
  selectedMinutes,
  onHoursChange,
  onMinutesChange,
  hoursPerDay,
}: TimeButtonsProps) {
  const minOther = hoursPerDay + 1;
  const other = selectedHours > hoursPerDay;

  const hourOptions = [
    ...Array.from({ length: hoursPerDay + 1 }, (_, i) => ({ value: String(i), label: String(i) })),
    { value: OTHER, label: 'Otro' },
  ];

  const pickHours = (value: string) => {
    if (value === OTHER) {
      if (!other) onHoursChange(minOther);
      return;
    }
    onHoursChange(parseInt(value, 10));
  };

  const step = (delta: number) => {
    onHoursChange(Math.min(MAX_OTHER_HOURS, Math.max(minOther, selectedHours + delta)));
  };

  return (
    <div className={styles.rows}>
      <ChoiceChips
        caption
        mono
        label="Horas"
        options={hourOptions}
        value={other ? OTHER : String(selectedHours)}
        onChange={pickHours}
      >
        {other && (
          <span className={styles.stepper}>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Una hora menos"
              disabled={selectedHours <= minOther}
              onClick={() => step(-1)}
            >
              −
            </Button>
            <span className={styles.stepperValue} aria-live="polite">
              {selectedHours}
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Una hora más"
              disabled={selectedHours >= MAX_OTHER_HOURS}
              onClick={() => step(1)}
            >
              +
            </Button>
          </span>
        )}
      </ChoiceChips>
      <ChoiceChips
        caption
        mono
        label="Minutos"
        options={MINUTE_OPTIONS}
        value={String(selectedMinutes)}
        onChange={(value) => onMinutesChange(parseInt(value, 10) || 0)}
      />
    </div>
  );
}
