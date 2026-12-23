import React from 'react';
import Link from 'next/link';
import { RowFilter } from '@/features/requirements/components/WorkKit';
import styles from './TopicPills.module.scss';

interface TopicPillsProps {
  readonly topics?: readonly string[];
  readonly max?: number;
  /** Texto cuando no hay temas (en la columna "Temas"); sin él, no se pinta nada. */
  readonly emptyLabel?: string;
  /** Con él, cada pill es un enlace a ese destino. */
  readonly hrefOf?: (topic: string) => string;
  /** With it, each pill is a button that filters by its topic (DOC-04). */
  readonly onSelect?: (topic: string) => void;
}

export function TopicPills({ topics, max = 3, emptyLabel, hrefOf, onSelect }: TopicPillsProps) {
  if (!topics || topics.length === 0)
    return emptyLabel ? <span className={styles.empty}>{emptyLabel}</span> : null;
  const extra = topics.length - max;
  return (
    <span className={styles.pills}>
      {topics.slice(0, max).map((topic) =>
        onSelect ? (
          <RowFilter
            key={topic}
            className={styles.button}
            title={`Filtrar por ${topic}`}
            onClick={() => onSelect(topic)}
          >
            <span className={styles.tag}>{topic}</span>
          </RowFilter>
        ) : hrefOf ? (
          <Link key={topic} href={hrefOf(topic)} className={styles.link}>
            <span className={styles.tag}>{topic}</span>
          </Link>
        ) : (
          <span key={topic} className={styles.tag}>
            {topic}
          </span>
        )
      )}
      {extra > 0 && <span className={styles.more}>{`+${extra}`}</span>}
    </span>
  );
}
