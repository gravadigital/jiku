'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
import {
  Badge,
  Icon,
  IconButton,
  MiniTrack,
  Pop,
  PopOption,
  type BadgeFamily,
} from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './WorkKit.module.scss';

/** Header of a requirement or task detail (`.vh` aligned to the top): id, title, chips, actions. */
export function DetailHeader({
  id,
  title,
  chips,
  actions,
}: {
  readonly id: number | string;
  readonly title: string;
  readonly chips: React.ReactNode;
  readonly actions: React.ReactNode;
}) {
  return (
    <header className={styles.detailHeader}>
      <div className={styles.detailTitleBlock}>
        <div className={styles.detailTitleLine}>
          <Badge variant="id" label={`#${id}`} />
          <h1 className={styles.detailTitle}>{title}</h1>
        </div>
        <div className={styles.chipRow}>{chips}</div>
      </div>
      <div className={styles.detailActions}>{actions}</div>
    </header>
  );
}

/** Main column and the 360px right column of a detail; never wider than its container. */
export function DetailGrid({
  main,
  aside,
}: {
  readonly main: React.ReactNode;
  readonly aside: React.ReactNode;
}) {
  return (
    <div className={styles.detailGrid}>
      <div className={styles.detailMain}>{main}</div>
      <aside className={styles.detailAside}>{aside}</aside>
    </div>
  );
}

/** A card of the right column (`.card` padding 20 + `.sect`): title, optional action, body. */
export function SideCard({
  title,
  action,
  count,
  children,
}: {
  readonly title: string;
  readonly action?: React.ReactNode;
  readonly count?: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  return (
    <section className={cn(styles.card, styles.sideCard)} aria-label={title}>
      <div className={styles.sect}>
        <div className={styles.sectHead}>
          <h2 className={styles.h4}>
            {title}
            {count !== undefined && <span className={styles.sectCount}>{count}</span>}
          </h2>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

/**
 * A card of the main column. `.panel-head` (16px 24px, a border under it): the title on the
 * left and, at the right, the action or the caption («Actividad»). `compactHead` is the head of
 * «Tareas» (12px 16px 0 24px, no border), which sits right over its own tabs.
 */
export function MainCard({
  title,
  caption,
  action,
  children,
  flushBody = false,
  compactHead = false,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly action?: React.ReactNode;
  readonly children: React.ReactNode;
  readonly flushBody?: boolean;
  readonly compactHead?: boolean;
}) {
  return (
    <section className={cn(styles.card, styles.flush)} aria-label={title}>
      <div className={cn(styles.panelHead, { [styles.panelHeadCompact]: compactHead })}>
        <h2 className={styles.h4}>{title}</h2>
        {caption && <span className={styles.caption}>{caption}</span>}
        {action}
      </div>
      <div className={flushBody ? undefined : styles.mainCardBody}>{children}</div>
    </section>
  );
}

/**
 * The «Horas trabajadas» total of the design (`.figure` at 22px with its `.unit`): «11h» and a
 * small «0M». Read whole by a screen reader.
 */
export function HoursFigure({ text }: { readonly text: string }) {
  const cut = text.lastIndexOf(' ');
  const main = cut > 0 ? text.slice(0, cut) : text;
  const unit = cut > 0 ? text.slice(cut + 1) : '';
  return (
    <span className={styles.figure} role="img" aria-label={`Total: ${text}`}>
      <span aria-hidden="true">{main}</span>
      {unit && (
        <span className={styles.unit} aria-hidden="true">
          {unit}
        </span>
      )}
    </span>
  );
}

/** A row of «Horas trabajadas»: who and their hours (mono). */
export function HoursRow({ name, hours }: { readonly name: string; readonly hours: string }) {
  return (
    <div className={styles.hoursRow}>
      <dt>
        <Who name={name} />
      </dt>
      <dd className={styles.mono}>{hours}</dd>
    </div>
  );
}

/** `.meta`: the definition list of «Detalles». */
export function MetaList({ children }: { readonly children: React.ReactNode }) {
  return <dl className={styles.meta}>{children}</dl>;
}

export function MetaItem({
  term,
  children,
  className,
}: {
  readonly term: string;
  readonly children: React.ReactNode;
  readonly className?: string;
}) {
  return (
    <>
      <dt>{term}</dt>
      <dd className={className}>{children}</dd>
    </>
  );
}

/**
 * `.rowbtn` of «Detalles»: the value of a row that opens a panel to change it (responsables,
 * estimated close). The panel is any content; `close` is handed to it.
 */
export function RowPicker({
  label,
  display,
  children,
  disabled = false,
}: {
  readonly label: string;
  readonly display: React.ReactNode;
  readonly children: (close: () => void) => React.ReactNode;
  readonly disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popId = useId();
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className={styles.anchorBlock}>
      <button
        ref={anchorRef}
        type="button"
        className={cn(styles.rowbtn, { [styles.open]: open })}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-label={`Cambiar ${label.toLowerCase()}`}
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
      >
        <span className={styles.rowValue}>{display}</span>
        <span className={styles.rowChev} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        id={popId}
        role="dialog"
        ariaLabel={label}
        width={260}
      >
        {children(close)}
      </Pop>
    </span>
  );
}

export interface MoreAction {
  readonly key: string;
  readonly label: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
}

/** «…» of a detail header: a menu of secondary actions. */
export function MoreActionsMenu({
  label,
  actions,
}: {
  readonly label: string;
  readonly actions: readonly MoreAction[];
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setOpen(false), []);
  if (actions.length === 0) return null;
  return (
    <span className={styles.anchor} ref={anchorRef}>
      <IconButton
        icon="more"
        label={label}
        size="lg"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      />
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        align="end"
        role="menu"
        ariaLabel={label}
      >
        {actions.map((action) => (
          <PopOption
            key={action.key}
            kind="action"
            label={action.label}
            disabled={action.disabled}
            onSelect={() => {
              setOpen(false);
              action.onSelect();
            }}
          />
        ))}
      </Pop>
    </span>
  );
}

export interface LifecycleStep {
  readonly key: string;
  readonly label: string;
}

/** The «Estado» chip value: the lifecycle in diamonds and the state pill. */
export function StateDisplay({
  steps,
  state,
  label,
  family,
}: {
  readonly steps: readonly LifecycleStep[];
  readonly state: string;
  readonly label: string;
  readonly family: BadgeFamily;
}) {
  return (
    <span className={styles.stateDisplay}>
      <MiniTrack steps={steps} currentKey={state} />
      <Badge variant="state" size="sm" family={family} label={label} />
    </span>
  );
}

/** `.who`: initials and name of a person; «+N» when there are more. */
export function Who({
  name,
  extra = 0,
  title,
}: {
  readonly name: string;
  readonly extra?: number;
  readonly title?: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span className={styles.who} title={title}>
      <span className={styles.av} aria-hidden="true">
        {initials}
      </span>
      <span className={styles.ellipsis}>{name}</span>
      {extra > 0 && (
        <span className={styles.whoExtra}>
          <span aria-hidden="true">+{extra}</span>
          <span className={styles.srOnly}>
            {` y ${extra} ${extra === 1 ? 'responsable' : 'responsables'} más`}
          </span>
        </span>
      )}
    </span>
  );
}
