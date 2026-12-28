'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChipOption, Icon, Pagination, Pop, PopOption } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './WorkKit.module.scss';
import type { IconName } from '@/shared/components/ui/Icon';

/** `.bar`: the row of controls above a listing. */
export function ListBar({ children }: { readonly children: React.ReactNode }) {
  return <div className={styles.bar}>{children}</div>;
}

export function BarSpacer() {
  return <span className={styles.spacer} />;
}

/**
 * `.sbox` search: the text is applied after a pause (400 ms), as the listings did before
 * requirement 134.
 */
export function SearchBox({
  label,
  placeholder,
  value,
  onSearch,
  delay = 400,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onSearch: (value: string) => void;
  readonly delay?: number;
}) {
  const [text, setText] = useState(value);
  const applied = useRef(value);
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  // A value changed from outside (a «Limpiar búsqueda») replaces what is typed.
  useEffect(() => {
    if (value === applied.current) return;
    applied.current = value;
    setText(value);
  }, [value]);

  useEffect(() => {
    if (text === applied.current) return;
    const handle = setTimeout(() => {
      applied.current = text;
      onSearchRef.current(text);
    }, delay);
    return () => clearTimeout(handle);
  }, [text, delay]);

  return (
    <label className={cn(styles.sbox, styles.sboxWide)}>
      <Icon name="search" size={16} />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={styles.sboxInput}
        data-list-search=""
      />
    </label>
  );
}

export interface ComboOption {
  readonly value: string;
  readonly label: string;
  /** How many results the option gives, shown on its chip in the panel «Filtros». */
  readonly count?: number;
}

/**
 * `.sbox` with search and a `.pop` of options (the «Proyecto» combo of a listing). With a value
 * chosen it shows it as `.fsel.set` with × to remove it.
 */
export function SearchCombo({
  label,
  placeholder,
  options,
  value,
  onChange,
  icon = 'projects',
  chosenIcon = 'folder',
  wide = true,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly options: readonly ComboOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly icon?: IconName;
  readonly chosenIcon?: IconName;
  /** 260px, as on the bar; the panel's Responsable takes the whole width. */
  readonly wide?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLLabelElement>(null);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  const chosen = options.find((option) => option.value === value);

  if (chosen) {
    return (
      <span className={cn(styles.fsel, styles.fselSet, wide ? styles.sboxWide : styles.fullWidth)}>
        <Icon name={chosenIcon} size={16} />
        <span className={styles.fselValue} title={chosen.label}>
          {chosen.label}
        </span>
        <button
          type="button"
          className={styles.xbtn}
          aria-label={`Quitar filtro ${label}: ${chosen.label}`}
          onClick={() => onChange('')}
        >
          <Icon name="close" size={14} />
        </button>
      </span>
    );
  }

  const needle = query.trim().toLowerCase();
  const filtered = options
    .filter((option) => option.label.toLowerCase().includes(needle))
    .slice(0, 50);

  return (
    <span className={cn(styles.anchor, wide ? styles.sboxWide : styles.fullWidth)}>
      <label className={cn(styles.sbox, styles.fullWidth)} ref={anchorRef}>
        <Icon name={icon} size={16} />
        <input
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          placeholder={placeholder}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          className={styles.sboxInput}
        />
      </label>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        id={listId}
        role="menu"
        ariaLabel={label}
        width={300}
      >
        <div className={styles.popScroll}>
          {filtered.length === 0 ? (
            <span className={styles.popEmpty}>Sin resultados</span>
          ) : (
            filtered.map((option) => (
              <PopOption
                key={option.value}
                kind="action"
                label={option.label}
                onSelect={() => {
                  setOpen(false);
                  setQuery('');
                  onChange(option.value);
                }}
              />
            ))
          )}
        </div>
      </Pop>
    </span>
  );
}

export interface FilterGroup {
  readonly key: string;
  readonly label: string;
  readonly options: readonly ComboOption[];
  readonly selected: readonly string[];
  /** One choice (a radio group) or several. */
  readonly multiple?: boolean;
  readonly onChange: (selected: string[]) => void;
}

/** «Filtros» (`.ibtn` + `.badge`) with a panel of chip groups (`.chip-opt`). */
export function FiltersButton({
  groups,
  activeCount,
  children,
}: {
  readonly groups: readonly FilterGroup[];
  /** How many groups of the panel are in use, never how many options are chosen (DEC-62). */
  readonly activeCount: number;
  /** Groups of the panel that are not chips (a combo), after the chip groups. */
  readonly children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);

  const toggle = (group: FilterGroup, value: string) => {
    if (!group.multiple) {
      group.onChange(group.selected.includes(value) ? [] : [value]);
      return;
    }
    group.onChange(
      group.selected.includes(value)
        ? group.selected.filter((current) => current !== value)
        : [...group.selected, value]
    );
  };

  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={cn(styles.ibtn, { [styles.ibtnOn]: activeCount > 0 })}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <Icon name="filter" size={16} />
        Filtros
        {activeCount > 0 && <span className={styles.ibtnBadge}>{activeCount}</span>}
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        id={panelId}
        role="dialog"
        ariaLabel="Más filtros"
        width={420}
      >
        <div className={styles.filterPanel}>
          {groups.map((group) => (
            <div
              key={group.key}
              className={styles.filterGroup}
              role="group"
              aria-label={group.label}
            >
              <span className={styles.filterGroupLabel}>{group.label}</span>
              <div className={styles.chipWrap}>
                {group.options.map((option) => (
                  <ChipOption
                    key={option.value}
                    label={option.label}
                    selected={group.selected.includes(option.value)}
                    onToggle={() => toggle(group, option.value)}
                    count={option.count}
                  />
                ))}
              </div>
            </div>
          ))}
          {children}
        </div>
      </Pop>
    </span>
  );
}

