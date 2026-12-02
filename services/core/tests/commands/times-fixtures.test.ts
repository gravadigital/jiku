import 'mocha';
import 'should';
import * as dates from '../helpers/dates';

/**
 * #700 (the core mirror of `[697-AC-02]` in `services/api/tests/00-configurations/time-fixtures.test.ts`):
 * a date computed when a test file loads is compared by the dispatcher with its own clock when the
 * command runs, so a run that crosses midnight UTC (or the change of week, for the Mondays) gets
 * `invalid_date_range` or stores the row on another day. The helper exports only functions and every
 * date is asked for at use; this guard fails on the next exported constant.
 */
describe('#700 · the dates of the core time tests', () => {
  it('[700-AC-01] the dates helper exports no date computed when the file loads, only functions', () => {
    const notFunctions = Object.entries(dates)
      .filter(([, value]) => typeof value !== 'function')
      .map(([name]) => name);
    notFunctions.should.deepEqual([]);
  });
});
