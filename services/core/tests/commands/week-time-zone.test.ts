import 'mocha';
import 'should';
import * as sinon from 'sinon';
import { ErrorCode } from '@jiku/nats-protocol';
import { DEFAULT_TIME_ZONE, getTimeZone, loadConfig, resetConfig } from '../../src/config';
import { isValidTimeZone, mondayOfWeekIn } from '../../src/commands/times/week';
import { dispatch } from '../helpers/dispatch';

/**
 * #704 (DEC-31): the current week of the allocation grid is the one of the team's time zone,
 * `JIKU_TIME_ZONE` (default `America/Argentina/Buenos_Aires`), not the one of UTC.
 *
 * The clock is fixed with sinon (only `Date`, so the database driver's timers keep running) at the
 * hours where the two zones disagree: Sunday evening in Buenos Aires is already Monday in UTC.
 */

/** Runs `body` with `JIKU_TIME_ZONE` set to `value` (or unset), restoring the configuration after. */
async function withTimeZone(value: string | undefined, body: () => Promise<void> | void): Promise<void> {
  const original = process.env.JIKU_TIME_ZONE;
  if (value === undefined) delete process.env.JIKU_TIME_ZONE;
  else process.env.JIKU_TIME_ZONE = value;
  resetConfig();
  try {
    await body();
  } finally {
    if (original === undefined) delete process.env.JIKU_TIME_ZONE;
    else process.env.JIKU_TIME_ZONE = original;
    resetConfig();
    loadConfig();
  }
}

describe('#704 · the current week in the team time zone', () => {
  let clock: sinon.SinonFakeTimers | undefined;

  afterEach(() => {
    clock?.restore();
    clock = undefined;
  });

  function at(instant: string) {
    clock = sinon.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });
  }

  describe('the Monday of a week', () => {
    it('[ASG-07] is computed in the given zone, across days, months and years', () => {
      const ba = 'America/Argentina/Buenos_Aires';
      // Sunday 22:00 in Buenos Aires = Monday 01:00 UTC.
      mondayOfWeekIn(new Date('2026-12-07T01:00:00Z'), ba).should.equal('2026-11-30');
      mondayOfWeekIn(new Date('2026-12-07T01:00:00Z'), 'UTC').should.equal('2026-12-07');
      // Monday 00:30 in Buenos Aires.
      mondayOfWeekIn(new Date('2026-12-07T03:30:00Z'), ba).should.equal('2026-12-07');
      // A week that starts in the previous year.
      mondayOfWeekIn(new Date('2027-01-03T12:00:00Z'), ba).should.equal('2026-12-28');
      // Ahead of UTC: Monday 00:30 in Tokyo is still Sunday in UTC.
      mondayOfWeekIn(new Date('2026-12-06T15:30:00Z'), 'Asia/Tokyo').should.equal('2026-12-07');
    });
  });

  describe('the command accepts the current week of the team time zone', () => {
    it('[ASG-07] [GAR-21] [NFR-12] on Sunday 22:00 in Buenos Aires (Monday in UTC) the week that is ending is still accepted', async () => {
      at('2026-12-07T01:00:00Z');
      const reply = await dispatch('week-assigned-times.replace', { dateFrom: '2026-11-30', assignments: [] });
      reply.status.should.equal('success');
    });

    it('[ASG-07] [ASG-E2] [GAR-21] on Monday 00:30 in Buenos Aires the previous week is refused', async () => {
      at('2026-12-07T03:30:00Z');
      const reply = await dispatch('week-assigned-times.replace', { dateFrom: '2026-11-30', assignments: [] });
      reply.status.should.equal('failure');
      reply.errorCode!.should.equal(ErrorCode.INVALID_DATE_RANGE);
      (await dispatch('week-assigned-times.replace', { dateFrom: '2026-12-07', assignments: [] })).status.should.equal('success');
    });

    it('[ASG-07] the zone is configurable: with JIKU_TIME_ZONE=UTC the same instant is already the next week', async () => {
      await withTimeZone('UTC', async () => {
        loadConfig();
        at('2026-12-07T01:00:00Z');
        const reply = await dispatch('week-assigned-times.replace', { dateFrom: '2026-11-30', assignments: [] });
        reply.status.should.equal('failure');
        reply.errorCode!.should.equal(ErrorCode.INVALID_DATE_RANGE);
      });
    });
  });

  describe('the configuration', () => {
    it('[ASG-E10] a value that is not a time zone stops core at startup, naming the variable', async () => {
      await withTimeZone('America/Buenos_Ayres_typo', () => {
        (() => loadConfig()).should.throw(/JIKU_TIME_ZONE/);
      });
      await withTimeZone('-03:00 Argentina', () => {
        (() => loadConfig()).should.throw(/JIKU_TIME_ZONE/);
      });
      // A UTC offset is not a zone name, although the runtime would format with it.
      for (const offset of ['-03:00', '+05:30', '-0300']) {
        await withTimeZone(offset, () => {
          (() => loadConfig()).should.throw(/JIKU_TIME_ZONE/);
        });
      }
      isValidTimeZone('Not/AZone').should.be.false();
      isValidTimeZone('UTC').should.be.true();
      isValidTimeZone('Etc/GMT+3').should.be.true();
    });

    it('[ASG-07] unset or blank, the zone is America/Argentina/Buenos_Aires', async () => {
      DEFAULT_TIME_ZONE.should.equal('America/Argentina/Buenos_Aires');
      await withTimeZone(undefined, () => {
        loadConfig();
        getTimeZone().should.equal('America/Argentina/Buenos_Aires');
      });
      await withTimeZone('   ', () => {
        loadConfig();
        getTimeZone().should.equal('America/Argentina/Buenos_Aires');
      });
      await withTimeZone(' Europe/Madrid ', () => {
        loadConfig();
        getTimeZone().should.equal('Europe/Madrid');
      });
    });
  });
});