/** The sort menu (`.ibtn` with a `.pop`), aligned to the right of the bar. */
export function SortButton({
  options,
  value,
  onChange,
}: {
  readonly options: readonly ComboOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const current = options.find((option) => option.value === value) ?? options[0];
  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={styles.ibtn}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Ordenar: ${current.label}`}
        onClick={() => setOpen((was) => !was)}
      >
        <Icon name="sort" size={16} />
        {current.label}
        <Icon name="chevronDown" size={14} />
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        align="end"
        role="menu"
        ariaLabel="Ordenar"
      >
        {options.map((option) => (
          <PopOption
            key={option.value}
            label={option.label}
            selected={option.value === current.value}
            onSelect={() => {
              setOpen(false);
              if (option.value !== current.value) onChange(option.value);
            }}
          />
        ))}
      </Pop>
    </span>
  );
}

/** `.tok`: an applied filter that can be removed. */
export function FilterToken({
  name,
  value,
  onRemove,
}: {
  readonly name: string;
  readonly value: string;
  readonly onRemove: () => void;
}) {
  return (
    <span className={styles.tok}>
      <span className={styles.tokKey}>{name}</span>
      {value}
      <button type="button" aria-label={`Quitar filtro ${name}: ${value}`} onClick={onRemove}>
        <Icon name="close" size={14} />
      </button>
    </span>
  );
}

/**
 * The line «Filtrando por» under a listing bar: the applied filters (`.tok`) and «Limpiar», which
 * removes them all (04-filtros-y-listados of the design).
 */
export function FilteringBy({
  children,
  onClear,
}: {
  readonly children: React.ReactNode;
  readonly onClear: () => void;
}) {
  return (
    <div className={cn(styles.bar, styles.filteringBy)}>
      <span className={styles.filteringByLabel}>Filtrando por</span>
      {children}
      <ClearFilters onClick={onClear} />
    </div>
  );
}

/** The link-like «Limpiar» of «Filtrando por» (and «Limpiar filtros» under Documentación's bar). */
export function ClearFilters({
  label = 'Limpiar',
  disabled,
  onClick,
}: {
  readonly label?: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button type="button" className={styles.clearFilters} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}

/** `.tbl-foot`: «1–15 de 49 requisitos», the pager and the rows per page. */
export function ListFooter({
  total,
  page,
  limit,
  noun,
  basePath,
  pageSizeOptions,
  onPageSizeChange,
  onPageChange,
}: {
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly noun: string;
  /** The address the pager navigates to; without it, `onPageChange` moves the page. */
  readonly basePath?: string;
  readonly pageSizeOptions: readonly number[];
  readonly onPageSizeChange: (size: number) => void;
  readonly onPageChange?: (page: number) => void;
}) {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <div className={styles.tblFoot}>
      <span className={styles.caption}>
        <b className={styles.footFigure}>
          {from}–{to}
        </b>{' '}
        de <b className={styles.footFigure}>{total}</b> {noun}
      </span>
      {onPageChange ? (
        <Pagination
          totalItems={total}
          limit={limit}
          currentPage={page}
          onPageChange={onPageChange}
          pageSizeOptions={pageSizeOptions}
          onPageSizeChange={onPageSizeChange}
        />
      ) : (
        <Pagination
          totalItems={total}
          limit={limit}
          basePath={basePath ?? ''}
          pageSizeOptions={pageSizeOptions}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </div>
  );
}

export interface QuickOption {
  readonly id: string;
  readonly label: string;
  /** How many results it would give with the current search; absent when the counts failed (LIS-E1). */
  readonly count?: number;
  readonly disabled?: boolean;
}

export const QUICK_FILTER_HELP =
  'Cada filtro rápido completa varios filtros a la vez. Si después cambiás alguno, deja de estar marcado.';

/**
 * `.qf`: the quick filter (LIS-02, LIS-03, LIS-05). Marked, it shows its name and its count; with
 * any other filters it says «Filtro rápido» in the neutral style (`.qf.off`), without a number.
 */
export function QuickFilterButton({
  options,
  activeId,
  onSelect,
}: {
  readonly options: readonly QuickOption[];
  readonly activeId: string | null;
  readonly onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  const active = options.find((option) => option.id === activeId) ?? null;

  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={cn(styles.qf, { [styles.qfOff]: !active })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={active ? `Filtro rápido: ${active.label}` : 'Filtro rápido'}
        onClick={() => setOpen((was) => !was)}
      >
        {active ? active.label : 'Filtro rápido'}
        {active && active.count !== undefined && <span className={styles.qfCount}>{active.count}</span>}
        <Icon name="chevronDown" size={14} />
      </button>
      <Pop
        open={open}
        onClose={close}
        anchorRef={anchorRef}
        id={menuId}
        role="menu"
        ariaLabel="Filtro rápido"
        width={280}
      >
        {options.map((option) => (
          <PopOption
            key={option.id}
            selected={option.id === activeId}
            disabled={option.disabled}
            onSelect={() => {
              setOpen(false);
              onSelect(option.id);
            }}
            label={
              <span className={styles.qfOption}>
                <span className={styles.ellipsis}>{option.label}</span>
                {option.count !== undefined && <span className={styles.qfOptionCount}>{option.count}</span>}
              </span>
            }
          />
        ))}
        <p className={styles.qfHelp}>{QUICK_FILTER_HELP}</p>
      </Pop>
    </span>
  );
}

/**
 * `/` takes the focus to the listing's search (`selector`, by default `[data-list-search]`),
 * unless the person is writing in a field (LIS-01).
 */
export function useSlashShortcut(selector = '[data-list-search]') {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      const search = document.querySelector<HTMLInputElement>(selector);
      if (!search) return;
      event.preventDefault();
      search.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selector]);
}

/**
 * The project or actor of a row, which filters the listing by it (LIS-10, DOC-04): a button over
 * the row's link, drawn as the muted underlined cell of the design unless `className` says other.
 */
export function RowFilter({
  title,
  onClick,
  className,
  children,
}: {
  readonly title: string;
  readonly onClick: () => void;
  readonly className?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <button type="button" className={className ?? styles.rowFilter} title={title} onClick={onClick}>
      {children}
    </button>
  );
}
