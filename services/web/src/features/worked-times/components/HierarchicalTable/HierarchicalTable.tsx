'use client';

import React, { useState } from 'react';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Icon } from '@/shared/components/ui/Icon';
import { TintedIcon } from '@/shared/components/ui/TintedIcon';
import { cn } from '@/shared/utils/cn';
import objectivesLogo from '@root/assets/objetivosLogo.svg';
import requirementsLogo from '@root/assets/requisitosLogo.svg';
import { columnMinutes, formatDecimalHours, isShortDay } from '../../utils/reportColumns';
import styles from './HierarchicalTable.module.scss';
import type { ReportColumn } from '../../utils/reportColumns';
import type { ReportRow } from '../../utils/reportRows';

/** HOR-29: what marks a person's short days in red; absent, nothing is marked. */
export interface ShortDays {
  /** «horas por día» × 60. */
  readonly minimumMinutes: number;
  /** The team's current day: it and the days after it are never marked (DEC-40). */
  readonly today: string;
  /** «horas por día» as the help says it: «6». */
  readonly hoursLabel: string;
}

interface HierarchicalTableProps {
  readonly rows: readonly ReportRow[];
  readonly columns: readonly ReportColumn[];
  /** The header of the first column: «Persona» or «Proyecto». */
  readonly first: string;
  /** The last row: «Total · 10 personas». */
  readonly footLabel: string;
  readonly shortDays?: ShortDays | null;
}

const ICONS = {
  requirement: { src: requirementsLogo, alt: 'Requisito' },
  task: { src: objectivesLogo, alt: 'Tarea' },
} as const;

/** «% período» of the design: the share as a thin meter and its number. */
function PctCell({ pct }: { readonly pct: number }) {
  return (
    <span className={styles.pctCell}>
      <span className={styles.meter} aria-hidden="true">
        <i style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className={styles.pct}>{pct}%</span>
    </span>
  );
}

function ValueCell({
  minutes,
  low,
  lowTitle,
  strong,
}: {
  readonly minutes: number;
  readonly low?: boolean;
  readonly lowTitle?: string;
  readonly strong?: boolean;
}) {
  return (
    <span
      className={cn(styles.cell, {
        [styles.zero]: minutes === 0,
        [styles.low]: Boolean(low),
        [styles.strong]: Boolean(strong),
      })}
      title={low ? lowTitle : undefined}
      data-low={low ? 'true' : undefined}
      data-zero={minutes === 0 ? 'true' : undefined}
    >
      {minutes === 0 ? '—' : formatDecimalHours(minutes)}
    </span>
  );
}

interface RowProps {
  readonly row: ReportRow;
  readonly level: number;
  readonly parentMinutes: number;
  readonly columns: readonly ReportColumn[];
  readonly shortDays?: ShortDays | null;
}

function TableRow({ row, level, parentMinutes, columns, shortDays }: RowProps) {
  const [expanded, setExpanded] = useState(false);
  const expandable = row.children.length > 0;
  const pct = parentMinutes > 0 ? Math.round((row.totalMinutes / parentMinutes) * 100) : 0;
  // HOR-29: only the days of a person's own row, never an unfolded one nor a week.
  const marks = level === 1 ? shortDays : null;
  const icon = row.icon ? ICONS[row.icon] : null;

  const content = (
    <>
      <span className={styles.first} style={{ paddingLeft: 12 + (level - 1) * 24 }}>
        {expandable ? (
          <span className={styles.chevron} aria-hidden="true">
            <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={14} />
          </span>
        ) : (
          <span className={styles.chevron} aria-hidden="true" />
        )}
        {icon && (
          <TintedIcon src={icon.src} alt={icon.alt} size={16} className={styles.entryIcon} />
        )}
        {row.avatar && <Avatar name={row.label} size="xs" />}
        <span className={styles.who}>
          <span
            className={cn(styles.name, { [styles.top]: level === 1 })}
            title={row.code ? `${row.label} ${row.code}` : row.label}
          >
            <span className={styles.label}>{row.label}</span>
            {row.code && <span className={styles.code}>{row.code}</span>}
          </span>
          {row.sub && <span className={styles.sub}>{row.sub}</span>}
        </span>
      </span>
      {columns.map((column) => {
        const minutes = columnMinutes(row.byDay, column);
        const low =
          marks != null &&
          column.day != null &&
          isShortDay(column.day, minutes, marks.minimumMinutes, marks.today);
        return (
          <ValueCell
            key={column.key}
            minutes={minutes}
            low={low}
            lowTitle={marks ? `Menos de ${marks.hoursLabel} h cargadas` : undefined}
          />
        );
      })}
      <span className={cn(styles.cell, styles.total)}>{formatDecimalHours(row.totalMinutes)}</span>
      <PctCell pct={pct} />
    </>
  );

  return (
    <>
      {expandable ? (
        <button
          type="button"
          className={cn(styles.row, styles.rrow, { [styles.nested]: level > 1 })}
          aria-expanded={expanded}
          onClick={() => setExpanded((was) => !was)}
        >
          {content}
        </button>
      ) : (
        <div className={cn(styles.row, { [styles.nested]: level > 1 })} role="group">
          {content}
        </div>
      )}
      {expanded &&
        row.children.map((child) => (
          <TableRow
            key={child.key}
            row={child}
            level={level + 1}
            parentMinutes={row.totalMinutes}
            columns={columns}
            shortDays={shortDays}
          />
        ))}
    </>
  );
}

/**
 * The table of «Reporte de horas» (HOR-28, HOR-29, HOR-30): a column per day or per week, «Total»
 * and «% período», rows that unfold into the report's hierarchy, and a last row with the totals of
 * each column.
 */
export function HierarchicalTable({
  rows,
  columns,
  first,
  footLabel,
  shortDays,
}: HierarchicalTableProps) {
  const periodMinutes = rows.reduce((sum, row) => sum + row.totalMinutes, 0);
  const style = {
    '--report-cols': `minmax(200px, 1fr) repeat(${columns.length}, minmax(56px, 84px)) 84px 104px`,
    '--report-min': `${200 + columns.length * 56 + 188}px`,
  } as React.CSSProperties;

  return (
    <section className={styles.card} aria-label="Reporte de horas">
      <div className={styles.scroll}>
        <div className={styles.grid} style={style}>
          <div className={cn(styles.row, styles.headRow)} role="group" aria-label="Encabezado">
            <span className={styles.headFirst}>{first}</span>
            {columns.map((column) => (
              <span
                key={column.key}
                className={cn(styles.th, { [styles.we]: column.weekend })}
                title={column.title}
                data-weekend={column.weekend ? 'true' : undefined}
              >
                {column.label}
              </span>
            ))}
            <span className={styles.th}>Total</span>
            <span className={styles.headPct}>% período</span>
          </div>
          {rows.map((row) => (
            <TableRow
              key={row.key}
              row={row}
              level={1}
              parentMinutes={periodMinutes}
              columns={columns}
              shortDays={shortDays}
            />
          ))}
          <div className={cn(styles.row, styles.footRow)} role="group" aria-label="Totales">
            <span className={styles.headFirst}>{footLabel}</span>
            {columns.map((column) => (
              <ValueCell
                key={column.key}
                strong
                minutes={rows.reduce((sum, row) => sum + columnMinutes(row.byDay, column), 0)}
              />
            ))}
            <span className={cn(styles.cell, styles.total, styles.footTotal)}>
              {formatDecimalHours(periodMinutes)}
            </span>
            <span />
          </div>
        </div>
      </div>
    </section>
  );
}
