'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import { Pop, PopOption } from '@/shared/components/ui/Pop';
import { cn } from '@/shared/utils/cn';
import {
  formatHours,
  formatPercentage,
  hourOptions,
  minutesToHours,
  shareOfWeek,
} from '../../utils/allocationHours';
import { cellTint, hasStrongestTint } from '../../utils/cellTint';
import styles from './AllocationCell.module.scss';

/** Room the menu needs under its cell; with less, it opens above it. */
const MENU_ROOM = 400;

interface AllocationCellProps {
  /** `{personId}-{projectId}`: what the handlers receive. */
  readonly cellId: string;
  /** Full name of the person, for the accessible name and the title. */
  readonly personName: string;
  readonly projectName: string;
  readonly minutes: number;
  readonly hoursPerDay: number;
  /** The administrator on an editable week (ASG-05, ASG-08, ASG-11): the cell opens its menu. */
  readonly editable: boolean;
  readonly open: boolean;
  readonly onOpen: (cellId: string) => void;
  readonly onClose: () => void;
  readonly onPick: (cellId: string, minutes: number) => void;
}

/**
 * One cell of the matrix (`.cell` of the design, requirement 790): the hours assigned and their share
 * of the person's week, tinted by that share (ASG-03). For the administrator it is a button whose
 * menu offers the hours from 0 to the weekly capacity in steps of half a day (ASG-05).
 *
 * Memoized (requirement 704): the grid has one cell per project and person, and a change to one
 * cell must not render the others again. The parent passes stable handlers that take `cellId`.
 */
export const AllocationCell = React.memo(function AllocationCell({
  cellId,
  personName,
  projectName,
  minutes,
  hoursPerDay,
  editable,
  open,
  onOpen,
  onClose,
  onPick,
}: AllocationCellProps) {
  const hours = minutesToHours(minutes);
  const share = shareOfWeek(minutes, hoursPerDay);
  const empty = minutes === 0;
  const content = (
    <>
      <span className={styles.hours}>{empty ? '' : formatHours(hours)}</span>
      <span className={styles.pct}>{empty ? '' : formatPercentage(share)}</span>
    </>
  );
  const title = `${personName} · ${projectName}${empty ? '' : ` · ${formatHours(hours)}`}`;

  if (!editable) {
    return (
      <span
        className={cn(styles.cell, { [styles.strongest]: hasStrongestTint(share) })}
        style={{ background: cellTint(share) }}
        title={title}
      >
        {content}
      </span>
    );
  }

  return (
    <EditableCell
      cellId={cellId}
      label={`Horas de ${personName} en ${projectName}`}
      title={title}
      minutes={minutes}
      share={share}
      hoursPerDay={hoursPerDay}
      open={open}
      onOpen={onOpen}
      onClose={onClose}
      onPick={onPick}
    >
      {content}
    </EditableCell>
  );
});

function EditableCell({
  cellId,
  label,
  title,
  minutes,
  share,
  hoursPerDay,
  open,
  onOpen,
  onClose,
  onPick,
  children,
}: {
  readonly cellId: string;
  readonly label: string;
  readonly title: string;
  readonly minutes: number;
  readonly share: number;
  readonly hoursPerDay: number;
  readonly open: boolean;
  readonly onOpen: (cellId: string) => void;
  readonly onClose: () => void;
  readonly onPick: (cellId: string, minutes: number) => void;
  readonly children: React.ReactNode;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    up: boolean;
  }>();

  // The matrix scrolls sideways, so the menu is placed over the page (fixed), at the cell, and
  // opens above it when the cell is near the bottom of the window. A scroll or a resize moves it
  // with its cell.
  useLayoutEffect(() => {
    if (!open) {
      setPlace(undefined);
      return;
    }
    const measure = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      setPlace({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        up: rect.bottom + MENU_ROOM > window.innerHeight && rect.top > MENU_ROOM,
      });
    };
    measure();
    const onMove = (event: Event) => {
      // A scroll inside the menu does not move its cell.
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      measure();
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  // Once placed, the chosen value (or the first) takes the focus, so the keyboard goes on from
  // the menu.
  const placed = place !== undefined;
  useLayoutEffect(() => {
    if (!open || !placed) return;
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    const chosen = menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    (chosen ?? items?.[0])?.focus({ preventScroll: true });
  }, [open, placed]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={cn(styles.cell, styles.editable, {
          [styles.strongest]: hasStrongestTint(share),
          [styles.sel]: open,
        })}
        style={{ background: cellTint(share) }}
        title={title}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? onClose() : onOpen(cellId))}
      >
        {children}
      </button>
      {open && place && (
        <div
          ref={menuRef}
          className={cn(styles.menuAnchor, { [styles.up]: place.up })}
          style={{ top: place.top, left: place.left, width: place.width, height: place.height }}
        >
          <Pop
            open
            onClose={onClose}
            anchorRef={buttonRef}
            role="menu"
            ariaLabel={label}
            width={168}
            className={styles.menu}
          >
            {hourOptions(hoursPerDay).map((value) => {
              const optionMinutes = Math.round(value * 60);
              return (
                <PopOption
                  key={value}
                  selected={optionMinutes === minutes}
                  label={
                    <span className={styles.option}>
                      <span>{formatHours(value)}</span>
                      <span className={styles.optionPct}>
                        {formatPercentage(shareOfWeek(optionMinutes, hoursPerDay))}
                      </span>
                    </span>
                  }
                  onSelect={() => {
                    onPick(cellId, optionMinutes);
                    onClose();
                    buttonRef.current?.focus();
                  }}
                />
              );
            })}
          </Pop>
        </div>
      )}
    </>
  );
}
