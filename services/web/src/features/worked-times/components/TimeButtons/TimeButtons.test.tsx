import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TimeButtons } from './TimeButtons';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));

const defaultProps = {
  selectedHours: 0,
  selectedMinutes: 0,
  onHoursChange: vi.fn(),
  onMinutesChange: vi.fn(),
  hoursPerDay: 6,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TimeButtons', () => {
  it('TS-86: las opciones de horas y minutos son role="radio" dentro de sus role="radiogroup"', () => {
    render(<TimeButtons {...defaultProps} />);

    const groups = screen.getAllByRole('radiogroup');
    expect(groups.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
  });

  it('no quedan <input> crudos para las horas', () => {
    const { container } = render(<TimeButtons {...defaultProps} selectedHours={8} />);
    expect(container.querySelector('input')).not.toBeInTheDocument();
  });

  it('elegir una hora dispara onHoursChange', async () => {
    const user = userEvent.setup();
    const onHoursChange = vi.fn();
    render(<TimeButtons {...defaultProps} onHoursChange={onHoursChange} />);

    await user.click(screen.getByRole('radio', { name: '2' }));
    expect(onHoursChange).toHaveBeenCalledWith(2);
  });

  it('elegir un minuto dispara onMinutesChange', async () => {
    const user = userEvent.setup();
    const onMinutesChange = vi.fn();
    render(<TimeButtons {...defaultProps} onMinutesChange={onMinutesChange} />);

    await user.click(screen.getByRole('radio', { name: '30' }));
    expect(onMinutesChange).toHaveBeenCalledWith(30);
  });
});

describe('TimeButtons — the time field of the redesign (requirement 789)', () => {
  it('[HOR-12] hour chips from 0 to «horas por día» plus «Otro», minute chips 0 to 50 every 10', () => {
    render(<TimeButtons {...defaultProps} hoursPerDay={6} />);

    const hours = screen.getByRole('radiogroup', { name: 'Horas' });
    expect(within(hours).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      'Otro',
    ]);
    const minutes = screen.getByRole('radiogroup', { name: 'Minutos' });
    expect(within(minutes).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      '0',
      '10',
      '20',
      '30',
      '40',
      '50',
    ]);
  });

  it('[HOR-12] the chips follow «horas por día»: with 8 they go up to 8', () => {
    render(<TimeButtons {...defaultProps} hoursPerDay={8} />);
    const hours = screen.getByRole('radiogroup', { name: 'Horas' });
    expect(within(hours).getAllByRole('radio')).toHaveLength(10);
    expect(within(hours).getByRole('radio', { name: '8' })).toBeInTheDocument();
  });

  it('[HOR-12] «Otro» starts at «horas por día» + 1 and shows − / +', async () => {
    const user = userEvent.setup();
    const onHoursChange = vi.fn();
    const { rerender } = render(<TimeButtons {...defaultProps} onHoursChange={onHoursChange} />);

    expect(screen.queryByRole('button', { name: 'Una hora más' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Otro' }));
    expect(onHoursChange).toHaveBeenLastCalledWith(7);

    rerender(<TimeButtons {...defaultProps} onHoursChange={onHoursChange} selectedHours={7} />);
    expect(screen.getByRole('radio', { name: 'Otro' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Una hora menos' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Una hora más' }));
    expect(onHoursChange).toHaveBeenLastCalledWith(8);
  });

  it('[HOR-12] «Otro» reaches 16 and no more', async () => {
    const user = userEvent.setup();
    const onHoursChange = vi.fn();
    render(<TimeButtons {...defaultProps} onHoursChange={onHoursChange} selectedHours={16} />);

    expect(screen.getByRole('button', { name: 'Una hora más' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Una hora menos' }));
    expect(onHoursChange).toHaveBeenLastCalledWith(15);
  });

  it('[HOR-22] hours above «horas por día» (a load being edited) open on «Otro»', () => {
    render(<TimeButtons {...defaultProps} selectedHours={9} />);
    expect(screen.getByRole('radio', { name: 'Otro' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('9')).toBeInTheDocument();
  });
});
