'use client';

import React from 'react';
import { Segmented } from '@/shared/components/ui/Segmented';
import styles from './ViewToggle.module.scss';

export type ReportView = 'by-person' | 'by-project';

interface ViewToggleProps {
  readonly activeView: ReportView;
  readonly onViewChange: (view: ReportView) => void;
}

const VIEW_OPTIONS: readonly { value: ReportView; label: string }[] = [
  { value: 'by-person', label: 'Por persona' },
  { value: 'by-project', label: 'Por proyecto' },
];

/** «Agrupar» of the design's report bar (`.wk`): «Por persona» or «Por proyecto» (HOR-16). */
export function ViewToggle({ activeView, onViewChange }: ViewToggleProps) {
  return (
    <span className={styles.wk}>
      <Segmented
        label="Vista del reporte"
        options={VIEW_OPTIONS}
        value={activeView}
        onChange={onViewChange}
      />
    </span>
  );
}
