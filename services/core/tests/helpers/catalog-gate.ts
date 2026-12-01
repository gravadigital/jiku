import type { Suite, Test } from 'mocha';

/**
 * The completeness gate of the domain-event catalog (DEC-T41).
 *
 * In an unfiltered run (`make test`, CI) every event type of the catalog has to be observed and
 * validated by some test, and only those. A run filtered by name (`--grep`) does not run every
 * scenario of the catalog, so there the gate is not evaluated: it says so instead of failing.
 *
 * A run is "filtered" when some test registered in it neither ran nor was marked pending: mocha
 * leaves the tests that `--grep` excludes without a state.
 */

export type CatalogGateResult =
  | { status: 'passed' }
  | { status: 'skipped'; notRun: number };

export const CATALOG_GATE_SKIPPED_WARNING =
  'Gate de completitud del catálogo de eventos NO evaluado: la corrida está filtrada';

function allTests(suite: Suite): Test[] {
  return [...suite.tests, ...suite.suites.flatMap(allTests)];
}

/** Tests registered in the run that did not run and are not pending: the ones a filter left out. */
export function testsNotRun(root: Suite): number {
  return allTests(root).filter((test) => test.state === undefined && !test.isPending()).length;
}

/**
 * Evaluates the gate at the end of the run. Throws when the run is unfiltered and an event of the
 * catalog was not observed, or an event outside the catalog was; warns and returns `skipped` when the
 * run was filtered.
 */
export function evaluateCatalogGate(
  root: Suite,
  expected: Iterable<string>,
  observed: Iterable<string>,
  warn: (message: string) => void = (message) => console.warn(message),
): CatalogGateResult {
  const notRun = testsNotRun(root);
  if (notRun > 0) {
    warn(`${CATALOG_GATE_SKIPPED_WARNING} (${notRun} tests no corrieron).`);
    return { status: 'skipped', notRun };
  }

  const expectedSet = new Set(expected);
  const observedSet = new Set(observed);
  const missing = [...expectedSet].filter((type) => !observedSet.has(type));
  const extra = [...observedSet].filter((type) => !expectedSet.has(type));

  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `El gate de completitud del catálogo de ${expectedSet.size} eventos falló. ` +
        `Faltan (${missing.length}): ${missing.join(', ') || '—'}. ` +
        `Sobran (${extra.length}): ${extra.join(', ') || '—'}.`
    );
  }
  return { status: 'passed' };
}

/**
 * Registers the gate as a root-level `after` hook: it runs at the end of the whole mocha run, whatever
 * file registered it.
 */
export function registerCatalogGate(expected: () => Iterable<string>, observed: () => Iterable<string>): void {
  after(function catalogCompletenessGate() {
    evaluateCatalogGate(this.test!.parent!, expected(), observed());
  });
}
