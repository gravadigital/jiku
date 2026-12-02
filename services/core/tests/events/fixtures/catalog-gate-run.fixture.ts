/**
 * A mocha run of its own for `catalog-gate.test.ts` (#666): two scenarios that "observe" one event
 * each, and the real catalog gate over a two-event catalog. Not part of the suite (no `.test.ts`).
 *
 *   GATE_OMIT=1   the second scenario observes nothing (an event of the catalog is missing)
 *   GATE_EXTRA=1  the second scenario also observes an event outside the catalog
 */
import 'mocha';
import { registerCatalogGate } from '../../helpers/catalog-gate';

const CATALOG = ['fixture.first', 'fixture.second'];
const observed = new Set<string>();

registerCatalogGate(() => CATALOG, () => observed);

describe('catalog gate fixture', () => {
  it('scenario one observes the first event', () => {
    observed.add('fixture.first');
  });

  it('scenario two observes the second event', () => {
    if (!process.env.GATE_OMIT) observed.add('fixture.second');
    if (process.env.GATE_EXTRA) observed.add('fixture.outside');
  });
});
