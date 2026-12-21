'use client';

import React, { useCallback, useState } from 'react';
import { ChipButton } from '@/shared/components/ui/ChipButton';
import { Input } from '@/shared/components/ui/Input';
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
      {/* The period of the design's report bar: one chip that opens the menu of periods. */}
      <ChipButton
        label="Período"
        options={PERIOD_OPTIONS}
        value={activePeriod}
        onChange={handlePeriodClick}
      />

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
