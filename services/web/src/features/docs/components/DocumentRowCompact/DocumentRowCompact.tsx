import React from 'react';
import Link from 'next/link';
import { Icon } from '@/shared/components/ui';
import { formatDay } from '../../utils/dates';
import { TopicPills } from '../TopicPills';
import styles from './DocumentRowCompact.module.scss';
import type { DocsDocument } from '../../types/docs.types';

export const INDIRECT_LABEL = 'vinculado, sin proyecto propio';

interface DocumentRowCompactProps {
  readonly doc: Pick<DocsDocument, 'id' | 'title' | 'updatedAt' | 'topics' | 'projectMatch'>;
  /** Solo la card de proyecto: el documento llega por un requisito o tarea del proyecto. */
  readonly showIndirect?: boolean;
  /**
   * The row of the requirement's and the task's card (`requisitos-detalle.html`,
   * `tareas-detalle.html`, requirement 792): only the title, no topics nor date.
   */
  readonly titleOnly?: boolean;
}

export function DocumentRowCompact({
  doc,
  showIndirect = false,
  titleOnly = false,
}: DocumentRowCompactProps) {
  const indirect = showIndirect && doc.projectMatch === 'indirect';
  return (
    <li className={styles.row}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name="document" size={16} />
      </span>
      <div className={styles.text}>
        <Link href={`/docs/${doc.id}`} className={styles.link}>
          {doc.title}
        </Link>
        {!titleOnly && (
          <span className={styles.meta}>
            <TopicPills topics={doc.topics} emptyLabel="Sin tema" />
            {indirect && <span className={styles.indirect}>{` · ${INDIRECT_LABEL}`}</span>}
          </span>
        )}
      </div>
      {!titleOnly && <span className={styles.date}>{formatDay(doc.updatedAt)}</span>}
    </li>
  );
}
