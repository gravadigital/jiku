import { describe, expect, it, vi } from 'vitest';
import { checkStartupConfig } from './startup-config';
import { teamTimeZone } from './team-time-zone';

describe('startup configuration (#704)', () => {
  it('[ASG-E10] a JIKU_TIME_ZONE that is not a time zone stops the server, naming the variable', () => {
    const exit = vi.fn() as unknown as (code: number) => never;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    checkStartupConfig({ JIKU_TIME_ZONE: 'America/Buenos_Ayres_typo' }, exit);
    expect(exit).toHaveBeenCalledWith(1);
    expect(error.mock.calls[0][0]).toMatch(/JIKU_TIME_ZONE/);
    checkStartupConfig({ JIKU_TIME_ZONE: '-03:00' }, exit);
    expect(exit).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });

  it('[ASG-E10] a valid, blank or missing JIKU_TIME_ZONE lets it start', () => {
    const exit = vi.fn() as unknown as (code: number) => never;
    checkStartupConfig({ JIKU_TIME_ZONE: 'UTC' }, exit);
    checkStartupConfig({ JIKU_TIME_ZONE: '  ' }, exit);
    checkStartupConfig({}, exit);
    expect(exit).not.toHaveBeenCalled();
  });

  it('[ASG-08] unset or blank, the team time zone is America/Argentina/Buenos_Aires', () => {
    expect(teamTimeZone({})).toBe('America/Argentina/Buenos_Aires');
    expect(teamTimeZone({ JIKU_TIME_ZONE: ' ' })).toBe('America/Argentina/Buenos_Aires');
    expect(teamTimeZone({ JIKU_TIME_ZONE: ' Europe/Madrid ' })).toBe('Europe/Madrid');
  });
});
