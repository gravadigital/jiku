import 'mocha';
import 'should';
import fs from 'fs';
import path from 'path';
import * as dates from '../helpers/dates';

/**
 * #697: the api tests of worked and unworked times insert through core in-process (the `FakeBus`),
 * so two kinds of fixture break them depending on the run, not on the code:
 *
 * - A fixed id (`WorkedTime.create({ id: 100, … })`) does not move the table's sequence: the database
 *   generates that id again later and core's insert fails with a unique violation (500).
 * - A date computed when the file loads: core compares it with its own clock at request time, so a run
 *   that crosses midnight UTC gets 400 `invalid_date_range` or stores the row on another day.
 *
 * These guards check the tests themselves, so the next fixture of either kind fails here instead of on
 * the night a run crosses midnight or the sequence reaches its id.
 */

const TESTS_DIR = path.join(__dirname, '..');

/** The source without its comments: a comment that shows the wrong way is not a fixture. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function testSources(): { file: string; source: string }[] {
  const out: { file: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') && full !== __filename) {
        out.push({ file: path.relative(TESTS_DIR, full), source: withoutComments(fs.readFileSync(full, 'utf8')) });
      }
    }
  };
  walk(TESTS_DIR);
  return out;
}

/** The argument text of every `WorkedTime`/`UnworkedTime` `create`/`bulkCreate` call in `source`. */
function timeFixtureCalls(source: string): string[] {
  const calls: string[] = [];
  const start = /\b(?:Unworked|Worked)Time\.(?:create|bulkCreate)\(/g;
  let match: RegExpExecArray | null;
  while ((match = start.exec(source)) !== null) {
    let i = match.index + match[0].length;
    let depth = 1;
    while (depth > 0 && i < source.length) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')') depth--;
      i++;
    }
    calls.push(source.slice(match.index, i));
  }
  return calls;
}

describe('#697 · the fixtures of the time tests', () => {
  it('[697-AC-01] no api test fixes the id of a worked or unworked time', () => {
    const offenders = testSources().flatMap(({ file, source }) =>
      timeFixtureCalls(source)
        .filter((call) => /[{,]\s*id\s*:/.test(call))
        .map((call) => `${file}: ${call.split('\n')[0]}`)
    );
    offenders.should.deepEqual([]);
  });

  it('[697-AC-02] the dates helper exports no date computed when the file loads, only functions', () => {
    const notFunctions = Object.entries(dates)
      .filter(([, value]) => typeof value !== 'function')
      .map(([name]) => name);
    notFunctions.should.deepEqual([]);
  });
});
