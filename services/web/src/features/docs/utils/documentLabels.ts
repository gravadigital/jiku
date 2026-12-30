import { formatDateTime } from './dates';
import { editorLabel } from './editorLabel';
import type { DocsVersion, DocsVisibility } from '../types/docs.types';

export const titleOf = (doc: { title?: string | null }): string =>
  doc.title?.trim() || 'Sin título';

const VISIBILITY_LABELS: Record<DocsVisibility, string> = {
  internal: 'Interno',
  public: 'Visible para el cliente',
  restricted: 'Restringido',
};

export const visibilityLabel = (visibility: DocsVisibility): string =>
  VISIBILITY_LABELS[visibility];

interface MetaSource {
  version: number;
  updatedAt: string;
  updatedBy: string;
  updatedByName?: string | null;
}

export interface MetaVersionParts {
  /** «Versión 6 · actualizado ». */
  readonly lead: string;
  /** «24/10/2026 14:30», drawn in mono. */
  readonly date: string;
  /** « por Ana Pérez», or '' without a name. */
  readonly tail: string;
}

/** The parts of the version line, so the date can be drawn in mono (`documento.html`). */
export function metaVersionParts(doc: MetaSource, currentUserSub?: string | null): MetaVersionParts {
  const who = editorLabel({ name: doc.updatedByName, sub: doc.updatedBy, currentUserSub });
  return {
    lead: `Versión ${doc.version} · actualizado `,
    date: formatDateTime(doc.updatedAt),
    tail: who === '—' ? '' : ` por ${who}`,
  };
}

/** El nombre es el que manda el servicio; sin nombre se omite el `"por —"`. */
export function metaVersionLabel(doc: MetaSource, currentUserSub?: string | null): string {
  const { lead, date, tail } = metaVersionParts(doc, currentUserSub);
  return `${lead}${date}${tail}`;
}

const KIND_LABELS: Record<DocsVersion['kind'], string> = {
  create: 'Creación',
  update: 'Edición',
  restore: 'Restauración',
};

export const versionKindLabel = (kind: DocsVersion['kind']): string => KIND_LABELS[kind];

export function prunedLabel(count?: number): string | null {
  if (!count || count < 1) return null;
  return count === 1
    ? '1 versión intermedia compactada.'
    : `${count} versiones intermedias compactadas.`;
}
