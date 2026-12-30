'use client';
import React, { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/shared/utils/cn';
import { Icon, type IconName } from '../Icon';
import styles from './Select.module.scss';

export type SelectVariant = 'single' | 'multiple' | 'locked' | 'inline';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** A muted mono prefix before the label in the control's value (the `#54` of a requirement). */
  readonly meta?: string;
  /** A muted mono suffix after the label (the `#43` of a project in `documento-nuevo.html`). */
  readonly suffix?: string;
}

function OptionText({ option }: { readonly option: SelectOption }) {
  if (!option.meta && !option.suffix) return <>{option.label}</>;
  return (
    <>
      {option.meta && <span className={styles.meta}>{option.meta}</span>}
      {option.meta && ' '}
      {option.label}
      {option.suffix && ' '}
      {option.suffix && <span className={styles.meta}>{option.suffix}</span>}
    </>
  );
}

interface SelectSingleProps {
  readonly variant?: Exclude<SelectVariant, 'multiple'>;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

interface SelectMultipleProps {
  readonly variant: 'multiple';
  readonly value: string[];
  readonly onChange: (value: string[]) => void;
}

type SelectProps = (SelectSingleProps | SelectMultipleProps) & {
  /** Requerido salvo en `inline`, donde el nombre accesible puede venir de otra parte. */
  readonly label?: string;
  readonly options: SelectOption[];
  readonly placeholder?: string;
  readonly required?: boolean;
  readonly error?: string;
  readonly disabled?: boolean;
  /**
   * Agrega un buscador dentro del menú, que filtra las opciones por texto.
   *
   * Es opt-in y no el default: con pocas opciones un buscador estorba más de lo que ayuda.
   * Se activa cuando la lista es larga y no memorizable — el filtro por proyecto del listado
   * de requisitos tiene ~100 opciones, y sin buscador encontrar una es impracticable.
   */
  readonly searchable?: boolean;
  /**
   * Leading icon of the control (`.input .ic`): `search` for the searchable pickers, or the icon of
   * the entity it picks (`projects` in the project filter of «Requisitos»). Not drawn in `inline`.
   */
  readonly icon?: IconName;
  /**
   * `multiple` only: each chip leads with the initials of its label (`.chip-x` with an 18px `.av`,
   * requisitos-editar.html), for the pickers of people.
   */
  readonly chipAvatar?: boolean;
  /**
   * A key that opens the picker from anywhere on the page, outside a text field (`/` in «Carga de
   * horas», carga-de-horas.html). Drawn as the `.kbd` hint in place of the chevron.
   */
  readonly shortcut?: string;
  /**
   * `single` only: with a value, a «×» in place of the chevron clears it (the `.input` with its
   * clear of `documento-nuevo.html`, requirement 792). Its label is «Quitar {label}».
   */
  readonly onClear?: () => void;
  /** Where the menu opens: `top` for a control at the end of the page (the foot of a listing). */
  readonly placement?: 'bottom' | 'top';
};

/** Two initials of a person's name, as `Avatar` draws them. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] ?? '').slice(0, 2).toUpperCase();
}

function ChevronIcon({ open }: { readonly open: boolean }) {
  return (
    <svg
      className={cn(styles.chevron, { [styles.chevronOpen]: open })}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function Select(props: SelectProps) {
  const {
    variant = 'single',
    label,
    options,
    placeholder,
    required = false,
    error,
    disabled = false,
    searchable = false,
    icon,
    chipAvatar = false,
    shortcut,
    onClear,
    placement = 'bottom',
  } = props;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const controlRef = useRef<HTMLDivElement | HTMLButtonElement>(null);

  const controlId = useId();
  const listboxId = useId();
  const errorId = useId();
  const labelId = useId();

  const isMultiple = variant === 'multiple';
  const isLocked = variant === 'locked';
  const isInline = variant === 'inline';
  const hasError = Boolean(error);

  // Without a placeholder, an option whose value is '' («Sin tipo») is a value like any other:
  // it shows in the text colour when nothing else is chosen.
  const singleValue = isMultiple ? '' : (props as SelectSingleProps).value;
  const selectedValues: string[] = isMultiple
    ? (props as SelectMultipleProps).value
    : singleValue
      ? [singleValue]
      : placeholder === undefined && options.some((option) => option.value === '')
        ? ['']
        : [];

  const selectedOptions = options.filter((option) => selectedValues.includes(option.value));

  // La navegación por teclado y el commit operan sobre las opciones VISIBLES: si el índice
  // activo apuntara a `options` mientras el menú muestra una lista filtrada, Enter elegiría
  // una opción distinta de la resaltada.
  const normalize = (text: string) =>
    text
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const visibleOptions =
    searchable && query.trim()
      ? options.filter((option) =>
          normalize(`${option.label} ${option.suffix ?? ''}`).includes(normalize(query))
        )
      : options;

  const closeMenu = () => {
    setOpen(false);
    setActiveIndex(-1);
    setQuery('');
  };

  const openMenu = () => {
    if (disabled || isLocked) return;
    setOpen(true);
    setActiveIndex(0);
    // El foco pasa al buscador para poder tipear sin un salto de teclado extra. El control
    // sigue siendo el combobox: `aria-activedescendant` no cambia de dueño.
    if (searchable) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  };

  const openMenuRef = useRef(openMenu);
  useEffect(() => {
    openMenuRef.current = openMenu;
  });
  useEffect(() => {
    if (!shortcut) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== shortcut || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      event.preventDefault();
      controlRef.current?.focus();
      openMenuRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shortcut]);

  const clearable =
    !isMultiple && Boolean(onClear) && !disabled && (props as SelectSingleProps).value !== '';
  const trailing = clearable ? null : shortcut ? (
    <kbd className={styles.kbd} aria-hidden="true">
      {shortcut}
    </kbd>
  ) : (
    <ChevronIcon open={open} />
  );

  const toggleMenu = () => {
    if (open) {
      closeMenu();
    } else {
      openMenu();
    }
  };

  const commitSingle = (value: string) => {
    (props as SelectSingleProps).onChange(value);
    closeMenu();
    controlRef.current?.focus();
  };

  const commitMultiple = (value: string) => {
    const current = (props as SelectMultipleProps).value;
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    (props as SelectMultipleProps).onChange(next);
  };

  const selectOption = (value: string) => {
    if (isMultiple) {
      commitMultiple(value);
    } else {
      commitSingle(value);
    }
  };

  const removeChip = (value: string) => {
    const current = (props as SelectMultipleProps).value;
    (props as SelectMultipleProps).onChange(current.filter((v) => v !== value));
  };

  const handleControlKeyDown = (event: KeyboardEvent<HTMLDivElement | HTMLButtonElement>) => {
    if (disabled || isLocked) return;

    if (!open) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      controlRef.current?.focus();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, visibleOptions.length - 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (activeIndex >= 0 && visibleOptions[activeIndex]) {
        selectOption(visibleOptions[activeIndex].value);
      }
      return;
    }

    if (
      event.key === 'Backspace' &&
      isMultiple &&
      (props as SelectMultipleProps).value.length > 0
    ) {
      const current = (props as SelectMultipleProps).value;
      removeChip(current[current.length - 1]);
    }
  };

  const accessibleName = label ?? placeholder ?? '';
  const leadingIcon =
    icon && !isInline ? (
      <span className={styles.leadingIcon}>
        <Icon name={icon} size={16} />
      </span>
    ) : null;

  return (
    <div className={styles.container}>
      {label && !isInline && (
        <label id={labelId} htmlFor={controlId} className={styles.label}>
          {label}
          {required && (
            <span className={styles.required} aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div className={styles.controlWrapper}>
        {isMultiple ? (
          // Un <button> no puede contener contenido interactivo anidado (HTML inválido);
          // `multiple` renderiza chips con su propio botón de remoción, así que el control
          // usa un <div role="combobox"> en vez de <button>. El resto de variants no anida
          // controles y sí usa <button>, más simple y con semántica nativa.
          <div
            id={controlId}
            ref={controlRef as React.RefObject<HTMLDivElement>}
            role="combobox"
            tabIndex={disabled ? -1 : 0}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-required={required || undefined}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            aria-labelledby={label ? labelId : undefined}
            aria-disabled={disabled || undefined}
            className={cn(styles.control, styles.multiple, {
              [styles.open]: open,
              [styles.error]: hasError,
            })}
            onClick={() => !disabled && toggleMenu()}
            onKeyDown={handleControlKeyDown}
          >
            {leadingIcon}
            <span className={styles.value}>
              {selectedOptions.length > 0 ? (
                <span className={styles.chips}>
                  {selectedOptions.map((option) => (
                    <span key={option.value} className={styles.chip}>
                      {chipAvatar && (
                        <span className={styles.chipAvatar} aria-hidden="true">
                          {initialsOf(option.label)}
                        </span>
                      )}
                      <span className={styles.chipLabel}>{option.label}</span>
                      <button
                        type="button"
                        aria-label={`Quitar ${option.label}`}
                        className={styles.chipRemove}
                        onClick={(event) => {
                          event.stopPropagation();
                          removeChip(option.value);
                        }}
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </span>
                  ))}
                </span>
              ) : (
                <span className={styles.placeholder}>{placeholder}</span>
              )}
            </span>
            {trailing}
          </div>
        ) : (
          <button
            type="button"
            id={controlId}
            ref={controlRef as React.RefObject<HTMLButtonElement>}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-required={required || undefined}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            aria-label={!label || isInline ? accessibleName : undefined}
            aria-labelledby={label && !isInline ? labelId : undefined}
            disabled={disabled || isLocked}
            className={cn(styles.control, {
              [styles.withClear]: clearable,
              [styles.open]: open,
              [styles.locked]: isLocked,
              [styles.error]: hasError,
              [styles.inline]: isInline,
            })}
            onClick={toggleMenu}
            onKeyDown={handleControlKeyDown}
          >
            {leadingIcon}
            <span className={styles.value}>
              {selectedOptions[0] ? (
                <OptionText option={selectedOptions[0]} />
              ) : (
                <span className={styles.placeholder}>{placeholder}</span>
              )}
            </span>
            {trailing}
          </button>
        )}
        {clearable && (
          <button
            type="button"
            className={styles.clear}
            aria-label={`Quitar ${accessibleName}`}
            onClick={() => onClear?.()}
          >
            <Icon name="close" size={14} />
          </button>
        )}
        {open && (
          <div className={cn(styles.menu, { [styles.menuTop]: placement === 'top' })}>
            {searchable && (
              <div className={styles.search}>
                <input
                  ref={searchRef}
                  type="text"
                  className={styles.searchInput}
                  placeholder="Buscar..."
                  value={query}
                  aria-label={`Buscar en ${accessibleName}`}
                  aria-controls={listboxId}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleControlKeyDown}
                />
              </div>
            )}
            <ul id={listboxId} role="listbox" className={styles.list}>
              {visibleOptions.length === 0 && (
                <li className={styles.noResults} role="presentation">
                  Sin resultados
                </li>
              )}
              {visibleOptions.map((option, index) => {
                const isSelected = selectedValues.includes(option.value);
                return (
                  <li
                    key={option.value}
                    role="option"
                    aria-selected={isSelected}
                    className={cn(styles.option, {
                      [styles.optionActive]: index === activeIndex,
                      [styles.optionSelected]: isSelected,
                    })}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectOption(option.value)}
                  >
                    {option.suffix ? <OptionText option={option} /> : option.label}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {hasError && (
        <p id={errorId} className={styles.errorMessage}>
          {error}
        </p>
      )}
    </div>
  );
}
