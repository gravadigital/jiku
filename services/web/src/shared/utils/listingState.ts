/**
 * The state of a manager listing (block LIS, requirement 786) and how it lives in the address
 * (LIS-04): the panel groups (chips), the Responsable of the panel, the key filter (Proyecto or
 * Actor), extra filters that arrive from elsewhere (the actor of «Ver en Requisitos»), the search,
 * the order, the page and the page size. A quick filter is only a shortcut that fills several of
 * them at once (LIS-02); whether one is marked is calculated, never stored (LIS-03).
 */

export const PAGE_SIZES = [10, 25, 50] as const;
export const DEFAULT_PAGE_SIZE = 25;

/** The value a quick filter gives the Responsable: the person of whoever signed in (LIS-11). */
export const ME = 'me';

export interface QuickFilter {
  readonly id: string;
  readonly label: string;
  /** Group → values; a group it does not name is left empty (LIS-02). */
  readonly groups: Readonly<Record<string, readonly string[]>>;
  /** `ME` when it sets Responsable: yo. */
  readonly person?: typeof ME;
}

export interface ListingConfig {
  /** The panel groups, by their address (and api) parameter. */
  readonly groups: readonly string[];
  /** The address parameter of the Responsable of the panel, when the screen has it. */
  readonly personParam?: string;
  /** The address parameter of the key filter (`projectId`, `clientId`). */
  readonly keyParam: string;
  /** Filters that arrive in the address and are not on the bar (REQ-25: the actor). */
  readonly extraParams?: readonly string[];
  readonly quickFilters: readonly QuickFilter[];
  readonly defaultSort: string;
}

export interface ListingState {
  readonly groups: Readonly<Record<string, readonly string[]>>;
  readonly person: string | null;
  readonly key: string | null;
  readonly extras: Readonly<Record<string, string>>;
  readonly search: string;
  readonly sort: string;
  readonly page: number;
  readonly limit: number;
}

/** The address value of a panel left without filters (LIS-04: not the default quick filter). */
const NO_FILTERS = 'all';

function csv(value: string | null): string[] {
  if (!value || value === NO_FILTERS) return [];
  return value
    .split(',')
    .map((member) => member.trim())
    .filter(Boolean);
}

