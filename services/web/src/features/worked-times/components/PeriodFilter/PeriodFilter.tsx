'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '@/shared/components/ui/Icon';
import { Input } from '@/shared/components/ui/Input';
import { Pop, PopOption } from '@/shared/components/ui/Pop';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { periodRange } from '../../utils/periods';
import styles from './PeriodFilter.module.scss';

type PeriodOption = 'this-week' | 'last-week' | 'this-month' | 'last-month' | 'custom';

interface PeriodFilterProps {
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly onPeriodChange: (dateFrom: string, dateTo: string) => void;
  /** «zona horaria del equipo», given by the server (HOR-16, requirement 708). */
  readonly timeZone?: string;
}

const PERIOD_OPTIONS: Array<{ value: PeriodOption; label: string }> = [
  { value: 'this-week', label: 'Esta semana' },
  { value: 'last-week', label: 'Semana pasada' },
  { value: 'this-month', label: 'Este mes' },
  { value: 'last-month', label: 'Mes pasado' },
  { value: 'custom', label: 'Rango personalizado' },
];

export function PeriodFilter({
  dateFrom,
  dateTo,
  onPeriodChange,
  timeZone = DEFAULT_TIME_ZONE,
}: PeriodFilterProps) {
  const [activePeriod, setActivePeriod] = useState<PeriodOption>('this-week');
  const [customFrom, setCustomFrom] = useState(dateFrom);
  const [customTo, setCustomTo] = useState(dateTo);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  const activeLabel = PERIOD_OPTIONS.find((option) => option.value === activePeriod)?.label;

  const handlePeriodClick = useCallback(
    (period: string) => {
      const typedPeriod = period as PeriodOption;
      setActivePeriod(typedPeriod);

      if (typedPeriod === 'custom') return;
      const range = periodRange(typedPeriod, timeZone);
      onPeriodChange(range.dateFrom, range.dateTo);
    },
    [onPeriodChange, timeZone]
  );

  const handleCustomFromChange = useCallback(
    (value: string) => {
      setCustomFrom(value);
      if (value && customTo) {
        onPeriodChange(value, customTo);
      }
    },
    [customTo, onPeriodChange]
  );

  const handleCustomToChange = useCallback(
    (value: string) => {
      setCustomTo(value);
      if (customFrom && value) {
        onPeriodChange(customFrom, value);
      }
    },
    [customFrom, onPeriodChange]
  );

  return (
    <div className={styles.container}>
      {/* The period of the design's report bar (`.qf`): the calendar, the period chosen and the
          menu of periods. «Período» names it for whoever does not see the calendar. */}
      <span className={styles.anchor}>
        <button
          ref={anchorRef}
          type="button"
          className={styles.qf}
          aria-label={`Período: ${activeLabel}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((current) => !current)}
        >
          <Icon name="calendar" size={14} />
          <span>{activeLabel}</span>
          <Icon name="chevronDown" size={14} />
        </button>
        <Pop
          open={open}
          onClose={close}
          anchorRef={anchorRef}
          id={menuId}
          role="menu"
          ariaLabel="Período"
        >
          {PERIOD_OPTIONS.map((option) => (
            <PopOption
              key={option.value}
              kind="radio"
              label={option.label}
              selected={option.value === activePeriod}
              onSelect={() => {
                handlePeriodClick(option.value);
                setOpen(false);
                anchorRef.current?.focus();
              }}
            />
          ))}
        </Pop>
      </span>

      {activePeriod === 'custom' && (
        <div className={styles.customRange}>
          <Input
            variant="date"
            label="Desde"
            value={customFrom}
            onChange={handleCustomFromChange}
          />
          <Input variant="date" label="Hasta" value={customTo} onChange={handleCustomToChange} />
        </div>
      )}
    </div>
  );
}
