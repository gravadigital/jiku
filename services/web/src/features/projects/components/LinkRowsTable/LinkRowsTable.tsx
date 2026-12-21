import React from 'react';
import Link from 'next/link';
import { cn } from '@/shared/utils/cn';
import styles from './LinkRowsTable.module.scss';

export interface LinkRowsColumn {
  readonly key: string;
  readonly label: string;
  /** The grid track of the column (`120px`, `minmax(0, 1fr)`…). */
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
}

/**
 * The row grid of the design's listings (proyectos.html, actores-detalle.html): a 36px header in
 * caps over `surface-2` and 40px rows where the whole row is the link to the entity. The columns
 * are grid tracks, so the main one keeps a minimum width and the rest stay fixed.
 */
export function LinkRowsTable({ columns, rows, ariaLabel, density = 'panel' }: LinkRowsTableProps) {
  const template = { gridTemplateColumns: columns.map((column) => column.track).join(' ') };
  return (
    <div role="table" aria-label={ariaLabel} className={cn(styles.root, styles[density])}>
      <div role="row" className={styles.head} style={template}>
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
      {rows.map((row) => (
        <Link key={row.key} role="row" href={row.href} className={styles.row} style={template}>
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
