'use client';

import React, { useCallback, useRef, useState } from 'react';
import { MarkdownViewer } from '@/features/attachments/components/MarkdownViewer';
import { Button, Icon, Pop, PopOption } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './FormPieces.module.scss';

/**
 * The long text of a form (Contexto, Descripción) as the design draws it: a box with «Escribir»
 * and «Vista previa», «Admite markdown» and «Adjuntar» over the editor (`children`, drawn bare).
 */
export function MarkdownFieldBox({
  value,
  onAttach,
  attachDisabled = false,
  uploading = false,
  children,
}: {
  readonly value: string;
  readonly onAttach?: () => void;
  readonly attachDisabled?: boolean;
  /** A file is uploading: «Adjuntar» says «Subiendo...» and waits (TAR-35). */
  readonly uploading?: boolean;
  readonly children: React.ReactNode;
}) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  return (
    <div className={styles.mdBox}>
      <div className={styles.mdHead}>
        <div className={styles.vtabs} role="tablist" aria-label="Modo del editor">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'write'}
            className={cn(styles.vtab, { [styles.vtabOn]: mode === 'write' })}
            onClick={() => setMode('write')}
          >
            Escribir
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            className={cn(styles.vtab, { [styles.vtabOn]: mode === 'preview' })}
            onClick={() => setMode('preview')}
          >
            Vista previa
          </button>
        </div>
        <span className={styles.grow} />
        <span className={styles.caption}>Admite markdown</span>
        {onAttach && (
          <Button
            variant="ghost"
            size="sm"
            iconName="attach"
            onClick={onAttach}
            disabled={attachDisabled || uploading}
          >
            {uploading ? 'Subiendo...' : 'Adjuntar'}
          </Button>
        )}
      </div>
      {/* The editor stays mounted in the preview: it keeps its text and its uploads. */}
      <div className={mode === 'write' ? styles.mdBody : styles.hiddenBody}>{children}</div>
      {mode === 'preview' && (
        <div className={styles.mdPreview}>
          {value.trim() ? (
            <MarkdownViewer content={value} />
          ) : (
            <span className={styles.caption}>Nada para previsualizar.</span>
          )}
        </div>
      )}
    </div>
  );
}

/** `.chip-x`: a tag with its × in one pill (Etiquetas of the detail and of the forms). */
export function TagChip({
  label,
  removeLabel,
  onRemove,
  disabled = false,
  as: Tag = 'span',
}: {
  readonly label: string;
  readonly removeLabel: string;
  readonly onRemove: () => void;
  readonly disabled?: boolean;
  readonly as?: 'span' | 'li';
}) {
  return (
    <Tag className={styles.chip}>
      <span>{label}</span>
      <button
        type="button"
        className={styles.chipButton}
        aria-label={removeLabel}
        title="Quitar"
        onClick={onRemove}
        disabled={disabled}
      >
        <Icon name="close" size={12} />
      </button>
    </Tag>
  );
}

/** A tag of the project offered in «Etiquetas»: choosing it fills Clave and Valor. */
export function TagSuggestionChip({
  label,
  onChoose,
}: {
  readonly label: string;
  readonly onChoose: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.suggestion}
      title="Usar esta etiqueta"
      onClick={onChoose}
    >
      <Icon name="plus" size={12} />
      {label}
    </button>
  );
}

export interface PillMenuOption {
  readonly value: string;
  readonly label: string;
}

/**
 * A value drawn as its pill (`.pill.sm` of a listing) that opens a menu to change it: the
 * chevron shows on hover or while the menu is open (the state of a task in «Tareas»).
 */
export function PillMenu({
  label,
  current,
  display,
  options,
  value,
  onChange,
}: {
  readonly label: string;
  readonly current: string;
  readonly display: React.ReactNode;
  readonly options: readonly PillMenuOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className={styles.anchor}>
      <button
        ref={anchorRef}
        type="button"
        className={styles.pillTrigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen((was) => !was)}
      >
        {display}
        <span className={styles.pillChev} aria-hidden="true">
          <Icon name="chevronDown" size={12} />
        </span>
      </button>
      <Pop open={open} onClose={close} anchorRef={anchorRef} role="menu" ariaLabel={label}>
        {options.map((option) => (
          <PopOption
            key={option.value}
            label={option.label}
            selected={option.value === value}
            onSelect={() => {
              setOpen(false);
              onChange(option.value);
            }}
          />
        ))}
      </Pop>
    </span>
  );
}
