import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { missingDays } from '../../utils/days';
import { MissingHoursAlert } from './MissingHoursAlert';

describe('MissingHoursAlert', () => {
  it('[HOR-21] says the days short of «horas por día» as the reference, with the warning icon', () => {
    const days = missingDays(
      ['2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21'],
      { '2026-10-19': 180, '2026-10-21': 450 },
      360
    );
    const { container } = render(<MissingHoursAlert days={days} hoursPerDay={6} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Te faltan horas en 2 días: lun 19 (faltan 3h), mar 20 (faltan 6h). Cada día hábil necesita al menos 6 h.'
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('[HOR-21] nothing when no working day is short', () => {
    render(<MissingHoursAlert days={[]} hoursPerDay={6} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
