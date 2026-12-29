import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { LoadWindowSubtitle } from './LoadWindowSubtitle';

vi.mock('@/features/time-allocation/hooks/useHoursPerDay', () => ({ useHoursPerDay: vi.fn() }));

describe('LoadWindowSubtitle', () => {
  it('[HOR-08] says the window of 10 days and the minimum of «horas por día»', () => {
    vi.mocked(useHoursPerDay).mockReturnValue({ data: { hoursPerDay: 6 } } as any);
    render(<LoadWindowSubtitle />);
    expect(
      screen.getByText('Podés cargar hasta 10 días hacia atrás · mínimo 6 h por día hábil')
    ).toBeInTheDocument();
  });

  it('[HOR-08] the minimum follows the parameter, and is not guessed before it arrives', () => {
    vi.mocked(useHoursPerDay).mockReturnValue({ data: { hoursPerDay: 8 } } as any);
    const { unmount } = render(<LoadWindowSubtitle />);
    expect(screen.getByText(/mínimo 8 h por día hábil/)).toBeInTheDocument();
    unmount();

    vi.mocked(useHoursPerDay).mockReturnValue({ data: undefined } as any);
    render(<LoadWindowSubtitle />);
    expect(screen.getByText('Podés cargar hasta 10 días hacia atrás')).toBeInTheDocument();
  });
});
