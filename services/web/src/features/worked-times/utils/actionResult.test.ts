import { describe, expect, it } from 'vitest';
import { toResult, unwrap } from './actionResult';

describe('actionResult', () => {
  it('[HOR-22] [AUS-11] the message the api answered survives the server action, to be shown on a failed edit', async () => {
    const message = 'Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: 240';
    const result = await toResult(() =>
      Promise.reject({ code: 'daily_limit_exceeded', message, status: 400 })
    );
    expect(result).toEqual({ ok: false, error: { code: 'daily_limit_exceeded', message, status: 400 } });
    expect(() => unwrap(result)).toThrow(expect.objectContaining({ message }));
  });

  it('an unexpected exception becomes «Internal error», and a success passes its data', async () => {
    expect(await toResult(() => Promise.reject(new TypeError('boom')))).toEqual({
      ok: false,
      error: { code: 'internal_error', message: 'Internal error', status: 500 },
    });
    expect(unwrap(await toResult(async () => 7))).toBe(7);
  });
});
