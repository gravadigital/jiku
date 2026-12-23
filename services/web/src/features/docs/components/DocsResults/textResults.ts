import type { DocsOrder } from '../../utils/docsSearchParams';
import type { DocsRowModel } from '../DocumentRow';

/** "Relevancia" es el orden del servicio; "Más recientes", `updatedAt` descendente. Luego, la página. */
export function pageOfTextResults(
  items: readonly DocsRowModel[],
  orden: DocsOrder,
  pagina: number,
  size: number
): DocsRowModel[] {
  const sorted =
    orden === 'recientes'
      ? [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      : items;
  return sorted.slice((pagina - 1) * size, pagina * size);
}
