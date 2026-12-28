import { describe, expect, it } from 'vitest';
import { REQUIREMENT_LISTING } from '@/features/requirements/utils/requirementListing';
import {
  activeQuick,
  apiFilters,
  applyQuick,
  change,
  clearAll,
  clearFilters,
  groupsInUse,
  offeredQuickFilters,
  parseListing,
  serializeListing,
  withGroup,
} from './listingState';

const config = REQUIREMENT_LISTING;
const parse = (qs: string, me: string | null = '2') =>
  parseListing(new URLSearchParams(qs), config, me);
const quick = (id: string) => config.quickFilters.find((q) => q.id === id)!;

describe('listingState (block LIS)', () => {
  it('[LIS-04] without panel filters in the address applies the first quick filter', () => {
    const state = parse('');
    expect(state.groups.state).toEqual(['planificacion', 'en_cola', 'desarrollo', 'revision']);
    expect(state.limit).toBe(25);
    expect(state.page).toBe(1);
    expect(activeQuick(state, config, '2')?.id).toBe('en-curso');
  });

  it('[LIS-04] the key filter and the actor keep the default quick filter; a panel value replaces it', () => {
    expect(parse('projectId=3').groups.state).toHaveLength(4);
    expect(parse('clientId=12').groups.state).toHaveLength(4);
    expect(parse('priority=alta').groups.state).toEqual([]);
  });

  it('[LIS-04] the address round-trips; an emptied panel says «all» so a reload keeps it empty', () => {
    const state = parse(
      'type=mejora,sin_tipo&personId=4&projectId=3&search=x&sort=state&page=2&limit=10'
    );
    expect(parse(serializeListing(state, config))).toEqual(state);
    const empty = clearFilters(state, config);
    expect(serializeListing(empty, config)).toBe('state=all&search=x&sort=state&limit=10');
    expect(parse('state=all').groups.state).toEqual([]);
  });

  it('[LIS-09] only 10, 25 and 50 rows per page; a bad page is the first', () => {
    expect(parse('limit=20').limit).toBe(25);
    expect(parse('limit=50').limit).toBe(50);
    expect(parse('page=-3').page).toBe(1);
  });

  it('[LIS-02] a quick filter replaces the panel, the person and the key filter, and keeps the search', () => {
    const state = parse('type=mejora&projectId=3&search=api&page=4');
    const next = applyQuick(state, config, quick('asignados'), '2');
    expect(next.groups).toEqual({ state: [], type: [], priority: [] });
    expect(next.person).toBe('2');
    expect(next.key).toBeNull();
    expect(next.search).toBe('api');
    expect(next.page).toBe(1);
  });

  it('[LIS-03] marked only while the filters match exactly; the search does not unmark it', () => {
    const marked = applyQuick(parse(''), config, quick('prioridad-alta'), '2');
    expect(activeQuick(change(marked, { search: 'x' }), config, '2')?.id).toBe('prioridad-alta');
    expect(activeQuick(withGroup(marked, 'type', ['mejora']), config, '2')).toBeNull();
    expect(activeQuick(change(marked, { key: '3' }), config, '2')).toBeNull();
    expect(activeQuick(withGroup(marked, 'priority', ['alta', 'urgente']), config, '2')?.id).toBe(
      'prioridad-alta'
    );
  });

  it('[LIS-01] «Filtros» counts the groups in use, Responsable included', () => {
    expect(groupsInUse(parse('state=analisis,desarrollo&priority=alta&personId=4'), config)).toBe(
      3
    );
    expect(groupsInUse(parse('state=all&projectId=3'), config)).toBe(0);
  });

  it('[LIS-08] «Limpiar filtros y búsqueda» goes to the default quick filter, or removes every filter', () => {
    const fromSearch = clearAll(parse('type=mejora&search=x'), config, '2');
    expect(fromSearch.search).toBe('');
    expect(activeQuick(fromSearch, config, '2')?.id).toBe('en-curso');
    const fromDefault = clearAll(parse(''), config, '2');
    expect(groupsInUse(fromDefault, config)).toBe(0);
  });

  it('[LIS-11] «Asignados a mí» is offered only with a person', () => {
    expect(offeredQuickFilters(config, null).map((q) => q.id)).not.toContain('asignados');
    expect(offeredQuickFilters(config, '2').map((q) => q.id)).toContain('asignados');
  });

  it('[LIS-06] the api receives each group as CSV, with the person, the key, the actor and the search', () => {
    expect(
      apiFilters(
        parse('state=analisis,revision&personId=4&projectId=3&clientId=9&search=%20x%20'),
        config
      )
    ).toEqual({
      state: 'analisis,revision',
      personId: '4',
      projectId: '3',
      clientId: '9',
      search: 'x',
    });
  });
});
