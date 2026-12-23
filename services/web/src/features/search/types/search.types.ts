// The global search (requirement 787): `GET /api/search` of the api (api.openapi.yaml, globalSearch)
// and the documents group the manager's route handler builds from `GET /api/docs/search`.

export interface SearchGroup<T> {
  items: T[];
  /** The group has more results than it brings (BSQ-08). */
  hasMore: boolean;
}

export interface ProjectHit {
  id: number;
  name: string | null;
  code: string | null;
  status: string | null;
  client: { id: number; name: string } | null;
}

export interface WorkHit {
  id: number;
  title: string;
  state: string | null;
  project: { id: number; name: string | null } | null;
}

export interface ClientHit {
  id: number;
  name: string;
  projectCount: number;
}

export interface GlobalSearchResponse {
  projects: SearchGroup<ProjectHit>;
  requirements: SearchGroup<WorkHit>;
  tasks: SearchGroup<WorkHit>;
  clients: SearchGroup<ClientHit>;
}

export interface DocumentHit {
  id: string;
  title: string;
  /** The names of its related projects and actors (BSQ-07). */
  related: string[];
}

export type DocumentsSearchResponse = SearchGroup<DocumentHit>;

/** The text the search accepts: 2 to 200 characters after trimming (BSQ-02, BSQ-E2). */
export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 200;
/** «resultados por grupo de la búsqueda global» (parameters.md). */
export const RESULTS_PER_GROUP = 5;
