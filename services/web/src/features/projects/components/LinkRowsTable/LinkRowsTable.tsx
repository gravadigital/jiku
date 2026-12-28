import React from 'react';
import Link from 'next/link';
import { cn } from '@/shared/utils/cn';
import styles from './LinkRowsTable.module.scss';

export interface LinkRowsColumn {
  readonly key: string;
  readonly label: string;
  /**
   * The grid track of the column (`120px`, `minmax(0, 1fr)`, `max-content`…). Every row shares the
   * tracks (subgrid), so `max-content` is the widest cell of the column: use it for pills, tags and
   * dates, which never clip, and `minmax(…, 1fr)` for the text columns, which take the slack.
   */
  readonly track: string;
  readonly align?: 'start' | 'end';
}

export interface LinkRow {
  readonly key: string | number;
  readonly href: string;
  readonly cells: Readonly<Record<string, React.ReactNode>>;
}

interface LinkRowsTableProps {
  readonly columns: readonly LinkRowsColumn[];
  readonly rows: readonly LinkRow[];
  readonly ariaLabel: string;
  /**
   * `list`: a listing screen (16px sides, 12px gap); `panel`: a card of a detail (20px, 16px);
   * `table`: `.tbl.compact` cells, 16px of padding on each side of every cell.
   */
  readonly density?: 'list' | 'panel' | 'table';
  /**
   * The link is the first cell, stretched over the whole row, so another cell can hold its own
   * button (LIS-10: the actor of «Proyectos» filters the listing). Without it the row is the link.
   */
  readonly stretched?: boolean;
}

/**
 * The row grid of the design's listings (proyectos.html, actores-detalle.html): a 36px header in
 * caps over `surface-2` and 40px rows where the whole row is the link to the entity. The columns
 * are the tracks of one grid that the header and every row share (subgrid), so a column sized to
 * its content lines up across the rows; when even the minimums do not fit, the table scrolls
 * sideways instead of clipping a cell.
 */
export function LinkRowsTable({
  columns,
  rows,
  ariaLabel,
  density = 'panel',
  stretched = false,
}: LinkRowsTableProps) {
  const template = { gridTemplateColumns: columns.map((column) => column.track).join(' ') };
  return (
    <div
      role="table"
      aria-label={ariaLabel}
      className={cn(styles.root, styles[density])}
      style={template}
    >
      <div role="row" className={styles.head}>
        {columns.map((column) => (
          <span
            key={column.key}
            role="columnheader"
            className={cn(styles.headCell, { [styles.end]: column.align === 'end' })}
          >
            {column.label}
          </span>
        ))}
      </div>
      {stretched &&
        rows.map((row) => (
          <div key={row.key} role="row" className={cn(styles.row, styles.stretchedRow)}>
            {columns.map((column, index) => (
              <span
                key={column.key}
                role="cell"
                className={cn(styles.cell, { [styles.end]: column.align === 'end' })}
              >
                {index === 0 ? (
                  <Link href={row.href} className={styles.stretchedLink}>
                    {row.cells[column.key]}
                  </Link>
                ) : (
                  row.cells[column.key]
                )}
              </span>
            ))}
          </div>
        ))}
      {!stretched &&
        rows.map((row) => (
          <Link key={row.key} role="row" href={row.href} className={styles.row}>
            {columns.map((column) => (
              <span
                key={column.key}
                role="cell"
                className={cn(styles.cell, { [styles.end]: column.align === 'end' })}
              >
                {row.cells[column.key]}
              </span>
            ))}
          </Link>
        ))}
    </div>
  );
}
