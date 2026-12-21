'use client';

import React from 'react';
import { Button, ButtonLink, Input } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import { TagChip, TagSuggestionChip } from '../WorkKit/FormPieces';
import styles from './RequirementFormLayout.module.scss';
import type { RequirementTag, TagSuggestion } from '../../types/requirement.types';

export { MarkdownFieldBox } from '../WorkKit/FormPieces';

/**
 * «Nuevo requisito» and «Editar requisito» of the design package (requirement 134,
 * requisitos-nuevo.html and requisitos-editar.html): the header over the whole width, and a
 * centered column of 880px with the form card, two columns of fields and a footer.
 */
export function RequirementFormPage({
  title,
  subtitle,
  onSubmit,
  children,
  footer,
}: {
  readonly title: string;
  readonly subtitle: React.ReactNode;
  readonly onSubmit: (event?: React.FormEvent) => void;
  readonly children: React.ReactNode;
  readonly footer: React.ReactNode;
}) {
  return (
    <div className={styles.page}>
      <header className={styles.vh}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.sub}>{subtitle}</p>
      </header>
      <form className={styles.card} onSubmit={onSubmit} noValidate>
        <div className={styles.grid}>{children}</div>
        <div className={styles.footer}>{footer}</div>
      </form>
    </div>
  );
}

/** One field of the grid; `full` spans both columns; `segBlock` stretches its `.seg`. */
export function FormField({
  full = false,
  segBlock = false,
  children,
}: {
  readonly full?: boolean;
  readonly segBlock?: boolean;
  readonly children: React.ReactNode;
}) {
  return (
    <div className={cn(styles.field, { [styles.full]: full, [styles.segBlock]: segBlock })}>
      {children}
    </div>
  );
}

/** Two short fields in one column of the grid (Creación and Cierre estimado). */
export function FormPair({ children }: { readonly children: React.ReactNode }) {
  return <div className={styles.pair}>{children}</div>;
}

/** A field label of the design (`.field-label`), with the asterisk of a required field. */
export function FieldLabel({
  id,
  htmlFor,
  required = false,
  children,
}: {
  readonly id?: string;
  readonly htmlFor?: string;
  readonly required?: boolean;
  readonly children: React.ReactNode;
}) {
  return (
    <label id={id} htmlFor={htmlFor} className={styles.label}>
      {children}
      {required && <span className={styles.req}>*</span>}
    </label>
  );
}

export function FieldHelp({ children }: { readonly children: React.ReactNode }) {
  return <span className={styles.help}>{children}</span>;
}

export function FieldError({ children }: { readonly children: React.ReactNode }) {
  return <span className={styles.error}>{children}</span>;
}

/** The footer: «* Obligatorio», «Cancelar» and the primary action. */
export function RequirementFormFooter({
  cancelHref,
  submitLabel,
  pendingLabel,
  pending,
  blocked,
  blockedNote,
  onSubmit,
}: {
  readonly cancelHref: string;
  readonly submitLabel: string;
  readonly pendingLabel: string;
  readonly pending: boolean;
  readonly blocked: boolean;
  /** Why the action is blocked: read by screen readers, and shown when `visible` (an error). */
  readonly blockedNote?: { readonly id: string; readonly text: string; readonly visible?: boolean };
  readonly onSubmit: () => void;
}) {
  return (
    <>
      <span className={styles.caption}>
        <span className={styles.req}>*</span> Obligatorio
      </span>
      {blocked && blockedNote?.visible && (
        <span id={blockedNote.id} className={styles.error} role="alert">
          {blockedNote.text}
        </span>
      )}
      <span className={styles.grow} />
      <ButtonLink variant="ghost" href={cancelHref}>
        Cancelar
      </ButtonLink>
      <Button
        variant="primary"
        onClick={onSubmit}
        disabled={pending || blocked}
        loading={pending}
        ariaDescribedBy={blocked && blockedNote ? blockedNote.id : undefined}
      >
        {pending ? pendingLabel : submitLabel}
      </Button>
      {blocked && blockedNote && !blockedNote.visible && (
        <span id={blockedNote.id} className={styles.srOnly}>
          {blockedNote.text}
        </span>
      )}
    </>
  );
}

/** «Etiquetas» of the forms: suggestions of the project, the tags with their ×, key, value and «Agregar». */
export function TagsField({
  tags,
  suggestions,
  tagKey,
  tagValue,
  onKeyChange,
  onValueChange,
  onAdd,
  onRemove,
}: {
  readonly tags: readonly RequirementTag[];
  readonly suggestions: readonly TagSuggestion[];
  readonly tagKey: string;
  readonly tagValue: string;
  readonly onKeyChange: (value: string) => void;
  readonly onValueChange: (value: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (index: number) => void;
}) {
  // The project's tags offered to fill Clave and Valor; one already applied is not offered again.
  const applied = new Set(tags.map((tag) => `${tag.key}:${tag.value}`));
  const offered = suggestions.flatMap((s) =>
    s.values.filter((v) => !applied.has(`${s.key}:${v}`)).map((v) => ({ key: s.key, value: v }))
  );
  return (
    <div className={styles.tags} role="group" aria-label="Etiquetas">
      <span className={styles.label}>Etiquetas</span>
      {offered.length > 0 && (
        <div className={styles.chips} role="group" aria-label="Etiquetas sugeridas">
          {offered.map((s) => (
            <TagSuggestionChip
              key={`${s.key}:${s.value}`}
              label={`${s.key}: ${s.value}`}
              onChoose={() => {
                onKeyChange(s.key);
                onValueChange(s.value);
              }}
            />
          ))}
        </div>
      )}
      {tags.length > 0 && (
        <div className={styles.chips}>
          {tags.map((tag, i) => (
            <TagChip
              key={`${tag.key}-${tag.value}-${i}`}
              label={`${tag.key}: ${tag.value}`}
              removeLabel={`Eliminar tag ${tag.key}:${tag.value}`}
              onRemove={() => onRemove(i)}
            />
          ))}
        </div>
      )}
      <div className={styles.tagRow}>
        <Input
          variant="text"
          label="Clave"
          hideLabel
          placeholder="Clave"
          value={tagKey}
          onChange={onKeyChange}
        />
        <Input
          variant="text"
          label="Valor"
          hideLabel
          placeholder="Valor"
          value={tagValue}
          onChange={onValueChange}
        />
        <Button variant="tertiary" onClick={onAdd} disabled={!tagKey.trim() || !tagValue.trim()}>
          Agregar
        </Button>
      </div>
    </div>
  );
}
