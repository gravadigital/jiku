'use client';

import { useState } from 'react';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { Button } from '@/shared/components/ui/Button';
import { ChoiceChips } from '../ChoiceChips';
import styles from './TimeButtons.module.scss';

interface TimeButtonsProps {
  readonly selectedHours: number;
  readonly selectedMinutes: number;
  readonly onHoursChange: (hours: number) => void;
  readonly onMinutesChange: (minutes: number) => void;
  readonly onSubmit: () => void;
  readonly canSubmit: boolean;
  readonly isSubmitting: boolean;
}

const MINUTE_OPTIONS = [0, 10, 20, 30, 40, 50].map((m) => ({ value: String(m), label: String(m) }));
const OTHER = 'other';

/**
 * The time of a load (HOR-12): hours from 0 to «horas por día» plus another value, and minutes
 * every 10, as the chips of the design (requirement 134); the total and «Cargar horas» below.
 */
export function TimeButtons({
  selectedHours,
  selectedMinutes,
  onHoursChange,
  onMinutesChange,
  onSubmit,
  canSubmit,
  isSubmitting,
}: TimeButtonsProps) {
  const { data: hoursPerDayData } = useHoursPerDay();
  const maxHours = hoursPerDayData?.hoursPerDay ?? 6;
  const [otherSelected, setOtherSelected] = useState(false);
  const [otherText, setOtherText] = useState('');

  const hourOptions = [
    ...Array.from({ length: maxHours + 1 }, (_, i) => ({ value: String(i), label: String(i) })),
    { value: OTHER, label: 'Otro' },
  ];
  const other = otherSelected || selectedHours > maxHours;

  const pickHours = (value: string) => {
    if (value === OTHER) {
      setOtherSelected(true);
      setOtherText(selectedHours > maxHours ? String(selectedHours) : '');
      return;
    }
    setOtherSelected(false);
    onHoursChange(parseInt(value, 10));
  };

  const typeOther = (text: string) => {
    setOtherText(text);
    const parsed = parseInt(text, 10);
    if (!isNaN(parsed) && parsed >= 0) onHoursChange(parsed);
  };

  const step = (delta: number) => {
    const current = parseInt(otherText, 10);
    const next = Math.max(0, (isNaN(current) ? maxHours : current) + delta);
    typeOther(String(next));
  };

  const totalMinutes = selectedHours * 60 + selectedMinutes;
  const displayHours = Math.floor(totalMinutes / 60);
  const displayMinutes = totalMinutes % 60;

  return (
    <div className={styles.container}>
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
                onClick={() => step(-1)}
              >
                −
              </Button>
              <input
                className={styles.stepperValue}
                inputMode="numeric"
                aria-label="Horas: valor libre"
                value={otherText}
                onChange={(event) => typeOther(event.target.value)}
              />
              <Button variant="ghost" size="sm" aria-label="Una hora más" onClick={() => step(1)}>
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

      <div className={styles.footer}>
        <span className={styles.total}>
          <span className={styles.totalLabel}>Total seleccionado:</span>{' '}
          <span className={styles.figure}>
            {displayHours}h {displayMinutes}min
          </span>
        </span>
        <Button onClick={onSubmit} disabled={!canSubmit} loading={isSubmitting}>
          Cargar horas
        </Button>
      </div>
    </div>
  );
}
