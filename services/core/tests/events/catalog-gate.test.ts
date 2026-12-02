import 'mocha';
import 'should';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { CATALOG_GATE_SKIPPED_WARNING } from '../helpers/catalog-gate';

/**
 * #666 · The completeness gate of the event catalog in a filtered and in a full run (DEC-T41).
 *
 * Each case is a real mocha run of its own over `fixtures/catalog-gate-run.fixture.ts`, which registers
 * the same gate `catalog-completeness.test.ts` does, so the root `after` hook runs exactly as in the
 * suite. A child process and not the suite itself: the suite's global setup truncates the database.
 */

const FIXTURE = path.join(__dirname, 'fixtures', 'catalog-gate-run.fixture.ts');
const MOCHA = require.resolve('mocha/bin/mocha.js');

function runMocha(args: string[], env: Record<string, string> = {}): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [MOCHA, '--no-config', '--require', 'ts-node/register', FIXTURE, ...args], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, TS_NODE_TRANSPILE_ONLY: 'true', GATE_OMIT: '', GATE_EXTRA: '', ...env },
    encoding: 'utf-8',
    timeout: 60000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('catalog completeness gate (#666)', () => {
  it('[666-AC-01] a run filtered by name passes when its tests pass and warns the gate was not evaluated', () => {
    const run = runMocha(['--grep', 'scenario one']);
    (run.status as number).should.equal(0, run.output);
    run.output.should.containEql('1 passing');
    run.output.should.containEql(CATALOG_GATE_SKIPPED_WARNING);
  });

  it('[666-AC-01] a filtered run warns even when the events it observed would not satisfy the gate', () => {
    const run = runMocha(['--grep', 'scenario two'], { GATE_OMIT: '1' });
    (run.status as number).should.equal(0, run.output);
    run.output.should.containEql(CATALOG_GATE_SKIPPED_WARNING);
  });

  it('[666-AC-02] a full run with every event of the catalog validated passes and evaluates the gate', () => {
    const run = runMocha([]);
    (run.status as number).should.equal(0, run.output);
    run.output.should.containEql('2 passing');
    run.output.should.not.containEql(CATALOG_GATE_SKIPPED_WARNING);
  });

  it('[666-AC-02] a full run fails when an event of the catalog was not validated by any test', () => {
    const run = runMocha([], { GATE_OMIT: '1' });
    (run.status as number).should.not.equal(0, run.output);
    run.output.should.containEql('Faltan (1): fixture.second');
  });

  it('[666-AC-02] a full run fails when an event outside the catalog was validated', () => {
    const run = runMocha([], { GATE_EXTRA: '1' });
    (run.status as number).should.not.equal(0, run.output);
    run.output.should.containEql('Sobran (1): fixture.outside');
  });
});
