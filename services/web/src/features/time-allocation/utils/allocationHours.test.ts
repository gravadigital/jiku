import { describe, expect, it } from 'vitest';
import {
  formatHours,
  hourOptions,
  minutesToHours,
  shareOfWeek,
  weeklyCapacityHours,
} from './allocationHours';

describe('allocation hours (DEC-44)', () => {
  it('[ASG-03] the weekly capacity is «horas por día» × 5 and the share is hours over it', () => {
    expect(weeklyCapacityHours(6)).toBe(30);
    expect(shareOfWeek(900, 6)).toBe(50);
    expect(shareOfWeek(900, 0)).toBe(0);
  });

  it('[ASG-05] the menu goes from 0 to the capacity in steps of half a day, each a whole number of minutes', () => {
    expect(hourOptions(6)).toEqual([0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);
    expect(hourOptions(8)).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40]);
    const odd = hourOptions(7.5);
    expect(odd.at(-1)).toBe(37.5);
    expect(odd.every((hours) => Number.isInteger(hours * 60))).toBe(true);
  });

  it('[790-AC-02] minutes saved before read as hours with one decimal at most', () => {
    expect(formatHours(minutesToHours(599))).toBe('10h');
    expect(formatHours(minutesToHours(100))).toBe('1.7h');
    expect(formatHours(minutesToHours(540))).toBe('9h');
  });
});
