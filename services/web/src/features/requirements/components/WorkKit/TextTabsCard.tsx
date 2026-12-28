'use client';

import React, { useState } from 'react';
import { Button } from '@/shared/components/ui';
import { cn } from '@/shared/utils/cn';
import styles from './WorkKit.module.scss';

export interface TextTab {
  readonly key: string;
  readonly label: string;
  /** The saved text: empty or blank marks the tab with a dot and offers «+ Completar». */
  readonly value: string | null | undefined;
}

interface TextTabsCardProps {
  readonly ariaLabel: string;
  readonly tabs: readonly TextTab[];
  /** Draws the saved text of a tab (markdown viewer). */
  readonly renderView: (tab: TextTab) => React.ReactNode;
  /** Draws the editor of a tab while it is being edited. */
  readonly renderEditor: (
    tab: TextTab,
    draft: string,
    setDraft: (value: string) => void
  ) => React.ReactNode;
  /** Saves a tab: resolves when the change is sent; the card leaves edition. */
  readonly onSave: (key: string, value: string) => void;
  readonly disabled?: boolean;
  /** Blocks «Guardar» (an upload in progress). */
  readonly saveBlocked?: boolean;
  /** Tabs that cannot be saved empty (a requirement's «Contexto», REQ-01). */
  readonly required?: readonly string[];
}

function isEmpty(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

/**
 * Long texts of a detail in tabs (requirement 134, REQ-15 and TAR-33): one tab per text with a dot
 * on the empty ones; «Editar» at the top right turns the active tab into its editor, with
 * «Cancelar» and «Guardar» in its place; an empty tab offers «+ Completar».
 */
export function TextTabsCard({
  ariaLabel,
  tabs,
  renderView,
  renderEditor,
  onSave,
  disabled = false,
  saveBlocked = false,
  required = [],
}: TextTabsCardProps) {
  const [activeKey, setActiveKey] = useState(tabs[0]?.key ?? '');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const active = tabs.find((tab) => tab.key === activeKey) ?? tabs[0];

  const startEditing = () => {
    setDraft(active.value ?? '');
    setEditing(true);
  };

  const select = (key: string) => {
    if (editing) return;
    setActiveKey(key);
  };

  const save = () => {
    onSave(active.key, draft);
    setEditing(false);
  };

  return (
    <section className={cn(styles.card, styles.flush)} aria-label={ariaLabel}>
      <div className={styles.textTabsBar}>
        <div role="tablist" className={styles.textTabs}>
          {tabs.map((tab) => {
            const on = tab.key === active.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={on}
                className={cn(styles.textTab, { [styles.textTabOn]: on })}
                onClick={() => select(tab.key)}
                disabled={editing && !on}
              >
                {tab.label}
                {isEmpty(tab.value) && (
                  <span className={styles.pdot} title="Sin completar" aria-label="Sin completar" />
                )}
              </button>
            );
          })}
        </div>
        <span className={styles.spacer} />
        {editing ? (
          <span className={styles.editActions}>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={save}
              disabled={
                disabled || saveBlocked || (required.includes(active.key) && isEmpty(draft))
              }
            >
              Guardar
            </Button>
          </span>
        ) : (
          !isEmpty(active.value) && (
            // With several tabs in a narrow column (1200 wide) «Editar» keeps only its icon, so
            // it never covers the last tab; its name stays «Editar».
            <span
              className={cn(styles.textTabsEdit, { [styles.textTabsEditCompact]: tabs.length > 2 })}
            >
              <Button
                variant="tertiary"
                size="sm"
                iconName="edit"
                onClick={startEditing}
                disabled={disabled}
                aria-label="Editar"
                title="Editar"
              >
                Editar
              </Button>
            </span>
          )
        )}
      </div>
      <div role="tabpanel" aria-label={active.label} className={styles.textTabsBody}>
        {editing ? (
          renderEditor(active, draft, setDraft)
        ) : isEmpty(active.value) ? (
          <div className={styles.emptyText}>
            <Button
              variant="ghost"
              size="sm"
              iconName="plus"
              onClick={startEditing}
              disabled={disabled}
            >
              Completar
            </Button>
          </div>
        ) : (
          renderView(active)
        )}
      </div>
    </section>
  );
}