function positive(value: string | null, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

function quickGroups(config: ListingConfig, quick: QuickFilter): Record<string, string[]> {
  return Object.fromEntries(
    config.groups.map((group) => [group, [...(quick.groups[group] ?? [])]])
  );
}

/**
 * Reads the listing from the address. Opened without panel filters (LIS-04) it applies the first
 * quick filter: its panel values, together with a key filter or an actor that came in the address
 * (REQ-25). `myPerson` is the person of whoever signed in, or null.
 */
export function parseListing(
  params: URLSearchParams,
  config: ListingConfig,
  myPerson: string | null = null
): ListingState {
  const hasPanel =
    config.groups.some((group) => params.has(group)) ||
    (config.personParam !== undefined && params.has(config.personParam));
  const extras = Object.fromEntries(
    (config.extraParams ?? []).flatMap((name) => {
      const value = params.get(name);
      return value ? [[name, value]] : [];
    })
  );
  const base = {
    key: params.get(config.keyParam) || null,
    extras,
    search: params.get('search') ?? '',
    sort: params.get('sort') || config.defaultSort,
    page: positive(params.get('page'), 1),
    limit: PAGE_SIZES.includes(Number(params.get('limit')) as (typeof PAGE_SIZES)[number])
      ? Number(params.get('limit'))
      : DEFAULT_PAGE_SIZE,
  };
  if (!hasPanel) {
    const quick = config.quickFilters[0];
    return {
      ...base,
      groups: quickGroups(config, quick),
      person: quick.person === ME ? myPerson : null,
    };
  }
  return {
    ...base,
    groups: Object.fromEntries(config.groups.map((group) => [group, csv(params.get(group))])),
    person: config.personParam ? params.get(config.personParam) || null : null,
  };
}

/** The address of the listing (without `?`); omits the defaults. */
export function serializeListing(state: ListingState, config: ListingConfig): string {
  const out = new URLSearchParams();
  let anyPanel = false;
  config.groups.forEach((group) => {
    const values = state.groups[group] ?? [];
    if (values.length > 0) {
      anyPanel = true;
      out.set(group, values.join(','));
    }
  });
  if (config.personParam && state.person) {
    anyPanel = true;
    out.set(config.personParam, state.person);
  }
  // A panel left empty says so: otherwise a reload would apply the default quick filter (LIS-04).
  if (!anyPanel) out.set(config.groups[0], NO_FILTERS);
  if (state.key) out.set(config.keyParam, state.key);
  Object.entries(state.extras).forEach(([name, value]) => out.set(name, value));
  if (state.search) out.set('search', state.search);
  if (state.sort !== config.defaultSort) out.set('sort', state.sort);
  if (state.page > 1) out.set('page', String(state.page));
  if (state.limit !== DEFAULT_PAGE_SIZE) out.set('limit', String(state.limit));
  return out.toString();
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

/** Whether the filters are exactly the quick filter's (LIS-03); the search does not count. */
export function matchesQuick(
  state: ListingState,
  config: ListingConfig,
  quick: QuickFilter,
  myPerson: string | null
): boolean {
  if (state.key || Object.keys(state.extras).length > 0) return false;
  const person = quick.person === ME ? myPerson : null;
  if ((state.person ?? null) !== person) return false;
  return config.groups.every((group) =>
    sameSet(state.groups[group] ?? [], quick.groups[group] ?? [])
  );
}

export function activeQuick(
  state: ListingState,
  config: ListingConfig,
  myPerson: string | null
): QuickFilter | null {
  return config.quickFilters.find((quick) => matchesQuick(state, config, quick, myPerson)) ?? null;
}

/** Choosing a quick filter (LIS-02): its values replace the filters; the search stays. */
export function applyQuick(
  state: ListingState,
  config: ListingConfig,
  quick: QuickFilter,
  myPerson: string | null
): ListingState {
  return {
    ...state,
    groups: quickGroups(config, quick),
    person: quick.person === ME ? myPerson : null,
    key: null,
    extras: {},
    page: 1,
  };
}

/** Any change of filter, search, order or size goes back to the first page (LIS-09). */
export function change(state: ListingState, patch: Partial<ListingState>): ListingState {
  return { ...state, ...patch, page: 1 };
}

export function withGroup(
  state: ListingState,
  group: string,
  values: readonly string[]
): ListingState {
  return change(state, { groups: { ...state.groups, [group]: [...values] } });
}

export function withoutExtra(state: ListingState, name: string): ListingState {
  const extras = { ...state.extras };
  delete extras[name];
  return change(state, { extras });
}

/** «Limpiar» (LIS-07): every filter goes, the search stays. */
export function clearFilters(state: ListingState, config: ListingConfig): ListingState {
  return change(state, {
    groups: Object.fromEntries(config.groups.map((group) => [group, []])),
    person: null,
    key: null,
    extras: {},
  });
}

/**
 * «Limpiar filtros y búsqueda» (LIS-08): the search goes and the default quick filter applies; if
 * it was already applied without a search, every filter goes.
 */
export function clearAll(
  state: ListingState,
  config: ListingConfig,
  myPerson: string | null
): ListingState {
  const first = config.quickFilters[0];
  if (!state.search && matchesQuick(state, config, first, myPerson)) {
    return clearFilters(state, config);
  }
  return { ...applyQuick(state, config, first, myPerson), search: '' };
}

/** How many groups of the panel are in use, Responsable included (LIS-01). */
export function groupsInUse(state: ListingState, config: ListingConfig): number {
  return (
    config.groups.filter((group) => (state.groups[group] ?? []).length > 0).length +
    (state.person ? 1 : 0)
  );
}

export function hasFilters(state: ListingState, config: ListingConfig): boolean {
  return (
    groupsInUse(state, config) > 0 || Boolean(state.key) || Object.keys(state.extras).length > 0
  );
}

/** The filters as the api receives them (CSV per group), with the search. */
export function apiFilters(state: ListingState, config: ListingConfig): Record<string, string> {
  const out: Record<string, string> = {};
  config.groups.forEach((group) => {
    const values = state.groups[group] ?? [];
    if (values.length > 0) out[group] = values.join(',');
  });
  if (config.personParam && state.person) out[config.personParam] = state.person;
  if (state.key) out[config.keyParam] = state.key;
  Object.entries(state.extras).forEach(([name, value]) => {
    out[name] = value;
  });
  if (state.search.trim()) out.search = state.search.trim();
  return out;
}

/** The filters a quick filter would leave, with the current search (LIS-05). */
export function quickApiFilters(
  state: ListingState,
  config: ListingConfig,
  quick: QuickFilter,
  myPerson: string | null
): Record<string, string> {
  return apiFilters(applyQuick(state, config, quick, myPerson), config);
}

/** The quick filters the screen offers: «Asignados a mí» only with a person (LIS-11). */
export function offeredQuickFilters(
  config: ListingConfig,
  myPerson: string | null
): readonly QuickFilter[] {
  return config.quickFilters.filter((quick) => quick.person !== ME || myPerson !== null);
}
